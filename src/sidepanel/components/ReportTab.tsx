import React, { useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { updateApplicationStatus } from '../../lib/application-service';
import type { ApplicationRecord, ApplicationStatus } from '../../types/models';

interface ReportTabProps {
  applications: ApplicationRecord[];
}

const STATUS_BADGE: Record<ApplicationStatus, string> = {
  draft: 'bg-slate-800 text-slate-300 border-slate-700',
  waiting: 'bg-amber-950/60 text-amber-300 border-amber-700/50',
  interview: 'bg-blue-950/60 text-blue-300 border-blue-700/50',
  success: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50',
  failed: 'bg-rose-950/60 text-rose-300 border-rose-700/50',
};

export const ReportTab: React.FC<ReportTabProps> = ({ applications }) => {
  const [search, setSearch] = useState('');

  const filtered = applications.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.pageTitle.toLowerCase().includes(q) ||
      (a.organization || '').toLowerCase().includes(q) ||
      a.kbName.toLowerCase().includes(q)
    );
  });

  const openDashboard = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/index.html') });
  };

  return (
    <div className="p-3 space-y-3">
      <button
        onClick={openDashboard}
        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
      >
        Open Full Report Dashboard
        <ExternalLink className="w-3.5 h-3.5" />
      </button>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search applications..."
          className="w-full bg-slate-900 border border-slate-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-100"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-8 text-xs text-slate-400">
          No logged applications yet. Fill a form to track it automatically!
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.slice(0, 25).map((app) => (
            <div
              key={app.id}
              className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <a
                    href={app.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-slate-100 hover:text-indigo-300 truncate block"
                  >
                    {app.pageTitle}
                  </a>
                  <span className="text-[11px] text-slate-400 block truncate">
                    {app.organization} • {app.filledAnswers.length} fields • {app.kbName}
                  </span>
                </div>
                <select
                  value={app.status}
                  onChange={(e) =>
                    updateApplicationStatus(app.id, e.target.value as ApplicationStatus)
                  }
                  className={`text-[11px] font-medium px-2 py-0.5 rounded border capitalize ${
                    STATUS_BADGE[app.status]
                  }`}
                >
                  <option value="draft">Draft</option>
                  <option value="waiting">Waiting</option>
                  <option value="interview">Interview</option>
                  <option value="success">Success</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
