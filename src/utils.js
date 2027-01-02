export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const ACCEPT_IMAGES = '.png,.jpg,.jpeg,.webp,.gif';
export const ACCEPT_DOCS = '.pdf,.docx,.doc,.txt,.csv,.xlsx,.xls,.json,.md,.zip';
export const ACCEPT_CODE = '.py,.js,.jsx,.ts,.tsx,.html,.htm,.css,.java,.cpp,.cc,.cxx,.h,.hpp,.c,.sql,.php,.xml,.sh,.yaml,.yml';
export const ACCEPT_ALL = `${ACCEPT_IMAGES},${ACCEPT_DOCS},${ACCEPT_CODE}`;

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const DOC_EXT_RE = /\.(pdf|docx?|txt|csv|xlsx?|json|md|zip)$/i;
const CODE_EXT_RE = /\.(py|jsx?|tsx?|html?|css|java|cpp|cc|cxx|hpp?|c|sql|php|xml|sh|ya?ml)$/i;

export const classifyFile = file => {
  const name = String(file?.name || '');
  const type = String(file?.type || '').toLowerCase();
  if (type.startsWith('image/') || IMAGE_EXT_RE.test(name)) return 'image';
  if (CODE_EXT_RE.test(name)) return 'code';
  if (DOC_EXT_RE.test(name)) return 'document';
  return 'unsupported';
};

export const isImageFile = file => classifyFile(file) === 'image';

export const formatFileSize = bytes => {
  const size = Number(bytes || 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatBytes = formatFileSize;

export const readStore = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};

export const writeStore = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota errors are surfaced by callers if needed.
  }
};

export const download = (name, content, type = 'text/plain') => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
};

export const downloadText = (name, content, type = 'text/plain;charset=utf-8') => {
  download(name, content, type);
};

export const copyText = async text => {
  const str = String(text ?? '');
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(str);
    return true;
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
  return false;
};

export const fileToDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

export const normalizeTimestamp = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? parsed : Date.now();
};

export const formatTime = value => new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit'
}).format(new Date(normalizeTimestamp(value)));

export const formatDate = value => new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric'
}).format(new Date(normalizeTimestamp(value)));

export const getExtensionForLanguage = lang => {
  const map = {
    javascript: 'js', js: 'js', jsx: 'jsx', typescript: 'ts', ts: 'ts', tsx: 'tsx',
    python: 'py', py: 'py', cpp: 'cpp', c: 'c', java: 'java', php: 'php',
    sql: 'sql', html: 'html', markup: 'html', xml: 'xml', css: 'css',
    json: 'json', bash: 'sh', sh: 'sh', shell: 'sh', yaml: 'yml', yml: 'yml',
    markdown: 'md', md: 'md', csv: 'csv'
  };
  return map[String(lang || '').toLowerCase()] || 'txt';
};

export const inferChatTitle = (text, files = []) => {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (cleaned) {
    return cleaned.length > 44 ? `${cleaned.slice(0, 41).trimEnd()}...` : cleaned;
  }
  const firstFile = Array.isArray(files) ? files[0]?.name : '';
  return firstFile ? String(firstFile).slice(0, 44) : 'New conversation';
};

export const chatPreview = chat => {
  const last = Array.isArray(chat?.messages) ? chat.messages[chat.messages.length - 1] : null;
  if (!last) return '';
  const text = String(last.displayContent ?? last.content ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 90 ? `${text.slice(0, 87)}...` : text;
};

export const buildChatContext = (messages = [], maxMessages = 40) => {
  if (!Array.isArray(messages)) return [];
  return messages.slice(-Math.max(1, maxMessages));
};

export const extractCodeBlocks = markdown => {
  const blocks = [];
  const re = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let match;
  while ((match = re.exec(String(markdown || ''))) !== null) {
    blocks.push({ lang: (match[1] || 'text').toLowerCase(), code: match[2].trimEnd() });
  }
  return blocks;
};

export const buildMarkdownExport = chat => {
  if (!chat) return '';
  const title = chat.title || 'Mashal AI Conversation';
  const lines = [`# ${title}`, ''];
  for (const m of chat.messages || []) {
    const roleLabel = m.role === 'user' ? 'You' : 'Mashal AI';
    const timeStr = m.timestamp ? ` (${formatTime(m.timestamp)})` : '';
    lines.push(`## ${roleLabel}${timeStr}`, '');
    const body = String(m.displayContent ?? m.content ?? '').trim();
    if (body) lines.push(body, '');
    if (Array.isArray(m.files) && m.files.length > 0) {
      lines.push(`*Attachments: ${m.files.map(f => f.name).join(', ')}*`, '');
    }
    if (Array.isArray(m.sources) && m.sources.length > 0) {
      lines.push('**Sources:**');
      m.sources.forEach((s, i) => {
        lines.push(`${i + 1}. [${s.title || s.url}](${s.url})`);
      });
      lines.push('');
    }
  }
  return lines.join('\n').trimEnd() + '\n';
};

export const estimateTokens = text => {
  if (Array.isArray(text)) {
    return text.reduce((sum, part) => {
      if (!part) return sum;
      if (part.type === 'text') return sum + Math.ceil(String(part.text || '').length / 4);
      if (part.type === 'image_url') return sum + 85;
      return sum;
    }, 0);
  }
  return Math.ceil(String(text || '').length / 4);
};

export const getModelContextLimit = model => {
  const m = String(model || '').toLowerCase();
  if (/gemini-(?:1\.5|2|2\.5)/.test(m)) return 1000000;
  if (/gpt-4o-mini|llama|mistral|mixtral|deepseek|qwen/.test(m)) return 128000;
  if (/claude|opus|sonnet|haiku|gpt-4o|gpt-4\.1|gpt-5|o1|o3|o4/.test(m)) return 200000;
  return 200000;
};

export const estimateChatContext = (messages = [], model = '') => {
  const list = Array.isArray(messages) ? messages : [];
  let used = 0;
  for (const m of list) {
    if (!m) continue;
    used += 8;
    used += estimateTokens(m.content);
    if (m.thoughtText) used += estimateTokens(m.thoughtText);
    if (Array.isArray(m.images)) used += m.images.length * 85;
  }
  const limit = getModelContextLimit(model);
  const limitK = `${Math.round(limit / 1000)}k`;
  const usedLabel = used === 0
    ? '0k'
    : (used < 1000 ? '<1k' : `${Math.round(used / 1000)}k`);
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 1000) / 10) : 0;
  return {
    used,
    limit,
    percent,
    label: `${usedLabel}/${limitK}`
  };
};

