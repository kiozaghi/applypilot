import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  createStarterKnowledgeBases,
} from './constants';
import type {
  AppSettings,
  ApplicationRecord,
  ApplyQueueState,
  CapturedOpportunityContext,
  KnowledgeBase,
  Opportunity,
  TabFillState,
} from '../types/models';

export async function getGeminiApiKey(): Promise<string> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.GEMINI_API_KEY);
  return (res[STORAGE_KEYS.GEMINI_API_KEY] as string) || '';
}

export async function setGeminiApiKey(key: string): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.GEMINI_API_KEY]: key.trim() });
}

export async function getSettings(): Promise<AppSettings> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...((res[STORAGE_KEYS.SETTINGS] as Partial<AppSettings>) || {}) };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

export async function getLocalUserId(): Promise<string> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.LOCAL_USER_ID);
  let id = res[STORAGE_KEYS.LOCAL_USER_ID] as string | undefined;
  if (!id) {
    id = `local_${crypto.randomUUID()}`;
    await chrome.storage.local.set({ [STORAGE_KEYS.LOCAL_USER_ID]: id });
  }
  return id;
}

export async function getCachedKbs(): Promise<KnowledgeBase[]> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.CACHED_KBS);
  let kbs = res[STORAGE_KEYS.CACHED_KBS] as KnowledgeBase[] | undefined;
  if (!Array.isArray(kbs) || kbs.length === 0) {
    const localUid = await getLocalUserId();
    kbs = createStarterKnowledgeBases(localUid);
    await chrome.storage.local.set({
      [STORAGE_KEYS.CACHED_KBS]: kbs,
      [STORAGE_KEYS.ACTIVE_KB_ID]: kbs[0].id,
    });
  }
  return kbs;
}

export async function setCachedKbs(kbs: KnowledgeBase[]): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.CACHED_KBS]: kbs });
}

export async function getActiveKbId(): Promise<string> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.ACTIVE_KB_ID);
  const id = res[STORAGE_KEYS.ACTIVE_KB_ID] as string | undefined;
  if (id) return id;
  const kbs = await getCachedKbs();
  return kbs[0].id;
}

export async function setActiveKbId(kbId: string): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.ACTIVE_KB_ID]: kbId });
}

export async function getTabFillStates(): Promise<Record<number, TabFillState>> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.TAB_FILL_STATES);
  return (res[STORAGE_KEYS.TAB_FILL_STATES] as Record<number, TabFillState>) || {};
}

export async function getTabFillState(tabId: number): Promise<TabFillState | null> {
  const states = await getTabFillStates();
  return states[tabId] || null;
}

export async function setTabFillState(tabId: number, state: TabFillState): Promise<void> {
  const states = await getTabFillStates();
  // Prune stale tab states older than 24h to keep storage lean
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [k, v] of Object.entries(states)) {
    if (v.updatedAt < cutoff) delete states[Number(k)];
  }
  states[tabId] = state;
  await chrome.storage.local.set({ [STORAGE_KEYS.TAB_FILL_STATES]: states });
}

export async function clearTabFillState(tabId: number): Promise<void> {
  const states = await getTabFillStates();
  delete states[tabId];
  await chrome.storage.local.set({ [STORAGE_KEYS.TAB_FILL_STATES]: states });
}

export async function getCachedApplications(): Promise<ApplicationRecord[]> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.CACHED_APPS);
  return (res[STORAGE_KEYS.CACHED_APPS] as ApplicationRecord[]) || [];
}

export async function setCachedApplications(apps: ApplicationRecord[]): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.CACHED_APPS]: apps });
}

export async function getCachedOpportunities(): Promise<Opportunity[]> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.CACHED_OPPS);
  return (res[STORAGE_KEYS.CACHED_OPPS] as Opportunity[]) || [];
}

export async function setCachedOpportunities(opps: Opportunity[]): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.CACHED_OPPS]: opps });
}

export async function getApplyQueueState(): Promise<ApplyQueueState | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.APPLY_QUEUE_STATE);
  return (res[STORAGE_KEYS.APPLY_QUEUE_STATE] as ApplyQueueState) || null;
}

export async function setApplyQueueState(state: ApplyQueueState | null): Promise<void> {
  if (state === null) {
    await chrome.storage.local.remove(STORAGE_KEYS.APPLY_QUEUE_STATE);
  } else {
    await chrome.storage.local.set({ [STORAGE_KEYS.APPLY_QUEUE_STATE]: state });
  }
}

export async function getCapturedContext(): Promise<CapturedOpportunityContext | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.CAPTURED_CONTEXT);
  return (res[STORAGE_KEYS.CAPTURED_CONTEXT] as CapturedOpportunityContext) || null;
}

export async function setCapturedContext(ctx: CapturedOpportunityContext | null): Promise<void> {
  if (ctx === null) {
    await chrome.storage.local.remove(STORAGE_KEYS.CAPTURED_CONTEXT);
  } else {
    await chrome.storage.local.set({ [STORAGE_KEYS.CAPTURED_CONTEXT]: ctx });
  }
}
