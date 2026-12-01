import { doc, setDoc } from 'firebase/firestore';
import { updateApplicationStatus } from './application-service';
import { getCurrentUid } from './auth';
import { getFirebaseServices } from './firebase';
import {
  getApplyQueueState,
  getCachedApplications,
  getCachedOpportunities,
  setApplyQueueState,
  setCachedOpportunities,
} from './storage-cache';
import type { ApplyQueueState, Opportunity, QueueStatus } from '../types/models';

async function updateOpportunityStatus(
  oppId: string,
  queueStatus: QueueStatus
): Promise<void> {
  const opps = await getCachedOpportunities();
  const idx = opps.findIndex((o) => o.id === oppId);
  if (idx === -1) return;

  const updated: Opportunity = {
    ...opps[idx],
    queueStatus,
    updatedAt: Date.now(),
  };
  opps[idx] = updated;
  await setCachedOpportunities(opps);

  const fb = getFirebaseServices();
  const uid = await getCurrentUid();
  if (fb && !uid.startsWith('local_')) {
    await setDoc(doc(fb.db, 'opportunities', oppId), updated, { merge: true });
  }
}

export async function queueOpportunity(oppId: string): Promise<void> {
  await updateOpportunityStatus(oppId, 'queued');
}

export async function skipOpportunity(oppId: string): Promise<void> {
  await updateOpportunityStatus(oppId, 'skipped');
}

export async function startApplyQueue(
  kbId: string,
  activeTabId: number
): Promise<ApplyQueueState | null> {
  const opps = await getCachedOpportunities();
  const queued = opps
    .filter((o) => o.kbId === kbId && o.queueStatus === 'queued')
    .sort((a, b) => {
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return b.fitScore - a.fitScore;
    });

  if (queued.length === 0) return null;

  const state: ApplyQueueState = {
    kbId,
    opportunityIds: queued.map((o) => o.id),
    currentIndex: 0,
    startedAt: Date.now(),
  };

  await setApplyQueueState(state);
  await chrome.tabs.update(activeTabId, { url: queued[0].url });
  return state;
}

export async function completeCurrentAndNext(
  outcome: 'waiting' | 'skipped',
  activeTabId: number
): Promise<ApplyQueueState | null> {
  const state = await getApplyQueueState();
  if (!state) return null;

  const currentOppId = state.opportunityIds[state.currentIndex];
  if (currentOppId) {
    await updateOpportunityStatus(
      currentOppId,
      outcome === 'waiting' ? 'applied' : 'skipped'
    );

    if (outcome === 'waiting') {
      const apps = await getCachedApplications();
      const linked = apps.find((a) => a.opportunityId === currentOppId);
      if (linked) {
        await updateApplicationStatus(linked.id, 'waiting');
      }
    }
  }

  const nextIndex = state.currentIndex + 1;
  if (nextIndex >= state.opportunityIds.length) {
    await setApplyQueueState(null);
    return null;
  }

  const nextState: ApplyQueueState = {
    ...state,
    currentIndex: nextIndex,
  };
  await setApplyQueueState(nextState);

  const opps = await getCachedOpportunities();
  const nextOpp = opps.find((o) => o.id === nextState.opportunityIds[nextIndex]);
  if (nextOpp) {
    await chrome.tabs.update(activeTabId, { url: nextOpp.url });
  }

  return nextState;
}

export async function exitApplyQueue(): Promise<void> {
  await setApplyQueueState(null);
}
