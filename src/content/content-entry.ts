import { scanFormFields } from './form-detector';
import {
  applyFillInstructions,
  attachDocToFileInput,
  attachFileToFileInput,
  highlightTargetField,
  undoFillSnapshot,
} from './form-filler';
import { extractPageContext, extractRichOpportunityContext } from './page-context';
import type { FillInstruction } from '../types/messages';
import type { UndoSnapshotItem } from '../types/models';

declare global {
  interface Window {
    __APPLYPILOT_CONTENT_READY__?: boolean;
  }
}

if (!window.__APPLYPILOT_CONTENT_READY__) {
  window.__APPLYPILOT_CONTENT_READY__ = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'PING') {
      sendResponse({ ok: true });
      return false;
    }

    if (message?.type === 'CAPTURE_RICH_CONTEXT') {
      try {
        const pageContext = extractRichOpportunityContext();
        sendResponse({ success: true, data: pageContext });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to capture page description.',
        });
      }
      return false;
    }

    if (message?.type === 'SCAN_FRAME_FORMS') {
      try {
        const pageContext = extractPageContext();
        const fields = scanFormFields(document);
        sendResponse({ success: true, data: { pageContext, fields } });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to scan frame forms.',
        });
      }
      return false;
    }

    if (message?.type === 'FILL_FRAME_FIELDS') {
      (async () => {
        try {
          const instructions = (message.instructions || []) as FillInstruction[];
          const frameId = Number(message.frameId ?? 0);
          const fieldLabels = (message.fieldLabels || {}) as Record<
            number,
            { label: string; name: string }
          >;
          const result = await applyFillInstructions(instructions, frameId, fieldLabels);
          sendResponse({ success: true, data: result });
        } catch (err) {
          sendResponse({
            success: false,
            error: err instanceof Error ? err.message : 'Failed to fill fields.',
          });
        }
      })();
      return true;
    }

    if (message?.type === 'UNDO_FRAME_FILL') {
      try {
        const snapshot = (message.snapshot || []) as UndoSnapshotItem[];
        const revertedCount = undoFillSnapshot(snapshot);
        sendResponse({ success: true, data: { revertedCount } });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Undo failed.',
        });
      }
      return false;
    }

    if (message?.type === 'HIGHLIGHT_FRAME_FIELD') {
      const ok = highlightTargetField(Number(message.fieldIndex));
      sendResponse({ success: ok });
      return false;
    }

    if (message?.type === 'ATTACH_DOC_TO_FILE_INPUT') {
      try {
        const res = attachDocToFileInput(
          String(message.filename || 'Cover_Letter.doc'),
          String(message.docHtml || '')
        );
        sendResponse({ success: res.attached, data: res });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to attach file.',
        });
      }
      return false;
    }

    if (message?.type === 'ATTACH_VAULT_FILE') {
      try {
        const res = attachFileToFileInput({
          filename: String(message.filename || 'document.pdf'),
          mimeType: String(message.mimeType || 'application/octet-stream'),
          base64Data: String(message.base64Data || ''),
          category: String(message.category || 'other'),
        });
        sendResponse({ success: res.attached, data: res });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to attach vault file.',
        });
      }
      return false;
    }

    return false;
  });
}
