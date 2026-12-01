import { DEFAULT_GEMINI_MODEL } from './constants';
import type {
  CapturedOpportunityContext,
  ConfidenceLevel,
  FormFieldDescriptor,
  GeminiModelId,
  KnowledgeBase,
  MissingInfoPrompt,
  PageContext,
} from '../types/models';

export interface GeminiFieldMapping {
  index: number;
  value: string | null;
  confidence: ConfidenceLevel;
  source: string;
  missingInfoQuestion?: string | null;
  suggestedFactKey?: string | null;
}

export interface MapFormFieldsResult {
  mappings: GeminiFieldMapping[];
  missingInfo: MissingInfoPrompt[];
}

const FORM_MAPPING_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    mappings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          index: { type: 'INTEGER' },
          value: { type: 'STRING', nullable: true },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low', 'none'] },
          source: { type: 'STRING' },
          missingInfoQuestion: { type: 'STRING', nullable: true },
          suggestedFactKey: { type: 'STRING', nullable: true },
        },
        required: ['index', 'confidence', 'source'],
      },
    },
  },
  required: ['mappings'],
};

function buildKbSummary(kb: KnowledgeBase): string {
  const snippetsText = (kb.snippets || [])
    .filter((s) => s.content.trim().length > 0)
    .map((s) => `### [${s.category.toUpperCase()}] ${s.title}\n${s.content.trim()}`)
    .join('\n\n');

  const learnedText =
    kb.learnedFacts && Object.keys(kb.learnedFacts).length > 0
      ? JSON.stringify(kb.learnedFacts, null, 2)
      : 'None yet';

  return `KNOWLEDGE BASE: ${kb.name} (${kb.type})
STRUCTURED FIELDS:
${JSON.stringify(kb.structuredFields, null, 2)}

LEARNED FACTS FROM PREVIOUS APPLICATIONS:
${learnedText}

DOCUMENTS & SNIPPETS:
${snippetsText || '(No document snippets provided)'}`;
}

export async function mapFormFieldsWithGemini(params: {
  apiKey: string;
  model?: GeminiModelId;
  kb: KnowledgeBase;
  pageContext: PageContext;
  opportunityContext?: CapturedOpportunityContext | null;
  fields: FormFieldDescriptor[];
}): Promise<MapFormFieldsResult> {
  const {
    apiKey,
    model = DEFAULT_GEMINI_MODEL,
    kb,
    pageContext,
    opportunityContext,
    fields,
  } = params;

  if (!apiKey.trim()) {
    throw new Error('Gemini API key is missing. Add your key in Settings.');
  }

  if (fields.length === 0) {
    return { mappings: [], missingInfo: [] };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const capturedBlock = opportunityContext
    ? `\nCAPTURED JOB / OPPORTUNITY DESCRIPTION (User scanned this before opening the form — use it to tailor answers and highlight matching skills/experience):\nTitle: ${opportunityContext.title}\nURL: ${opportunityContext.url}\nHeadings: ${opportunityContext.headings.join(' | ')}\nDetails:\n${opportunityContext.description}\n`
    : '';

  const prompt = `You are ApplyPilot, an expert AI form-filling assistant for jobs, scholarships, grants, and startup competitions.

RULES:
1. Tailor open-ended / essay answers specifically to the PAGE CONTEXT and CAPTURED JOB / OPPORTUNITY DESCRIPTION (if provided) using the user's KNOWLEDGE BASE snippets and LEARNED FACTS.
2. Respect maxlength strictly (if maxlength is provided, stay at least 5% under the character limit).
3. For dropdowns/radios with options[], return an EXACT match from options[] or null if none fit.
4. Multi-language rule: Always respond in the exact language used by the form field's label and page context.
5. Never hallucinate factual metrics (GPA, revenue, incorporation date, ID numbers, phone, addresses). If absent from the Knowledge Base, set value to null, confidence to "none", and populate missingInfoQuestion + suggestedFactKey (e.g., "Undergraduate GPA").
6. Never fill password, payment, or CAPTCHA fields.

FORM PAGE CONTEXT:
Title: ${pageContext.title}
URL: ${pageContext.url}
Headings: ${pageContext.headings.join(' | ')}
Description: ${pageContext.description}
${capturedBlock}
${buildKbSummary(kb)}

UNMATCHED FORM FIELDS TO FILL:
${JSON.stringify(fields, null, 2)}
`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: FORM_MAPPING_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    const msg = (errJson as { error?: { message?: string } }).error?.message || response.statusText;
    if (response.status === 400 && msg.toLowerCase().includes('api key')) {
      throw new Error('Invalid Gemini API key. Please check Settings.');
    }
    if (response.status === 429) {
      throw new Error('Gemini API rate limit reached. Please wait a moment and try again.');
    }
    throw new Error(`Gemini API Error (${response.status}): ${msg}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  const parsed = JSON.parse(text) as { mappings?: GeminiFieldMapping[] };
  const mappings = Array.isArray(parsed.mappings) ? parsed.mappings : [];

  const fieldByIndex = new Map<number, FormFieldDescriptor>();
  fields.forEach((f) => fieldByIndex.set(f.index, f));

  const missingInfo: MissingInfoPrompt[] = [];
  for (const m of mappings) {
    if ((m.value === null || m.value === undefined || m.value === '') && m.missingInfoQuestion) {
      const f = fieldByIndex.get(m.index);
      missingInfo.push({
        fieldIndex: m.index,
        frameId: f?.frameId ?? 0,
        fieldLabel: f?.label || `Field #${m.index}`,
        question: m.missingInfoQuestion,
        suggestedFactKey: m.suggestedFactKey || f?.label || `fact_${m.index}`,
      });
    }
  }

  return { mappings, missingInfo };
}

