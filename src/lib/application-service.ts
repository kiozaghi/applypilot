import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { getCurrentUid } from './auth';
import { getFirebaseServices, stripUndefined } from './firebase';
import {
  getCachedApplications,
  setCachedApplications,
} from './storage-cache';
import type {
  ApplicationRecord,
  ApplicationStatus,
  FilledAnswer,
} from '../types/models';

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export function normalizeOriginPath(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin}${path}`;
  } catch {
    return rawUrl;
  }
}

function mergeFilledAnswers(
  existing: FilledAnswer[],
  incoming: FilledAnswer[]
): FilledAnswer[] {
  const map = new Map<string, FilledAnswer>();
  for (const a of existing) {
    map.set(`${a.stepUrl || ''}::${a.fieldLabel}::${a.fieldIndex}`, a);
  }
  for (const a of incoming) {
    map.set(`${a.stepUrl || ''}::${a.fieldLabel}::${a.fieldIndex}`, a);
  }
  return Array.from(map.values());
}

export async function upsertApplicationFromFill(params: {
  kbId: string;
  kbName: string;
  url: string;
  pageTitle: string;
  filledAnswers: FilledAnswer[];
  opportunityId?: string;
  ownerUid?: string;
}): Promise<ApplicationRecord> {
  const uid = params.ownerUid || (await getCurrentUid());
  const now = Date.now();
  const normalized = normalizeOriginPath(params.url);
  const apps = await getCachedApplications();

  // Multi-step deduplication: merge into existing draft within 6 hours on same origin+path
  const existingIdx = apps.findIndex(
    (a) =>
      a.ownerId === uid &&
      a.kbId === params.kbId &&
      a.normalizedOriginPath === normalized &&
      a.status === 'draft' &&
      now - a.updatedAt <= SIX_HOURS_MS
  );

  let record: ApplicationRecord;
  if (existingIdx >= 0) {
    const existing = apps[existingIdx];
    record = {
      ...existing,
      url: params.url,
      pageTitle: params.pageTitle || existing.pageTitle,
      opportunityId: params.opportunityId || existing.opportunityId,
      filledAnswers: mergeFilledAnswers(existing.filledAnswers, params.filledAnswers),
      updatedAt: now,
    };
    apps[existingIdx] = record;
  } else {
    let orgGuess = '';
    try {
      orgGuess = new URL(params.url).hostname.replace(/^www\./, '');
    } catch {
      orgGuess = '';
    }

    record = {
      id: `app_${crypto.randomUUID().slice(0, 8)}_${now}`,
      ownerId: uid,
      kbId: params.kbId,
      kbName: params.kbName,
      opportunityId: params.opportunityId,
      url: params.url,
      normalizedOriginPath: normalized,
      pageTitle: params.pageTitle || params.url,
      organization: orgGuess,
      status: 'draft',
      notes: '',
      filledAnswers: params.filledAnswers,
      createdAt: now,
      updatedAt: now,
    };
    apps.unshift(record);
  }

  await setCachedApplications(apps);

  const fb = getFirebaseServices();
  if (fb && !uid.startsWith('local_')) {
    try {
      await setDoc(doc(fb.db, 'applications', record.id), stripUndefined(record), { merge: true });
    } catch (err) {
      console.warn('Firestore upsertApplicationFromFill warning (saved locally):', err);
    }
  }

  return record;
}

export async function updateApplicationStatus(
  appId: string,
  status: ApplicationStatus,
  notes?: string,
  deadline?: string
): Promise<ApplicationRecord | null> {
  const apps = await getCachedApplications();
  const idx = apps.findIndex((a) => a.id === appId);
  if (idx === -1) return null;

  const existing = apps[idx];
  const now = Date.now();
  const updated: ApplicationRecord = {
    ...existing,
    status,
    notes: notes !== undefined ? notes : existing.notes,
    deadline: deadline !== undefined ? deadline : existing.deadline,
    appliedAt:
      status === 'waiting' && !existing.appliedAt ? now : existing.appliedAt,
    updatedAt: now,
  };

  apps[idx] = updated;
  await setCachedApplications(apps);

  const fb = getFirebaseServices();
  const uid = await getCurrentUid();
  if (fb && !uid.startsWith('local_')) {
    try {
      await setDoc(doc(fb.db, 'applications', appId), stripUndefined(updated), { merge: true });
    } catch (err) {
      console.warn('Firestore updateApplicationStatus warning (saved locally):', err);
    }
  }

  return updated;
}

export async function deleteApplication(appId: string): Promise<void> {
  const apps = await getCachedApplications();
  const next = apps.filter((a) => a.id !== appId);
  await setCachedApplications(next);

  const fb = getFirebaseServices();
  const uid = await getCurrentUid();
  if (fb && !uid.startsWith('local_')) {
    await deleteDoc(doc(fb.db, 'applications', appId));
  }
}

export function subscribeApplications(
  uid: string | null,
  callback: (apps: ApplicationRecord[]) => void
): () => void {
  // Always emit cached applications immediately so CRM is never blank while loading
  getCachedApplications().then(callback).catch(console.error);

  const fb = getFirebaseServices();
  if (!fb || !uid || uid.startsWith('local_')) {
    const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.applypilot_cached_apps?.newValue) {
        callback(changes.applypilot_cached_apps.newValue as ApplicationRecord[]);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  const q = query(
    collection(fb.db, 'applications'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    async (snapshot) => {
      const remoteApps = snapshot.docs.map((d) => d.data() as ApplicationRecord);
      const remoteIds = new Set(remoteApps.map((a) => a.id));

      // Recover any local-only or previously failed-to-sync applications into Firestore
      const cachedApps = await getCachedApplications();
      const unsyncedLocal = cachedApps.filter((a) => !remoteIds.has(a.id));

      if (unsyncedLocal.length > 0) {
        const migrated: ApplicationRecord[] = [];
        for (const localApp of unsyncedLocal) {
          const fixedApp: ApplicationRecord = {
            ...localApp,
            ownerId: uid,
          };
          migrated.push(fixedApp);
          try {
            await setDoc(
              doc(fb.db, 'applications', fixedApp.id),
              stripUndefined(fixedApp),
              { merge: true }
            );
          } catch (syncErr) {
            console.warn('Failed to sync local application to Firestore:', syncErr);
          }
        }
        const merged = [...migrated, ...remoteApps].sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
        await setCachedApplications(merged);
        callback(merged);
        return;
      }

      await setCachedApplications(remoteApps);
      callback(remoteApps);
    },
    (err) => {
      console.warn('Firestore applications fallback to local cache:', err);
      getCachedApplications().then(callback).catch(console.error);
    }
  );
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportApplicationsCsv(applications: ApplicationRecord[]): string {
  const headers = [
    'ID',
    'Title',
    'Organization',
    'URL',
    'Profile / KB',
    'Status',
    'Deadline',
    'Answers Count',
    'Notes',
    'Applied At',
    'Updated At',
  ];

  const rows = applications.map((app) => [
    escapeCsvCell(app.id),
    escapeCsvCell(app.pageTitle),
    escapeCsvCell(app.organization || ''),
    escapeCsvCell(app.url),
    escapeCsvCell(app.kbName),
    escapeCsvCell(app.status),
    escapeCsvCell(app.deadline || ''),
    escapeCsvCell(String(app.filledAnswers.length)),
    escapeCsvCell(app.notes || ''),
    escapeCsvCell(app.appliedAt ? new Date(app.appliedAt).toISOString() : ''),
    escapeCsvCell(new Date(app.updatedAt).toISOString()),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
