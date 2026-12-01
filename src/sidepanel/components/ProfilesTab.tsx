import React, { useEffect, useState } from 'react';
import {
  Download,
  Plus,
  Save,
  Share2,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { deleteVaultDocumentsByKb } from '../../lib/doc-vault';
import {
  createKnowledgeBase,
  deleteKnowledgeBase,
  exportKnowledgeBasesJson,
  importKnowledgeBasesJson,
  shareKnowledgeBaseByEmail,
  updateKnowledgeBase,
} from '../../lib/kb-service';
import { setActiveKbId } from '../../lib/storage-cache';
import { DocumentVault } from './DocumentVault';
import type { KnowledgeBase, KnowledgeSnippet, ProfileType } from '../../types/models';

interface ProfilesTabProps {
  kbs: KnowledgeBase[];
  activeKbId: string;
  onSelectKb: (kbId: string) => void;
  userEmail?: string;
}

export const ProfilesTab: React.FC<ProfilesTabProps> = ({
  kbs,
  activeKbId,
  onSelectKb,
  userEmail = '',
}) => {
  const selectedKb = kbs.find((k) => k.id === activeKbId) || kbs[0];

  const [name, setName] = useState(selectedKb?.name || '');
  const [type, setType] = useState<ProfileType>(selectedKb?.type || 'personal');
  const [targetContext, setTargetContext] = useState(selectedKb?.targetContext || '');
  const [fields, setFields] = useState(selectedKb?.structuredFields || { customFields: {} });
  const [snippets, setSnippets] = useState<KnowledgeSnippet[]>(selectedKb?.snippets || []);
  const [learnedFacts, setLearnedFacts] = useState<Record<string, string>>(
    selectedKb?.learnedFacts || {}
  );
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedKb) return;
    setName(selectedKb.name);
    setType(selectedKb.type);
    setTargetContext(selectedKb.targetContext || '');
    setFields(selectedKb.structuredFields || { customFields: {} });
    setSnippets(selectedKb.snippets || []);
    setLearnedFacts(selectedKb.learnedFacts || {});
  }, [selectedKb?.id]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  if (!selectedKb) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateKnowledgeBase(selectedKb.id, {
        name: name.trim() || 'Untitled KB',
        type,
        targetContext: targetContext.trim(),
        structuredFields: fields,
        snippets,
        learnedFacts,
      });
      showNotice('Knowledge Base saved');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    const created = await createKnowledgeBase('New Profile', 'personal', userEmail);
    onSelectKb(created.id);
    showNotice('Created new Knowledge Base');
  };

  const handleDelete = async () => {
    if (kbs.length <= 1) {
      showNotice('Cannot delete the last Knowledge Base.');
      return;
    }
    if (!confirm(`Delete "${selectedKb.name}"?`)) return;
    await deleteVaultDocumentsByKb(selectedKb.id);
    await deleteKnowledgeBase(selectedKb.id);
    showNotice('Deleted Knowledge Base');
  };

  const handleAddSnippet = () => {
    const now = Date.now();
    setSnippets((prev) => [
      ...prev,
      {
        id: `snip_${now}`,
        title: 'New Document Snippet',
        category: 'other',
        content: '',
        updatedAt: now,
      },
    ]);
  };

  const handleExport = async () => {
    const json = await exportKnowledgeBasesJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `applypilot-kbs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      await importKnowledgeBasesJson(text);
      showNotice('Imported Knowledge Bases!');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareMsg(null);
    try {
      await shareKnowledgeBaseByEmail(selectedKb.id, shareEmail);
      setShareMsg(`Shared with ${shareEmail}`);
      setShareEmail('');
    } catch (err) {
      setShareMsg(err instanceof Error ? err.message : 'Share failed');
    }
  };

  return (
    <div className="p-3 space-y-3">
      {/* Selector & Top Actions */}
      <div className="flex items-center gap-1.5">
        <select
          value={selectedKb.id}
          onChange={async (e) => {
            onSelectKb(e.target.value);
            await setActiveKbId(e.target.value);
          }}
          className="flex-1 bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-100"
        >
          {kbs.map((kb) => (
            <option key={kb.id} value={kb.id}>
              {kb.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleCreate}
          title="New Knowledge Base"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowShareModal(true)}
          title="Share with Team"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-indigo-300"
        >
          <Share2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          title="Delete KB"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-rose-900/60 text-rose-400"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Share Modal */}
      {showShareModal && (
        <div className="bg-slate-900 border border-indigo-700/60 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-200 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              Share "{selectedKb.name}"
            </span>
            <button onClick={() => setShowShareModal(false)} className="text-slate-400">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <form onSubmit={handleShare} className="flex gap-1.5">
            <input
              type="email"
              value={shareEmail}
              onChange={(e) => setShareEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-xs text-white font-medium"
            >
              Invite
            </button>
          </form>
          {selectedKb.memberEmails?.length > 0 && (
            <p className="text-[11px] text-slate-400">
              Members: {selectedKb.memberEmails.join(', ')}
            </p>
          )}
          {shareMsg && <p className="text-[11px] text-amber-300">{shareMsg}</p>}
        </div>
      )}

      {/* Editor Form */}
      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Profile Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ProfileType)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="personal">Personal</option>
              <option value="organization">Organization / Startup</option>
            </select>
          </div>
        </div>

        {/* Structured Contact Fields */}
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-2">
          <span className="block text-xs font-semibold text-slate-300">Structured Info</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['fullName', 'Full Name'],
                ['email', 'Email'],
                ['phone', 'Phone'],
                ['location', 'Location / City'],
                ['website', 'Website / Portfolio'],
                ['linkedin', 'LinkedIn'],
                ['github', 'GitHub'],
                ['organizationName', 'Organization / Company'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-[10px] text-slate-400 mb-0.5">{label}</label>
                <input
                  type="text"
                  value={fields[key] || ''}
                  onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-100"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Discovery Target Context */}
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Discovery Target Context (for Phase 5 Search)
          </label>
          <input
            type="text"
            value={targetContext}
            onChange={(e) => setTargetContext(e.target.value)}
            placeholder="e.g., Remote Senior React roles or 2026 African SaaS grants"
            className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
          />
        </div>

        {/* Multi-Snippet Documents */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              Document Snippets ({snippets.length})
            </span>
            <button
              type="button"
              onClick={handleAddSnippet}
              className="text-xs text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Snippet
            </button>
          </div>
          {snippets.map((snip, idx) => (
            <div
              key={snip.id}
              className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={snip.title}
                  onChange={(e) => {
                    const next = [...snippets];
                    next[idx] = { ...snip, title: e.target.value, updatedAt: Date.now() };
                    setSnippets(next);
                  }}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs font-medium text-slate-100"
                />
                <select
                  value={snip.category}
                  onChange={(e) => {
                    const next = [...snippets];
                    next[idx] = {
                      ...snip,
                      category: e.target.value as KnowledgeSnippet['category'],
                    };
                    setSnippets(next);
                  }}
                  className="bg-slate-950 border border-slate-800 rounded px-1.5 py-1 text-[11px] text-slate-300"
                >
                  <option value="cv">CV</option>
                  <option value="pitch">Pitch</option>
                  <option value="bio">Bio</option>
                  <option value="essays">Essays</option>
                  <option value="metrics">Metrics</option>
                  <option value="other">Other</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSnippets((prev) => prev.filter((s) => s.id !== snip.id))}
                  className="text-slate-500 hover:text-rose-400 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <textarea
                rows={4}
                value={snip.content}
                onChange={(e) => {
                  const next = [...snippets];
                  next[idx] = { ...snip, content: e.target.value, updatedAt: Date.now() };
                  setSnippets(next);
                }}
                placeholder="Paste CV, pitch deck summary, metrics, or winning essays..."
                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-slate-200 font-mono"
              />
            </div>
          ))}
        </div>

        {/* Learned Facts */}
        {Object.keys(learnedFacts).length > 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
            <span className="block text-xs font-semibold text-emerald-300">
              Learned Facts ({Object.keys(learnedFacts).length})
            </span>
            {Object.entries(learnedFacts).map(([k, v]) => (
              <div key={k} className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400 truncate max-w-[110px]" title={k}>
                  {k}:
                </span>
                <input
                  type="text"
                  value={v}
                  onChange={(e) =>
                    setLearnedFacts((prev) => ({ ...prev, [k]: e.target.value }))
                  }
                  className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-xs text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...learnedFacts };
                    delete next[k];
                    setLearnedFacts(next);
                  }}
                  className="text-slate-500 hover:text-rose-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
          <button
            type="button"
            onClick={handleExport}
            title="Export JSON"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <Download className="w-4 h-4" />
          </button>
          <label
            title="Import JSON"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
        </div>

        {toast && <p className="text-xs text-emerald-400 text-center">{toast}</p>}
      </form>

      {/* Profile-Tied Document Uploads */}
      <DocumentVault
        activeKbId={selectedKb.id}
        kbName={selectedKb.name}
        defaultOpen
        hideAttach
        onStatus={showNotice}
        onError={showNotice}
      />
    </div>
  );
};
