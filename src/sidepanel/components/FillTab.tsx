import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Download,
  FileSearch,
  FileText,
  GripVertical,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  updateApplicationStatus,
  upsertApplicationFromFill,
} from '../../lib/application-service';
import {
  buildWordDocHtml,
  createWordDocBlob,
  downloadWordDoc,
  sanitizeDocFilename,
} from '../../lib/doc-export';
import {
  getCapturedContext,
  setActiveKbId,
  setCapturedContext,
} from '../../lib/storage-cache';
import { DocumentVault } from './DocumentVault';
import { MissingInfoDrawer } from './MissingInfoDrawer';
import type {
  ScanAndFillResponse,
  SwResponseMessage,
} from '../../types/messages';
import type {
  ApplicationStatus,
  CapturedOpportunityContext,
  KnowledgeBase,
  TabFillState,
} from '../../types/models';

interface FillTabProps {
  kbs: KnowledgeBase[];
  activeKbId: string;
  onSelectKb: (kbId: string) => void;
  tabState: TabFillState | null;
  onTabStateChange: (state: TabFillState | null) => void;
  overwriteDefault: boolean;
  ownerUid?: string;
}

export const FillTab: React.FC<FillTabProps> = ({
  kbs,
  activeKbId,
  onSelectKb,
  tabState,
  onTabStateChange,
  overwriteDefault,
  ownerUid,
}) => {
  const [overwrite, setOverwrite] = useState(overwriteDefault);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedFieldKey, setExpandedFieldKey] = useState<string | null>(null);
  const [customTweak, setCustomTweak] = useState('');
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [appStatus, setAppStatus] = useState<ApplicationStatus>('draft');
  const [capturedCtx, setCapturedCtx] = useState<CapturedOpportunityContext | null>(null);
  const [scanningCtx, setScanningCtx] = useState(false);
  const [showCoverLetter, setShowCoverLetter] = useState(false);
  const [coverLetterNotes, setCoverLetterNotes] = useState('');
  const [coverLetterText, setCoverLetterText] = useState('');
  const [coverLetterTitle, setCoverLetterTitle] = useState('Cover_Letter');
  const [generatingCL, setGeneratingCL] = useState(false);
  const [attachingCL, setAttachingCL] = useState(false);

  const handleGenerateCoverLetter = async () => {
    setGeneratingCL(true);
    setErrorMsg(null);
    try {
      const tabId = await getActiveTabId();
      const res = (await chrome.runtime.sendMessage({
        action: 'GENERATE_COVER_LETTER',
        tabId,
        kbId: activeKbId,
        customNotes: coverLetterNotes,
      })) as SwResponseMessage<{ coverLetter: string; suggestedTitle: string }>;

      if (!res?.success) {
        throw new Error(res?.error || 'Failed to generate cover letter.');
      }
      setCoverLetterText(res.data.coverLetter);
      setCoverLetterTitle(res.data.suggestedTitle || 'Application');
      setStatusMsg('Cover letter generated! Edit, save as .doc, or attach to form.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cover letter generation failed.');
    } finally {
      setGeneratingCL(false);
    }
  };

  const handleDownloadCoverLetterDoc = () => {
    if (!coverLetterText.trim()) return;
    const filename = sanitizeDocFilename(coverLetterTitle);
    downloadWordDoc(filename, coverLetterTitle, coverLetterText);
    setStatusMsg(`Saved ${filename}`);
  };

  const handleAttachCoverLetter = async () => {
    if (!coverLetterText.trim()) return;
    setAttachingCL(true);
    setErrorMsg(null);
    try {
      const tabId = await getActiveTabId();
      const filename = sanitizeDocFilename(coverLetterTitle);
      const docHtml = buildWordDocHtml(coverLetterTitle, coverLetterText);
      const res = (await chrome.runtime.sendMessage({
        action: 'ATTACH_DOC_TO_PAGE',
        tabId,
        filename,
        docHtml,
      })) as SwResponseMessage<{ attached: boolean; targetLabel?: string }>;

      if (!res?.success) {
        throw new Error(res?.error || 'Could not attach cover letter to page.');
      }
      setStatusMsg(`Attached ${filename} to "${res.data.targetLabel || 'File Upload'}"!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Attachment failed.');
    } finally {
      setAttachingCL(false);
    }
  };

  const handleDragStartDoc = (e: React.DragEvent<HTMLDivElement>) => {
    if (!coverLetterText.trim()) return;
    const filename = sanitizeDocFilename(coverLetterTitle);
    const blob = createWordDocBlob(coverLetterTitle, coverLetterText);
    const file = new File([blob], filename, { type: 'application/msword' });
    const blobUrl = URL.createObjectURL(blob);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.items.add(file);
    e.dataTransfer.setData('DownloadURL', `application/msword:${filename}:${blobUrl}`);
  };

  useEffect(() => {
    getCapturedContext().then(setCapturedCtx);
  }, []);

  const handleCaptureContext = async () => {
    setScanningCtx(true);
    setErrorMsg(null);
    try {
      const tabId = await getActiveTabId();
      const res = (await chrome.runtime.sendMessage({
        action: 'CAPTURE_OPPORTUNITY_CONTEXT',
        tabId,
      })) as SwResponseMessage<CapturedOpportunityContext>;

      if (!res?.success) {
        throw new Error(res?.error || 'Failed to scan page description.');
      }
      setCapturedCtx(res.data);
      setStatusMsg(`Captured context: "${res.data.title.slice(0, 45)}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to scan page.');
    } finally {
      setScanningCtx(false);
    }
  };

  const handleClearContext = async () => {
    await setCapturedContext(null);
    setCapturedCtx(null);
  };

  const getActiveTabId = async (): Promise<number> => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active browser tab found.');
    if (tab.url?.startsWith('chrome://') || tab.url?.startsWith('chrome-extension://')) {
      throw new Error('Cannot fill internal browser pages.');
    }
    return tab.id;
  };

  const handleFillForm = async () => {
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg('Scanning frames & mapping fields with Gemini...');
    try {
      const tabId = await getActiveTabId();
      const res = (await chrome.runtime.sendMessage({
        action: 'SCAN_AND_FILL',
        tabId,
        kbId: activeKbId,
        overwrite,
      })) as SwResponseMessage<ScanAndFillResponse>;

      if (!res?.success) {
        throw new Error(res?.error || 'Auto-fill failed.');
      }

      let nextState = res.data.tabState;
      // Ensure CRM record is logged & synced using Side Panel's authenticated user
      if (nextState.filledAnswers.length > 0 && activeKb) {
        const logged = await upsertApplicationFromFill({
          kbId: activeKb.id,
          kbName: activeKb.name,
          url: nextState.url,
          pageTitle: capturedCtx?.title || nextState.url,
          filledAnswers: nextState.filledAnswers,
          ownerUid,
        });
        nextState = { ...nextState, applicationId: logged.id };
      }

      onTabStateChange(nextState);
      setAppStatus('draft');
      setStatusMsg(
        `Filled ${res.data.filledCount} field(s)${
          res.data.skippedCount > 0 ? `, ${res.data.skippedCount} skipped` : ''
        }.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Auto-fill failed.');
      setStatusMsg(null);
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async () => {
    setErrorMsg(null);
    try {
      const tabId = await getActiveTabId();
      const res = (await chrome.runtime.sendMessage({
        action: 'UNDO_FILL',
        tabId,
      })) as SwResponseMessage<{ revertedCount: number }>;

      if (res?.success) {
        onTabStateChange(null);
        setStatusMsg(`Reverted ${res.data.revertedCount} field(s).`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Undo failed.');
    }
  };

  const handleApplyAndLearn = async (
    answers: Array<{
      fieldIndex: number;
      frameId: number;
      fieldLabel: string;
      suggestedFactKey: string;
      value: string;
    }>,
    saveToKb: boolean
  ) => {
    const tabId = await getActiveTabId();
    const res = (await chrome.runtime.sendMessage({
      action: 'APPLY_MISSING_INFO',
      tabId,
      kbId: activeKbId,
      answers,
      saveToKb,
    })) as SwResponseMessage<{ tabState: TabFillState | null; filledCount: number }>;

    if (res?.success) {
      onTabStateChange(res.data.tabState);
      setStatusMsg(
        `Applied ${res.data.filledCount} answer(s)${saveToKb ? ' & saved to KB' : ''}.`
      );
    } else if (!res?.success) {
      setErrorMsg(res?.error || 'Failed to apply answers.');
    }
  };

  const handleRegenerate = async (
    fieldIndex: number,
    frameId: number,
    currentAnswer: string,
    instruction: string
  ) => {
    const key = `${frameId}:${fieldIndex}`;
    setRegeneratingKey(key);
    setErrorMsg(null);
    try {
      const tabId = await getActiveTabId();
      const res = (await chrome.runtime.sendMessage({
        action: 'REGENERATE_FIELD',
        tabId,
        kbId: activeKbId,
        fieldIndex,
        frameId,
        currentAnswer,
        instruction,
      })) as SwResponseMessage<{ value: string; tabState: TabFillState }>;

      if (!res?.success) throw new Error(res?.error || 'Regeneration failed.');
      onTabStateChange(res.data.tabState);
      setCustomTweak('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Regeneration failed.');
    } finally {
      setRegeneratingKey(null);
    }
  };

  const handleHighlight = async (fieldIndex: number, frameId: number) => {
    try {
      const tabId = await getActiveTabId();
      await chrome.runtime.sendMessage({
        action: 'HIGHLIGHT_FIELD',
        tabId,
        fieldIndex,
        frameId,
      });
    } catch {
      // Ignore if tab changed
    }
  };

  const handleCopy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleQuickStatus = async (status: ApplicationStatus) => {
    setAppStatus(status);
    if (tabState?.applicationId) {
      await updateApplicationStatus(tabState.applicationId, status);
      setStatusMsg(`Application marked as ${status}.`);
    }
  };

  const handleSaveAndStartFresh = async () => {
    setErrorMsg(null);
    try {
      if (tabState?.applicationId) {
        const finalStatus = appStatus === 'draft' ? 'waiting' : appStatus;
        await updateApplicationStatus(tabState.applicationId, finalStatus);
      }

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await chrome.runtime.sendMessage({ action: 'RESET_TAB_STATE', tabId: tab.id });
      } else {
        await setCapturedContext(null);
      }

      onTabStateChange(null);
      setCapturedCtx(null);
      setCoverLetterText('');
      setCoverLetterNotes('');
      setCoverLetterTitle('Cover_Letter');
      setAppStatus('draft');
      setStatusMsg('Application saved to CRM! Ready for your next application.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset for next application.');
    }
  };

  const activeKb = kbs.find((k) => k.id === activeKbId) || kbs[0];

  return (
    <div className="p-3 space-y-3">
      {/* Knowledge Base Selector */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-slate-400">Active Knowledge Base</label>
          {activeKb && (
            <span
              className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                activeKb.type === 'organization'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
              }`}
            >
              {activeKb.type}
            </span>
          )}
        </div>
        <select
          value={activeKbId}
          onChange={async (e) => {
            onSelectKb(e.target.value);
            await setActiveKbId(e.target.value);
          }}
          className="w-full bg-slate-950 border border-slate-700 rounded-md px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
        >
          {kbs.map((kb) => (
            <option key={kb.id} value={kb.id}>
              {kb.name}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={overwrite}
            onChange={(e) => setOverwrite(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-indigo-600"
          />
          Overwrite already-filled fields
        </label>
      </div>

      {/* Step 1: Scan Job / Grant / Scholarship Description */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-300">
            Step 1 (Optional): Capture Job / Grant Info
          </span>
          {capturedCtx && (
            <button
              onClick={handleClearContext}
              title="Clear captured context"
              className="text-slate-400 hover:text-slate-200 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {capturedCtx ? (
          <div className="bg-indigo-950/40 border border-indigo-700/40 rounded px-2.5 py-1.5 space-y-0.5">
            <p className="text-xs font-medium text-indigo-200 truncate">
              ✓ {capturedCtx.title}
            </p>
            <p className="text-[10px] text-slate-400 line-clamp-2">
              {capturedCtx.description}
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">
            On the job/scholarship description page? Scan it first so AI tailors your form answers.
          </p>
        )}

        <button
          onClick={handleCaptureContext}
          disabled={scanningCtx || loading}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 border border-slate-700 disabled:opacity-50"
        >
          <FileSearch className="w-3.5 h-3.5 text-indigo-400" />
          {scanningCtx
            ? 'Scanning Description...'
            : capturedCtx
            ? 'Re-Scan Current Page'
            : 'Scan Job / Opportunity Page'}
        </button>
      </div>

      {/* Step 2: Primary Fill / Undo Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={handleFillForm}
          disabled={loading}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-semibold shadow-lg shadow-indigo-950/50 disabled:opacity-50"
        >
          {loading ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {loading ? 'Filling...' : tabState?.applicationId ? 'Fill This Step' : 'Fill Form'}
        </button>

        <button
          onClick={handleUndo}
          disabled={!tabState || tabState.undoSnapshot.length === 0 || loading}
          title="Undo Fill"
          className="px-3 py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 disabled:opacity-40"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Cover Letter Generator (.doc + Drag & Drop / Auto-Attach) */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowCoverLetter((s) => !s)}
          className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-slate-800/50"
        >
          <span className="inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-indigo-400" />
            Cover Letter Generator (.doc)
          </span>
          {showCoverLetter ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showCoverLetter && (
          <div className="p-2.5 pt-1 border-t border-slate-800 space-y-2">
            <input
              type="text"
              value={coverLetterNotes}
              onChange={(e) => setCoverLetterNotes(e.target.value)}
              placeholder="Optional focus (e.g., highlight React & team lead)..."
              className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={handleGenerateCoverLetter}
              disabled={generatingCL}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-50"
            >
              {generatingCL ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {generatingCL
                ? 'Drafting Cover Letter...'
                : coverLetterText
                ? 'Regenerate for New Job'
                : 'Generate Cover Letter'}
            </button>

            {coverLetterText && (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={6}
                  value={coverLetterText}
                  onChange={(e) => setCoverLetterText(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-xs text-slate-200 leading-relaxed"
                />

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownloadCoverLetterDoc}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 border border-slate-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Save .doc
                  </button>
                  <button
                    type="button"
                    onClick={handleAttachCoverLetter}
                    disabled={attachingCL}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    {attachingCL ? 'Attaching...' : 'Attach to Page'}
                  </button>
                </div>

                <div
                  draggable
                  onDragStart={handleDragStartDoc}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-dashed border-indigo-500/60 bg-indigo-950/30 text-[11px] text-indigo-200 cursor-grab active:cursor-grabbing select-none"
                  title="Drag this chip onto any upload dropzone on the page"
                >
                  <GripVertical className="w-3.5 h-3.5 text-indigo-400" />
                  Drag {sanitizeDocFilename(coverLetterTitle)} to Upload Box
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Document Vault (Uploaded CVs, Pitch Decks, Transcripts) */}
      <DocumentVault
        activeKbId={activeKbId}
        kbName={activeKb?.name}
        onStatus={(msg) => {
          setErrorMsg(null);
          setStatusMsg(msg);
        }}
        onError={(err) => setErrorMsg(err)}
      />

      {/* Status & Errors */}
      {statusMsg && (
        <div className="px-3 py-2 rounded-md bg-emerald-950/40 border border-emerald-800/50 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="px-3 py-2 rounded-md bg-rose-950/40 border border-rose-800/50 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Self-Healing Missing Info Drawer */}
      {tabState?.missingInfo && tabState.missingInfo.length > 0 && (
        <MissingInfoDrawer items={tabState.missingInfo} onApplyAndLearn={handleApplyAndLearn} />
      )}

      {/* Field Inspector List */}
      {tabState && tabState.filledAnswers.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">
              Filled Fields ({tabState.filledAnswers.length})
            </span>
          </div>
          <div className="divide-y divide-slate-800 max-h-80 overflow-y-auto">
            {tabState.filledAnswers.map((ans) => {
              const fId = ans.frameId ?? 0;
              const key = `${fId}:${ans.fieldIndex}`;
              const isExpanded = expandedFieldKey === key;
              const isRegen = regeneratingKey === key;

              return (
                <div key={key} className="p-2.5 space-y-1.5 hover:bg-slate-800/40">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            ans.confidence === 'high' ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span className="text-xs font-medium text-slate-200 truncate">
                          {ans.fieldLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                        {ans.value}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleCopy(key, ans.value)}
                        title="Copy answer"
                        className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-100"
                      >
                        {copiedKey === key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => handleHighlight(ans.fieldIndex, fId)}
                        title="Locate on page"
                        className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-100"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setExpandedFieldKey(isExpanded ? null : key)}
                        title="Tweak / Regenerate"
                        className="p-1 rounded hover:bg-slate-700 text-indigo-400 hover:text-indigo-300"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        {['Shorter (fit limit)', 'More formal', 'Add concrete metrics'].map(
                          (preset) => (
                            <button
                              key={preset}
                              disabled={isRegen}
                              onClick={() =>
                                handleRegenerate(ans.fieldIndex, fId, ans.value, preset)
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-600 text-[11px] text-slate-200 disabled:opacity-50"
                            >
                              {preset}
                            </button>
                          )
                        )}
                      </div>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={customTweak}
                          onChange={(e) => setCustomTweak(e.target.value)}
                          placeholder="Custom instruction..."
                          className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
                        />
                        <button
                          disabled={isRegen || !customTweak.trim()}
                          onClick={() =>
                            handleRegenerate(ans.fieldIndex, fId, ans.value, customTweak)
                          }
                          className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-[11px] text-white disabled:opacity-50"
                        >
                          {isRegen ? '...' : 'Go'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Application Status Strip & Ready for Next */}
      {(tabState?.applicationId || capturedCtx || coverLetterText) && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-2">
          {tabState?.applicationId && (
            <>
              <span className="block text-[11px] font-medium text-slate-400">
                Logged to Application CRM — Quick Status:
              </span>
              <div className="grid grid-cols-4 gap-1">
                {(['draft', 'waiting', 'success', 'failed'] as ApplicationStatus[]).map((st) => (
                  <button
                    key={st}
                    onClick={() => handleQuickStatus(st)}
                    className={`px-2 py-1 rounded text-[11px] font-medium capitalize border ${
                      appStatus === st
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {st === 'waiting' ? 'Mark Waiting' : st}
                  </button>
                ))}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={handleSaveAndStartFresh}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
          >
            <Check className="w-3.5 h-3.5" />
            Save Application & Ready for Next
          </button>
        </div>
      )}
    </div>
  );
};
