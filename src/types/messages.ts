import type {
  ApplicationStatus,
  ConfidenceLevel,
  FilledAnswer,
  FormFieldDescriptor,
  PageContext,
  TabFillState,
  UndoSnapshotItem,
} from './models';

export interface FillInstruction {
  index: number;
  value: string;
  confidence: ConfidenceLevel;
  source: 'local' | 'gemini' | 'user';
}

export interface ScanResultPayload {
  pageContext: PageContext;
  fields: FormFieldDescriptor[];
}

export interface FillFrameResultPayload {
  filledCount: number;
  skippedCount: number;
  undoSnapshot: UndoSnapshotItem[];
  filledAnswers: FilledAnswer[];
}

// Runtime messages between Side Panel <-> Service Worker
export type SwRequestMessage =
  | {
      action: 'CAPTURE_OPPORTUNITY_CONTEXT';
      tabId: number;
    }
  | {
      action: 'SCAN_AND_FILL';
      tabId: number;
      kbId: string;
      overwrite: boolean;
    }
  | {
      action: 'SCAN_ONLY';
      tabId: number;
    }
  | {
      action: 'UNDO_FILL';
      tabId: number;
    }
  | {
      action: 'APPLY_MISSING_INFO';
      tabId: number;
      kbId: string;
      answers: Array<{
        fieldIndex: number;
        frameId: number;
        fieldLabel: string;
        suggestedFactKey: string;
        value: string;
      }>;
      saveToKb: boolean;
    }
  | {
      action: 'REGENERATE_FIELD';
      tabId: number;
      kbId: string;
      fieldIndex: number;
      frameId: number;
      currentAnswer: string;
      instruction: string;
    }
  | {
      action: 'GET_TAB_STATE';
      tabId: number;
    }
  | {
      action: 'HIGHLIGHT_FIELD';
      tabId: number;
      fieldIndex: number;
      frameId: number;
    }
  | {
      action: 'GENERATE_COVER_LETTER';
      tabId: number;
      kbId: string;
      customNotes?: string;
    }
  | {
      action: 'ATTACH_DOC_TO_PAGE';
      tabId: number;
      filename: string;
      docHtml: string;
    }
  | {
      action: 'ATTACH_VAULT_FILE_TO_PAGE';
      tabId: number;
      filename: string;
      mimeType: string;
      base64Data: string;
      category: string;
    }
  | {
      action: 'RESET_TAB_STATE';
      tabId: number;
    };

export type SwResponseMessage<T = unknown> =
  | { success: true; data: T }
  | { success: false; error: string };

export interface ScanAndFillResponse {
  tabState: TabFillState;
  filledCount: number;
  skippedCount: number;
  applicationId?: string;
}

export interface UpdateAppStatusPayload {
  applicationId: string;
  status: ApplicationStatus;
}
