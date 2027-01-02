import { DEFAULT_PREFS, PROMPTS, STORAGE_KEYS, mergePrefs } from './data.js';
import {
  copyText,
  createThinkStreamParser,
  readStore,
  writeStore
} from './utils.js';

const TEXT_MIME_MAP = {
  csv: 'text/csv; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  json: 'application/json; charset=utf-8',
  py: 'text/x-python; charset=utf-8',
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8'
};

const CODE_EXTS = new Set([
  'py', 'js', 'jsx', 'ts', 'tsx', 'html', 'htm', 'css',
  'java', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'c',
  'sql', 'php', 'xml', 'sh', 'yaml', 'yml'
]);

const TEXT_DOC_EXTS = new Set(['txt', 'csv', 'json', 'md']);
const BINARY_DOC_EXTS = new Set(['pdf', 'docx', 'doc', 'xlsx', 'xls', 'zip']);

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function isNativeAndroid() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === 'android');
}

export function getServerUrl() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.serverUrl) || '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setServerUrl(url) {
  const raw = String(url || '').trim().replace(/\/+$/, '');
  let normalized = '';
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        normalized = parsed.origin + parsed.pathname.replace(/\/+$/, '');
      }
    } catch {
      normalized = '';
    }
  }
  try {
    if (!normalized) {
      localStorage.removeItem(STORAGE_KEYS.serverUrl);
    } else {
      localStorage.setItem(STORAGE_KEYS.serverUrl, normalized);
    }
  } catch {
    // Ignore storage write errors
  }
  return normalized;
}

export function getMode() {
  if (!isNativeAndroid()) return 'web';
  return getServerUrl() ? 'android-connected' : 'android-standalone';
}

function getMobileProvider() {
  if (!isNativeAndroid()) return { baseUrl: DEFAULT_PREFS.baseUrl, apiKey: '', searchApiKey: '' };
  const stored = readStore(STORAGE_KEYS.mobileProvider, null);
  return {
    baseUrl: String(stored?.baseUrl || DEFAULT_PREFS.baseUrl).trim().replace(/\/+$/, ''),
    apiKey: String(stored?.apiKey || '').trim(),
    searchApiKey: String(stored?.searchApiKey || '').trim()
  };
}

function saveMobileProvider(next) {
  if (!isNativeAndroid()) return;
  writeStore(STORAGE_KEYS.mobileProvider, next);
}

function resolveApiUrl(endpoint) {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (getMode() === 'android-connected') {
    return `${getServerUrl()}${path}`;
  }
  return path;
}

export const SERVICE_UNAVAILABLE_MSG = 'Service temporarily unavailable. Please try again later.';
const DEFAULT_FETCH_TIMEOUT_MS = 30000;

