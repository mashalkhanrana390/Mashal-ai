export const STORAGE_KEYS = {
  chats: 'mashal-chats',
  prefs: 'mashal-prefs',
  userName: 'mashal-user-name',
  memories: 'mashal-memories',
  folders: 'mashal-folders',
  prompts: 'mashal-prompts',
  draft: 'mashal-draft',
  serverUrl: 'mashal-server-url',
  mobileProvider: 'mashal-mobile-provider'
};

export const DEFAULT_PREFS = {
  uiVersion: 2,
  userName: '',
  model: 'openai/gpt-4o-mini',
  system: 'You are Mashal AI. Give clear, direct, helpful answers without filler.',
  temperature: 0.7,
  maxTokens: 2048,
  baseUrl: 'https://openrouter.ai/api/v1',
  theme: 'light',
  fontSize: 'medium',
  compact: false,
  memoryEnabled: true,
  notifications: true,
  voice: '',
  rate: 1,
  pitch: 1,
  personality: 'balanced'
};

export function mergePrefs(value) {
  if (!value || typeof value !== 'object' || Number(value.uiVersion || 1) < 2) {
    return {
      ...DEFAULT_PREFS,
      ...(value && typeof value === 'object' ? value : {}),
      theme: 'light',
      uiVersion: 2
    };
  }
  return {
    ...DEFAULT_PREFS,
    ...value,
    uiVersion: Number(value.uiVersion) || 2
  };
}

export const VISION_MODEL_SUGGESTIONS = [
  'openai/gpt-4o-mini',
  'openai/gpt-4o',
  'google/gemini-2.0-flash-001',
  'anthropic/claude-3.5-sonnet',
  'meta-llama/llama-3.2-11b-vision-instruct'
];

export const MODULES = [
  { id: 'writing', label: 'Writing', icon: 'PenLine', color: '#E8A23A', description: 'Emails, essays, rewriting, and plain-English drafts.' },
  { id: 'python', label: 'Python', icon: 'Code2', color: '#E8A23A', description: 'Write, explain, optimize, and debug Python code.' },
  { id: 'cpp', label: 'C++', icon: 'Cpu', color: '#E8A23A', description: 'Algorithms, memory safety, STL, and debugging.' },
  { id: 'javascript', label: 'JavaScript', icon: 'Braces', color: '#E8A23A', description: 'Modern JS, React, Node.js, and async fixes.' },
  { id: 'sql', label: 'SQL', icon: 'Database', color: '#E8A23A', description: 'Queries, joins, schema design, and indexing.' },
  { id: 'summarizer', label: 'Summarizer', icon: 'AlignLeft', color: '#E8A23A', description: 'Condense long articles, notes, and transcripts.' },
  { id: 'translate', label: 'Translate', icon: 'Languages', color: '#E8A23A', description: 'Translate naturally between languages.' },
  { id: 'math', label: 'Math', icon: 'Sigma', color: '#E8A23A', description: 'Step-by-step algebra, calculus, and proofs.' },
  { id: 'study', label: 'Study', icon: 'GraduationCap', color: '#E8A23A', description: 'Notes, quizzes, flashcards, and study plans.' },
  { id: 'image', label: 'Images', icon: 'Image', color: '#E8A23A', description: 'Describe photos, screenshots, diagrams, and charts.', accepts: 'images' },
  { id: 'pdf', label: 'PDFs', icon: 'FileText', color: '#E8A23A', description: 'Extract, summarize, and ask about PDF files.', accepts: 'pdf' },
  { id: 'documents', label: 'Documents', icon: 'FileSpreadsheet', color: '#E8A23A', description: 'Read PDF, DOCX, TXT, CSV, XLSX, JSON, and MD.', accepts: 'docs' },
  { id: 'debug', label: 'Debugging', icon: 'Bug', color: '#E8A23A', description: 'Find root causes and fix stack traces.', accepts: 'code' },
  { id: 'research', label: 'Web Research', icon: 'Globe2', color: '#E8A23A', description: 'Search the web with citations (needs Tavily key).' }
];

export const PERSONAS = {
  balanced: 'You are Mashal AI, a thoughtful, precise, and friendly intelligent companion.',
  concise: 'You are Mashal AI. Be concise, direct, and practical.',
  creative: 'You are Mashal AI. Be imaginative, expressive, and original.',
  expert: 'You are Mashal AI. Be rigorous, analytical, and deeply explanatory.'
};

export const PROMPTS = [
  { id: 'plan', title: 'Plan my week', text: 'Create a practical weekly plan that balances deep work, learning, exercise, and rest.', favorite: true },
  { id: 'learn', title: 'Explain a difficult topic', text: 'Explain this topic in simple steps, with an analogy and a quick self-check:', favorite: false },
  { id: 'email', title: 'Write a professional email', text: 'Write a polished professional email with a clear subject, concise body, and confident call to action.', favorite: true },
  { id: 'code', title: 'Review my code', text: 'Review this code for bugs, security issues, complexity, and practical improvements:', favorite: false },
  { id: 'research', title: 'Research a topic', text: 'Research this topic, separate verified facts from analysis, and cite authoritative sources:', favorite: false }
];
