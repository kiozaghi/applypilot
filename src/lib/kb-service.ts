import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getCurrentUid } from './auth';
import { createStarterKnowledgeBases } from './constants';
import { getFirebaseServices } from './firebase';
import {
  getActiveKbId,
  getCachedKbs,
  setActiveKbId,
  setCachedKbs,
} from './storage-cache';
import type { KnowledgeBase, KnowledgeSnippet, ProfileType } from '../types/models';

export async function getAllKnowledgeBases(): Promise<KnowledgeBase[]> {
  return getCachedKbs();
}

export async function getActiveKnowledgeBase(): Promise<KnowledgeBase> {
  const [kbs, activeId] = await Promise.all([getCachedKbs(), getActiveKbId()]);
  return kbs.find((kb) => kb.id === activeId) || kbs[0];
}

export function subscribeKnowledgeBases(
  uid: string | null,
  onUpdate: (kbs: KnowledgeBase[]) => void
): () => void {
  const fb = getFirebaseServices();
  if (!fb || !uid || uid.startsWith('local_')) {
    getCachedKbs().then(onUpdate).catch(console.error);
    const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.applypilot_cached_kbs?.newValue) {
        onUpdate(changes.applypilot_cached_kbs.newValue as KnowledgeBase[]);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  const q = query(
    collection(fb.db, 'knowledgeBases'),
    where('memberIds', 'array-contains', uid),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    async (snapshot) => {
      if (snapshot.empty) {
        // Seed starter KBs in Firestore on first sign-in (or migrate local KBs)
        const localKbs = await getCachedKbs();
        const userEmail = fb.auth.currentUser?.email || '';
        const seedKbs = localKbs.length
          ? localKbs.map((kb) => ({
              ...kb,
              ownerId: uid,
              memberIds: [uid],
              memberEmails: userEmail ? [userEmail] : [],
            }))
          : createStarterKnowledgeBases(uid, userEmail);

        for (const kb of seedKbs) {
          await setDoc(doc(fb.db, 'knowledgeBases', kb.id), kb);
        }
        await setCachedKbs(seedKbs);
        onUpdate(seedKbs);
        return;
      }

      const kbs = snapshot.docs.map((d) => d.data() as KnowledgeBase);
      await setCachedKbs(kbs);
      onUpdate(kbs);
    },
    (err) => {
      console.warn('Firestore KB subscription fallback to local cache:', err);
      getCachedKbs().then(onUpdate).catch(console.error);
    }
  );
}

export async function createKnowledgeBase(
  name: string,
  type: ProfileType,
  ownerEmail = ''
): Promise<KnowledgeBase> {
  const uid = await getCurrentUid();
  const now = Date.now();
  const kb: KnowledgeBase = {
    id: `kb_${crypto.randomUUID().slice(0, 8)}_${now}`,
    name: name.trim() || 'New Knowledge Base',
    type,
    ownerId: uid,
    memberIds: [uid],
    memberEmails: ownerEmail ? [ownerEmail] : [],
    structuredFields: {
      customFields: {},
    },
    snippets: [],
    learnedFacts: {},
    createdAt: now,
    updatedAt: now,
  };

  const kbs = await getCachedKbs();
  const updated = [kb, ...kbs];
  await setCachedKbs(updated);
  await setActiveKbId(kb.id);

  const fb = getFirebaseServices();
  if (fb && !uid.startsWith('local_')) {
    await setDoc(doc(fb.db, 'knowledgeBases', kb.id), kb);
  }

  return kb;
}

export async function updateKnowledgeBase(
  kbId: string,
  patch: Partial<KnowledgeBase>
): Promise<KnowledgeBase> {
  const kbs = await getCachedKbs();
  const idx = kbs.findIndex((k) => k.id === kbId);
  if (idx === -1) throw new Error('Knowledge Base not found.');

  const fb = getFirebaseServices();
  const uid = await getCurrentUid();
  const isSignedIn = Boolean(fb && !uid.startsWith('local_'));
  const existing = kbs[idx];

  // Migrate local-only KB ownership to the signed-in Firebase user before writing
  const migratedOwnership =
    isSignedIn && existing.ownerId.startsWith('local_')
      ? {
          ownerId: uid,
          memberIds: [uid],
          memberEmails: fb?.auth.currentUser?.email
            ? [fb.auth.currentUser.email]
            : existing.memberEmails,
        }
      : {};

  const updatedKb: KnowledgeBase = {
    ...existing,
    ...patch,
    ...migratedOwnership,
    id: kbId,
    updatedAt: Date.now(),
  };

  kbs[idx] = updatedKb;
  await setCachedKbs(kbs);

  if (fb && isSignedIn) {
    await setDoc(doc(fb.db, 'knowledgeBases', kbId), updatedKb, { merge: true });
  }

  return updatedKb;
}

export async function deleteKnowledgeBase(kbId: string): Promise<void> {
  const kbs = await getCachedKbs();
  if (kbs.length <= 1) {
    throw new Error('You must keep at least one Knowledge Base.');
  }

  const remaining = kbs.filter((k) => k.id !== kbId);
  await setCachedKbs(remaining);

  const activeId = await getActiveKbId();
  if (activeId === kbId && remaining.length > 0) {
    await setActiveKbId(remaining[0].id);
  }

  const fb = getFirebaseServices();
  const uid = await getCurrentUid();
  if (fb && !uid.startsWith('local_')) {
    await deleteDoc(doc(fb.db, 'knowledgeBases', kbId));
  }
}

export async function addLearnedFacts(
  kbId: string,
  newFacts: Record<string, string>
): Promise<void> {
  const kbs = await getCachedKbs();
  const kb = kbs.find((k) => k.id === kbId);
  if (!kb) return;

  const mergedFacts = {
    ...(kb.learnedFacts || {}),
    ...newFacts,
  };

  await updateKnowledgeBase(kbId, { learnedFacts: mergedFacts });
}

export async function promoteAnswerToSnippet(
  kbId: string,
  question: string,
  answer: string
): Promise<void> {
  const kbs = await getCachedKbs();
  const kb = kbs.find((k) => k.id === kbId);
  if (!kb) throw new Error('Knowledge Base not found.');

  const now = Date.now();
  const newSnippet: KnowledgeSnippet = {
    id: `snip_essay_${now}`,
    title: question.slice(0, 70) || 'Winning Application Answer',
    category: 'essays',
    content: `Question: ${question}\n\nAnswer:\n${answer}`,
    updatedAt: now,
  };

  await updateKnowledgeBase(kbId, {
    snippets: [...(kb.snippets || []), newSnippet],
  });
}

export async function shareKnowledgeBaseByEmail(
  kbId: string,
  collaboratorEmail: string
): Promise<void> {
  const fb = getFirebaseServices();
  if (!fb || !fb.auth.currentUser) {
    throw new Error('Sign in with Google to share Knowledge Bases with teammates.');
  }

  const emailLower = collaboratorEmail.trim().toLowerCase();
  if (!emailLower) throw new Error('Please enter a valid email address.');

  const dirRef = doc(fb.db, 'userDirectory', emailLower);
  const dirSnap = await getDoc(dirRef);
  if (!dirSnap.exists()) {
    throw new Error(
      `No ApplyPilot account found for ${emailLower}. Ask them to sign in to ApplyPilot once first.`
    );
  }

  const collaboratorUid = dirSnap.data().uid as string;
  const kbRef = doc(fb.db, 'knowledgeBases', kbId);
  await updateDoc(kbRef, {
    memberIds: arrayUnion(collaboratorUid),
    memberEmails: arrayUnion(emailLower),
    updatedAt: Date.now(),
  });
}

export async function removeCollaborator(
  kbId: string,
  collaboratorUid: string,
  collaboratorEmail: string
): Promise<void> {
  const fb = getFirebaseServices();
  if (!fb || !fb.auth.currentUser) {
    throw new Error('Sign in with Google to manage collaborators.');
  }

  const kbRef = doc(fb.db, 'knowledgeBases', kbId);
  await updateDoc(kbRef, {
    memberIds: arrayRemove(collaboratorUid),
    memberEmails: arrayRemove(collaboratorEmail.toLowerCase()),
    updatedAt: Date.now(),
  });
}

export async function exportKnowledgeBasesJson(): Promise<string> {
  const kbs = await getCachedKbs();
  return JSON.stringify({ version: 2, exportedAt: Date.now(), knowledgeBases: kbs }, null, 2);
}

export async function importKnowledgeBasesJson(fileContent: string): Promise<KnowledgeBase[]> {
  const parsed = JSON.parse(fileContent) as { knowledgeBases?: KnowledgeBase[] };
  if (!Array.isArray(parsed.knowledgeBases)) {
    throw new Error('Invalid ApplyPilot JSON backup file.');
  }

  const uid = await getCurrentUid();
  const existing = await getCachedKbs();
  const existingIds = new Set(existing.map((k) => k.id));

  const imported: KnowledgeBase[] = [];
  for (const raw of parsed.knowledgeBases) {
    const newId = existingIds.has(raw.id) ? `${raw.id}_import_${Date.now()}` : raw.id;
    const kb: KnowledgeBase = {
      ...raw,
      id: newId,
      ownerId: uid,
      memberIds: [uid],
      updatedAt: Date.now(),
    };
    imported.push(kb);
    const fb = getFirebaseServices();
    if (fb && !uid.startsWith('local_')) {
      await setDoc(doc(fb.db, 'knowledgeBases', kb.id), kb);
    }
  }

  const combined = [...imported, ...existing];
  await setCachedKbs(combined);
  return combined;
}
