# ApplyPilot — AI Universal Form Filler & Opportunity OS

**ApplyPilot** is a local-first, cloud-synced Chrome & Firefox Extension (Manifest V3) powered by **Google Gemini AI** and **Firebase**. It auto-fills any web form (jobs, scholarships, grants, startup competitions), generates tailored `.doc` cover letters, manages profile-specific documents, tracks every submission in an Application CRM, and discovers new opportunities with Google Search grounding.

---

## Key Features

### 1. Context-Aware Form Filling
- **Step 1 — Scan Job / Opportunity Page:** Captures job/grant/scholarship descriptions before you open the application form—including **pop-up modals, drawers, Shadow DOM, and iframes**—so AI answers are tailored to the exact role or grant requirements.
- **Step 2 — Hybrid Fill Engine:**
  - **Deterministic Local Matcher (~10ms):** Instantly fills standard contact fields (name, email, phone, LinkedIn, GitHub, website, location) without API latency.
  - **Gemini AI (`responseSchema` Structured Output):** Tailors open-ended essays, selects exact dropdown/radio options (including custom ARIA widgets on Google Forms, Workday, Greenhouse, Lever, and Typeform), and respects `maxlength` limits.
  - **Confidence Highlights & Undo:** Highlights high-confidence fields in emerald and review fields in amber, with one-click **Undo** and per-field **Tweak / Regenerate** (`Shorter`, `More formal`, `Add concrete metrics`, or custom prompt).
- **Self-Healing Missing Info:** Prompts you in the Side Panel for any missing facts (e.g., GPA, tax ID) and saves them to your active profile (`learnedFacts`) for future forms.

### 2. Profile-Tied Knowledge Bases & Document Vault
- **Multiple Profiles:** Switch between **Personal** (jobs, scholarships) and **Organization** (startup grants, pitch competitions) Knowledge Bases, with multi-snippet documents, team sharing by email, and JSON export/import.
- **Profile Document Vault (IndexedDB):** Upload and organize your CVs (`.pdf`/`.docx`), pitch decks, transcripts, and docs directly inside each profile.
  - **1-Click Attach:** Automatically attaches the matching document into `<input type="file">` on the webpage.
  - **Drag & Drop:** Drag any stored document card directly onto a webpage upload dropzone.

### 3. Cover Letter Generator (`.doc`)
- Drafts a tailored cover letter grounded in your active Knowledge Base and captured job/grant description.
- Edit in-place, **Regenerate for New Job**, **Save `.doc`**, **1-Click Attach to Page**, or **Drag & Drop** onto an upload box.

### 4. Application Report CRM & Full Dashboard
- **Auto-Logging & Multi-Step Deduplication:** Consolidates multi-page forms on the same origin/path into one `ApplicationRecord`.
- **Save & Ready for Next:** Marks your current application (`waiting`) in the CRM and resets the active tab state, captured job context, and cover letter draft for your next application.
- **Full-Tab CRM Dashboard (`src/dashboard/index.html`):** KPI cards, status/profile filters, search, inline deadline & notes editing, Answer Inspector with **Promote to KB**, and **CSV Export**.

### 5. AI Opportunity Discovery & Apply Queue
- Uses Gemini **Grounding with Google Search** (`google_search` tool) to find active, high-fit opportunities tailored to your profile, deduplicated against existing applications.
- **Sequential Apply Queue:** Queue opportunities and step through them one-by-one with a persistent queue banner (`Mark Waiting & Next →`).

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Tailwind CSS, Lucide Icons, Vite + `@crxjs/vite-plugin`
- **AI:** Google Gemini REST API (`gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`)
- **Backend / Sync:** Firebase Auth (Google OAuth via `launchWebAuthFlow` on desktop Chrome + Email/Password on Chrome & Firefox for Android) and Cloud Firestore (`firebase/firestore.rules` + `firebase/firestore.indexes.json`)
- **Local Storage:** `chrome.storage.local` (offline cache, settings, API key) + IndexedDB (Document Vault)

---

## Build & Installation

### Development & Build
```bash
npm install
npm test              # Run Vitest unit tests
npm run build         # Build Chrome MV3 extension -> dist/
npm run build:firefox # Build Firefox MV3 extension -> dist-firefox/
```

### Load in Chrome / Edge / Brave
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `dist/` (or unzip `applypilot-v2.0.0.zip`).
3. Click the **ApplyPilot** icon to open the Side Panel, sign in, and add your Gemini API key in **Settings**.

### Load in Firefox (Desktop / Android)
- Use `dist-firefox/` or `applypilot-firefox-v2.0.0.xpi` (for regular Firefox for Android, sign as an unlisted **"On your own"** add-on via [addons.mozilla.org/developers](https://addons.mozilla.org/developers)).
- Sign in using **Email & Password** in the popup to sync your Knowledge Bases and CRM with desktop Chrome.

### Firebase Setup (Self-Hosting)
1. Copy `.env.example` to `.env` and fill in your Firebase Web App config and Google OAuth Client ID.
2. Deploy `firebase/firestore.rules` and `firebase/firestore.indexes.json` to your Firebase project.
