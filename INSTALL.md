# Mashal AI Installation

## Website

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Run `npm run build`.
4. Run `npm start`.
5. Open `http://localhost:3000`.

The website is intended for local use. Public hosting requires authentication, stronger rate limiting, and a secure server-side credential strategy.

## Windows 10/11

### Installer

1. Run `Mashal-AI-Setup.exe`.
2. Choose an installation directory.
3. Launch Mashal AI from the Start menu or desktop shortcut.
4. Open Settings to configure an AI provider.

The installer supports normal install/uninstall and optional launch-on-startup settings from the app.

### Portable

Run `Mashal-AI-Portable.exe`. It uses the Windows user profile for settings and saved conversations.

### Development

```powershell
npm install
npm run desktop
```

`npm run desktop` builds the frontend and launches Electron.

## Build from source

```powershell
npm install
npm run dist
```

The resulting files are placed in `dist/`.

## Troubleshooting

- **401**: API key is invalid.
- **402**: provider account has no credit.
- **404**: model name or base URL is wrong.
- **Electron won't start**: run `npm rebuild electron` and retry.
- **Vite build error**: remove `node_modules` and run `npm install` again.
