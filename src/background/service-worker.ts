import { upsertApplicationFromFill } from '../lib/application-service';
import {
  generateCoverLetterWithGemini,
  mapFormFieldsWithGemini,
  regenerateFieldWithGemini,
} from '../lib/gemini-client';
import { addLearnedFacts, getAllKnowledgeBases } from '../lib/kb-service';
import { matchFieldsLocally } from '../lib/local-matcher';
import {
  clearTabFillState,
  getApplyQueueState,
  getCapturedContext,
  getGeminiApiKey,
  getSettings,
  getTabFillState,
  setCapturedContext,
  setTabFillState,
} from '../lib/storage-cache';
import type {
  FillFrameResultPayload,
  FillInstruction,
  ScanAndFillResponse,
  ScanResultPayload,
  SwRequestMessage,
} from '../types/messages';
import type {
  FilledAnswer,
  FormFieldDescriptor,
  PageContext,
  TabFillState,
  UndoSnapshotItem,
} from '../types/models';

// Configure side panel to open when clicking the toolbar action icon (Chrome only)
chrome.sidePanel
  ?.setPanelBehavior?.({ openPanelOnActionClick: true })
  ?.catch((err) => console.warn('ApplyPilot sidePanel.setPanelBehavior warning:', err));

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/onboarding/index.html') });
  }
});

/**
 * Injects content script bundle into all accessible frames of a tab on-demand.
 * Restricted cross-origin frames (e.g. CAPTCHAs/ads) are skipped safely.
 */
async function ensureContentScriptsInjected(tabId: number): Promise<number[]> {
  const frames = await chrome.webNavigation
    ?.getAllFrames?.({ tabId })
    .catch(() => null);

  // Fallback if webNavigation permission isn't declared: use executeScript with allFrames: true
  // CRXJS resolves content script paths from src/content/content-entry.ts when referenced via manifest
  // Since we do NOT declare static content_scripts in manifest, we compile/bundle content-entry via Vite or use scripting.
  const results = await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      files: ['content-entry.js'],
    })
    .catch(async (err) => {
      console.warn('allFrames injection fallback to main frame:', err);
      return chrome.scripting.executeScript({
        target: { tabId },
        files: ['content-entry.js'],
      });
    });

  if (!frames && Array.isArray(results)) {
    return results.map((r) => r.frameId ?? 0);
  }
  return Array.isArray(results) ? results.map((r) => r.frameId ?? 0) : [0];
}

async function scanTabAllFrames(tabId: number): Promise<{
  pageContext: PageContext;
  fields: FormFieldDescriptor[];
}> {
  const frameIds = await ensureContentScriptsInjected(tabId);
  let mainContext: PageContext = {
    url: '',
    title: '',
    headings: [],
    description: '',
  };
  const allFields: FormFieldDescriptor[] = [];

  for (const frameId of frameIds) {
    try {
      const res = (await chrome.tabs.sendMessage(
        tabId,
        { type: 'SCAN_FRAME_FORMS' },
        { frameId }
      )) as { success: boolean; data?: ScanResultPayload };

      if (res?.success && res.data) {
        if (frameId === 0 || !mainContext.url) {
          mainContext = res.data.pageContext;
        }
        for (const f of res.data.fields) {
          allFields.push({ ...f, frameId });
        }
      }
    } catch {
      // Ignore restricted frames
    }
  }

  return { pageContext: mainContext, fields: allFields };
}

