import React, { useState } from 'react';
import { HelpCircle, Send } from 'lucide-react';
import type { MissingInfoPrompt } from '../../types/models';

interface MissingInfoDrawerProps {
  items: MissingInfoPrompt[];
  onApplyAndLearn: (
    answers: Array<{
      fieldIndex: number;
      frameId: number;
      fieldLabel: string;
      suggestedFactKey: string;
      value: string;
    }>,
    saveToKb: boolean
  ) => Promise<void>;
}

export const MissingInfoDrawer: React.FC<MissingInfoDrawerProps> = ({ items, onApplyAndLearn }) => {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saveToKb, setSaveToKb] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  if (!items || items.length === 0) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const answers = items
      .map((item) => {
        const key = `${item.frameId ?? 0}:${item.fieldIndex}`;
        return {
          fieldIndex: item.fieldIndex,
          frameId: item.frameId ?? 0,
          fieldLabel: item.fieldLabel,
          suggestedFactKey: item.suggestedFactKey,
          value: (values[key] || '').trim(),
        };
      })
      .filter((a) => a.value.length > 0);

    if (answers.length === 0) return;
    setSubmitting(true);
    try {
      await onApplyAndLearn(answers, saveToKb);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-amber-950/30 border border-amber-700/50 rounded-lg p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
          <HelpCircle className="w-4 h-4" />
          Missing Info Needed ({items.length})
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const key = `${item.frameId ?? 0}:${item.fieldIndex}`;
          return (
            <div key={key} className="bg-slate-900/90 border border-slate-800 rounded p-2 space-y-1">
              <label className="block text-xs font-medium text-slate-200">{item.question}</label>
              <input
                type="text"
                value={values[key] || ''}
                onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                placeholder={`Answer for ${item.fieldLabel}...`}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          );
        })}
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={saveToKb}
          onChange={(e) => setSaveToKb(e.target.checked)}
          className="rounded border-slate-700 bg-slate-900 text-indigo-600"
        />
        Save to Knowledge Base for future forms
      </label>

      <button
        type="submit"
        disabled={submitting}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold disabled:opacity-50"
      >
        <Send className="w-3.5 h-3.5" />
        {submitting ? 'Applying...' : 'Fill & Save'}
      </button>
    </form>
  );
};
