# Mashal AI v3.1.0

## What's New in v3.1.0

- **GitHub button upgraded in upper-right header**: Clear labeled **GitHub** pill button next to the context window ring linking directly to `https://github.com/mashalkhanrana390/Mashal-ai.git` (collapses cleanly to icon-only on narrow mobile screens).
- **Microphone fixed across Windows Desktop & Web**:
  - Fixed Electron `media` permission check so audio-only and unspecified `mediaTypes` permission probes are allowed (video remains denied).
  - Added `POST /api/transcribe` (OpenAI-compatible `/audio/transcriptions` using Whisper) and `api.transcribeAudio`.
  - Electron desktop now uses `MediaRecorder` (`getUserMedia({ audio: true })`) directly instead of failing with `webkitSpeechRecognition` `network` error.
  - Web browsers automatically fall back to `MediaRecorder` when SpeechRecognition is unavailable or returns `network`/`service-not-allowed`, with clear error feedback for permission/device/speech issues and a pulsing recording indicator.
- **Full clean rebuild**: Removed old `dist/` setup files and rebuilt fresh `v3.1.0` installers (`Mashal-AI-Setup.exe` and `Mashal-AI-Portable.exe`).
- Includes all **v3.0.0** security & 1M-user reliability hardening (SSRF/API key guards, strict Electron origin/IPC validation, streaming ZIP bomb protection, SSE backpressure, `EACCES` port fallback, crash recovery, Markdown URL filtering, and Android `allowBackup="false"` / Java 17 alignment).