async function sendFillToFrames(
  tabId: number,
  instructionsByFrame: Map<number, FillInstruction[]>,
  fieldsByFrameAndIndex: Map<string, FormFieldDescriptor>
): Promise<{
  filledCount: number;
  skippedCount: number;
  undoSnapshot: UndoSnapshotItem[];
  filledAnswers: FilledAnswer[];
}> {
  let filledCount = 0;
  let skippedCount = 0;
  const undoSnapshot: UndoSnapshotItem[] = [];
  const filledAnswers: FilledAnswer[] = [];

  for (const [frameId, instructions] of instructionsByFrame.entries()) {
    if (instructions.length === 0) continue;
    const fieldLabels: Record<number, { label: string; name: string }> = {};
    for (const instr of instructions) {
      const f = fieldsByFrameAndIndex.get(`${frameId}:${instr.index}`);
      if (f) {
        fieldLabels[instr.index] = { label: f.label, name: f.name };
      }
    }

    try {
      const res = (await chrome.tabs.sendMessage(
        tabId,
        {
          type: 'FILL_FRAME_FIELDS',
          instructions,
          frameId,
          fieldLabels,
        },
        { frameId }
      )) as { success: boolean; data?: FillFrameResultPayload };

      if (res?.success && res.data) {
        filledCount += res.data.filledCount;
        skippedCount += res.data.skippedCount;
        undoSnapshot.push(...res.data.undoSnapshot);
        filledAnswers.push(...res.data.filledAnswers);
      }
    } catch (err) {
      console.warn(`Fill failed on frame ${frameId}:`, err);
      skippedCount += instructions.length;
    }
  }

  return { filledCount, skippedCount, undoSnapshot, filledAnswers };
}

