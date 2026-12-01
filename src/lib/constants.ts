import type { AppSettings, GeminiModelId, KnowledgeBase } from '../types/models';

export const DEFAULT_GEMINI_MODEL: GeminiModelId = 'gemini-3.8-flash';

export const GEMINI_MODELS: Array<{ id: GeminiModelId; label: string; description: string }> = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Fast, balanced & default for form mapping and essays',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Next-gen reasoning for complex grants & pitches',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Ultra-low latency for quick field extraction',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  model: DEFAULT_GEMINI_MODEL,
  overwritePrefilled: false,
  autoLogApplications: true,
};

export const SENSITIVE_INPUT_TYPES = new Set([
  'password',
  'hidden',
  'file',
  'submit',
  'button',
  'reset',
  'image',
]);

export const SENSITIVE_FIELD_REGEX =
  /card.?num|cc.?num|cvv|cvc|csc|expir|ssn|social.?sec|passwd|password|captcha|turnstile|g-recaptcha|h-captcha/i;

export const STORAGE_KEYS = {
  GEMINI_API_KEY: 'applypilot_gemini_api_key',
  ACTIVE_KB_ID: 'applypilot_active_kb_id',
  CACHED_KBS: 'applypilot_cached_kbs',
  CACHED_APPS: 'applypilot_cached_apps',
  CACHED_OPPS: 'applypilot_cached_opps',
  TAB_FILL_STATES: 'applypilot_tab_fill_states',
  CAPTURED_CONTEXT: 'applypilot_captured_context',
  APPLY_QUEUE_STATE: 'applypilot_queue_state',
  SETTINGS: 'applypilot_settings',
  LOCAL_USER_ID: 'applypilot_local_user_id',
} as const;

export function createStarterKnowledgeBases(ownerId: string, ownerEmail = ''): KnowledgeBase[] {
  const now = Date.now();
  return [
    {
      id: `kb_personal_${now}`,
      name: 'Personal — Jobs & Scholarships',
      type: 'personal',
      ownerId,
      memberIds: [ownerId],
      memberEmails: ownerEmail ? [ownerEmail] : [],
      structuredFields: {
        firstName: '',
        lastName: '',
        fullName: '',
        email: ownerEmail,
        phone: '',
        location: '',
        city: '',
        country: '',
        address: '',
        website: '',
        linkedin: '',
        github: '',
        roleTitle: '',
        customFields: {},
      },
      snippets: [
        {
          id: `snip_cv_${now}`,
          title: 'Primary CV / Resume',
          category: 'cv',
          content: '',
          updatedAt: now,
        },
      ],
      learnedFacts: {},
      targetContext: 'Software engineering roles, fellowships, and graduate scholarships',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `kb_org_${now + 1}`,
      name: 'Startup — Grants & Competitions',
      type: 'organization',
      ownerId,
      memberIds: [ownerId],
      memberEmails: ownerEmail ? [ownerEmail] : [],
      structuredFields: {
        organizationName: '',
        fullName: '',
        email: ownerEmail,
        phone: '',
        location: '',
        website: '',
        foundedYear: '',
        customFields: {},
      },
      snippets: [
        {
          id: `snip_pitch_${now + 1}`,
          title: 'Pitch Deck & Company Overview',
          category: 'pitch',
          content: '',
          updatedAt: now,
        },
      ],
      learnedFacts: {},
      targetContext: 'Early-stage startup grants, accelerators, and pitch competitions',
      createdAt: now,
      updatedAt: now,
    },
  ];
}
