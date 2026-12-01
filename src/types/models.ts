export type ProfileType = 'personal' | 'organization';
export type ApplicationStatus = 'draft' | 'waiting' | 'interview' | 'success' | 'failed';
export type QueueStatus = 'new' | 'queued' | 'applied' | 'skipped';
export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'none';
export type GeminiModelId = 'gemini-3.8-flash' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  defaultKbId?: string;
  preferredModel: GeminiModelId;
  createdAt: number;
  updatedAt: number;
}

export interface StructuredFields {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  location?: string;
  city?: string;
  country?: string;
  address?: string;
  website?: string;
  linkedin?: string;
  github?: string;
  twitter?: string;
  organizationName?: string;
  roleTitle?: string;
  foundedYear?: string;
  customFields: Record<string, string>;
}

export interface KnowledgeSnippet {
  id: string;
  title: string;
  category: 'cv' | 'pitch' | 'bio' | 'essays' | 'metrics' | 'other';
  content: string;
  updatedAt: number;
}

export interface KnowledgeBase {
  id: string;
  name: string;
  type: ProfileType;
  ownerId: string;
  memberIds: string[];
  memberEmails: string[];
  structuredFields: StructuredFields;
  snippets: KnowledgeSnippet[];
  learnedFacts: Record<string, string>;
  targetContext?: string;
  createdAt: number;
  updatedAt: number;
}

export interface FilledAnswer {
  fieldIndex: number;
  frameId?: number;
  fieldLabel: string;
  fieldName?: string;
  value: string;
  confidence: ConfidenceLevel;
  source: 'local' | 'gemini' | 'user';
  stepUrl?: string;
}

export interface MissingInfoPrompt {
  fieldIndex: number;
  frameId?: number;
  fieldLabel: string;
  question: string;
  suggestedFactKey: string;
}

export interface ApplicationRecord {
  id: string;
  ownerId: string;
  kbId: string;
  kbName: string;
  opportunityId?: string;
  url: string;
  normalizedOriginPath: string;
  pageTitle: string;
  organization?: string;
  status: ApplicationStatus;
  deadline?: string;
  notes: string;
  filledAnswers: FilledAnswer[];
  appliedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Opportunity {
  id: string;
  ownerId: string;
  kbId: string;
  title: string;
  organization: string;
  url: string;
  summary: string;
  deadline?: string;
  fitScore: number;
  fitReason: string;
  eligibilityTags: string[];
  queueStatus: QueueStatus;
  queueOrder?: number;
  discoveredAt: number;
  updatedAt: number;
}

export interface FormFieldDescriptor {
  index: number;
  frameId?: number;
  tag: string;
  type: string;
  name: string;
  id: string;
  label: string;
  placeholder: string;
  nearbyContext: string;
  required: boolean;
  maxlength?: number;
  currentValue: string;
  options?: string[];
  autocomplete?: string;
}

export interface PageContext {
  url: string;
  title: string;
  headings: string[];
  description: string;
}

export interface CapturedOpportunityContext extends PageContext {
  capturedAt: number;
}

export interface UndoSnapshotItem {
  index: number;
  frameId: number;
  tag: string;
  type: string;
  previousValue: string;
  previousChecked?: boolean;
}

export interface TabFillState {
  tabId: number;
  url: string;
  kbId: string;
  applicationId?: string;
  fields: FormFieldDescriptor[];
  filledAnswers: FilledAnswer[];
  missingInfo: MissingInfoPrompt[];
  undoSnapshot: UndoSnapshotItem[];
  updatedAt: number;
}

export interface ApplyQueueState {
  kbId: string;
  opportunityIds: string[];
  currentIndex: number;
  startedAt: number;
}

export interface AppSettings {
  model: GeminiModelId;
  overwritePrefilled: boolean;
  autoLogApplications: boolean;
}
