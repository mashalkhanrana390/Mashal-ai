const http = require('http');
const fs = require('fs');
const path = require('path');
const { createDb } = require('./services/db');
const { processUploadedFile } = require('./services/fileProcessor');
const { generateFile } = require('./services/fileGenerator');

const staticDir = path.join(__dirname, 'public', 'app');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf'
};

const UPSTREAM_TIMEOUT_MS = 90000;
const SERVICE_UNAVAILABLE_MSG = 'Service temporarily unavailable. Please try again later.';
const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' http://127.0.0.1:* http://localhost:* https:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-DNS-Prefetch-Control': 'off',
  'X-Permitted-Cross-Domain-Policies': 'none'
};

function sanitizeClientError(err, fallback = SERVICE_UNAVAILABLE_MSG) {
  const msg = String(err?.message || '');
  if (!msg) return fallback;
  // Never expose filesystem paths, stack traces, connection strings, or internal codes
  if (
    /[a-zA-Z]:\\|\/(?:home|usr|var|etc|tmp|app|node_modules)\/|at\s+\S+\s+\(|ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|sk-[a-zA-Z0-9_-]{8,}|tvly-[a-zA-Z0-9_-]{8,}|mongodb(\+srv)?:|postgres(ql)?:|mysql:|redis:/i.test(msg)
  ) {
    return fallback;
  }
  return msg.slice(0, 220);
}

function isBlockedMetadataHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === '0.0.0.0' ||
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h === 'metadata' ||
    h.startsWith('169.254.') ||
    h.startsWith('fe80:') ||
    h.startsWith('fd00:') ||
    h.startsWith('fc00:')
  ) {
    return true;
  }
  return false;
}

function isValidHttpUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isBlockedMetadataHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function isAllowedOrigin(origin, allowLan = false) {
  if (!origin) return true; // Non-browser / same-origin CLI or Electron fetch
  try {
    const parsed = new URL(origin);
    if (allowLan) {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'capacitor:';
    }
    return (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:');
  } catch {
    return false;
  }
}

function isAllowedHost(host, allowLan = false) {
  if (!host || /[\s\r\n]/.test(host)) return false;
  if (allowLan) return true;
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
}

function getCorsHeaders(req, allowLan) {
  if (!allowLan) return {};
  const origin = req.headers.origin;
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    ...(origin ? { Vary: 'Origin' } : {})
  };
}

function isValidContentType(header) {
  return /^application\/json(\s*;|$)/i.test(String(header || '').trim());
}

function validateMessageContent(content) {
  if (typeof content === 'string') return true;
  if (!Array.isArray(content) || content.length === 0 || content.length > 20) return false;
  return content.every(part => {
    if (!part || typeof part !== 'object') return false;
    if (part.type === 'text') return typeof part.text === 'string';
    if (part.type === 'image_url') {
      const url = part.image_url?.url;
      return typeof url === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/i.test(url);
    }
    return false;
  });
}

function messagesContainImages(messages) {
  return messages.some(m =>
    Array.isArray(m.content) && m.content.some(part => part && part.type === 'image_url')
  );
}

