import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Download,
  ExternalLink,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteApplication,
  exportApplicationsCsv,
  subscribeApplications,
  updateApplicationStatus,
} from '../lib/application-service';
import { subscribeAuthState } from '../lib/auth';
import { promoteAnswerToSnippet, subscribeKnowledgeBases } from '../lib/kb-service';
import type {
  ApplicationRecord,
  ApplicationStatus,
  KnowledgeBase,
} from '../types/models';
import type { User } from 'firebase/auth/web-extension';

const STATUS_OPTIONS: ApplicationStatus[] = [
  'draft',
  'waiting',
  'interview',
  'success',
  'failed',
];

export default function DashboardApp() {
  const [user, setUser] = useState<User | null>(null);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [kbFilter, setKbFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedApp, setSelectedApp] = useState<ApplicationRecord | null>(null);
  const [promotedKey, setPromotedKey] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAuthState(setUser);
    return () => unsub();
  }, []);

  useEffect(() => {
    const uid = user?.uid || null;
    const unsubApps = subscribeApplications(uid, setApplications);
    const unsubKbs = subscribeKnowledgeBases(uid, setKbs);
    return () => {
      unsubApps();
      unsubKbs();
    };
  }, [user?.uid]);

  const kpis = useMemo(() => {
    const total = applications.length;
    const waiting = applications.filter((a) => a.status === 'waiting').length;
    const interviews = applications.filter((a) => a.status === 'interview').length;
    const success = applications.filter((a) => a.status === 'success').length;
    const failed = applications.filter((a) => a.status === 'failed').length;
    const decided = success + failed;
    const successRate = decided > 0 ? Math.round((success / decided) * 100) : 0;
    const upcomingDeadlines = applications.filter(
      (a) => a.deadline && new Date(a.deadline).getTime() >= Date.now()
    ).length;

    return { total, waiting, interviews, successRate, upcomingDeadlines };
  }, [applications]);

  const filteredApps = useMemo(() => {
    return applications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (kbFilter !== 'all' && app.kbId !== kbFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const inAnswers = app.filledAnswers.some(
        (ans) =>
          ans.fieldLabel.toLowerCase().includes(q) ||
          ans.value.toLowerCase().includes(q)
      );
      return (
        app.pageTitle.toLowerCase().includes(q) ||
        (app.organization || '').toLowerCase().includes(q) ||
        app.url.toLowerCase().includes(q) ||
        inAnswers
      );
    });
  }, [applications, statusFilter, kbFilter, search]);

  const handleExportCsv = () => {
    const csv = exportApplicationsCsv(filteredApps);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `applypilot-applications-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePromote = async (
    kbId: string,
    question: string,
    answer: string,
    idx: number
  ) => {
    await promoteAnswerToSnippet(kbId, question, answer);
    setPromotedKey(`${idx}`);
    setTimeout(() => setPromotedKey(null), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center font-bold text-white shadow-lg">
              AP
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Application Report CRM</h1>
              <p className="text-xs text-slate-400">
                {user ? `Cloud Synced (${user.email})` : 'Local Mode'} • {applications.length}{' '}
                logged submissions
              </p>
            </div>
          </div>

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white border border-slate-700"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </header>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { label: 'Total Applications', value: kpis.total, color: 'text-white' },
            { label: 'Waiting Response', value: kpis.waiting, color: 'text-amber-400' },
            { label: 'Interviews', value: kpis.interviews, color: 'text-blue-400' },
            { label: 'Success Rate', value: `${kpis.successRate}%`, color: 'text-emerald-400' },
            { label: 'Upcoming Deadlines', value: kpis.upcomingDeadlines, color: 'text-indigo-400' },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="bg-slate-900 border border-slate-800 rounded-xl p-4"
            >
              <p className="text-xs text-slate-400">{kpi.label}</p>
              <p className={`text-2xl font-bold mt-1 ${kpi.color}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, organizations, or answers..."
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['all', ...STATUS_OPTIONS].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                  statusFilter === st
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <select
            value={kbFilter}
            onChange={(e) => setKbFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
          >
            <option value="all">All Knowledge Bases</option>
            {kbs.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name}
              </option>
            ))}
          </select>
        </div>

        {/* Applications Table */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-900/70">
                  <th className="py-3 px-4">Application</th>
                  <th className="py-3 px-4">Profile</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Deadline</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredApps.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No matching applications found.
                    </td>
                  </tr>
                ) : (
                  filteredApps.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-800/40">
                      <td className="py-3 px-4 max-w-xs">
                        <button
                          onClick={() => setSelectedApp(app)}
                          className="font-semibold text-indigo-300 hover:underline text-left block truncate max-w-full"
                        >
                          {app.pageTitle}
                        </button>
                        <span className="text-xs text-slate-400">
                          {app.organization} • {app.filledAnswers.length} answers
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300">{app.kbName}</td>
                      <td className="py-3 px-4">
                        <select
                          value={app.status}
                          onChange={(e) =>
                            updateApplicationStatus(
                              app.id,
                              e.target.value as ApplicationStatus
                            )
                          }
                          className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs capitalize text-slate-100"
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="date"
                          value={app.deadline || ''}
                          onChange={(e) =>
                            updateApplicationStatus(app.id, app.status, app.notes, e.target.value)
                          }
                          className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          defaultValue={app.notes}
                          onBlur={(e) => {
                            if (e.target.value !== app.notes) {
                              updateApplicationStatus(
                                app.id,
                                app.status,
                                e.target.value,
                                app.deadline
                              );
                            }
                          }}
                          placeholder="Add note..."
                          className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 w-40"
                        />
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <a
                          href={app.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                          title="Open Form URL"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          onClick={() => deleteApplication(app.id)}
                          className="inline-flex items-center p-1.5 rounded bg-slate-800 hover:bg-rose-900/60 text-rose-400"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Answer Inspector Drawer */}
      {selectedApp && (
        <div className="fixed inset-0 bg-black/60 flex justify-end z-50">
          <div className="w-full max-w-lg bg-slate-900 border-l border-slate-800 h-full flex flex-col">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="font-bold text-white truncate">{selectedApp.pageTitle}</h2>
                <p className="text-xs text-slate-400 truncate">{selectedApp.url}</p>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {selectedApp.filledAnswers.map((ans, idx) => (
                <div
                  key={`${ans.fieldIndex}-${idx}`}
                  className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-indigo-300">
                      {ans.fieldLabel}
                    </span>
                    <button
                      onClick={() =>
                        handlePromote(selectedApp.kbId, ans.fieldLabel, ans.value, idx)
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-950/60 hover:bg-emerald-800/60 border border-emerald-700/50 text-[11px] text-emerald-300"
                    >
                      {promotedKey === `${idx}` ? (
                        <>
                          <Sparkles className="w-3 h-3" /> Saved to KB!
                        </>
                      ) : (
                        <>
                          <Award className="w-3 h-3" /> Promote to KB
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-slate-200 whitespace-pre-wrap">{ans.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