function isSensitiveServerText(text) {
  return /[a-zA-Z]:\\|\/(?:home|usr|var|etc|tmp|app|node_modules)\/|at\s+\S+\s+\(|ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|sk-[a-zA-Z0-9_-]{8,}|tvly-[a-zA-Z0-9_-]{8,}|mongodb(\+srv)?:|postgres(ql)?:|mysql:|redis:|<html|<!doctype/i.test(String(text || ''));
}

function messageForStatus(status, serverMsg = '', fallbackMessage = SERVICE_UNAVAILABLE_MSG) {
  if (status >= 500 || status === 0) return SERVICE_UNAVAILABLE_MSG;
  if (status === 429) return 'Too many requests. Please try again later.';
  if (serverMsg && !isSensitiveServerText(serverMsg)) return String(serverMsg).slice(0, 220);
  if (status === 401 || status === 403) return 'Request was not authorized. Please check your configuration.';
  if (status === 404) return 'Requested resource was not found.';
  if (status === 400) return 'Invalid request. Please check your input and try again.';
  return fallbackMessage || SERVICE_UNAVAILABLE_MSG;
}

async function safeFetch(url, options = {}, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      const abortErr = new Error('Request cancelled');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      const abortErr = new Error('Request cancelled');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    throw new Error(SERVICE_UNAVAILABLE_MSG);
  } finally {
    if (timer) clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function parseJsonResponse(res, fallbackMessage = SERVICE_UNAVAILABLE_MSG) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(messageForStatus(res.status, data?.error || data?.message || '', fallbackMessage));
  }
  return data;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64Utf8(base64) {
  const bytes = base64ToBytes(base64);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function safeBaseName(name, fallback = 'mashal-ai-file') {
  const tail = String(name || fallback).split(/[\\/]/).pop() || fallback;
  const cleaned = tail
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim();
  return (cleaned || fallback).slice(0, 120);
}

function chunkTextLocal(text, maxChars = 60000) {
  const value = String(text || '');
  if (value.length <= maxChars) return value;
  const head = value.slice(0, Math.floor(maxChars * 0.7));
  const tail = value.slice(-Math.floor(maxChars * 0.2));
  const omitted = value.length - head.length - tail.length;
  return `${head}\n\n[... ${omitted.toLocaleString()} characters omitted from middle for context limit ...]\n\n${tail}`;
}

export const api = {
  isNativeAndroid,
  getServerUrl,
  setServerUrl,
  getMode,

  async getDb() {
    if (getMode() === 'android-standalone') {
      return {
        chats: readStore(STORAGE_KEYS.chats, []),
        prefs: mergePrefs(readStore(STORAGE_KEYS.prefs, DEFAULT_PREFS)),
        memories: readStore(STORAGE_KEYS.memories, []),
        folders: readStore(STORAGE_KEYS.folders, ['Personal', 'Work']),
        templates: readStore(STORAGE_KEYS.prompts, PROMPTS)
      };
    }
    const res = await safeFetch(resolveApiUrl('/api/db'));
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async saveDb(db) {
    if (getMode() === 'android-standalone') {
      if (Array.isArray(db?.chats)) writeStore(STORAGE_KEYS.chats, db.chats);
      if (db?.prefs && typeof db.prefs === 'object') writeStore(STORAGE_KEYS.prefs, db.prefs);
      if (Array.isArray(db?.memories)) writeStore(STORAGE_KEYS.memories, db.memories);
      if (Array.isArray(db?.folders)) writeStore(STORAGE_KEYS.folders, db.folders);
      if (Array.isArray(db?.templates)) writeStore(STORAGE_KEYS.prompts, db.templates);
      return { ok: true };
    }
    const res = await safeFetch(resolveApiUrl('/api/db'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(db || {})
    });
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async clearDb() {
    if (getMode() === 'android-standalone') {
      writeStore(STORAGE_KEYS.chats, []);
      return { ok: true };
    }
    const res = await safeFetch(resolveApiUrl('/api/db/clear'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async clearAllLocalData() {
    const mode = getMode();
    const serverUrl = getServerUrl();
    try {
      localStorage.clear();
    } catch {
      // Ignore storage clear errors
    }
    if (mode !== 'android-standalone') {
      const clearUrl = mode === 'android-connected' && serverUrl
        ? `${serverUrl}/api/db/clear`
        : '/api/db/clear';
      await fetch(clearUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      }).catch(() => {});
    }
    return { ok: true };
  },

  async getSettings() {
    const mode = getMode();
    if (mode === 'android-standalone') {
      const cfg = getMobileProvider();
      return {
        baseUrl: cfg.baseUrl,
        hasKey: Boolean(cfg.apiKey),
        hasSearchKey: Boolean(cfg.searchApiKey),
        mode,
        serverUrl: ''
      };
    }
    const res = await safeFetch(resolveApiUrl('/api/settings'));
    const data = await parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
    return {
      ...data,
      mode,
      serverUrl: getServerUrl()
    };
  },

  async saveSettings(settings = {}) {
    if (isNativeAndroid() && settings.serverUrl !== undefined) {
      setServerUrl(settings.serverUrl);
    }
    const mode = getMode();
    if (mode === 'android-standalone') {
      const current = getMobileProvider();
      const baseUrl = String(settings.baseUrl || current.baseUrl || DEFAULT_PREFS.baseUrl).trim().replace(/\/+$/, '');
      const apiKey = settings.clearKey
        ? ''
        : (String(settings.apiKey || '').trim() || current.apiKey);
      const searchApiKey = settings.clearSearchKey
        ? ''
        : (String(settings.searchApiKey || '').trim() || current.searchApiKey);
      saveMobileProvider({ baseUrl, apiKey, searchApiKey });
      return { ok: true, mode };
    }
    const res = await safeFetch(resolveApiUrl('/api/settings'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: settings.baseUrl,
        apiKey: settings.apiKey,
        searchApiKey: settings.searchApiKey,
        clearKey: settings.clearKey,
        clearSearchKey: settings.clearSearchKey
      })
    });
    const data = await parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
    return { ...data, mode };
  },

  async testProvider(payload = {}) {
    if (getMode() === 'android-standalone') {
      const cfg = getMobileProvider();
      const baseUrl = String(payload.baseUrl || cfg.baseUrl).trim().replace(/\/+$/, '');
      const isChangingEndpoint = baseUrl !== cfg.baseUrl;
      const providedKey = String(payload.apiKey || '').trim();
      if (isChangingEndpoint && !providedKey) {
        throw new Error('Enter the API key again when testing a different endpoint.');
      }
      const apiKey = providedKey || cfg.apiKey;
      const model = String(payload.model || DEFAULT_PREFS.model).trim();
      if (!apiKey) throw new Error('Add an API key in Settings → AI Providers.');
      const modelsRes = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (modelsRes.ok) {
        const data = await modelsRes.json().catch(() => ({}));
        const models = Array.isArray(data.data)
          ? data.data.map(item => item.id).filter(Boolean).slice(0, 200)
          : [];
        return { ok: true, models };
      }
      const chatRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          max_tokens: 4
        })
      });
      if (!chatRes.ok) {
        throw new Error(messageForStatus(chatRes.status, '', SERVICE_UNAVAILABLE_MSG));
      }
      return { ok: true, models: [] };
    }
    const res = await safeFetch(resolveApiUrl('/api/test'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async listModels() {
    if (getMode() === 'android-standalone') {
      const cfg = getMobileProvider();
      if (!cfg.apiKey) return { models: [] };
      const res = await fetch(`${cfg.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${cfg.apiKey}` }
      });
      if (!res.ok) return { models: [] };
      const data = await res.json().catch(() => ({}));
      const models = Array.isArray(data.data)
        ? data.data.map(item => item.id).filter(Boolean).slice(0, 200)
        : [];
      return { models };
    }
    const res = await safeFetch(resolveApiUrl('/api/models'));
    if (!res.ok) return { models: [] };
    return res.json().catch(() => ({ models: [] }));
  },

  async streamChat({ model, messages, temperature, maxTokens, signal, onChunk }) {
    const mode = getMode();
    let response;
    if (mode === 'android-standalone') {
      const cfg = getMobileProvider();
      if (!cfg.apiKey) {
        throw new Error('Add your API key in Settings → AI Providers.');
      }
      const payload = {
        model: String(model || DEFAULT_PREFS.model).trim(),
        messages,
        temperature: Number(temperature ?? 0.7),
        stream: true
      };
      if (maxTokens != null) {
        const parsedMax = Math.floor(Number(maxTokens));
        if (Number.isFinite(parsedMax) && parsedMax >= 64 && parsedMax <= 32768) {
          payload.max_tokens = parsedMax;
        }
      }
      response = await safeFetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify(payload)
      }, 95000);
    } else {
      response = await safeFetch(resolveApiUrl('/api/chat'), {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, temperature, maxTokens, messages })
      }, 95000);
    }

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(messageForStatus(response.status, errJson?.error || errJson?.message || '', SERVICE_UNAVAILABLE_MSG));
    }

    if (!response.body) {
      throw new Error('Streaming response body is unavailable.');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createThinkStreamParser();
    const startedAt = nowMs();
    let thoughtDurationMs = 0;
    let firstContentRecorded = false;
    let buffer = '';
    const MAX_SSE_BUFFER = 2 * 1024 * 1024;
    let latestState = { content: '', thoughtText: '', thoughtDurationMs: 0, isThinking: false };
    let rafId = null;
    let dirty = false;

    const flush = () => {
      rafId = null;
      if (dirty) {
        dirty = false;
        onChunk?.(latestState);
      }
    };

    const scheduleFlush = () => {
      dirty = true;
      if (rafId == null) {
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(flush);
        } else {
          flush();
        }
      }
    };

    const processLine = line => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let chunk;
      try {
        chunk = JSON.parse(payload);
      } catch {
        return; // Ignore partial/non-JSON SSE comments
      }
      if (chunk?.error) {
        const msg = typeof chunk.error === 'string' ? chunk.error : (chunk.error.message || 'Upstream stream error.');
        throw new Error(msg);
      }
      const delta = chunk?.choices?.[0]?.delta;
      if (!delta) return;
      const contentDelta = typeof delta.content === 'string' ? delta.content : '';
      const reasoningDelta = typeof delta.reasoning_content === 'string'
        ? delta.reasoning_content
        : (typeof delta.reasoning === 'string' ? delta.reasoning : '');
      if (!contentDelta && !reasoningDelta) return;

      const parsed = parser.push({ contentDelta, reasoningDelta });
      const elapsed = Math.max(100, Math.round(nowMs() - startedAt));
      if (parsed.isThinking) {
        thoughtDurationMs = elapsed;
      } else if (!firstContentRecorded && parsed.content.length > 0) {
        firstContentRecorded = true;
        thoughtDurationMs = elapsed;
      }

      latestState = {
        content: parsed.content,
        thoughtText: parsed.thoughtText,
        thoughtDurationMs,
        isThinking: parsed.isThinking
      };
      scheduleFlush();
    };

    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > MAX_SSE_BUFFER) {
          throw new Error('Response stream exceeded buffer limit.');
        }
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) processLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);
    } finally {
      if (rafId != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      try { await reader.cancel(); } catch {}
      try { reader.releaseLock(); } catch {}
    }

    if (signal?.aborted) {
      const abortErr = new Error('Stream aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    const finalParsed = parser.finish();
    if (!thoughtDurationMs) {
      thoughtDurationMs = Math.max(100, Math.round(nowMs() - startedAt));
    }
    const finalState = {
      content: finalParsed.content,
      thoughtText: finalParsed.thoughtText,
      thoughtDurationMs,
      isThinking: false
    };
    onChunk?.(finalState);
    return finalState;
  },

  async transcribeAudio({ audioBase64, mimeType = 'audio/webm', language = 'en' } = {}) {
    if (!audioBase64) throw new Error('No audio data received.');
    if (getMode() === 'android-standalone') {
      const cfg = getMobileProvider();
      if (!cfg.apiKey) {
        throw new Error('Add an OpenAI/Whisper-compatible API key in Settings → AI Providers to transcribe voice.');
      }
      const bytes = base64ToBytes(audioBase64);
      const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
      const ext = cleanMime.includes('mp4') ? 'mp4' : (cleanMime.includes('ogg') ? 'ogg' : 'webm');
      const form = new FormData();
      form.append('file', new Blob([bytes], { type: cleanMime }), `voice.${ext}`);
      form.append('model', 'whisper-1');
      if (language) form.append('language', language);
      const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: form
      });
      if (!res.ok) {
        throw new Error(`Voice transcription unavailable on current provider (${res.status}).`);
      }
      const data = await res.json().catch(() => ({}));
      return { text: String(data.text || '').trim() };
    }
    const res = await safeFetch(resolveApiUrl('/api/transcribe'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, mimeType, language })
    }, 65000);
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async research({ query, signal } = {}) {
    const q = String(query || '').trim().slice(0, 2000);
    if (!q) throw new Error('Enter a research topic.');

    if (getMode() === 'android-standalone') {
      const cfg = getMobileProvider();
      if (!cfg.searchApiKey) {
        throw new Error('Add a Tavily API key in Settings → AI Providers.');
      }
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: cfg.searchApiKey,
          query: q,
          search_depth: 'advanced',
          include_answer: true,
          include_raw_content: false,
          max_results: 5
        })
      });
      if (!res.ok) throw new Error(`Search provider error ${res.status}.`);
      const data = await res.json();
      const sources = Array.isArray(data.results)
        ? data.results.map(r => ({ title: r.title, url: r.url, content: r.content }))
        : [];
      const answer = data.answer || sources.map(s => `${s.title}\n${s.content}`).join('\n\n');
      return { answer, sources };
    }

    const res = await safeFetch(resolveApiUrl('/api/research'), {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q })
    }, 35000);
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async generateImage(payload = {}) {
    const prompt = String(payload.prompt || '').trim().slice(0, 2000);
    if (!prompt) throw new Error('Enter an image prompt.');

    if (getMode() === 'android-standalone') {
      const cfg = getMobileProvider();
      if (!cfg.apiKey) throw new Error('Add your API key in Settings → AI Providers.');
      const res = await fetch(`${cfg.baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model: String(payload.model || 'dall-e-3').trim(),
          prompt,
          n: 1,
          size: String(payload.size || '1024x1024').trim()
        })
      });
      if (!res.ok) {
        throw new Error(messageForStatus(res.status, '', SERVICE_UNAVAILABLE_MSG));
      }
      const imgData = await res.json();
      const item = imgData?.data?.[0];
      if (!item) throw new Error(SERVICE_UNAVAILABLE_MSG);
      return {
        url: item.url || (item.b64_json ? `data:image/png;base64,${item.b64_json}` : ''),
        revisedPrompt: item.revised_prompt || prompt
      };
    }

    const res = await safeFetch(resolveApiUrl('/api/generate-image'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 65000);
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async extractFile({ name, type, mimeType, dataBase64, dataUrl, size } = {}) {
    const resolvedMime = String(type || mimeType || 'application/octet-stream');
    const resolvedDataUrl = dataUrl || (dataBase64 ? `data:${resolvedMime};base64,${dataBase64}` : '');

    if (getMode() === 'android-standalone') {
      const safeName = String(name || 'file').split(/[\\/]/).pop() || 'file';
      const ext = (safeName.includes('.') ? safeName.split('.').pop() : '').toLowerCase();
      const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(resolvedDataUrl);
      if (!match || !match[2]) throw new Error('Invalid file encoding.');
      const mime = (match[1] || resolvedMime).toLowerCase();
      const base64Body = match[3];
      const byteSize = Number(size || Math.floor((base64Body.length * 3) / 4));

      if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
        return { kind: 'image', name: safeName, mime, size: byteSize, dataUrl: resolvedDataUrl };
      }
      if (BINARY_DOC_EXTS.has(ext)) {
        throw new Error(`Binary .${ext} extraction on Android requires connecting to a Mashal AI Server URL in Settings → AI Providers.`);
      }
      if (!CODE_EXTS.has(ext) && !TEXT_DOC_EXTS.has(ext)) {
        throw new Error(`Unsupported file type (.${ext || mime}).`);
      }

      let text = decodeBase64Utf8(base64Body);
      if (ext === 'json') {
        try { text = JSON.stringify(JSON.parse(text), null, 2); } catch {}
      }
      return {
        kind: CODE_EXTS.has(ext) ? 'code' : 'document',
        name: safeName,
        ext,
        mime,
        size: byteSize,
        text: chunkTextLocal(text.slice(0, 120000), 60000),
        truncated: text.length > 60000
      };
    }

    const res = await safeFetch(resolveApiUrl('/api/extract'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, type: resolvedMime, dataUrl: resolvedDataUrl })
    }, 45000);
    return parseJsonResponse(res, `Failed to process ${name || 'file'}`);
  },

  async generateFile(payload = {}) {
    if (getMode() === 'android-standalone') {
      const fmt = String(payload.format || 'txt').toLowerCase().replace(/^\./, '');
      const mime = TEXT_MIME_MAP[fmt];
      if (!mime) {
        throw new Error(`Generating .${fmt} files on Android requires connecting to a Mashal AI Server URL in Settings → AI Providers.`);
      }
      const base = safeBaseName(payload.filename || payload.title || 'mashal-ai-file');
      const bytes = new TextEncoder().encode(String(payload.content || ''));
      return {
        filename: `${base}.${fmt}`,
        mime,
        base64: bytesToBase64(bytes)
      };
    }

    const res = await safeFetch(resolveApiUrl('/api/generate-file'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 45000);
    return parseJsonResponse(res, SERVICE_UNAVAILABLE_MSG);
  },

  async downloadBase64File(filename, mime, base64) {
    const bytes = base64ToBytes(base64);
    const cleanMime = String(mime || 'application/octet-stream').split(';')[0].trim();

    if (isNativeAndroid() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([bytes], filename, { type: cleanMime });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: filename, files: [file] });
          return { method: 'share' };
        }
      } catch (err) {
        if (err?.name === 'AbortError') return { method: 'cancelled' };
      }
    }

    if (isNativeAndroid()) {
      const link = document.createElement('a');
      link.href = `data:${cleanMime};base64,${base64}`;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return { method: 'data-uri' };
    }

    const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { method: 'blob' };
  },

  async shareOrDownloadText({ filename = 'mashal-export.md', content = '', mimeType = 'text/markdown;charset=utf-8' } = {}) {
    const text = String(content ?? '');
    const cleanMime = String(mimeType).split(';')[0].trim();

    if (isNativeAndroid() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([text], filename, { type: cleanMime });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ title: filename, files: [file] });
          return { ok: true, method: 'share-file' };
        }
        await navigator.share({ title: filename, text });
        return { ok: true, method: 'share-text' };
      } catch (err) {
        if (err?.name === 'AbortError') return { ok: false, method: 'cancelled' };
      }
    }

    if (isNativeAndroid()) {
      try {
        const link = document.createElement('a');
        link.href = `data:${cleanMime};charset=utf-8,${encodeURIComponent(text)}`;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return { ok: true, method: 'data-uri' };
      } catch {
        await copyText(text);
        return { ok: true, method: 'clipboard' };
      }
    }

    const blob = new Blob([text], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 800);
    return { ok: true, method: 'blob' };
  }
};

export default api;