function start({
  port = 3000,
  dir = __dirname,
  enc = s => s,
  dec = s => s,
  allowLan = (process.env.MASHAL_ALLOW_LAN === '1' || process.env.MASHAL_ALLOW_LAN === 'true')
} = {}) {
  const configFile = path.join(dir, 'config.json');
  const db = createDb(dir);
  const bindHost = allowLan ? '0.0.0.0' : '127.0.0.1';

  const load = () => {
    let config = {};
    try {
      const raw = fs.readFileSync(configFile, 'utf8');
      try {
        config = JSON.parse(dec(raw));
      } catch {
        config = JSON.parse(raw);
      }
    } catch {}
    return {
      apiKey: config.apiKey || process.env.API_KEY || '',
      baseUrl: config.baseUrl || process.env.BASE_URL || 'https://openrouter.ai/api/v1',
      searchApiKey: config.searchApiKey || process.env.TAVILY_API_KEY || ''
    };
  };

  const save = config => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(configFile, enc(JSON.stringify(config)), { encoding: 'utf8', mode: 0o600 });
  };

  const json = (res, code, body, extraHeaders = {}) => {
    if (res.headersSent) return res.end();
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders
    });
    res.end(JSON.stringify(body));
  };

  const readJson = (req, res, limit = 25e6, extraHeaders = getCorsHeaders(req, allowLan)) => new Promise(resolve => {
    const chunks = [];
    const hardLimit = Math.max(limit * 4, 100e6);
    let total = 0;
    let settled = false;
    let oversized = false;

    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };

    const finish = value => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const sendOversized = () => {
      json(res, 413, { error: 'Request is too large (max 25 MB).' }, {
        ...extraHeaders,
        Connection: 'close'
      });
    };

    const onData = chunk => {
      total += chunk.length;
      if (oversized) {
        if (total > hardLimit) {
          sendOversized();
          res.once('finish', () => {
            if (!req.destroyed) req.destroy();
          });
          finish(null);
        }
        return;
      }
      if (total > limit) {
        oversized = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (oversized) {
        sendOversized();
        finish(null);
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        chunks.length = 0;
        finish(JSON.parse(raw || '{}'));
      } catch {
        chunks.length = 0;
        json(res, 400, { error: 'Invalid JSON request.' }, extraHeaders);
        finish(null);
      }
    };

    const onError = () => {
      chunks.length = 0;
      if (!res.headersSent) {
        if (oversized) sendOversized();
        else json(res, 400, { error: 'Invalid JSON request.' }, extraHeaders);
      }
      finish(null);
    };

    const onAborted = () => {
      chunks.length = 0;
      finish(null);
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });

  const fetchWithTimeout = async (url, options, timeoutMs = UPSTREAM_TIMEOUT_MS, externalSignal) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Request timed out.')), timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  };

  const staticCache = new Map();
  const limiter = new Map();
  const limited = (req, maxPerMin = 120, bucket = 'post') => {
    const key = `${bucket}:${req.socket.remoteAddress || 'local'}`;
    const now = Date.now();
    // Periodically prune expired buckets to avoid memory growth.
    if (limiter.size > 128) {
      for (const [k, v] of limiter) {
        if (now - v.start > 60e3) limiter.delete(k);
      }
    }
    const item = limiter.get(key);
    if (!item || now - item.start > 60e3) {
      limiter.set(key, { start: now, count: 1 });
      return false;
    }
    item.count += 1;
    return item.count > maxPerMin;
  };

  const server = http.createServer(async (req, res) => {
    const cors = getCorsHeaders(req, allowLan);
    const sendJson = (code, body) => json(res, code, body, cors);
    try {
      const host = req.headers.host || '';
      if (!isAllowedHost(host, allowLan)) {
        return sendJson(403, { error: 'Local access only.' });
      }
      let url;
      try {
        url = new URL(req.url, `http://${host}`);
      } catch {
        return sendJson(400, { error: 'Malformed request URL.' });
      }
      const pathname = url.pathname;

      if (pathname.startsWith('/api/')) {
        if (req.method === 'OPTIONS') {
          if (!allowLan && !isAllowedOrigin(req.headers.origin, false)) {
            return sendJson(403, { error: 'Cross-origin requests are not allowed.' });
          }
          res.writeHead(204, {
            ...SECURITY_HEADERS,
            ...(allowLan ? cors : {
              'Access-Control-Allow-Origin': req.headers.origin || 'http://localhost',
              'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
              'Access-Control-Allow-Headers': 'Content-Type, Authorization'
            })
          });
          return res.end();
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return sendJson(405, { error: 'Method not allowed.' });
        }
        if (req.method === 'POST' && !isAllowedOrigin(req.headers.origin, allowLan)) {
          return sendJson(403, { error: 'Cross-origin requests are not allowed.' });
        }
        if (req.method === 'POST' && !isValidContentType(req.headers['content-type'])) {
          return sendJson(400, { error: 'Content-Type must be application/json.' });
        }
        if (req.method === 'POST' && limited(req, 120, 'post')) {
          return json(res, 429, { error: 'Too many requests. Try again in a minute.' }, { ...cors, 'Retry-After': '60' });
        }
        if (req.method === 'GET' && limited(req, 240, 'get')) {
          return json(res, 429, { error: 'Too many requests. Try again in a minute.' }, { ...cors, 'Retry-After': '60' });
        }

        const config = load();

        // Persistent Database routes
        if (pathname === '/api/db') {
          if (req.method === 'GET') {
            return sendJson(200, db.getAll());
          }
          const body = await readJson(req, res, 30e6);
          if (!body) return;
          db.saveState(body);
          return sendJson(200, { ok: true });
        }

        if (pathname === '/api/db/clear') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          db.clearChats();
          return sendJson(200, { ok: true });
        }

        // Settings routes
        if (pathname === '/api/settings') {
          if (req.method === 'GET') {
            return sendJson(200, {
              baseUrl: config.baseUrl,
              hasKey: !!config.apiKey,
              hasSearchKey: !!config.searchApiKey
            });
          }
          const body = await readJson(req, res);
          if (!body) return;
          const baseUrl = String(body.baseUrl || config.baseUrl).trim().replace(/\/+$/, '');
          const apiKey = String(body.apiKey || '').trim();
          const searchApiKey = String(body.searchApiKey || '').trim();
          if (!isValidHttpUrl(baseUrl)) {
            return sendJson(400, { error: 'Enter a valid HTTP(S) API endpoint.' });
          }
          if (baseUrl !== config.baseUrl && !apiKey && !body.clearKey) {
            return sendJson(400, { error: 'Enter the API key again when changing the endpoint.' });
          }
          save({
            ...config,
            baseUrl,
            apiKey: body.clearKey ? '' : (apiKey || config.apiKey),
            searchApiKey: body.clearSearchKey ? '' : (searchApiKey || config.searchApiKey)
          });
          return sendJson(200, { ok: true });
        }

        // List available models from configured provider
        if (pathname === '/api/models') {
          const body = req.method === 'POST' ? await readJson(req, res) : {};
          if (req.method === 'POST' && !body) return;
          const baseUrl = String(body.baseUrl || config.baseUrl).trim().replace(/\/+$/, '');
          const providedKey = String(body.apiKey || '').trim();
          if (baseUrl !== config.baseUrl && !providedKey) {
            return sendJson(400, { error: 'Enter the API key again when querying a different endpoint.' });
          }
          const apiKey = providedKey || config.apiKey;
          if (!apiKey) return sendJson(200, { models: [] });
          if (!isValidHttpUrl(baseUrl)) return sendJson(400, { error: 'Enter a valid API endpoint.' });
          const modelsResponse = await fetchWithTimeout(
            `${baseUrl}/models`,
            { headers: { Authorization: `Bearer ${apiKey}` } },
            20000
          );
          if (!modelsResponse.ok) {
            return sendJson(200, { models: [] });
          }
          const data = await modelsResponse.json().catch(() => ({}));
          const models = Array.isArray(data.data)
            ? data.data.map(item => item.id).filter(Boolean).slice(0, 200)
            : [];
          return sendJson(200, { models });
        }

        // Connection test
        if (pathname === '/api/test') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res);
          if (!body) return;
          const baseUrl = String(body.baseUrl || config.baseUrl).trim().replace(/\/+$/, '');
          const providedKey = String(body.apiKey || '').trim();
          if (baseUrl !== config.baseUrl && !providedKey) {
            return sendJson(400, { error: 'Enter the API key again when testing a different endpoint.' });
          }
          const apiKey = providedKey || config.apiKey;
          const model = String(body.model || 'openai/gpt-4o-mini').trim();
          if (!apiKey) return sendJson(400, { error: 'Add an API key in Settings.' });
          if (!isValidHttpUrl(baseUrl)) return sendJson(400, { error: 'Enter a valid API endpoint.' });

          const modelsResponse = await fetchWithTimeout(
            `${baseUrl}/models`,
            { headers: { Authorization: `Bearer ${apiKey}` } },
            20000
          );
          if (modelsResponse.ok) {
            const data = await modelsResponse.json();
            const models = Array.isArray(data.data)
              ? data.data.map(item => item.id).filter(Boolean).slice(0, 200)
              : [];
            return sendJson(200, { ok: true, models });
          }

          const chatResponse = await fetchWithTimeout(
            `${baseUrl}/chat/completions`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
              body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 4 })
            },
            20000
          );
          if (!chatResponse.ok) {
            const safeStatus = chatResponse.status >= 500 ? 503 : chatResponse.status;
            const msg = safeStatus >= 500
              ? SERVICE_UNAVAILABLE_MSG
              : (safeStatus === 429 ? 'Too many requests. Please try again later.' : `Provider rejected the request (${safeStatus}).`);
            return sendJson(safeStatus, { error: msg });
          }
          return sendJson(200, { ok: true });
        }

        // Streaming Chat (text + multimodal vision)
        if (pathname === '/api/chat') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res, 32e6);
          if (!body) return;
          if (!config.apiKey) return sendJson(400, { error: 'Add your API key in Settings → AI Providers.' });
          if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 100) {
            return sendJson(400, { error: 'Messages must be a non-empty array of up to 100 items.' });
          }
          for (const msg of body.messages) {
            if (!msg || !['system', 'user', 'assistant'].includes(msg.role) || !validateMessageContent(msg.content)) {
              return sendJson(400, { error: 'Invalid message format in request.' });
            }
          }
          if (typeof body.model !== 'string' || !body.model.trim() || body.model.length > 140) {
            return sendJson(400, { error: 'Choose a valid model.' });
          }
          const temperature = Number(body.temperature ?? 0.7);
          if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
            return sendJson(400, { error: 'Temperature must be between 0 and 2.' });
          }

          const payload = {
            model: body.model.trim(),
            messages: body.messages,
            temperature,
            stream: true
          };
          if (body.maxTokens != null) {
            const maxTokens = Math.floor(Number(body.maxTokens));
            if (Number.isFinite(maxTokens) && maxTokens >= 64 && maxTokens <= 32768) {
              payload.max_tokens = maxTokens;
            }
          }

          const abort = new AbortController();
          res.on('close', () => {
            if (!res.writableEnded) abort.abort();
          });

          const hasImages = messagesContainImages(body.messages);
          const upstream = await fetchWithTimeout(
            `${config.baseUrl}/chat/completions`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.apiKey}`
              },
              body: JSON.stringify(payload)
            },
            UPSTREAM_TIMEOUT_MS,
            abort.signal
          );

          if (!upstream.ok) {
            const rawErr = (await upstream.text()).slice(0, 400);
            const safeStatus = upstream.status >= 500 ? 503 : upstream.status;
            if (safeStatus >= 500) {
              return sendJson(safeStatus, { error: SERVICE_UNAVAILABLE_MSG });
            }
            if (safeStatus === 401 || safeStatus === 403) {
              return sendJson(safeStatus, { error: 'Provider authentication failed. Check your API key in Settings.' });
            }
            if (safeStatus === 429) {
              return sendJson(429, { error: 'Rate limit reached. Please try again in a moment.' });
            }
            const hint = hasImages && /image|vision|multimodal|content/i.test(rawErr)
              ? ' The selected model may not support image input. Switch to a vision-capable model (e.g. openai/gpt-4o-mini, openai/gpt-4o, google/gemini-2.0-flash-001, anthropic/claude-3.5-sonnet).'
              : '';
            return sendJson(safeStatus, {
              error: `Provider error (${safeStatus}).${hint}`
            });
          }

          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-store',
            Connection: 'keep-alive',
            ...SECURITY_HEADERS,
            ...cors
          });
          try {
            for await (const chunk of upstream.body) {
              if (res.destroyed || res.writableEnded) break;
              if (!res.write(chunk)) {
                await new Promise(resolve => {
                  res.once('drain', resolve);
                  res.once('close', resolve);
                });
              }
            }
          } catch (streamErr) {
            if (!res.destroyed && !res.writableEnded) {
              res.write(`data: ${JSON.stringify({ error: { message: 'Stream interrupted. Please try again.' } })}\n\n`);
            }
          }
          return res.end();
        }

        // File extraction & image validation
        if (pathname === '/api/extract') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res, 25e6);
          if (!body) return;
          try {
            const result = await processUploadedFile({
              name: body.name,
              type: body.type,
              dataUrl: body.dataUrl
            });
            return sendJson(200, result);
          } catch (err) {
            return sendJson(400, { error: sanitizeClientError(err, 'Could not process uploaded file.') });
          }
        }

        // File Generation (.xlsx, .docx, .pdf, .pptx, .csv, .txt, .md, .json, .py, .html, .css, .js)
        if (pathname === '/api/generate-file') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res, 15e6);
          if (!body) return;
          try {
            const result = await generateFile({
              format: body.format,
              filename: body.filename,
              title: body.title,
              content: body.content,
              sheets: body.sheets,
              template: body.template
            });
            return sendJson(200, result);
          } catch (err) {
            return sendJson(400, { error: sanitizeClientError(err, 'Could not generate file.') });
          }
        }

        // Image Generation (OpenAI-compatible /images/generations endpoint)
        if (pathname === '/api/generate-image') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res);
          if (!body) return;
          const prompt = String(body.prompt || '').trim().slice(0, 2000);
          if (!prompt) return sendJson(400, { error: 'Enter an image prompt.' });
          if (!config.apiKey) return sendJson(400, { error: 'Add your API key in Settings → AI Providers.' });
          const imgModel = String(body.model || 'dall-e-3').trim();
          const size = String(body.size || '1024x1024').trim();
          const imgRes = await fetchWithTimeout(
            `${config.baseUrl}/images/generations`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.apiKey}`
              },
              body: JSON.stringify({ model: imgModel, prompt, n: 1, size })
            },
            60000
          );
          if (!imgRes.ok) {
            const safeStatus = imgRes.status >= 500 ? 503 : imgRes.status;
            return sendJson(safeStatus, {
              error: safeStatus >= 500
                ? SERVICE_UNAVAILABLE_MSG
                : `Image generation not available on current provider (${safeStatus}).`
            });
          }
          const imgData = await imgRes.json();
          const item = imgData?.data?.[0];
          if (!item) return sendJson(502, { error: 'Provider returned no image data.' });
          return sendJson(200, {
            url: item.url || (item.b64_json ? `data:image/png;base64,${item.b64_json}` : ''),
            revisedPrompt: item.revised_prompt || prompt
          });
        }

        // Audio Transcription (OpenAI-compatible /audio/transcriptions)
        if (pathname === '/api/transcribe') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res, 15e6);
          if (!body) return;
          const audioBase64 = String(body.audioBase64 || '').trim();
          const mimeType = String(body.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
          const language = String(body.language || 'en').trim().slice(0, 12);
          if (!audioBase64) return sendJson(400, { error: 'No audio data received.' });
          if (!config.apiKey) {
            return sendJson(400, { error: 'Audio recorded! Add an OpenAI/Whisper-compatible API key in Settings → AI Providers to transcribe voice.' });
          }
          const audioBuffer = Buffer.from(audioBase64, 'base64');
          if (!audioBuffer.length) return sendJson(400, { error: 'Recorded audio is empty.' });
          const ext = mimeType.includes('mp4') ? 'mp4' : (mimeType.includes('ogg') ? 'ogg' : 'webm');
          const form = new FormData();
          form.append('file', new Blob([audioBuffer], { type: mimeType }), `voice.${ext}`);
          form.append('model', 'whisper-1');
          if (language) form.append('language', language);
          const trRes = await fetchWithTimeout(
            `${config.baseUrl}/audio/transcriptions`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${config.apiKey}` },
              body: form
            },
            60000
          );
          if (!trRes.ok) {
            const safeStatus = trRes.status >= 500 ? 503 : trRes.status;
            return sendJson(safeStatus, {
              error: safeStatus >= 500
                ? SERVICE_UNAVAILABLE_MSG
                : `Voice transcription is not available on the current provider (${safeStatus}). Switch to an OpenAI-compatible provider supporting /audio/transcriptions (Whisper).`
            });
          }
          const trData = await trRes.json().catch(() => ({}));
          return sendJson(200, { text: String(trData.text || '').trim() });
        }

        // Web Research (Tavily)
        if (pathname === '/api/research') {
          if (req.method !== 'POST') return sendJson(405, { error: 'Method not allowed.' });
          const body = await readJson(req, res);
          if (!body) return;
          const query = String(body.query || '').trim().slice(0, 2000);
          if (!query) return sendJson(400, { error: 'Enter a research topic.' });
          if (!config.searchApiKey) {
            return sendJson(400, { error: 'Add a Tavily API key in Settings → AI Providers.' });
          }
          const research = await fetchWithTimeout(
            'https://api.tavily.com/search',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                api_key: config.searchApiKey,
                query,
                search_depth: 'advanced',
                include_answer: true,
                include_raw_content: false,
                max_results: 5
              })
            },
            30000
          );
          if (!research.ok) {
            const safeStatus = research.status >= 500 ? 503 : research.status;
            return sendJson(safeStatus, {
              error: safeStatus >= 500 ? SERVICE_UNAVAILABLE_MSG : `Search provider error (${safeStatus}).`
            });
          }
          const data = await research.json();
          const sources = Array.isArray(data.results)
            ? data.results.map(result => ({ title: result.title, url: result.url, content: result.content }))
            : [];
          const answer = data.answer || sources.map(s => `${s.title}\n${s.content}`).join('\n\n');
          return sendJson(200, { answer, sources });
        }

        return sendJson(404, { error: 'API route not found.' });
      }

      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });

      let relative = 'index.html';
      if (/(?:^|[\\/])\.\.(?:[\\/]|$)|%2e%2e/i.test(req.url)) {
        return json(res, 403, { error: 'Invalid path.' });
      }
      if (pathname !== '/') {
        try {
          relative = decodeURIComponent(pathname.slice(1));
        } catch {
          return json(res, 400, { error: 'Malformed URL path.' });
        }
      }
      if (relative.includes('\0')) return json(res, 400, { error: 'Invalid path.' });
      let file = path.resolve(staticDir, relative);
      if (!file.startsWith(staticDir + path.sep) && file !== staticDir) {
        return json(res, 403, { error: 'Invalid path.' });
      }
      const stat = fs.existsSync(file) ? fs.statSync(file) : null;
      if (!stat || stat.isDirectory()) {
        file = path.join(staticDir, 'index.html');
      }
      const cacheKey = file;
      let cached = staticCache.get(cacheKey);
      const currentMtime = stat && !stat.isDirectory() ? stat.mtimeMs : fs.statSync(file).mtimeMs;
      if (!cached || cached.mtime !== currentMtime) {
        const data = fs.readFileSync(file);
        const etag = `"${data.length.toString(16)}-${Math.floor(currentMtime).toString(16)}"`;
        cached = {
          data,
          etag,
          mtime: currentMtime,
          contentType: types[path.extname(file).toLowerCase()] || 'application/octet-stream'
        };
        staticCache.set(cacheKey, cached);
      }
      const isHashedAsset = pathname.startsWith('/assets/');
      const cacheControl = isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : (path.extname(file).toLowerCase() === '.html' || pathname === '/sw.js'
            ? 'no-cache'
            : 'public, max-age=3600');
      if (req.headers['if-none-match'] === cached.etag) {
        res.writeHead(304, { ETag: cached.etag, 'Cache-Control': cacheControl, ...SECURITY_HEADERS });
        return res.end();
      }
      res.writeHead(200, {
        'Content-Type': cached.contentType,
        'Content-Length': cached.data.length,
        ETag: cached.etag,
        'Cache-Control': cacheControl,
        'Content-Security-Policy': CSP_HEADER,
        ...SECURITY_HEADERS
      });
      res.end(cached.data);
    } catch (error) {
      if (res.headersSent) return res.end();
      const isAbort = error?.name === 'AbortError' || /timed out/i.test(error?.message || '');
      const statusCode = isAbort ? 504 : (error?.code === 'ENOENT' ? 404 : 503);
      json(res, statusCode, {
        error: statusCode === 404 ? 'Not found.' : SERVICE_UNAVAILABLE_MSG
      });
    }
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.requestTimeout = 120000;

  return new Promise((resolve, reject) =>
    server.once('error', reject).listen(port, bindHost, () => resolve(server))
  );
}

module.exports = start;
if (require.main === module) {
  process.on('unhandledRejection', () => {});
  process.on('uncaughtException', () => {
    process.stderr.write('Service temporarily unavailable. Please try again later.\n');
    process.exit(1);
  });
  start({ port: Number(process.env.PORT) || 3000 })
    .then(server => console.log(`Mashal AI: http://localhost:${server.address().port}`))
    .catch(() => {
      process.stderr.write('Service temporarily unavailable. Please try again later.\n');
      process.exit(1);
    });
}
