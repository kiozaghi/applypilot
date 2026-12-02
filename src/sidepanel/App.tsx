import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Compass,
  Settings,
  Sparkles,
  UserCircle2,
} from 'lucide-react';
import { subscribeApplications } from '../lib/application-service';
import { subscribeAuthState } from '../lib/auth';
import { subscribeOpportunities } from '../lib/discovery-service';
import { subscribeKnowledgeBases } from '../lib/kb-service';
import {
  completeCurrentAndNext,
  exitApplyQueue,
  startApplyQueue,
} from '../lib/queue-service';
import {
  getActiveKbId,
  getApplyQueueState,
  getSettings,
} from '../lib/storage-cache';
import { AuthBanner } from './components/AuthBanner';
import { DiscoverTab } from './components/DiscoverTab';
import { FillTab } from './components/FillTab';
import { ProfilesTab } from './components/ProfilesTab';
import { QueueHeaderBanner } from './components/QueueHeaderBanner';
import { ReportTab } from './components/ReportTab';
import { SettingsTab } from './components/SettingsTab';
import type { SwResponseMessage } from '../types/messages';
import type {
  AppSettings,
  ApplicationRecord,
  ApplyQueueState,
  KnowledgeBase,
  Opportunity,
  TabFillState,
} from '../types/models';
import type { User } from 'firebase/auth/web-extension';

type TabId = 'fill' | 'profiles' | 'report' | 'discover' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('fill');
  const [user, setUser] = useState<User | null>(null);
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [activeKbId, setActiveKbId] = useState<string>('');
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [tabState, setTabState] = useState<TabFillState | null>(null);
  const [queueState, setQueueState] = useState<ApplyQueueState | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    model: 'gemini-3.8-flash',
    overwritePrefilled: false,
    autoLogApplications: true,
  });

  useEffect(() => {
    const unsubAuth = subscribeAuthState((u) => {
      setUser(u);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    const uid = user?.uid || null;
    const unsubKbs = subscribeKnowledgeBases(uid, async (loaded) => {
      setKbs(loaded);
      const currentActive = await getActiveKbId();
      if (loaded.some((k) => k.id === currentActive)) {
        setActiveKbId(currentActive);
      } else if (loaded[0]) {
        setActiveKbId(loaded[0].id);
      }
    });

    const unsubApps = subscribeApplications(uid, setApplications);
    const unsubOpps = subscribeOpportunities(uid, null, setOpportunities);

    return () => {
      unsubKbs();
      unsubApps();
      unsubOpps();
    };
  }, [user?.uid]);

  const refreshSettingsAndTab = async () => {
    const [s, q] = await Promise.all([getSettings(), getApplyQueueState()]);
    setSettings(s);
    setQueueState(q);

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      const res = (await chrome.runtime.sendMessage({
        action: 'GET_TAB_STATE',
        tabId: tab.id,
      })) as SwResponseMessage<TabFillState | null>;
      if (res?.success) {
        setTabState(res.data);
      }
    }
  };

  useEffect(() => {
    refreshSettingsAndTab();
    const onTabActivated = () => {
      refreshSettingsAndTab();
    };
    chrome.tabs.onActivated.addListener(onTabActivated);
    return () => chrome.tabs.onActivated.removeListener(onTabActivated);
  }, []);

  const handleStartQueue = async (kbId: string) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    const state = await startApplyQueue(kbId, tab.id);
    setQueueState(state);
    setActiveTab('fill');
  };

  const handleCompleteAndNext = async (outcome: 'waiting' | 'skipped') => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    const nextState = await completeCurrentAndNext(outcome, tab.id);
    setQueueState(nextState);
  };

  const handleExitQueue = async () => {
    await exitApplyQueue();
    setQueueState(null);
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'fill', label: 'Fill', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'profiles', label: 'Profiles', icon: <UserCircle2 className="w-3.5 h-3.5" /> },
    { id: 'report', label: 'Report', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'discover', label: 'Discover', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex flex-col h-screen min-w-[350px] min-h-[520px] bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="px-3 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center font-bold text-xs text-white shadow">
            AP
          </div>
          <div>
            <h1 className="text-sm font-bold leading-none text-white">ApplyPilot</h1>
            <span className="text-[10px] text-indigo-400 font-medium">{settings.model}</span>
          </div>
        </div>
      </header>

      <AuthBanner user={user} />

      <QueueHeaderBanner
        queueState={queueState}
        opportunities={opportunities}
        onCompleteAndNext={handleCompleteAndNext}
        onExit={handleExitQueue}
      />

      {/* Tabs Navigation */}
      <nav className="grid grid-cols-5 bg-slate-900/70 border-b border-slate-800">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id)}
            className={`flex flex-col items-center justify-center py-2 text-[10px] font-medium border-b-2 transition-colors ${
              activeTab === item.id
                ? 'border-indigo-500 text-indigo-300 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {item.icon}
            <span className="mt-0.5">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        {activeTab === 'fill' && (
          <FillTab
            kbs={kbs}
            activeKbId={activeKbId}
            onSelectKb={setActiveKbId}
            tabState={tabState}
            onTabStateChange={setTabState}
            overwriteDefault={settings.overwritePrefilled}
            ownerUid={user?.uid}
          />
        )}
        {activeTab === 'profiles' && (
          <ProfilesTab
            kbs={kbs}
            activeKbId={activeKbId}
            onSelectKb={setActiveKbId}
            userEmail={user?.email || ''}
          />
        )}
        {activeTab === 'report' && <ReportTab applications={applications} />}
        {activeTab === 'discover' && (
          <DiscoverTab
            kbs={kbs}
            activeKbId={activeKbId}
            opportunities={opportunities}
            model={settings.model}
            onStartQueue={handleStartQueue}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsTab user={user} onSettingsUpdated={refreshSettingsAndTab} />
        )}
      </main>
    </div>
  );
}
