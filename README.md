<div align="center">

  <img src="public/icon.png" alt="Mashal AI Logo" width="128" height="128" />

  <h1>Mashal AI</h1>

  <p><strong>Your Intelligent, Local-First AI Companion for Windows, Web & Android.</strong></p>

  <p>
    <a href="https://github.com/mashalkhanrana390/Mashal-ai/releases/latest">
      <img src="https://img.shields.io/badge/Version-v3.1.0-6366f1?style=for-the-badge" alt="Version v3.1.0" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20Web%20%7C%20Android-0ea5e9?style=for-the-badge" alt="Platforms" />
    <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js 20+" />
    <img src="https://img.shields.io/badge/Electron-33-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 33" />
    <img src="https://img.shields.io/badge/Security-Local--First-10b981?style=for-the-badge" alt="Local-First Security" />
  </p>

  <p>
    <a href="#-download-windows-app-exe">Download EXE</a> ·
    <a href="#-screenshots">Screenshots</a> ·
    <a href="#-connect-your-api-key">Connect API Key</a> ·
    <a href="#-full-installation-guide">Installation</a> ·
    <a href="#-security--privacy">Security</a>
  </p>

</div>

---

## About Mashal AI

**Mashal AI** is a modern, fast, and privacy-focused AI workspace built for **Windows 10/11 (Desktop)**, **Web browsers (PWA)**, and **Android (Capacitor)**. It brings streaming chat, 14 specialized AI tools, document processing, file generation, voice input/output, and customizable OpenAI-compatible AI providers together in one clean interface.

No account or login is required. Your chats, settings, prompts, and memories stay on your own device.

---

## Screenshots

| Light Mode Workspace | Dark Mode (Midnight) Workspace |
| :---: | :---: |
| ![Mashal AI Light Mode](assets/screenshots/mashal-ai-light.png) | ![Mashal AI Dark Mode](assets/screenshots/mashal-ai-dark.png) |

<div align="center">

### AI Provider & API Key Settings
![Mashal AI Settings — AI Providers](assets/screenshots/mashal-ai-settings.png)

</div>

---

## Download Windows App (`.exe`)

