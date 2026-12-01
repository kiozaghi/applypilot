import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FolderOpen,
  GripVertical,
  Paperclip,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  arrayBufferToBase64,
  deleteVaultDocument,
  formatBytes,
  listVaultDocuments,
  saveVaultDocument,
  type VaultDocCategory,
  type VaultDocument,
} from '../../lib/doc-vault';
import type { SwResponseMessage } from '../../types/messages';

interface DocumentVaultProps {
  activeKbId: string;
  kbName?: string;
  defaultOpen?: boolean;
  hideAttach?: boolean;
  onStatus: (msg: string) => void;
  onError: (msg: string) => void;
}

const CATEGORY_LABELS: Record<VaultDocCategory, string> = {
  cv: 'CV / Resume',
  pitch: 'Pitch Deck',
  cover_letter: 'Cover Letter',
  transcript: 'Transcript',
  other: 'Other Doc',
};

export const DocumentVault: React.FC<DocumentVaultProps> = ({
  activeKbId,
  kbName,
  defaultOpen = false,
  hideAttach = false,
  onStatus,
  onError,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [category, setCategory] = useState<VaultDocCategory>('cv');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [attachingId, setAttachingId] = useState<string | null>(null);

  const loadDocs = async () => {
    try {
      const all = await listVaultDocuments(activeKbId);
      setDocs(all);
    } catch (err) {
      console.warn('Vault load warning:', err);
    }
  };

  useEffect(() => {
    loadDocs();
  }, [activeKbId]);

  const handleFilesAdded = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      for (const file of Array.from(fileList)) {
        await saveVaultDocument(file, category, activeKbId);
      }
      await loadDocs();
      onStatus(`Saved ${fileList.length} document(s) to Vault!`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save document.');
    }
  };

  const handleDelete = async (id: string) => {
    await deleteVaultDocument(id);
    await loadDocs();
  };

  const handleAttachToPage = async (docItem: VaultDocument) => {
    setAttachingId(docItem.id);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('No active browser tab found.');

      const base64Data = arrayBufferToBase64(docItem.buffer);
      const res = (await chrome.runtime.sendMessage({
        action: 'ATTACH_VAULT_FILE_TO_PAGE',
        tabId: tab.id,
        filename: docItem.name,
        mimeType: docItem.mimeType,
        base64Data,
        category: docItem.category,
      })) as SwResponseMessage<{ attached: boolean; targetLabel?: string }>;

      if (!res?.success) {
        throw new Error(res?.error || 'Could not attach file to page.');
      }
      onStatus(`Attached "${docItem.name}" to "${res.data.targetLabel || 'Upload'}"!`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Attach failed.');
    } finally {
      setAttachingId(null);
    }
  };

  const handleDragStartOut = (
    e: React.DragEvent<HTMLDivElement>,
    docItem: VaultDocument
  ) => {
    const blob = new Blob([docItem.buffer], { type: docItem.mimeType });
    const file = new File([blob], docItem.name, { type: docItem.mimeType });
    const blobUrl = URL.createObjectURL(blob);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.items.add(file);
    e.dataTransfer.setData('DownloadURL', `${docItem.mimeType}:${docItem.name}:${blobUrl}`);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((s) => !s)}
        className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-slate-800/50"
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">
            {kbName ? `${kbName} Docs` : 'Profile Document Vault'} ({docs.length})
          </span>
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="p-2.5 pt-1.5 border-t border-slate-800 space-y-2">
          {/* Category + Drop Upload Zone */}
          <div className="flex items-center gap-1.5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as VaultDocCategory)}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <label className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-[11px] font-semibold text-white cursor-pointer">
              <UploadCloud className="w-3.5 h-3.5" />
              Upload Files
              <input
                type="file"
                multiple
                onChange={(e) => {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              handleFilesAdded(e.dataTransfer.files);
            }}
            className={`border border-dashed rounded p-2 text-center text-[11px] transition-colors ${
              isDraggingOver
                ? 'border-indigo-400 bg-indigo-950/40 text-indigo-200'
                : 'border-slate-700 bg-slate-950/60 text-slate-400'
            }`}
          >
            Drop your CV (.pdf/.docx), Pitch Deck, or Docs here
          </div>

          {/* Stored Documents List */}
          {docs.length > 0 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {docs.map((docItem) => (
                <div
                  key={docItem.id}
                  draggable
                  onDragStart={(e) => handleDragStartOut(e, docItem)}
                  title="Drag onto any webpage upload box, or click Attach"
                  className="bg-slate-950 border border-slate-800 rounded p-2 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing hover:border-indigo-700/60"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-100 truncate">
                        {docItem.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {CATEGORY_LABELS[docItem.category]} • {formatBytes(docItem.size)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!hideAttach && (
                      <button
                        type="button"
                        disabled={attachingId === docItem.id}
                        onClick={() => handleAttachToPage(docItem)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white disabled:opacity-50"
                      >
                        <Paperclip className="w-3 h-3" />
                        {attachingId === docItem.id ? '...' : 'Attach'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(docItem.id)}
                      className="p-1 rounded text-slate-500 hover:text-rose-400"
                      title="Remove from Vault"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
