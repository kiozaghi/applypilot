import React, { useState } from 'react';
import { Compass, Play, Plus, RefreshCw, SkipForward } from 'lucide-react';
import { discoverOpportunities } from '../../lib/discovery-service';
import { queueOpportunity, skipOpportunity } from '../../lib/queue-service';
import { getGeminiApiKey } from '../../lib/storage-cache';
import type { GeminiModelId, KnowledgeBase, Opportunity } from '../../types/models';

interface DiscoverTabProps {
  kbs: KnowledgeBase[];
  activeKbId: string;
  opportunities: Opportunity[];
  model: GeminiModelId;
  onStartQueue: (kbId: string) => void;
}

export const DiscoverTab: React.FC<DiscoverTabProps> = ({
  kbs,
  activeKbId,
  opportunities,
  model,
  onStartQueue,
}) => {
  const [selectedKbId, setSelectedKbId] = useState(activeKbId);
  const [customFocus, setCustomFocus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kb = kbs.find((k) => k.id === selectedKbId) || kbs[0];
  const kbOpps = opportunities.filter(
    (o) => o.kbId === (kb?.id || selectedKbId) && o.queueStatus !== 'skipped'
  );
  const queuedCount = kbOpps.filter((o) => o.queueStatus === 'queued').length;

  const handleDiscover = async () => {
    if (!kb) return;
    setLoading(true);
    setError(null);
    try {
      const apiKey = await getGeminiApiKey();
      await discoverOpportunities({
        apiKey,
        model,
        kb,
        customFocus,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discovery failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3 space-y-3">
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-2.5">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Discover Opportunities For
          </label>
          <select
            value={selectedKbId}
            onChange={(e) => setSelectedKbId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
          >
            {kbs.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Custom Focus (Optional)
          </label>
          <input
            type="text"
            value={customFocus}
            onChange={(e) => setCustomFocus(e.target.value)}
            placeholder="e.g., Remote React jobs, Climate grants 2026..."
            className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
          />
        </div>

        <button
          onClick={handleDiscover}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
        >
          {loading ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Compass className="w-3.5 h-3.5" />
          )}
          {loading ? 'Searching with Google...' : 'Find Opportunities'}
        </button>

        {queuedCount > 0 && (
          <button
            onClick={() => onStartQueue(kb?.id || selectedKbId)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            <Play className="w-3.5 h-3.5" />
            Start Apply Queue ({queuedCount})
          </button>
        )}
      </div>

      {error && (
        <div className="px-3 py-2 rounded bg-rose-950/40 border border-rose-800/50 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-2">
        {kbOpps.map((opp) => (
          <div
            key={opp.id}
            className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <a
                  href={opp.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-indigo-300 hover:underline block truncate"
                >
                  {opp.title}
                </a>
                <span className="text-[11px] text-slate-400">
                  {opp.organization}
                  {opp.deadline ? ` • Due: ${opp.deadline}` : ''}
                </span>
              </div>
              <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-[10px] font-bold text-emerald-300">
                {opp.fitScore}% Fit
              </span>
            </div>

            <p className="text-[11px] text-slate-300 line-clamp-2">{opp.fitReason}</p>

            <div className="flex items-center gap-1.5 pt-1">
              {opp.queueStatus === 'queued' ? (
                <span className="text-[11px] font-medium text-emerald-400">✓ Queued</span>
              ) : opp.queueStatus === 'applied' ? (
                <span className="text-[11px] font-medium text-indigo-400">✓ Applied</span>
              ) : (
                <>
                  <button
                    onClick={() => queueOpportunity(opp.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-indigo-600 text-[11px] text-slate-100"
                  >
                    <Plus className="w-3 h-3" /> Add to Queue
                  </button>
                  <button
                    onClick={() => skipOpportunity(opp.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 text-[11px] text-slate-400"
                  >
                    <SkipForward className="w-3 h-3" /> Skip
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