Pre-built Windows 10/11 executables are published on the [**GitHub Releases**](https://github.com/mashalkhanrana390/Mashal-ai/releases/latest) page:

| File | Description | Recommended For |
| :--- | :--- | :--- |
| **`Mashal-AI-Setup.exe`** | Full NSIS Windows installer with custom icon & directory selection | Most users (Start Menu & Desktop shortcuts) |
| **`Mashal-AI-Portable.exe`** | Standalone portable executable — no installation needed | Running from a USB drive or testing quickly |

> **Note:** Windows SmartScreen may show a warning on first launch because community builds are not code-signed with an EV certificate. Click **More info → Run anyway** only if you downloaded the file directly from the official GitHub Releases page of this repository.

---

## Key Features

- **Clean Light & Dark Interface** — Responsive workspace with smooth Framer Motion transitions and an interactive 3D Mashal beacon.
- **Full Conversation Management** — Multiple chats, instant search, folders, pinning, archiving, renaming, deleting, and import/export.
- **Rich Streaming Responses** — Real-time token streaming, stop generation, regenerate, edit, continue, copy, feedback, and timestamps.
- **Markdown, Math & Code** — Full GFM tables, KaTeX math rendering, syntax-highlighted code blocks with copy & download actions.
- **14 Specialized AI Tools** — Writing, Python, C++, JavaScript, SQL, Summarizer, Translate, Math, Study, Images (Vision), PDFs, Documents, Debugging, and Web Research.
- **Document Processing & File Studio** — Read PDF, DOCX, TXT, CSV, XLSX, JSON, and Markdown files; generate downloadable documents, spreadsheets, and presentations (`pdfkit`, `docx`, `exceljs`, `pptxgenjs`).
- **Voice Input & Text-to-Speech** — Microphone support across Windows desktop (`MediaRecorder` + Whisper `/api/transcribe`) and web browsers, plus configurable TTS playback.
- **User-Controlled Memory & Personas** — Custom system instructions, balanced/concise/creative/expert personas, and editable local memory.
- **Web Research with Citations** — Optional Tavily integration for web search answers with source links.
- **PWA & Desktop Shell** — Installable web app with offline access to saved chats; Windows desktop app with system tray, notifications, optional launch-on-startup, and encrypted API key storage.

---

## Connect Your API Key

**No API keys are bundled in this repository or in the `.exe` releases.** You bring your own API key and connect it securely inside the app:

1. Open Mashal AI.
2. Click **Account & Settings** (gear icon at the bottom-left).
3. Go to **AI Providers**.
4. Enter your provider's **Base URL** and **API Key**.
5. Click **Save provider**, then click **Test connection** to verify and load available models.

### Supported Providers & Official Links

| Provider | OpenAI-Compatible Base URL | Get Your API Key |
| :--- | :--- | :--- |
| **OpenRouter** *(Recommended)* | `https://openrouter.ai/api/v1` | [openrouter.ai/keys](https://openrouter.ai/keys) |
| **Google Gemini** | `https://generativelanguage.googleapis.com/v1beta/openai` | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| **OpenAI** | `https://api.openai.com/v1` | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| **Anthropic (via OpenRouter)** | `https://openrouter.ai/api/v1` | [console.anthropic.com](https://console.anthropic.com/) |
| **Ollama (Local / Free)** | `http://localhost:11434/v1` | [ollama.com](https://ollama.com/) *(no key required)* |
| **Tavily (Web Research)** | *(Entered in Tavily search API key field)* | [app.tavily.com](https://app.tavily.com/) |

> **Security Tip:** On the desktop app, your API key is encrypted with Windows `safeStorage` when available. Never paste your real API key into source code, screenshots, issues, or Git commits.

---

## Full Installation Guide

### Option 1: Windows Desktop App (Installer)

1. Go to [**Releases**](https://github.com/mashalkhanrana390/Mashal-ai/releases/latest) and download **`Mashal-AI-Setup.exe`**.
2. Run the installer and choose your preferred installation directory.
3. Launch **Mashal AI** from the Start Menu or Desktop shortcut.
4. Open **Settings → AI Providers** and connect your API key (see table above).

### Option 2: Windows Desktop App (Portable)

1. Download **`Mashal-AI-Portable.exe`** from [**Releases**](https://github.com/mashalkhanrana390/Mashal-ai/releases/latest).
2. Double-click to run — settings and saved chats are stored in your Windows user profile.

### Option 3: Run the Web App from Source

**Requirements:** [Node.js](https://nodejs.org/) **20 or newer**

```bash
# 1. Clone the repository
git clone https://github.com/mashalkhanrana390/Mashal-ai.git
cd Mashal-ai

# 2. Install dependencies
npm install

# 3. Build the frontend
npm run build

# 4. Start the local server
npm start
```

Open **`http://localhost:3000`** in your browser and configure your provider under **Settings → AI Providers**.

> **Windows Quick Start:** You can also double-click `run.bat` to verify Node.js, install dependencies if needed, build the app, start the server, and open your browser automatically.

### Option 4: Run in Development Mode

Run the backend API server and Vite dev server in separate terminals:

```bash
# Terminal 1 — Local backend server (port 3000)
npm start

# Terminal 2 — Vite frontend dev server (proxies /api to localhost:3000)
npm run dev
```

### Option 5: Run or Build the Windows Desktop App from Source

```bash
# Build frontend and launch Electron desktop app locally
npm run desktop

# Build fresh Windows NSIS installer and portable executable (outputs to dist/)
npm run dist
```

Build outputs:
- `dist/Mashal-AI-Setup.exe`
- `dist/Mashal-AI-Portable.exe`

---

## Optional Environment Variables

If you prefer environment variables as fallbacks to the Settings UI, copy `.env.example` to `.env`:

```env
NODE_ENV=production
PORT=3000
MASHAL_ALLOW_LAN=0

# Optional backend fallback API keys (never commit .env!)
API_KEY=
BASE_URL=https://openrouter.ai/api/v1
GEMINI_API_KEY=
OPENROUTER_API_KEY=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
TAVILY_API_KEY=
```

`.env`, `config.json`, and `mashal-db.json` are already listed in `.gitignore` so secrets and personal chat history are never committed to Git.

---

## Project Structure

```text
mashal-ai/
├── android/               # Capacitor Android project
├── assets/screenshots/    # README preview screenshots
├── electron/              # Electron main process, preload IPC, splash screen
├── public/                # App icons (PNG/ICO)
├── services/              # Local JSON DB, document processor & file generator
├── src/                   # React + Vite frontend (UI, Markdown, 3D beacon, styles)
├── tests/                 # Verification & regression tests
├── .env.example           # Safe environment variable template
├── capacitor.config.ts    # Android Capacitor configuration
├── package.json           # Scripts, dependencies & electron-builder config
├── run.bat                # One-click Windows launcher
└── server.js              # Local HTTP/API backend server (Node.js)
```

---

## Security & Privacy

- **Local-first by default:** The backend server binds strictly to `127.0.0.1` (localhost only). Set `MASHAL_ALLOW_LAN=1` only on trusted private networks.
- **Zero exposed keys:** API keys are stored only on the backend (`config.json`, encrypted with Electron `safeStorage` on desktop) and are never returned to the frontend or bundled into builds.
- **Hardened Electron shell:** Context isolation enabled, `nodeIntegration` disabled, sandboxed renderer, allowlisted IPC, and strict media permission checks (audio allowed for voice input, video denied).
- **Safe public repository:** No `.env`, `config.json`, `mashal-db.json`, or API keys are committed.

Please read [SECURITY.md](SECURITY.md) before reporting a vulnerability.

---

## Troubleshooting

| Issue | Solution |
| :--- | :--- |
| **`401 Unauthorized`** | Your API key is missing, invalid, or revoked. Double-check it in **Settings → AI Providers**. |
| **`402 Payment Required`** | Your provider account has no remaining credits or quota. |
| **`404 Not Found`** | The model ID or base URL is incorrect. Click **Test connection** to verify. |
| **Electron won't start** | Run `npm rebuild electron` and try `npm run desktop` again. |
| **Vite build error** | Delete `node_modules/` and run `npm install` followed by `npm run build`. |
| **Port 3000 already in use** | Set a custom port before starting (e.g., `set PORT=3100` then `npm start`). |

---

## Documentation

- [INSTALL.md](INSTALL.md) — Detailed installation steps
- [API_CONFIGURATION.md](API_CONFIGURATION.md) — Provider, model, and web research setup
- [RELEASE_NOTES.md](RELEASE_NOTES.md) — What's new in v3.1.0
- [SECURITY.md](SECURITY.md) — Security policy & reporting

---

<div align="center">
  Built with care by <a href="https://github.com/mashalkhanrana390">Mashal Khan</a> ·
  <a href="https://github.com/mashalkhanrana390/Mashal-ai">Star on GitHub</a>
</div>
