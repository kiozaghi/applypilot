import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Key, LogOut, Save } from 'lucide-react';
import { signOutUser } from '../../lib/auth';
import { GEMINI_MODELS } from '../../lib/constants';
import { testGeminiConnection } from '../../lib/gemini-client';
import {
  getGeminiApiKey,
  getSettings,
  saveSettings,
  setGeminiApiKey,
} from '../../lib/storage-cache';
import type { GeminiModelId } from '../../types/models';
import type { User } from 'firebase/auth/web-extension';

interface SettingsTabProps {
  user: User | null;
  onSettingsUpdated: () => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({ user, onSettingsUpdated }) => {
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState<GeminiModelId>('gemini-3.8-flash');
  const [overwritePrefilled, setOverwritePrefilled] = useState(false);
  const [autoLog, setAutoLog] = useState(true);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [key, s] = await Promise.all([getGeminiApiKey(), getSettings()]);
      setApiKey(key);
      setModel(s.model);
      setOverwritePrefilled(s.overwritePrefilled);
      setAutoLog(s.autoLogApplications);
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await setGeminiApiKey(apiKey);
    await saveSettings({
      model,
      overwritePrefilled,
      autoLogApplications: autoLog,
    });
    onSettingsUpdated();
    setSavedMsg('Settings saved locally');
    setTimeout(() => setSavedMsg(null), 2500);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiConnection(apiKey, model);
    setTestResult(res);
    setTesting(false);
  };

  return (
    <div className="p-3 space-y-3">
      <form
        onSubmit={handleSave}
        className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-3"
      >
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
            <Key className="w-3.5 h-3.5 text-indigo-400" />
            Gemini API Key (Stored Locally Only)
          </label>
          <div className="flex gap-1.5">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Get a key at{' '}
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-indigo-400 hover:underline"
            >
              Google AI Studio
            </a>
            . Never shared with collaborators.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">AI Model</label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as GeminiModelId)}
            className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
          >
            {GEMINI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.description}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={overwritePrefilled}
            onChange={(e) => setOverwritePrefilled(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-indigo-600"
          />
          Overwrite pre-filled fields by default
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={autoLog}
            onChange={(e) => setAutoLog(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-indigo-600"
          />
          Auto-log fills to Application CRM
        </label>

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            Save Settings
          </button>
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
          >
            {testing ? 'Testing...' : 'Test Key'}
          </button>
        </div>

        {savedMsg && (
          <p className="text-xs text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> {savedMsg}
          </p>
        )}
        {testResult && (
          <div
            className={`p-2 rounded text-xs ${
              testResult.ok
                ? 'bg-emerald-950/40 border border-emerald-800/50 text-emerald-300'
                : 'bg-rose-950/40 border border-rose-800/50 text-rose-300'
            }`}
          >
            {testResult.message}
          </div>
        )}
      </form>

      {user && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">{user.displayName}</p>
            <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
          </div>
          <button
            onClick={() => signOutUser()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-rose-900/60 text-xs text-rose-300"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
};
