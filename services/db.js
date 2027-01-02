const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_DB = {
  chats: [],
  prefs: null,
  memories: [],
  folders: ['Personal', 'Work'],
  templates: null
};

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeObject(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(item => sanitizeObject(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    out[k] = sanitizeObject(v, depth + 1);
  }
  return out;
}

function createDb(dir) {
  const dbPath = path.join(dir, 'mashal-db.json');

  const ensureDir = () => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  };

  const read = () => {
    try {
      if (!fs.existsSync(dbPath)) return { ...DEFAULT_DB };
      const raw = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        chats: Array.isArray(parsed.chats) ? sanitizeObject(parsed.chats) : [],
        prefs: parsed.prefs && typeof parsed.prefs === 'object' && !Array.isArray(parsed.prefs)
          ? sanitizeObject(parsed.prefs)
          : null,
        memories: Array.isArray(parsed.memories) ? sanitizeObject(parsed.memories) : [],
        folders: Array.isArray(parsed.folders) ? parsed.folders.filter(f => typeof f === 'string').slice(0, 100) : ['Personal', 'Work'],
        templates: Array.isArray(parsed.templates) ? sanitizeObject(parsed.templates) : null
      };
    } catch {
      return { ...DEFAULT_DB };
    }
  };

  const write = data => {
    ensureDir();
    const tmp = `${dbPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, dbPath);
    } catch (err) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
      throw err;
    }
  };

  const update = fn => {
    const current = read();
    const next = fn(current) || current;
    write(next);
    return next;
  };

  return {
    dbPath,
    getAll: () => read(),
    saveState: patch => {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new Error('Invalid database payload.');
      }
      return update(db => ({
        ...db,
        ...(Array.isArray(patch.chats) ? { chats: sanitizeObject(patch.chats.slice(0, 2000)) } : {}),
        ...(patch.prefs && typeof patch.prefs === 'object' && !Array.isArray(patch.prefs)
          ? { prefs: sanitizeObject(patch.prefs) }
          : {}),
        ...(Array.isArray(patch.memories) ? { memories: sanitizeObject(patch.memories.slice(0, 1000)) } : {}),
        ...(Array.isArray(patch.folders)
          ? { folders: patch.folders.filter(f => typeof f === 'string').slice(0, 100) }
          : {}),
        ...(Array.isArray(patch.templates) ? { templates: sanitizeObject(patch.templates.slice(0, 500)) } : {})
      }));
    },
    clearChats: () => update(db => ({ ...db, chats: [] })),
    upsertChat: chat => {
      if (!chat || typeof chat !== 'object' || typeof chat.id !== 'string' || !chat.id.trim()) {
        throw new Error('Invalid chat record.');
      }
      const safeChat = sanitizeObject(chat);
      return update(db => {
        const idx = db.chats.findIndex(c => c.id === safeChat.id);
        const chats = [...db.chats];
        if (idx >= 0) chats[idx] = safeChat;
        else chats.unshift(safeChat);
        return { ...db, chats };
      });
    },
    deleteChat: id => update(db => ({ ...db, chats: db.chats.filter(c => c.id !== String(id || '')) })),
    searchChats: query => {
      const q = String(query || '').toLowerCase().slice(0, 200);
      const { chats } = read();
      if (!q) return chats;
      return chats.filter(c =>
        `${c.title || ''} ${(c.messages || []).map(m => typeof m.content === 'string' ? m.content : '').join(' ')}`
          .toLowerCase()
          .includes(q)
      );
    }
  };
}

module.exports = { createDb, sanitizeObject };