export const groupChatsByDate = (chats = [], now = Date.now()) => {
  const d = new Date(now);
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const nonArchived = (Array.isArray(chats) ? chats : [])
    .filter(c => c && !c.archived)
    .slice()
    .sort((a, b) => normalizeTimestamp(b.updatedAt ?? b.createdAt) - normalizeTimestamp(a.updatedAt ?? a.createdAt));

  const pinned = [];
  const today = [];
  const previous7Days = [];
  const older = [];

  for (const chat of nonArchived) {
    if (chat.pinned) {
      pinned.push(chat);
      continue;
    }
    const ts = normalizeTimestamp(chat.updatedAt ?? chat.createdAt);
    if (ts >= startOfToday) today.push(chat);
    else if (ts >= sevenDaysAgo) previous7Days.push(chat);
    else older.push(chat);
  }

  return { pinned, today, previous7Days, older };
};

export const formatShortModelName = model => {
  const raw = String(model || '').trim();
  if (!raw) return 'GPT-4o mini';
  const known = {
    'openai/gpt-4o-mini': 'GPT-4o mini',
    'openai/gpt-4o': 'GPT-4o',
    'openai/gpt-4.1': 'GPT-4.1',
    'openai/gpt-4.1-mini': 'GPT-4.1 mini',
    'google/gemini-2.0-flash-001': 'Gemini 2.0 Flash',
    'google/gemini-2.5-flash': 'Gemini 2.5 Flash',
    'google/gemini-2.5-pro': 'Gemini 2.5 Pro',
    'anthropic/claude-3.5-sonnet': 'Claude 3.5 Sonnet',
    'anthropic/claude-3.7-sonnet': 'Claude 3.7 Sonnet',
    'anthropic/claude-sonnet-4': 'Claude Sonnet 4',
    'anthropic/claude-opus-4': 'Claude Opus 4',
    'meta-llama/llama-3.2-11b-vision-instruct': 'Llama 3.2 11B',
    'deepseek/deepseek-r1': 'DeepSeek R1',
    'deepseek/deepseek-chat': 'DeepSeek Chat'
  };
  const lower = raw.toLowerCase();
  if (known[lower]) return known[lower];

  const tail = raw.includes('/') ? raw.split('/').pop() : raw;
  const cleaned = tail.replace(/:free$/i, '').replace(/-\d{3}$/, '');
  return cleaned
    .split('-')
    .filter(Boolean)
    .map(part => {
      if (/^gpt$/i.test(part)) return 'GPT';
      if (/^4o$/i.test(part)) return '4o';
      if (/^(ai|vl|r1|v3|o1|o3|o4)$/i.test(part)) return part.toUpperCase();
      if (/^(mini|nano|instruct|preview)$/i.test(part)) return part.toLowerCase();
      if (/^\d/.test(part)) return part.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
};

function trailingPartialTagLength(str, tag) {
  const lower = str.toLowerCase();
  const maxCheck = Math.min(str.length, tag.length - 1);
  for (let len = maxCheck; len >= 1; len -= 1) {
    if (lower.endsWith(tag.slice(0, len))) return len;
  }
  return 0;
}

export function createThinkStreamParser() {
  let insideThink = false;
  let trimLeadingAfterThink = false;
  let pending = '';
  let thoughtText = '';
  let content = '';

  const appendVisible = str => {
    if (!str) return;
    let chunk = str;
    if (trimLeadingAfterThink) {
      chunk = chunk.replace(/^\s+/, '');
      if (!chunk) return;
      trimLeadingAfterThink = false;
    }
    content += chunk;
  };

  const push = ({ contentDelta = '', reasoningDelta = '' } = {}) => {
    if (reasoningDelta) {
      thoughtText += String(reasoningDelta);
    }
    if (contentDelta) {
      let buf = pending + String(contentDelta);
      pending = '';
      while (buf.length > 0) {
        if (!insideThink) {
          const idx = buf.toLowerCase().indexOf('<think>');
          if (idx >= 0) {
            appendVisible(buf.slice(0, idx));
            buf = buf.slice(idx + 7);
            insideThink = true;
            trimLeadingAfterThink = false;
          } else {
            const partial = trailingPartialTagLength(buf, '<think>');
            if (partial > 0) {
              appendVisible(buf.slice(0, buf.length - partial));
              pending = buf.slice(buf.length - partial);
            } else {
              appendVisible(buf);
            }
            buf = '';
          }
        } else {
          const idx = buf.toLowerCase().indexOf('</think>');
          if (idx >= 0) {
            thoughtText += buf.slice(0, idx);
            buf = buf.slice(idx + 8);
            if (!content) trimLeadingAfterThink = true;
            insideThink = false;
          } else {
            const partial = trailingPartialTagLength(buf, '</think>');
            if (partial > 0) {
              thoughtText += buf.slice(0, buf.length - partial);
              pending = buf.slice(buf.length - partial);
            } else {
              thoughtText += buf;
            }
            buf = '';
          }
        }
      }
    }
    return {
      thoughtText,
      content,
      isThinking: insideThink || (Boolean(reasoningDelta) && !content.trim())
    };
  };

  const finish = () => {
    if (pending) {
      if (insideThink) thoughtText += pending;
      else appendVisible(pending);
      pending = '';
    }
    insideThink = false;
    trimLeadingAfterThink = false;
    return {
      thoughtText: thoughtText.trim(),
      content,
      isThinking: false
    };
  };

  return { push, finish };
}

export const parseThinkingChunks = text => {
  const parser = createThinkStreamParser();
  const raw = String(text || '');
  const openIdx = raw.toLowerCase().lastIndexOf('<think>');
  const closeIdx = raw.toLowerCase().lastIndexOf('</think>');
  const unclosed = openIdx > closeIdx;
  parser.push({ contentDelta: raw });
  const result = parser.finish();
  return {
    thoughtText: result.thoughtText,
    visibleText: result.content,
    isThinking: unclosed
  };
};

export const parseFollowUpsFromText = text => {
  const raw = String(text || '');
  const match = /\n*(?:FOLLOW_UPS|Follow-ups):\s*(\[[\s\S]*?\])\s*$/i.exec(raw);
  if (!match) return { text: raw, followUps: [] };
  try {
    const parsed = JSON.parse(match[1]);
    if (Array.isArray(parsed)) {
      const followUps = parsed
        .map(item => String(item || '').trim())
        .filter(Boolean)
        .slice(0, 3);
      return {
        text: raw.slice(0, match.index).trimEnd(),
        followUps
      };
    }
  } catch {
    // Ignore malformed trailing block
  }
  return { text: raw, followUps: [] };
};

export const generateFollowUps = (userText = '', assistantText = '', moduleId = '') => {
  const u = String(userText || '').toLowerCase();
  const a = String(assistantText || '').toLowerCase();
  const combined = `${u} ${a}`;
  const suggestions = [];

  if (moduleId === 'research' || /source|cit|report|news|market|compare|versus|\bvs\b/.test(combined)) {
    suggestions.push(
      'Summarize the key takeaways in 3 bullets',
      'Compare the pros and cons in a table',
      'What are the biggest risks or caveats?'
    );
  } else if (/```|function |class |import |def |const |sql|select |error|exception|stack trace/.test(combined)) {
    suggestions.push(
      'Add unit tests and edge-case checks',
      'Optimize this for readability and speed',
      'Explain how this works step by step'
    );
  } else if (/\|.*\|/.test(assistantText) || /csv|excel|spreadsheet|budget|revenue|sales|data/.test(combined)) {
    suggestions.push(
      'Turn this into an Excel-ready summary',
      'Highlight the top 3 anomalies or trends',
      'Suggest next actions based on these numbers'
    );
  } else if (/email|letter|draft|essay|write|rewrite|tone/.test(combined)) {
    suggestions.push(
      'Make this shorter and more direct',
      'Rewrite in a warmer, conversational tone',
      'Give me 2 alternative subject lines'
    );
  } else if (/math|equation|solve|proof|integral|derivative|quiz|study|flashcard/.test(combined)) {
    suggestions.push(
      'Walk through an example step by step',
      'Give me 3 practice questions on this',
      'Explain this with a simple analogy'
    );
  } else if (a.length > 500) {
    suggestions.push(
      'Summarize this into quick action items',
      'Go deeper on the most important point',
      'Give a concrete real-world example'
    );
  } else {
    suggestions.push(
      'Tell me more with a practical example',
      'Break this down step by step',
      'What should I consider next?'
    );
  }

  return Array.from(new Set(suggestions)).slice(0, 3);
};
