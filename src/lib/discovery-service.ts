import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { getCurrentUid } from './auth';
import { DEFAULT_GEMINI_MODEL } from './constants';
import { getFirebaseServices } from './firebase';
import {
  getCachedApplications,
  getCachedOpportunities,
  setCachedOpportunities,
} from './storage-cache';
import type { GeminiModelId, KnowledgeBase, Opportunity } from '../types/models';

const DISCOVERY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    opportunities: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          organization: { type: 'STRING' },
          url: { type: 'STRING' },
          summary: { type: 'STRING' },
          deadline: { type: 'STRING', nullable: true },
          fitScore: { type: 'INTEGER' },
          fitReason: { type: 'STRING' },
          eligibilityTags: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['title', 'organization', 'url', 'summary', 'fitScore', 'fitReason'],
      },
    },
  },
  required: ['opportunities'],
};

interface RawOpportunity {
  title: string;
  organization: string;
  url: string;
  summary: string;
  deadline?: string | null;
  fitScore: number;
  fitReason: string;
  eligibilityTags?: string[];
}

export function subscribeOpportunities(
  uid: string | null,
  kbId: string | null,
  callback: (opps: Opportunity[]) => void
): () => void {
  const fb = getFirebaseServices();
  if (!fb || !uid || uid.startsWith('local_')) {
    getCachedOpportunities()
      .then((all) => callback(kbId ? all.filter((o) => o.kbId === kbId) : all))
      .catch(console.error);

    const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.applypilot_cached_opps?.newValue) {
        const all = changes.applypilot_cached_opps.newValue as Opportunity[];
        callback(kbId ? all.filter((o) => o.kbId === kbId) : all);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  const q = kbId
    ? query(
        collection(fb.db, 'opportunities'),
        where('ownerId', '==', uid),
        where('kbId', '==', kbId),
        orderBy('fitScore', 'desc')
      )
    : query(
        collection(fb.db, 'opportunities'),
        where('ownerId', '==', uid),
        orderBy('fitScore', 'desc')
      );

  return onSnapshot(
    q,
    async (snap) => {
      const opps = snap.docs.map((d) => d.data() as Opportunity);
      if (!kbId) await setCachedOpportunities(opps);
      callback(opps);
    },
    (err) => {
      console.warn('Opportunities Firestore fallback to cache:', err);
      getCachedOpportunities()
        .then((all) => callback(kbId ? all.filter((o) => o.kbId === kbId) : all))
        .catch(console.error);
    }
  );
}

export async function discoverOpportunities(params: {
  apiKey: string;
  model?: GeminiModelId;
  kb: KnowledgeBase;
  customFocus?: string;
}): Promise<Opportunity[]> {
  const { apiKey, model = DEFAULT_GEMINI_MODEL, kb, customFocus } = params;
  if (!apiKey.trim()) {
    throw new Error('Gemini API key is required for Opportunity Discovery.');
  }

  const today = new Date().toISOString().split('T')[0];
  const snippetsDigest = (kb.snippets || [])
    .map((s) => `${s.title}: ${s.content.slice(0, 600)}`)
    .join('\n');

  const searchPrompt = `Find 6 currently open, real, high-fit opportunities (jobs, scholarships, grants, or startup competitions depending on profile) with active application pages.
Today's date is ${today}. Exclude opportunities whose deadlines have already passed.

PROFILE:
Name: ${kb.name} (${kb.type})
Location: ${kb.structuredFields.location || kb.structuredFields.country || 'Global / Remote'}
Target Focus: ${customFocus?.trim() || kb.targetContext || 'Relevant roles, grants, or scholarships'}
Summary:
${snippetsDigest || JSON.stringify(kb.structuredFields)}

For each opportunity, return: title, organization, direct application/info url, brief summary, deadline (ISO YYYY-MM-DD or descriptive), fitScore (0-100), fitReason, and eligibilityTags.`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  let rawOpps: RawOpportunity[] = [];

  // Attempt 1: Grounded Google Search + Structured Output
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: searchPrompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: DISCOVERY_SCHEMA,
      },
    }),
  });

  if (res.ok) {
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const txt = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(txt) as { opportunities?: RawOpportunity[] };
    rawOpps = parsed.opportunities || [];
  } else {
    const errJson = await res.json().catch(() => ({}));
    const errMsg = (errJson as { error?: { message?: string } }).error?.message || res.statusText;

    // If billing/quota error, surface clear actionable message
    if (res.status === 403 || res.status === 429 || errMsg.toLowerCase().includes('billing')) {
      throw new Error(
        `Search grounding unavailable: ${errMsg}. Note: Google Search grounding may require a billing-enabled Gemini API key.`
      );
    }

    // Fallback 2-step: Step 1 grounded search (markdown), Step 2 structured JSON via gemini-3.5-flash-lite
    const step1Res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: searchPrompt }] }],
        tools: [{ google_search: {} }],
      }),
    });

    if (!step1Res.ok) {
      throw new Error(`Discovery search failed (${step1Res.status}): ${errMsg}`);
    }

    const step1Data = (await step1Res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    };

    const markdownText = step1Data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const chunks =
      step1Data.candidates?.[0]?.groundingMetadata?.groundingChunks
        ?.map((c) => `${c.web?.title || ''}: ${c.web?.uri || ''}`)
        .join('\n') || '';

    const extractEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
      apiKey.trim()
    )}`;
    const step2Res = await fetch(extractEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Extract structured opportunities from the search results below. Use only real URLs present in the text or grounding sources.\n\nRESULTS:\n${markdownText}\n\nGROUNDING SOURCES:\n${chunks}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: DISCOVERY_SCHEMA,
        },
      }),
    });

    if (!step2Res.ok) {
      throw new Error('Failed to parse grounded opportunities.');
    }
    const step2Data = (await step2Res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const parsed = JSON.parse(
      step2Data.candidates?.[0]?.content?.parts?.[0]?.text || '{}'
    ) as { opportunities?: RawOpportunity[] };
    rawOpps = parsed.opportunities || [];
  }

  // Deduplicate against existing applications and opportunities
  const [existingApps, existingOpps, uid] = await Promise.all([
    getCachedApplications(),
    getCachedOpportunities(),
    getCurrentUid(),
  ]);

  const seenUrls = new Set<string>([
    ...existingApps.map((a) => a.url.replace(/\/+$/, '')),
    ...existingOpps.map((o) => o.url.replace(/\/+$/, '')),
  ]);

  const now = Date.now();
  const newOpportunities: Opportunity[] = [];

  for (const raw of rawOpps) {
    if (!raw.url) continue;
    const cleanUrl = raw.url.trim().replace(/\/+$/, '');
    if (seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);

    const opp: Opportunity = {
      id: `opp_${crypto.randomUUID().slice(0, 8)}_${now}`,
      ownerId: uid,
      kbId: kb.id,
      title: raw.title,
      organization: raw.organization,
      url: raw.url.trim(),
      summary: raw.summary,
      deadline: raw.deadline || undefined,
      fitScore: Math.max(0, Math.min(100, Number(raw.fitScore) || 70)),
      fitReason: raw.fitReason,
      eligibilityTags: Array.isArray(raw.eligibilityTags) ? raw.eligibilityTags : [],
      queueStatus: 'new',
      discoveredAt: now,
      updatedAt: now,
    };

    newOpportunities.push(opp);

    const fb = getFirebaseServices();
    if (fb && !uid.startsWith('local_')) {
      await setDoc(doc(fb.db, 'opportunities', opp.id), opp);
    }
  }

  const combined = [...newOpportunities, ...existingOpps];
  await setCachedOpportunities(combined);
  return newOpportunities;
}
