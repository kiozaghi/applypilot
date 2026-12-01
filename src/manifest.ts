import { defineManifest } from '@crxjs/vite-plugin';

export default defineManifest({
  manifest_version: 3,
  name: 'ApplyPilot — AI Universal Form Filler & Opportunity OS',
  version: '2.0.0',
  description:
    'Auto-fills any web form using personal or team-shared Knowledge Bases and Gemini AI, tracks submissions in a CRM, and discovers opportunities.',
  icons: {
    '16': 'icons/icon-16.png',
    '48': 'icons/icon-48.png',
    '128': 'icons/icon-128.png',
  },
  action: {
    default_title: 'Open ApplyPilot',
  },
  background: {
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
  permissions: [
    'storage',
    'activeTab',
    'scripting',
    'sidePanel',
    'identity',
    'tabs',
  ],
  host_permissions: ['<all_urls>'],
});
