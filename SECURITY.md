# Security Policy

## Overview

Mashal AI is an open-source, local-first AI workspace for desktop, web, and Android. It does not require user accounts or login; all chat history and API configuration stay strictly under the user's control on the local machine or their own configured backend server.

## Reporting a Vulnerability

If you discover a security vulnerability in Mashal AI, **please do not open a public GitHub issue** with exploit details or sensitive information.

Instead:

1. Report it privately through **GitHub Security Advisories** on the repository:
   `https://github.com/mashalkhanrana390/Mashal-ai/security/advisories/new`
2. Include:
   - A clear description of the issue and affected component (`server.js`, `services/`, `electron/`, `src/`, or `android/`).
   - Steps to reproduce or a minimal proof of concept.
   - Potential impact and any suggested remediation.

We aim to acknowledge reports within **48 hours** and provide a fix or mitigation plan as quickly as possible.

## Security Guidelines for Contributors & Users

- **Never commit secrets**: Do not commit `.env`, `config.json`, `mashal-db.json`, API keys, keystores (`*.jks`, `*.keystore`), or private certificates.
- **Keep API keys on the backend**: When running the web/desktop server, API keys are stored only on the backend (`config.json`, encrypted via Electron `safeStorage` on desktop) and never returned by `/api/settings` or bundled into frontend assets.
- **Rotate leaked keys immediately**: If you ever accidentally expose an API key in a public repository or build artifact, revoke and rotate it with your provider immediately.
- **Prefer HTTPS**: When connecting the Android app to a remote Mashal AI server, always use `https://` rather than plain `http://`.
- **Disable LAN exposure unless needed**: By default the server binds strictly to `127.0.0.1` (localhost only). Set `MASHAL_ALLOW_LAN=1` only on trusted private networks.
- **Run in production mode**: Set `NODE_ENV=production` when hosting the backend server.
- **Review dependencies**: Regularly run `npm audit` and test updates carefully before upgrading major packages.
