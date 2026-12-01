import React from 'react';
import { ArrowRight, SkipForward, X } from 'lucide-react';
import type { ApplyQueueState, Opportunity } from '../../types/models';

interface QueueHeaderBannerProps {
  queueState: ApplyQueueState | null;
  opportunities: Opportunity[];
  onCompleteAndNext: (outcome: 'waiting' | 'skipped') => void;
  onExit: () => void;
}

export const QueueHeaderBanner: React.FC<QueueHeaderBannerProps> = ({
  queueState,
  opportunities,
  onCompleteAndNext,
  onExit,
}) => {
  if (!queueState || queueState.opportunityIds.length === 0) return null;

  const currentId = queueState.opportunityIds[queueState.currentIndex];
  const opp = opportunities.find((o) => o.id === currentId);
  const total = queueState.opportunityIds.length;
  const currentNum = queueState.currentIndex + 1;

  return (
    <div className="bg-indigo-950/70 border-b border-indigo-700/60 px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-semibold text-indigo-200 truncate">
          Queue {currentNum}/{total}: {opp?.title || 'Active Opportunity'}
          {opp?.deadline ? ` (Due: ${opp.deadline})` : ''}
        </span>
        <button
          onClick={onExit}
          title="Exit Apply Queue"
          className="text-indigo-300 hover:text-white p-0.5"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onCompleteAndNext('waiting')}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
        >
          Mark Waiting & Next
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => onCompleteAndNext('skipped')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
        >
          Skip
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
