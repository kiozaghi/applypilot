# ApplyPilot — AI Universal Form Filler & Opportunity OS

<p align="center">
  <a href="https://github.com/kiozaghi/applypilot/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/kiozaghi/applypilot?label=version&color=6366f1"></a>
  <a href="#-download"><img alt="Chrome" src="https://img.shields.io/badge/Chrome-supported-4285F4?logo=googlechrome&logoColor=white"></a>
  <a href="#-download"><img alt="Firefox" src="https://img.shields.io/badge/Firefox-supported-FF7139?logo=firefoxbrowser&logoColor=white"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/kiozaghi/applypilot?color=3fb950"></a>
  <a href="https://github.com/kiozaghi/applypilot/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/kiozaghi/applypilot?style=social"></a>
</p>

**ApplyPilot** is a local-first, cloud-synced **Chrome & Firefox (Manifest V3) extension** powered by **Google Gemini** and **Firebase**. It auto-fills almost any web form — jobs, scholarships, grants, startup competitions — generates tailored cover letters, stores your documents, and tracks every application in a built-in CRM.

> Your data stays on your machine. API keys, profiles, and documents are stored locally; cloud sync is optional.

---

## 📥 Download

Grab the latest build for your browser — **no store listing required**:

| Browser | Download | Install |
| --- | --- | --- |
| **Chrome · Edge · Brave · Opera** | [⬇️ applypilot-chrome.zip](https://github.com/kiozaghi/applypilot/releases/latest/download/applypilot-chrome.zip) | Unzip → `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the folder |
| **Firefox (Desktop / Android)** | [⬇️ applypilot-firefox.xpi](https://github.com/kiozaghi/applypilot/releases/latest/download/applypilot-firefox.xpi) | Sign it at AMO for permanent install, or load it temporarily via `about:debugging` |

<sub>All releases: [github.com/kiozaghi/applypilot/releases](https://github.com/kiozaghi/applypilot/releases) · Need a build for another browser? [Open an issue](https://github.com/kiozaghi/applypilot/issues).</sub>

### Chrome / Edge / Brave (unpacked)
1. Download and unzip `applypilot-chrome.zip`.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.
4. Pin **ApplyPilot**, open the Side Panel, sign in, and add your **Gemini API key** under **Settings**.

### Firefox (Desktop / Android)
1. Download `applypilot-firefox.xpi`.
2. **Temporary (testing):** open `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → select the `.xpi` (removed when Firefox restarts).
3. **Permanent install:** sign the package as an **unlisted "On your own"** add-on at [addons.mozilla.org/developers](https://addons.mozilla.org/developers), then install the signed `.xpi` from `about:addons` → ⚙️ → **Install Add-on From File…**. This is required on release Firefox and Firefox for Android.
4. Sign in with **Email & Password** to sync with the desktop Chrome build.

---

## ✨ Features

### Context-aware form filling
- **Scan before you fill** — capture job/grant/scholarship descriptions first, including pop-up modals, drawers, Shadow DOM, and iframes, so answers match the exact role.
- **Hybrid fill engine** — a deterministic local matcher fills standard fields in ~10 ms, while **Gemini** handles essays, dropdowns, radios, custom ARIA widgets (Google Forms, Workday, Greenhouse, Lever, Typeform) and `maxlength` limits.
- **Confidence highlights + undo** — emerald for high-confidence fields, amber for review, with one-click **Undo** and per-field **Tweak / Regenerate**.
- **Self-healing** — prompts for missing facts (GPA, tax ID, …) and saves them to your profile for next time.

### Profile knowledge bases & document vault
- **Multiple profiles** — Personal vs. Organization knowledge bases, multi-snippet documents, team sharing by email, and JSON import/export.
- **Document Vault (IndexedDB)** — store CVs, decks, transcripts, and docs per profile.
- **1-click attach / drag & drop** — drop a stored document straight onto an `<input type="file">` or upload zone.

### Cover letter generator
- Drafts a `.doc` cover letter grounded in your knowledge base and the captured job description.
- Edit in place, **Regenerate for New Job**, **Save `.doc`**, **Attach to page**, or **Drag & Drop**.

### Application CRM & dashboard
- **Auto-logging with multi-step deduplication** — consolidates multi-page forms into a single application record.
- **Save & Ready for Next** — marks the current application as `waiting` and resets the tab for the next one.
- **Full-tab dashboard** — KPIs, status/profile filters, search, inline deadline/notes editing, **Answer Inspector** with *Promote to KB*, and **CSV export**.

### Opportunity discovery & apply queue
- **Gemini grounding with Google Search** finds active, high-fit opportunities tuned to your profile and deduplicated against existing applications.
- **Sequential apply queue** with a persistent banner (`Mark Waiting & Next →`).

---

## 🧱 Tech Stack

| Layer | Technology |
| --- | --- |
| UI | React 18, TypeScript, Tailwind CSS, Lucide, Vite + `@crxjs/vite-plugin` |
| AI | Google Gemini REST API (structured output + Google Search grounding) |
| Auth / Sync | Firebase Auth (Google OAuth via `launchWebAuthFlow`, Email/Password) and Cloud Firestore |
| Local storage | `chrome.storage.local` (settings, API key, cache) + IndexedDB (Document Vault) |
| Testing | Vitest |

---

## 🚀 Build from Source

**Requirements:** Node.js 20+ and npm.

```bash
git clone https://github.com/kiozaghi/applypilot.git
cd applypilot
npm install

npm test               # Vitest unit tests
npm run build          # Chrome MV3 build  -> dist/
npm run build:firefox  # Firefox MV3 build -> dist-firefox/
```

Then load `dist/` (Chrome) or `dist-firefox/` (Firefox) as described in [Download](#-download).

### Configure Firebase & Gemini (self-hosting)
1. Copy `.env.example` → `.env` and fill in your **Firebase Web App** config and **Google OAuth Client ID**.
2. Deploy the security rules and indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
3. In the extension, open **Settings** and paste your **Gemini API key** (stored locally, never committed).

---

## 🔒 Privacy

- **Local-first:** profiles, documents, and settings live in your browser.
- **Your keys stay yours:** the Gemini API key is stored in `chrome.storage.local`, not on a server.
- **No tracking or analytics** are bundled with the extension.
- Cloud sync only happens if you sign in and configure your own Firebase project.

---

## 🤝 Contributing

Issues and pull requests are welcome. Please run `npm test` and `npm run typecheck` before opening a PR. For security concerns, open a private report rather than a public issue.

1. Fork the repo
2. Create a branch: `git checkout -b feat/my-feature`
3. Commit: `git commit -m "feat: my feature"`
4. Push and open a Pull Request

---

## 📄 License

Released under the **MIT License** — see [LICENSE](LICENSE) for details.

Copyright © 2026 Solomon Tigabu.

---

<p align="center"><sub>Built with Gemini, Firebase, and a lot of applications.</sub></p>