chrome.runtime.onMessage.addListener((rawMsg, _sender, sendResponse) => {
  const msg = rawMsg as SwRequestMessage;

  if (msg.action === 'CAPTURE_OPPORTUNITY_CONTEXT') {
    (async () => {
      try {
        const frameIds = await ensureContentScriptsInjected(msg.tabId);
        let bestContext: PageContext | null = null;

        for (const frameId of frameIds) {
          try {
            const res = (await chrome.tabs.sendMessage(
              msg.tabId,
              { type: 'CAPTURE_RICH_CONTEXT' },
              { frameId }
            )) as { success: boolean; data?: PageContext };

            if (res?.success && res.data) {
              if (
                !bestContext ||
                res.data.description.length > bestContext.description.length
              ) {
                bestContext = res.data;
              }
            }
          } catch {
            // Skip restricted frames
          }
        }

        if (!bestContext) {
          throw new Error('Could not read page description.');
        }

        const captured = {
          ...bestContext,
          capturedAt: Date.now(),
        };
        await setCapturedContext(captured);
        sendResponse({ success: true, data: captured });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to scan page context.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'GET_TAB_STATE') {
    (async () => {
      const state = await getTabFillState(msg.tabId);
      sendResponse({ success: true, data: state });
    })();
    return true;
  }

  if (msg.action === 'SCAN_ONLY') {
    (async () => {
      try {
        const scanned = await scanTabAllFrames(msg.tabId);
        sendResponse({ success: true, data: scanned });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Scan failed.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'SCAN_AND_FILL') {
    (async () => {
      try {
        const [kbs, settings, apiKey, queueState, opportunityContext] = await Promise.all([
          getAllKnowledgeBases(),
          getSettings(),
          getGeminiApiKey(),
          getApplyQueueState(),
          getCapturedContext(),
        ]);

        const kb = kbs.find((k) => k.id === msg.kbId) || kbs[0];
        if (!kb) throw new Error('No Knowledge Base found.');

        const { pageContext, fields } = await scanTabAllFrames(msg.tabId);
        if (fields.length === 0) {
          throw new Error('No editable form fields were detected on this page.');
        }

        const fieldsMap = new Map<string, FormFieldDescriptor>();
        for (const f of fields) {
          fieldsMap.set(`${f.frameId ?? 0}:${f.index}`, f);
        }

        // Step 1: Deterministic local matcher (~10ms)
        const { localMappings, unmatchedFields } = matchFieldsLocally(
          fields,
          kb,
          msg.overwrite
        );

        const localByFrame = new Map<number, FillInstruction[]>();
        for (const m of localMappings) {
          const list = localByFrame.get(m.frameId) || [];
          list.push(m);
          localByFrame.set(m.frameId, list);
        }

        const localResult = await sendFillToFrames(msg.tabId, localByFrame, fieldsMap);

        // Step 2: Gemini AI for remaining fields
        let aiFilledCount = 0;
        let aiSkippedCount = 0;
        const allUndo: UndoSnapshotItem[] = [...localResult.undoSnapshot];
        const allAnswers: FilledAnswer[] = [...localResult.filledAnswers];
        let missingInfo: TabFillState['missingInfo'] = [];

        if (unmatchedFields.length > 0) {
          if (!apiKey) {
            missingInfo = unmatchedFields.slice(0, 5).map((f) => ({
              fieldIndex: f.index,
              frameId: f.frameId ?? 0,
              fieldLabel: f.label || f.name || `Field #${f.index}`,
              question: `Add a Gemini API key in Settings to auto-fill "${f.label || f.name}"`,
              suggestedFactKey: f.label || f.name || `fact_${f.index}`,
            }));
          } else {
            const aiRes = await mapFormFieldsWithGemini({
              apiKey,
              model: settings.model,
              kb,
              pageContext,
              opportunityContext,
              fields: unmatchedFields,
            });
            missingInfo = aiRes.missingInfo;

            const aiByFrame = new Map<number, FillInstruction[]>();
            for (const m of aiRes.mappings) {
              if (!m.value) continue;
              const targetField = unmatchedFields.find((f) => f.index === m.index);
              const fId = targetField?.frameId ?? 0;
              const list = aiByFrame.get(fId) || [];
              list.push({
                index: m.index,
                value: m.value,
                confidence: m.confidence,
                source: 'gemini',
              });
              aiByFrame.set(fId, list);
            }

            const aiFillResult = await sendFillToFrames(msg.tabId, aiByFrame, fieldsMap);
            aiFilledCount = aiFillResult.filledCount;
            aiSkippedCount = aiFillResult.skippedCount;
            allUndo.push(...aiFillResult.undoSnapshot);
            allAnswers.push(...aiFillResult.filledAnswers);
          }
        }

        // Step 3: Auto-log to Application CRM
        let applicationId: string | undefined;
        if (settings.autoLogApplications && allAnswers.length > 0) {
          const activeOppId =
            queueState && queueState.opportunityIds[queueState.currentIndex]
              ? queueState.opportunityIds[queueState.currentIndex]
              : undefined;

          const appRecord = await upsertApplicationFromFill({
            kbId: kb.id,
            kbName: kb.name,
            url: pageContext.url,
            pageTitle: pageContext.title,
            filledAnswers: allAnswers,
            opportunityId: activeOppId,
          });
          applicationId = appRecord.id;
        }

        const tabState: TabFillState = {
          tabId: msg.tabId,
          url: pageContext.url,
          kbId: kb.id,
          applicationId,
          fields,
          filledAnswers: allAnswers,
          missingInfo,
          undoSnapshot: allUndo,
          updatedAt: Date.now(),
        };

        await setTabFillState(msg.tabId, tabState);

        const payload: ScanAndFillResponse = {
          tabState,
          filledCount: localResult.filledCount + aiFilledCount,
          skippedCount: localResult.skippedCount + aiSkippedCount,
          applicationId,
        };
        sendResponse({ success: true, data: payload });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Auto-fill failed.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'UNDO_FILL') {
    (async () => {
      try {
        const state = await getTabFillState(msg.tabId);
        if (!state || state.undoSnapshot.length === 0) {
          sendResponse({ success: true, data: { revertedCount: 0 } });
          return;
        }

        const byFrame = new Map<number, UndoSnapshotItem[]>();
        for (const item of state.undoSnapshot) {
          const list = byFrame.get(item.frameId) || [];
          list.push(item);
          byFrame.set(item.frameId, list);
        }

        let totalReverted = 0;
        for (const [frameId, snapshot] of byFrame.entries()) {
          try {
            const res = (await chrome.tabs.sendMessage(
              msg.tabId,
              { type: 'UNDO_FRAME_FILL', snapshot },
              { frameId }
            )) as { success: boolean; data?: { revertedCount: number } };
            if (res?.success && res.data) {
              totalReverted += res.data.revertedCount;
            }
          } catch {
            // Frame may have navigated
          }
        }

        await clearTabFillState(msg.tabId);
        sendResponse({ success: true, data: { revertedCount: totalReverted } });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Undo failed.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'APPLY_MISSING_INFO') {
    (async () => {
      try {
        const state = await getTabFillState(msg.tabId);
        const byFrame = new Map<number, FillInstruction[]>();
        const fieldsMap = new Map<string, FormFieldDescriptor>();
        const factsToSave: Record<string, string> = {};

        for (const ans of msg.answers) {
          if (!ans.value.trim()) continue;
          const list = byFrame.get(ans.frameId) || [];
          list.push({
            index: ans.fieldIndex,
            value: ans.value.trim(),
            confidence: 'high',
            source: 'user',
          });
          byFrame.set(ans.frameId, list);
          fieldsMap.set(`${ans.frameId}:${ans.fieldIndex}`, {
            index: ans.fieldIndex,
            frameId: ans.frameId,
            tag: 'input',
            type: 'text',
            name: '',
            id: '',
            label: ans.fieldLabel,
            placeholder: '',
            nearbyContext: '',
            required: false,
            currentValue: '',
          });
          factsToSave[ans.suggestedFactKey] = ans.value.trim();
        }

        const fillResult = await sendFillToFrames(msg.tabId, byFrame, fieldsMap);

        if (msg.saveToKb && Object.keys(factsToSave).length > 0) {
          await addLearnedFacts(msg.kbId, factsToSave);
        }

        if (state) {
          const answeredIndices = new Set(msg.answers.map((a) => `${a.frameId}:${a.fieldIndex}`));
          state.missingInfo = state.missingInfo.filter(
            (m) => !answeredIndices.has(`${m.frameId ?? 0}:${m.fieldIndex}`)
          );
          state.filledAnswers.push(...fillResult.filledAnswers);
          state.undoSnapshot.push(...fillResult.undoSnapshot);
          state.updatedAt = Date.now();
          await setTabFillState(msg.tabId, state);
        }

        sendResponse({ success: true, data: { tabState: state, filledCount: fillResult.filledCount } });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to apply missing info.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'REGENERATE_FIELD') {
    (async () => {
      try {
        const [kbs, settings, apiKey, state, opportunityContext] = await Promise.all([
          getAllKnowledgeBases(),
          getSettings(),
          getGeminiApiKey(),
          getTabFillState(msg.tabId),
          getCapturedContext(),
        ]);

        const kb = kbs.find((k) => k.id === msg.kbId) || kbs[0];
        const field = state?.fields.find(
          (f) => f.index === msg.fieldIndex && (f.frameId ?? 0) === msg.frameId
        );

        if (!kb || !field || !state) {
          throw new Error('Field context not found. Please re-scan the form.');
        }

        const newValue = await regenerateFieldWithGemini({
          apiKey,
          model: settings.model,
          kb,
          pageContext: {
            url: state.url,
            title: state.url,
            headings: [],
            description: '',
          },
          opportunityContext,
          field,
          currentAnswer: msg.currentAnswer,
          instruction: msg.instruction,
        });

        const byFrame = new Map<number, FillInstruction[]>([
          [
            msg.frameId,
            [
              {
                index: msg.fieldIndex,
                value: newValue,
                confidence: 'high',
                source: 'gemini',
              },
            ],
          ],
        ]);
        const fieldsMap = new Map<string, FormFieldDescriptor>([
          [`${msg.frameId}:${msg.fieldIndex}`, field],
        ]);

        await sendFillToFrames(msg.tabId, byFrame, fieldsMap);

        const ansIdx = state.filledAnswers.findIndex(
          (a) => a.fieldIndex === msg.fieldIndex && (a.frameId ?? 0) === msg.frameId
        );
        if (ansIdx >= 0) {
          state.filledAnswers[ansIdx] = {
            ...state.filledAnswers[ansIdx],
            value: newValue,
            confidence: 'high',
          };
          state.updatedAt = Date.now();
          await setTabFillState(msg.tabId, state);
        }

        sendResponse({ success: true, data: { value: newValue, tabState: state } });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Regeneration failed.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'HIGHLIGHT_FIELD') {
    (async () => {
      try {
        await chrome.tabs.sendMessage(
          msg.tabId,
          { type: 'HIGHLIGHT_FRAME_FIELD', fieldIndex: msg.fieldIndex },
          { frameId: msg.frameId }
        );
        sendResponse({ success: true, data: null });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Could not highlight field.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'GENERATE_COVER_LETTER') {
    (async () => {
      try {
        const [kbs, settings, apiKey, opportunityContext] = await Promise.all([
          getAllKnowledgeBases(),
          getSettings(),
          getGeminiApiKey(),
          getCapturedContext(),
        ]);

        const kb = kbs.find((k) => k.id === msg.kbId) || kbs[0];
        if (!kb) throw new Error('No Knowledge Base found.');

        let pageContext: PageContext | null = null;
        try {
          await ensureContentScriptsInjected(msg.tabId);
          const scanRes = (await chrome.tabs.sendMessage(
            msg.tabId,
            { type: 'CAPTURE_RICH_CONTEXT' },
            { frameId: 0 }
          )) as { success: boolean; data?: PageContext };
          if (scanRes?.success && scanRes.data) {
            pageContext = scanRes.data;
          }
        } catch {
          // Safe fallback if page isn't scannable
        }

        const coverLetter = await generateCoverLetterWithGemini({
          apiKey,
          model: settings.model,
          kb,
          pageContext,
          opportunityContext,
          customNotes: msg.customNotes,
        });

        sendResponse({
          success: true,
          data: {
            coverLetter,
            suggestedTitle:
              opportunityContext?.title || pageContext?.title || kb.name,
          },
        });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Cover letter generation failed.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'ATTACH_DOC_TO_PAGE') {
    (async () => {
      try {
        const frameIds = await ensureContentScriptsInjected(msg.tabId);
        for (const frameId of frameIds) {
          try {
            const res = (await chrome.tabs.sendMessage(
              msg.tabId,
              {
                type: 'ATTACH_DOC_TO_FILE_INPUT',
                filename: msg.filename,
                docHtml: msg.docHtml,
              },
              { frameId }
            )) as { success: boolean; data?: { attached: boolean; targetLabel?: string } };
            if (res?.success && res.data?.attached) {
              sendResponse({ success: true, data: res.data });
              return;
            }
          } catch {
            // Try next frame
          }
        }
        sendResponse({
          success: false,
          error: 'No file upload input found on this page. Use "Save .doc" or drag-and-drop instead.',
        });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to attach file.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'ATTACH_VAULT_FILE_TO_PAGE') {
    (async () => {
      try {
        const frameIds = await ensureContentScriptsInjected(msg.tabId);
        for (const frameId of frameIds) {
          try {
            const res = (await chrome.tabs.sendMessage(
              msg.tabId,
              {
                type: 'ATTACH_VAULT_FILE',
                filename: msg.filename,
                mimeType: msg.mimeType,
                base64Data: msg.base64Data,
                category: msg.category,
              },
              { frameId }
            )) as { success: boolean; data?: { attached: boolean; targetLabel?: string } };
            if (res?.success && res.data?.attached) {
              sendResponse({ success: true, data: res.data });
              return;
            }
          } catch {
            // Try next frame
          }
        }
        sendResponse({
          success: false,
          error: 'No file upload input found on this page. Drag & drop the file chip onto the upload box instead.',
        });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to attach file.',
        });
      }
    })();
    return true;
  }

  if (msg.action === 'RESET_TAB_STATE') {
    (async () => {
      await Promise.all([clearTabFillState(msg.tabId), setCapturedContext(null)]);
      sendResponse({ success: true, data: null });
    })();
    return true;
  }

  return false;
});