export async function regenerateFieldWithGemini(params: {
  apiKey: string;
  model?: GeminiModelId;
  kb: KnowledgeBase;
  pageContext: PageContext;
  opportunityContext?: CapturedOpportunityContext | null;
  field: FormFieldDescriptor;
  currentAnswer: string;
  instruction: string;
}): Promise<string> {
  const {
    apiKey,
    model = DEFAULT_GEMINI_MODEL,
    kb,
    pageContext,
    opportunityContext,
    field,
    currentAnswer,
    instruction,
  } = params;

  if (!apiKey.trim()) {
    throw new Error('Gemini API key is missing.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const capturedBlock = opportunityContext
    ? `\nCAPTURED OPPORTUNITY DESCRIPTION:\nTitle: ${opportunityContext.title}\n${opportunityContext.description}\n`
    : '';

  const prompt = `Rewrite/improve the following form answer according to the user's instruction, grounded strictly in the Knowledge Base.

PAGE: ${pageContext.title} (${pageContext.url})
${capturedBlock}
FIELD LABEL: ${field.label}
${field.maxlength ? `MAX LENGTH: ${field.maxlength} characters (strictly stay under)` : ''}

CURRENT ANSWER:
${currentAnswer}

USER INSTRUCTION:
${instruction}

${buildKbSummary(kb)}

Return ONLY the revised answer text, with no markdown wrappers or extra commentary.`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    }),
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    const msg = (errJson as { error?: { message?: string } }).error?.message || response.statusText;
    throw new Error(`Gemini API Error (${response.status}): ${msg}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error('Gemini returned an empty rewrite.');
  return text;
}

export async function generateCoverLetterWithGemini(params: {
  apiKey: string;
  model?: GeminiModelId;
  kb: KnowledgeBase;
  pageContext?: PageContext | null;
  opportunityContext?: CapturedOpportunityContext | null;
  customNotes?: string;
}): Promise<string> {
  const {
    apiKey,
    model = DEFAULT_GEMINI_MODEL,
    kb,
    pageContext,
    opportunityContext,
    customNotes,
  } = params;

  if (!apiKey.trim()) {
    throw new Error('Gemini API key is missing. Add your key in Settings.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const targetCtx = opportunityContext || pageContext;
  const targetBlock = targetCtx
    ? `TARGET OPPORTUNITY / JOB:\nTitle: ${targetCtx.title}\nURL: ${targetCtx.url}\nHeadings: ${targetCtx.headings.join(
        ' | '
      )}\nDescription:\n${targetCtx.description}\n`
    : 'TARGET OPPORTUNITY: General application aligned with the Knowledge Base.';

  const prompt = `You are an expert career coach and executive writer. Draft a tailored, compelling, ready-to-submit Cover Letter grounded strictly in the user's Knowledge Base and aligned with the Target Opportunity.

RULES:
- Use a clean, professional business letter format (Date, Greeting, 3-4 concise impactful paragraphs, Sign-off with applicant's name & contact info from Structured Fields if available).
- Highlight specific achievements, metrics, and skills from the Knowledge Base that match the Target Opportunity.
- Do not invent metrics, employers, or degrees not present in the Knowledge Base.
- Match the language of the Target Opportunity.
- Return ONLY the plain-text cover letter (no markdown code fences).

${targetBlock}

${customNotes?.trim() ? `USER INSTRUCTIONS:\n${customNotes.trim()}\n` : ''}
${buildKbSummary(kb)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    }),
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    const msg = (errJson as { error?: { message?: string } }).error?.message || response.statusText;
    throw new Error(`Gemini API Error (${response.status}): ${msg}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error('Gemini returned an empty cover letter.');
  return text;
}

export async function testGeminiConnection(
  apiKey: string,
  model: GeminiModelId = DEFAULT_GEMINI_MODEL
): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim()) {
    return { ok: false, message: 'Please enter an API key first.' };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply with: OK' }] }],
      }),
    });

    if (res.ok) {
      return { ok: true, message: `Connected to ${model}` };
    }
    const err = await res.json().catch(() => ({}));
    const msg = (err as { error?: { message?: string } }).error?.message || res.statusText;
    return { ok: false, message: `Error ${res.status}: ${msg}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Network error' };
  }
}
