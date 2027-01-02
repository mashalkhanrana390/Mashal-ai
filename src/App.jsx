import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlignLeft, AlertCircle, Archive, ArrowLeft, ArrowUp, Bot, Braces, Bug, Check,
  ChevronDown, ChevronRight, Code2, Copy, Cpu, Database, Download, Edit3,
  FileSpreadsheet, FileText, Folder, Github, Globe, Globe2, GraduationCap, Heart,
  Image as ImageIcon, Info, Keyboard, Languages, Layers, Loader2, Menu,
  MessageSquare, Mic, MicOff, Moon, MoreHorizontal, PanelLeft, PanelLeftClose,
  Paperclip, PenLine, Pin, Plus, RotateCcw, Search, Settings, Shield, Sigma,
  Sparkles, Square, Sun, Trash2, Upload, Volume2, X
} from 'lucide-react';
import { api } from './api';
import { DEFAULT_PREFS, MODULES, PERSONAS, PROMPTS, STORAGE_KEYS, VISION_MODEL_SUGGESTIONS, mergePrefs } from './data';
import {
  ACCEPT_ALL, ACCEPT_CODE, ACCEPT_DOCS, ACCEPT_IMAGES, MAX_FILE_SIZE,
  buildChatContext, buildMarkdownExport, classifyFile, copyText,
  estimateChatContext, extractCodeBlocks, fileToDataUrl, formatFileSize,
  formatShortModelName, formatTime, generateFollowUps, groupChatsByDate,
  inferChatTitle, parseFollowUpsFromText, readStore, uid, writeStore
} from './utils';

const ICONS = {
  AlignLeft, Braces, Bug, Code2, Cpu, Database, FileSpreadsheet, FileText,
  Globe2, GraduationCap, Image: ImageIcon, Languages, PenLine, Sigma
};

import MashalBeacon3D from './MashalBeacon3D';
const MarkdownRenderer = lazy(() => import('./MarkdownRenderer'));
const ArtifactsStudio = lazy(() => import('./ArtifactsStudio'));

const GITHUB_REPO_URL = 'https://github.com/mashalkhanrana390/Mashal-ai';
const GITHUB_REPO_GIT = 'https://github.com/mashalkhanrana390/Mashal-ai.git';

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MK';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function buildApiContent(message) {
  const images = Array.isArray(message.images) ? message.images.filter(img => img?.dataUrl) : [];
  const text = String(message.content || '');
  if (!images.length) return text;
  const parts = [];
  if (text.trim()) parts.push({ type: 'text', text });
  else parts.push({ type: 'text', text: 'Analyze the attached image(s).' });
  for (const img of images) {
    parts.push({ type: 'image_url', image_url: { url: img.dataUrl } });
  }
  return parts;
}

async function readFilesToAttachments(fileList, onToast) {
  const added = [];
  for (const file of Array.from(fileList || [])) {
    const kind = classifyFile(file);
    if (kind === 'unsupported') {
      onToast?.(`Unsupported file: ${file.name}`);
      continue;
    }
    if (file.size > MAX_FILE_SIZE) {
      onToast?.(`${file.name} exceeds the 10 MB limit.`);
      continue;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      added.push({
        id: uid(),
        name: file.name,
        type: file.type,
        size: file.size,
        kind,
        dataUrl
      });
    } catch {
      onToast?.(`Could not read ${file.name}.`);
    }
  }
  return added;
}

async function processAttachments(attachments) {
  const images = [];
  const docBlocks = [];
  const fileMeta = [];

  for (const att of attachments) {
    const data = await api.extractFile({
      name: att.name,
      type: att.type,
      size: att.size,
      dataUrl: att.dataUrl
    });

    if (data.kind === 'image') {
      images.push({ name: data.name, mime: data.mime, size: data.size, dataUrl: data.dataUrl });
      fileMeta.push({ name: data.name, kind: 'image', size: data.size });
    } else if (data.kind === 'code') {
      docBlocks.push(`### Attached Code File: \`${data.name}\`\n\`\`\`${data.ext || ''}\n${data.text}\n\`\`\``);
      fileMeta.push({ name: data.name, kind: 'code', size: data.size, truncated: data.truncated });
    } else {
      docBlocks.push(`### Attached Document: \`${data.name}\`\n${data.text}`);
      fileMeta.push({ name: data.name, kind: 'document', size: data.size, truncated: data.truncated });
    }
  }
  return { images, docBlocks, fileMeta };
}

function GlowingOrb({ size = 26, className = '' }) {
  return (
    <span
      className={`mashal-orb ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

function Logo({ small = false }) {
  return (
    <div className={`brand ${small ? 'small' : ''}`}>
      <GlowingOrb size={small ? 20 : 24} />
      <span className="brand-name">Mashal AI</span>
    </div>
  );
}

const Markdown = memo(function Markdown({ content, sources, onCitationClick, onOpenStudio }) {
  return (
    <Suspense fallback={<div className="markdown-loading">Formatting response...</div>}>
      <MarkdownRenderer
        content={content}
        sources={sources}
        onCitationClick={onCitationClick}
        onOpenStudio={onOpenStudio}
      />
    </Suspense>
  );
});

function ContextRing({ used, limit, label, breakdown }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef();
  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const ratio = limit > 0 ? Math.min(1, used / limit) : 0;
  const dashOffset = circumference * (1 - ratio);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = e => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  return (
    <div className="context-pill-wrap" ref={wrapRef}>
      <button
        type="button"
        className="context-pill"
        onClick={() => setOpen(o => !o)}
        title="Context window usage"
      >
        <svg className="context-ring" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
          <circle className="context-ring-track" cx="9" cy="9" r={radius} />
          <circle
            className="context-ring-fill"
            cx="9"
            cy="9"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span>{label}</span>
      </button>
      {open && (
        <div className="popover-card context-popover">
          <div className="popover-title">Context Window</div>
          <div className="context-stat-row">
            <span>Estimated used</span>
            <b>{used.toLocaleString()} tokens</b>
          </div>
          <div className="context-stat-row">
            <span>Model limit</span>
            <b>{limit.toLocaleString()} tokens</b>
          </div>
          <div className="context-stat-row">
            <span>Messages</span>
            <b>{breakdown.messages}</b>
          </div>
          <div className="context-stat-row">
            <span>Attachments</span>
            <b>{breakdown.attachments}</b>
          </div>
        </div>
      )}
    </div>
  );
}

function DialogModal({ dialog, onClose }) {
  const [inputValue, setInputValue] = useState('');
  const inputRef = useRef();

  useEffect(() => {
    if (dialog) {
      setInputValue(dialog.defaultValue || '');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [dialog]);

  return (
    <AnimatePresence>
      {dialog && (
        <motion.div className="modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.form
            className="modal-card"
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            onClick={e => e.stopPropagation()}
            onSubmit={e => {
              e.preventDefault();
              if (dialog.type === 'prompt') {
                const trimmed = inputValue.trim();
                if (!trimmed) return;
                dialog.onConfirm(trimmed);
              } else {
                dialog.onConfirm();
              }
              onClose();
            }}
          >
            <h3>{dialog.title}</h3>
            {dialog.description && <p>{dialog.description}</p>}
            {dialog.type === 'prompt' && (
              <input
                ref={inputRef}
                value={inputValue}
                onChange={e => setInputValue(e.target.value)}
                placeholder={dialog.placeholder || ''}
              />
            )}
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className={dialog.danger ? 'btn-danger' : 'btn-primary'}>
                {dialog.confirmLabel || 'Confirm'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ImageLightbox({ src, onClose }) {
  return (
    <AnimatePresence>
      {src && (
        <motion.div className="lightbox-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <button type="button" className="lightbox-close icon-button" onClick={onClose} title="Close"><X size={22} /></button>
          <motion.img src={src} alt="Preview" initial={{ scale: 0.92 }} animate={{ scale: 1 }} exit={{ scale: 0.92 }} onClick={e => e.stopPropagation()} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function WelcomeNameModal({ open, onSave }) {
  const [name, setName] = useState('');
  const inputRef = useRef();

  useEffect(() => {
    if (open) {
      setName('');
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const handleSubmit = e => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.form
            className="modal-card"
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            onClick={e => e.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <Logo small />
            <h3>What should we call you?</h3>
            <p>Enter your name to personalize Mashal AI. It stays saved locally on your device.</p>
            <input
              ref={inputRef}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Enter your name"
              maxLength={40}
              autoComplete="given-name"
            />
            <div className="modal-actions">
              <button type="submit" className="btn-primary" disabled={!name.trim()}>
                Continue
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ToolsDrawerModal({ open, onClose, onSelectModule, onOpenStudio }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            className="tools-modal-card"
            initial={{ scale: 0.96, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 12 }}
            onClick={e => e.stopPropagation()}
          >
            <header className="tools-modal-head">
              <div>
                <p className="eyebrow">SPECIALIZED WORKSPACES</p>
                <h3>AI Tools</h3>
              </div>
              <div className="tools-modal-head-actions">
                <button type="button" className="btn-secondary btn-sm" onClick={() => { onClose(); onOpenStudio(); }}>
                  <Layers size={14} /> Studio &amp; Files
                </button>
                <button type="button" className="icon-button" onClick={onClose} aria-label="Close AI Tools">
                  <X size={18} />
                </button>
              </div>
            </header>
            <div className="tools-modal-grid">
              {MODULES.map(module => {
                const Icon = ICONS[module.icon] || Sparkles;
                return (
                  <button
                    key={module.id}
                    type="button"
                    className="tool-card-btn"
                    onClick={() => { onClose(); onSelectModule(module.id); }}
                  >
                    <span className="tool-card-icon"><Icon size={18} /></span>
                    <span>
                      <b>{module.label}</b>
                      <small>{module.description}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Sidebar({
  chats, activeChatId, view, search, setSearch, onNew, onOpen, onOpenTools,
  onSettings, onStudio, onRename, onDelete, onPin, onArchive, onFolder, onAssignFolder,
  onClearHistory, folders, activeFolder, setActiveFolder,
  sidebarCollapsed, onToggleCollapse, mobileOpen, setMobileOpen, userName
}) {
  const [openMenuId, setOpenMenuId] = useState(null);
  const [showFolderFilter, setShowFolderFilter] = useState(false);

  useEffect(() => {
    if (!openMenuId) return undefined;
    const onOutside = () => setOpenMenuId(null);
    document.addEventListener('click', onOutside);
    return () => document.removeEventListener('click', onOutside);
  }, [openMenuId]);

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter(chat => {
      const matchesSearch = !q || `${chat.title} ${(chat.messages || []).map(m => m.displayContent ?? m.content).join(' ')}`.toLowerCase().includes(q);
      const matchesFolder = activeFolder === 'all'
        ? !chat.archived
        : (activeFolder === 'archived' ? chat.archived : (!chat.archived && chat.folder === activeFolder));
      return matchesSearch && matchesFolder;
    });
  }, [chats, search, activeFolder]);

  const grouped = useMemo(() => {
    if (activeFolder === 'archived') {
      return { pinned: [], today: [], previous7Days: [], older: [], archived: filteredChats };
    }
    return { ...groupChatsByDate(filteredChats), archived: [] };
  }, [filteredChats, activeFolder]);

  const renderChatRow = chat => {
    const isActive = activeChatId === chat.id && view === 'chat';
    return (
      <div key={chat.id} className={`chat-row ${isActive ? 'active' : ''}`}>
        <button type="button" className="chat-main" onClick={() => onOpen(chat.id)} title={chat.title}>
          <span>{chat.title}</span>
        </button>
        <div className="chat-row-menu-wrap" onClick={e => e.stopPropagation()}>
          <button
            type="button"
            className="icon-button row-action"
            title="Chat options"
            onClick={() => setOpenMenuId(prev => (prev === chat.id ? null : chat.id))}
          >
            <MoreHorizontal size={14} />
          </button>
          {openMenuId === chat.id && (
            <div className="popover-card row-popover">
              <button type="button" onClick={() => { setOpenMenuId(null); onPin(chat.id); }}>
                <Pin size={13} /> {chat.pinned ? 'Unpin' : 'Pin'}
              </button>
              <button type="button" onClick={() => { setOpenMenuId(null); onRename(chat.id); }}>
                <Edit3 size={13} /> Rename
              </button>
              <button type="button" onClick={() => { setOpenMenuId(null); onAssignFolder(chat.id); }}>
                <Folder size={13} /> Move to folder
              </button>
              <button type="button" onClick={() => { setOpenMenuId(null); onArchive(chat.id); }}>
                <Archive size={13} /> {chat.archived ? 'Unarchive' : 'Archive'}
              </button>
              <button type="button" className="danger" onClick={() => { setOpenMenuId(null); onDelete(chat.id); }}>
                <Trash2 size={13} /> Delete
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const hasAny = grouped.pinned.length + grouped.today.length + grouped.previous7Days.length + grouped.older.length + grouped.archived.length > 0;
  const displayName = userName?.trim() || 'Mashal Khan';

  return (
    <>
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="mobile-backdrop"
            onClick={() => setMobileOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
        )}
      </AnimatePresence>
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <Logo />
          <div className="sidebar-head-actions">
            <button
              type="button"
              className="icon-button desktop-collapse-btn"
              title="Collapse sidebar"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose size={17} />
            </button>
            <button
              type="button"
              className="icon-button close-sidebar"
              title="Close sidebar"
              onClick={() => setMobileOpen(false)}
              aria-label="Close sidebar"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="sidebar-controls">
          <button type="button" className="new-chat" onClick={onNew}>
            <Plus size={16} />
            <span>New chat</span>
          </button>

          <div className="search-row">
            <label className="search-field">
              <Search size={15} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search chats"
              />
            </label>
            {(folders.length > 0 || activeFolder !== 'all') && (
              <button
                type="button"
                className={`icon-button filter-toggle ${showFolderFilter || activeFolder !== 'all' ? 'active' : ''}`}
                title="Filter by folder"
                onClick={() => setShowFolderFilter(s => !s)}
              >
                <Folder size={15} />
              </button>
            )}
          </div>

          {showFolderFilter && (
            <div className="folder-bar">
              <select className="folder-select" value={activeFolder} onChange={e => setActiveFolder(e.target.value)}>
                <option value="all">All chats ({chats.filter(c => !c.archived).length})</option>
                <option value="archived">Archived ({chats.filter(c => c.archived).length})</option>
                {folders.map(folder => <option key={folder} value={folder}>{folder}</option>)}
              </select>
              <button type="button" className="icon-button" title="New folder" onClick={onFolder}><Plus size={14} /></button>
              {chats.length > 0 && (
                <button type="button" className="icon-button danger" title="Clear all chats" onClick={onClearHistory}><Trash2 size={14} /></button>
              )}
            </div>
          )}
        </div>

        <div className="sidebar-scroll">
          {grouped.pinned.length > 0 && (
            <div className="chat-group">
              <p className="group-label">PINNED</p>
              {grouped.pinned.map(renderChatRow)}
            </div>
          )}
          {grouped.today.length > 0 && (
            <div className="chat-group">
              <p className="group-label">TODAY</p>
              {grouped.today.map(renderChatRow)}
            </div>
          )}
          {grouped.previous7Days.length > 0 && (
            <div className="chat-group">
              <p className="group-label">PREVIOUS 7 DAYS</p>
              {grouped.previous7Days.map(renderChatRow)}
            </div>
          )}
          {grouped.older.length > 0 && (
            <div className="chat-group">
              <p className="group-label">OLDER</p>
              {grouped.older.map(renderChatRow)}
            </div>
          )}
          {grouped.archived.length > 0 && (
            <div className="chat-group">
              <p className="group-label">ARCHIVED</p>
              {grouped.archived.map(renderChatRow)}
            </div>
          )}
          {!hasAny && <p className="empty-sidebar">No conversations yet.</p>}
        </div>

        <div className="sidebar-utilities">
          <button type="button" className="utility-link" onClick={onStudio}>
            <Layers size={15} />
            <span>Studio &amp; Files</span>
          </button>
          <button
            type="button"
            className={`utility-link ${view.startsWith('module:') ? 'active' : ''}`}
            onClick={onOpenTools}
          >
            <Sparkles size={15} />
            <span>AI Tools</span>
          </button>
        </div>

        <div className="sidebar-foot">
          <button type="button" className="profile-trigger" onClick={onSettings} title="Account & Settings">
            <span className="profile-avatar">{getInitials(displayName)}</span>
            <div className="profile-info">
              <b>{displayName}</b>
              <small>Mashal AI</small>
            </div>
          </button>
          <button type="button" className="icon-button settings-gear" onClick={onSettings} title="Settings (Ctrl ,)" aria-label="Settings">
            <Settings size={16} />
          </button>
        </div>
      </aside>
    </>
  );
}

function Composer({
  value, setValue, attachments, setAttachments, onSend, generating, listening,
  onStop, onVoice, onDraft, onToast, onPreviewImage, prefs, onSelectModel,
  availableModels, webSearchEnabled, onToggleWebSearch, onOpenStudio, onOpenSettings,
  statusCaption
}) {
  const [attachOpen, setAttachOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const imgInputRef = useRef();
  const docInputRef = useRef();
  const allInputRef = useRef();
  const attachRef = useRef();
  const modelRef = useRef();
  const textareaRef = useRef();

  useEffect(() => {
    const onClickOutside = e => {
      if (attachRef.current && !attachRef.current.contains(e.target)) setAttachOpen(false);
      if (modelRef.current && !modelRef.current.contains(e.target)) setModelOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const addFileList = async files => {
    const added = await readFilesToAttachments(files, onToast);
    if (added.length) setAttachments(prev => [...prev, ...added]);
  };

  const handleOpenPicker = async kind => {
    setAttachOpen(false);
    if (window.mashal?.desktop?.openFiles) {
      const files = await window.mashal.desktop.openFiles(kind);
      if (files?.length) {
        const mapped = files.map(f => ({
          id: uid(),
          name: f.name,
          type: f.type,
          size: f.size,
          kind: classifyFile(f),
          dataUrl: f.dataUrl
        }));
        setAttachments(prev => [...prev, ...mapped]);
      }
      return;
    }
    if (kind === 'images') imgInputRef.current?.click();
    else if (kind === 'documents') docInputRef.current?.click();
    else allInputRef.current?.click();
  };

  const handlePaste = async e => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
      .map(item => item.getAsFile())
      .filter(Boolean);
    if (imageFiles.length) {
      e.preventDefault();
      await addFileList(imageFiles);
      onToast?.(`Pasted ${imageFiles.length} image(s) from clipboard.`);
    }
  };

  const modelChoices = useMemo(() => {
    const set = new Set([prefs.model, ...VISION_MODEL_SUGGESTIONS, ...(availableModels || []).slice(0, 10)]);
    return Array.from(set).filter(Boolean);
  }, [prefs.model, availableModels]);

  const readyToSend = Boolean(value.trim() || attachments.length > 0);

  return (
    <div className="composer-wrap">
      {attachments.length > 0 && (
        <div className="attachment-strip">
          {attachments.map(file => (
            <div key={file.id} className={`attachment-card ${file.kind === 'image' ? 'is-image' : ''}`}>
              {file.kind === 'image' ? (
                <button type="button" className="attachment-thumb" onClick={() => onPreviewImage(file.dataUrl)} title="Preview image">
                  <img src={file.dataUrl} alt={file.name} />
                </button>
              ) : (
                <span className="attachment-icon">
                  {file.kind === 'code' ? <Code2 size={15} /> : <FileText size={15} />}
                </span>
              )}
              <div className="attachment-info">
                <span title={file.name}>{file.name}</span>
                <small>{formatFileSize(file.size)}</small>
              </div>
              <button type="button" className="attachment-remove" title="Remove" onClick={() => setAttachments(prev => prev.filter(a => a.id !== file.id))}>
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="composer-card">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={e => { setValue(e.target.value); onDraft(e.target.value); }}
          onPaste={handlePaste}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!generating) onSend();
            }
          }}
          rows={1}
          placeholder="Ask anything..."
        />

        <div className="composer-toolbar">
          <div className="composer-toolbar-left">
            <div className="attach-wrapper" ref={attachRef}>
              <button
                type="button"
                className={`composer-icon-btn ${attachOpen ? 'active' : ''}`}
                title="Attach images, documents, or code"
                aria-label="Attach files"
                onClick={() => setAttachOpen(o => !o)}
              >
                <Paperclip size={17} />
              </button>
              <AnimatePresence>
                {attachOpen && (
                  <motion.div className="attach-menu" initial={{ opacity: 0, y: 8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.96 }}>
                    <button type="button" onClick={() => handleOpenPicker('images')}>
                      <ImageIcon size={16} />
                      <span><b>Upload Images</b><small>PNG, JPG, WEBP, GIF</small></span>
                    </button>
                    <button type="button" onClick={() => handleOpenPicker('documents')}>
                      <FileText size={16} />
                      <span><b>Documents &amp; Code</b><small>PDF, DOCX, XLSX, CSV, PY, JS…</small></span>
                    </button>
                    <button type="button" onClick={() => handleOpenPicker('all')}>
                      <Paperclip size={16} />
                      <span><b>Browse All Supported</b><small>Up to 10 MB per file</small></span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
              <input ref={imgInputRef} type="file" multiple hidden accept={ACCEPT_IMAGES} onChange={e => { addFileList(e.target.files); e.target.value = ''; }} />
              <input ref={docInputRef} type="file" multiple hidden accept={`${ACCEPT_DOCS},${ACCEPT_CODE}`} onChange={e => { addFileList(e.target.files); e.target.value = ''; }} />
              <input ref={allInputRef} type="file" multiple hidden accept={ACCEPT_ALL} onChange={e => { addFileList(e.target.files); e.target.value = ''; }} />
            </div>

            <div className="model-picker-wrap" ref={modelRef}>
              <button
                type="button"
                className="model-select-btn"
                onClick={() => setModelOpen(o => !o)}
                title={prefs.model}
              >
                <span>{formatShortModelName(prefs.model)}</span>
                <ChevronDown size={14} />
              </button>
              <AnimatePresence>
                {modelOpen && (
                  <motion.div className="popover-card model-popover" initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.97 }}>
                    <div className="popover-title">Select model</div>
                    <div className="model-popover-list">
                      {modelChoices.map(m => (
                        <button
                          key={m}
                          type="button"
                          className={prefs.model === m ? 'active' : ''}
                          onClick={() => { onSelectModel(m); setModelOpen(false); }}
                        >
                          <span>{formatShortModelName(m)}</span>
                          <small>{m}</small>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="model-manage-link"
                      onClick={() => { setModelOpen(false); onOpenSettings('models'); }}
                    >
                      Manage all models...
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              className={`composer-icon-btn ${webSearchEnabled ? 'toggle-on' : ''}`}
              title={webSearchEnabled ? 'Web search enabled' : 'Enable web search'}
              aria-label="Toggle web search"
              onClick={onToggleWebSearch}
            >
              <Globe size={16} />
            </button>

            <button
              type="button"
              className={`composer-icon-btn ${listening ? 'recording' : ''}`}
              title={listening ? 'Stop voice recording' : 'Voice input'}
              aria-label="Voice input"
              onClick={onVoice}
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            <button
              type="button"
              className="composer-icon-btn"
              title="Open Mashal AI Studio"
              aria-label="Open Studio"
              onClick={onOpenStudio}
            >
              <Layers size={16} />
            </button>
          </div>

          <button
            type="button"
            className={`send-button ${readyToSend ? 'ready' : ''} ${generating ? 'stop' : ''}`}
            title={generating ? 'Stop generating' : 'Send message'}
            aria-label={generating ? 'Stop generating' : 'Send message'}
            onClick={generating ? onStop : onSend}
          >
            {generating ? <Square size={13} fill="currentColor" /> : <ArrowUp size={17} />}
          </button>
        </div>
      </div>

      <small className="composer-caption">{statusCaption}</small>
    </div>
  );
}

const Message = memo(function Message({
  message, index, isLastAssistant, generating, onCopy, onEdit, onRegenerate,
  onFeedback, onBranch, onSpeak, onFollowUp, onPreviewImage, onOpenStudio
}) {
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [highlightedSource, setHighlightedSource] = useState(null);
  const [expandedToolIds, setExpandedToolIds] = useState({});
  const [menuOpen, setMenuOpen] = useState(false);
  const sourcesRef = useRef();

  const isUser = message.role === 'user';

  if (isUser) {
    const visibleText = message.displayContent ?? message.content;
    const nonImageFiles = Array.isArray(message.files) ? message.files.filter(f => f.kind !== 'image') : [];
    const hasImages = Array.isArray(message.images) && message.images.length > 0;

    return (
      <motion.article className="message user" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <div className="user-turn">
          <div className="user-bubble">
            {hasImages && (
              <div className="user-images">
                {message.images.map((img, i) => (
                  <button key={i} type="button" className="message-image-btn" onClick={() => onPreviewImage(img.dataUrl)} title={img.name}>
                    <img src={img.dataUrl} alt={img.name || 'Uploaded image'} />
                  </button>
                ))}
              </div>
            )}
            {visibleText && <p className="user-text">{visibleText}</p>}
            {nonImageFiles.length > 0 && (
              <div className="user-files">
                {nonImageFiles.map((f, i) => (
                  <span key={i} className="user-file-chip">
                    <Paperclip size={12} />
                    <span className="user-file-name">{f.name}</span>
                    {f.size ? <small>{formatFileSize(f.size)}</small> : null}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="user-meta-row">
            <div className="message-actions">
              <button type="button" onClick={() => onCopy(visibleText)} title="Copy"><Copy size={13} /></button>
              <button type="button" onClick={() => onEdit(index)} title="Edit"><Edit3 size={13} /></button>
              <button
                type="button"
                onClick={() => api.shareOrDownloadText({ filename: `mashal-message-${index}.md`, content: visibleText })}
                title="Download Markdown"
              >
                <Download size={13} />
              </button>
            </div>
            <time className="msg-time">{formatTime(message.timestamp)}</time>
          </div>
        </div>
      </motion.article>
    );
  }

  const hasThought = Boolean(message.thoughtText && message.thoughtText.trim());
  const thoughtSeconds = message.thoughtDurationMs
    ? `${(message.thoughtDurationMs / 1000).toFixed(1)}s`
    : '1.2s';
  const isActivelyStreaming = Boolean(generating && isLastAssistant);
  const isCurrentlyThinking = Boolean(isActivelyStreaming && (message.isThinking || !message.content));
  const toolCalls = Array.isArray(message.toolCalls) ? message.toolCalls : [];
  const sources = Array.isArray(message.sources) ? message.sources : [];
  const followUps = Array.isArray(message.followUps) ? message.followUps : [];
  const codeBlocks = useMemo(() => extractCodeBlocks(message.content), [message.content]);
  const previewableBlock = codeBlocks.find(b => /^(html?|svg)$/i.test(b.lang));

  const handleCitationClick = num => {
    setSourcesOpen(true);
    setHighlightedSource(num);
    setTimeout(() => {
      sourcesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const toggleTool = id => setExpandedToolIds(prev => ({ ...prev, [id]: !prev[id] }));

  return (
    <motion.article className="message assistant" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="assistant-orb-cell">
        <GlowingOrb size={28} />
      </div>

      <div className="assistant-thought-row">
        {isCurrentlyThinking ? (
          <span className="thought-label is-live">
            <Loader2 size={13} className="spin" />
            Thinking{message.thoughtDurationMs ? `… ${(message.thoughtDurationMs / 1000).toFixed(1)}s` : '…'}
          </span>
        ) : hasThought ? (
          <button
            type="button"
            className="thought-toggle"
            onClick={() => setThoughtOpen(o => !o)}
          >
            {thoughtOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>Thought for {thoughtSeconds}</span>
          </button>
        ) : (
          <span className="thought-label">Thought for {thoughtSeconds}</span>
        )}
      </div>

      <div className="assistant-stack">
        {hasThought && thoughtOpen && (
          <div className="thought-drawer">
            <pre>{message.thoughtText}</pre>
          </div>
        )}

        {toolCalls.length > 0 && (
          <div className="tool-pills">
            {toolCalls.map(tool => {
              const expanded = Boolean(expandedToolIds[tool.id]);
              return (
                <div key={tool.id} className="tool-pill-wrap">
                  <button
                    type="button"
                    className={`tool-pill status-${tool.status || 'done'}`}
                    onClick={() => tool.detail && toggleTool(tool.id)}
                  >
                    <span className="tool-pill-left">
                      {tool.status === 'running' ? (
                        <Loader2 size={15} className="spin tool-icon-running" />
                      ) : tool.status === 'error' ? (
                        <AlertCircle size={15} className="tool-icon-error" />
                      ) : (
                        <span className="tool-check-circle"><Check size={11} strokeWidth={2.6} /></span>
                      )}
                      <code>{tool.name}</code>
                    </span>
                    <span className="tool-pill-right">
                      <span>{tool.summary}</span>
                      {tool.detail && (expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}
                    </span>
                  </button>
                  {expanded && tool.detail && (
                    <div className="tool-detail">{tool.detail}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {message.content ? (
          <div className="assistant-prose">
            <Markdown
              content={message.content}
              sources={sources}
              onCitationClick={handleCitationClick}
              onOpenStudio={code => onOpenStudio?.(code)}
            />
          </div>
        ) : (!message.error && !isCurrentlyThinking && (
          <div className="thinking"><i /><i /><i /></div>
        ))}

        {message.error && <div className="error-note">{message.error}</div>}

        {sources.length > 0 && (
          <div className="sources-block" ref={sourcesRef}>
            <button type="button" className="sources-toggle" onClick={() => setSourcesOpen(o => !o)}>
              <span className="dual-globe" aria-hidden="true">
                <Globe size={14} />
                <Globe size={14} />
              </span>
              <span>Sources</span>
              {sourcesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {sourcesOpen && (
              <div className="sources-list">
                {sources.map((src, i) => {
                  const num = i + 1;
                  const active = highlightedSource === num;
                  return (
                    <a
                      key={src.url || num}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`source-card ${active ? 'highlighted' : ''}`}
                      onClick={e => {
                        if (window.mashal?.desktop?.openExternal && src.url) {
                          e.preventDefault();
                          window.mashal.desktop.openExternal(src.url);
                        }
                      }}
                    >
                      <span className="source-num">{num}</span>
                      <div className="source-meta">
                        <b>{src.title || getDomain(src.url)}</b>
                        <small>{getDomain(src.url)}</small>
                      </div>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="assistant-footer-row">
          <time className="msg-time">{formatTime(message.timestamp)}</time>
          <div className="message-actions">
            <button type="button" onClick={() => onCopy(message.content)} title="Copy"><Copy size={13} /></button>
            <button type="button" onClick={() => onRegenerate(index)} title="Regenerate"><RotateCcw size={13} /></button>
            <button
              type="button"
              onClick={() => onFeedback(index, 'like')}
              className={message.feedback === 'like' ? 'selected' : ''}
              title="Like"
            >
              <Heart size={13} />
            </button>
            <button
              type="button"
              onClick={() => onFeedback(index, 'dislike')}
              className={message.feedback === 'dislike' ? 'selected' : ''}
              title="Dislike"
            >
              <X size={13} />
            </button>
            <button type="button" onClick={() => onSpeak(message.content)} title="Read aloud"><Volume2 size={13} /></button>
            {previewableBlock && (
              <button type="button" onClick={() => onOpenStudio?.(previewableBlock.code)} title="Open in Studio">
                <Layers size={13} />
              </button>
            )}
            <div className="action-menu-wrap">
              <button type="button" onClick={() => setMenuOpen(o => !o)} title="More"><MoreHorizontal size={13} /></button>
              {menuOpen && (
                <div className="popover-card action-menu" onMouseLeave={() => setMenuOpen(false)}>
                  <button type="button" onClick={() => { setMenuOpen(false); onBranch(index); }}>Branch conversation</button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      api.shareOrDownloadText({
                        filename: `mashal-message-${index}.md`,
                        content: message.content || ''
                      });
                    }}
                  >
                    Download Markdown
                  </button>
                  {codeBlocks.length > 0 && (
                    <button type="button" onClick={() => { setMenuOpen(false); onOpenStudio?.(codeBlocks[0].code); }}>
                      Open in Studio
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {isLastAssistant && !generating && followUps.length > 0 && (
          <div className="followups-block">
            <p className="followups-label">FOLLOW-UPS</p>
            <div className="followups-list">
              {followUps.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  className="followup-chip"
                  onClick={() => onFollowUp(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </motion.article>
  );
});

function Topbar({
  title, contextInfo, breakdown, sidebarCollapsed, onExpandSidebar, onOpenMobileMenu,
  searchWithin, setSearchWithin, hasChat, chat, onRename, onPin, onArchive, onExport,
  onDelete, onOpenStudio, onOpenSettings, onOpenTools, showBack, onBack
}) {
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const overflowRef = useRef();

  useEffect(() => {
    if (!overflowOpen) return undefined;
    const onOutside = e => {
      if (overflowRef.current && !overflowRef.current.contains(e.target)) setOverflowOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [overflowOpen]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        {showBack ? (
          <button type="button" className="icon-button" onClick={onBack} aria-label="Back">
            <ArrowLeft size={18} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="icon-button mobile-menu"
              onClick={onOpenMobileMenu}
              aria-label="Open sidebar"
            >
              <PanelLeft size={18} />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                className="icon-button desktop-expand-btn"
                onClick={onExpandSidebar}
                title="Show sidebar"
                aria-label="Show sidebar"
              >
                <PanelLeft size={18} />
              </button>
            )}
          </>
        )}
        <h1 className="topbar-title">{title}</h1>
      </div>

      <div className="topbar-right">
        {searchOpen && hasChat && (
          <label className="within-search">
            <Search size={13} />
            <input
              autoFocus
              value={searchWithin}
              onChange={e => setSearchWithin(e.target.value)}
              placeholder="Find in chat..."
            />
            {searchWithin && (
              <button type="button" className="clear-search-btn" onClick={() => setSearchWithin('')}>
                <X size={12} />
              </button>
            )}
          </label>
        )}

        <ContextRing
          used={contextInfo.used}
          limit={contextInfo.limit}
          label={contextInfo.label}
          breakdown={breakdown}
        />

        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="topbar-github-btn"
          title="Open GitHub Repository — https://github.com/mashalkhanrana390/Mashal-ai.git"
          aria-label="Open GitHub repository"
          onClick={e => {
            if (window.mashal?.desktop?.openExternal) {
              e.preventDefault();
              window.mashal.desktop.openExternal(GITHUB_REPO_URL);
            }
          }}
        >
          <Github size={15} aria-hidden="true" />
          <span className="topbar-github-label">GitHub</span>
        </a>

        <div className="overflow-wrap" ref={overflowRef}>
          <button
            type="button"
            className="icon-button"
            title="More options"
            aria-label="More options"
            onClick={() => setOverflowOpen(o => !o)}
          >
            <MoreHorizontal size={18} />
          </button>
          {overflowOpen && (
            <div className="popover-card overflow-popover">
              {hasChat && (
                <>
                  <button type="button" onClick={() => { setSearchOpen(s => !s); setOverflowOpen(false); }}>
                    <Search size={14} /> {searchOpen ? 'Hide chat search' : 'Search in chat'}
                  </button>
                  <button type="button" onClick={() => { onPin(); setOverflowOpen(false); }}>
                    <Pin size={14} /> {chat?.pinned ? 'Unpin chat' : 'Pin chat'}
                  </button>
                  <button type="button" onClick={() => { onRename(); setOverflowOpen(false); }}>
                    <Edit3 size={14} /> Rename
                  </button>
                  <button type="button" onClick={() => { onArchive(); setOverflowOpen(false); }}>
                    <Archive size={14} /> {chat?.archived ? 'Unarchive' : 'Archive'}
                  </button>
                  <button type="button" onClick={() => { onExport(); setOverflowOpen(false); }}>
                    <Download size={14} /> Export Markdown
                  </button>
                  <button type="button" className="danger" onClick={() => { onDelete(); setOverflowOpen(false); }}>
                    <Trash2 size={14} /> Delete chat
                  </button>
                  <div className="popover-divider" />
                </>
              )}
              <button type="button" onClick={() => { onOpenStudio(); setOverflowOpen(false); }}>
                <Layers size={14} /> Open Studio
              </button>
              <button type="button" onClick={() => { onOpenTools(); setOverflowOpen(false); }}>
                <Sparkles size={14} /> AI Tools
              </button>
              <button type="button" onClick={() => { onOpenSettings(); setOverflowOpen(false); }}>
                <Settings size={14} /> Settings
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function EmptyChatView({
  prefs, templates, value, setValue, attachments, setAttachments, onSend,
  generating, listening, onStop, onVoice, onDraft, onToast, onPreviewImage,
  onSelectModel, availableModels, webSearchEnabled, onToggleWebSearch,
  onOpenStudio, onOpenSettings, onOpenTools, sidebarCollapsed, onExpandSidebar,
  onOpenMobileMenu, statusCaption, onQuickPrompt
}) {
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const contextInfo = useMemo(() => estimateChatContext([], prefs.model), [prefs.model]);

  const onDragEnter = e => { e.preventDefault(); dragDepth.current += 1; setDragging(true); };
  const onDragLeave = e => { e.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragging(false); };
  const onDragOver = e => e.preventDefault();
  const onDrop = async e => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (e.dataTransfer?.files?.length) {
      const added = await readFilesToAttachments(e.dataTransfer.files, onToast);
      if (added.length) setAttachments(prev => [...prev, ...added]);
    }
  };

  return (
    <main
      className={`chat-view ${dragging ? 'is-dragging' : ''}`}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <AnimatePresence>
        {dragging && (
          <motion.div className="drop-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Upload size={40} />
            <b>Drop files or images to attach</b>
            <span>Images, PDF, DOCX, XLSX, CSV, TXT, and code files</span>
          </motion.div>
        )}
      </AnimatePresence>

      <Topbar
        title="Mashal AI"
        contextInfo={contextInfo}
        breakdown={{ messages: 0, attachments: attachments.length }}
        sidebarCollapsed={sidebarCollapsed}
        onExpandSidebar={onExpandSidebar}
        onOpenMobileMenu={onOpenMobileMenu}
        hasChat={false}
        onOpenStudio={onOpenStudio}
        onOpenSettings={() => onOpenSettings('general')}
        onOpenTools={onOpenTools}
      />

      <section className="empty-canvas">
        <div className="empty-hero">
          <MashalBeacon3D theme={prefs.theme || 'light'} />
          <h2>What can I help you with?</h2>
          <p>Ask a question, upload documents or images, or switch to a specialized tool.</p>

          <div className="empty-pills">
            {templates.slice(0, 4).map(prompt => (
              <button key={prompt.id} type="button" className="followup-chip" onClick={() => onQuickPrompt(prompt.text)}>
                {prompt.title}
              </button>
            ))}
          </div>

          <div className="empty-shortcuts">
            <button type="button" className="ghost-pill-btn" onClick={onOpenTools}>
              <Sparkles size={14} /> Browse 14 AI Tools
            </button>
            <button type="button" className="ghost-pill-btn" onClick={onOpenStudio}>
              <Layers size={14} /> Open Studio &amp; Files
            </button>
          </div>
        </div>
      </section>

      <Composer
        value={value}
        setValue={setValue}
        attachments={attachments}
        setAttachments={setAttachments}
        onSend={onSend}
        generating={generating}
        listening={listening}
        onStop={onStop}
        onVoice={onVoice}
        onDraft={onDraft}
        onToast={onToast}
        onPreviewImage={onPreviewImage}
        prefs={prefs}
        onSelectModel={onSelectModel}
        availableModels={availableModels}
        webSearchEnabled={webSearchEnabled}
        onToggleWebSearch={onToggleWebSearch}
        onOpenStudio={onOpenStudio}
        onOpenSettings={onOpenSettings}
        statusCaption={statusCaption}
      />
    </main>
  );
}

function ChatView({
  chat, prefs, generating, listening, value, setValue, attachments, setAttachments,
  onSend, onStop, onVoice, onDraft, onCopy, onEdit, onRegenerate, onFeedback, onBranch,
  onSpeak, onContinue, onExport, onRename, onPin, onArchive, onDelete,
  sidebarCollapsed, onExpandSidebar, onOpenMobileMenu, searchWithin, setSearchWithin,
  onToast, onPreviewImage, onSelectModel, availableModels, webSearchEnabled,
  onToggleWebSearch, onOpenStudio, onOpenSettings, onOpenTools, statusCaption, onFollowUp
}) {
  const bottom = useRef();
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat?.messages, generating]);

  const contextInfo = useMemo(() => estimateChatContext(chat?.messages || [], prefs.model), [chat?.messages, prefs.model]);
  const attachmentCount = useMemo(
    () => (chat?.messages || []).reduce((acc, m) => acc + (m.images?.length || 0) + (m.files?.length || 0), 0),
    [chat?.messages]
  );

  if (!chat) return null;

  const query = searchWithin.trim().toLowerCase();
  const indexedMessages = chat.messages
    .map((message, originalIndex) => ({ message, originalIndex }))
    .filter(({ message }) => !query || String(message.displayContent ?? message.content ?? '').toLowerCase().includes(query));

  let lastAssistantIdx = -1;
  for (let i = chat.messages.length - 1; i >= 0; i -= 1) {
    if (chat.messages[i]?.role === 'assistant') {
      lastAssistantIdx = i;
      break;
    }
  }

  const onDragEnter = e => { e.preventDefault(); dragDepth.current += 1; setDragging(true); };
  const onDragLeave = e => { e.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragging(false); };
  const onDragOver = e => e.preventDefault();
  const onDrop = async e => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (e.dataTransfer?.files?.length) {
      const added = await readFilesToAttachments(e.dataTransfer.files, onToast);
      if (added.length) setAttachments(prev => [...prev, ...added]);
    }
  };

  return (
    <motion.main
      className={`chat-view ${dragging ? 'is-dragging' : ''}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <AnimatePresence>
        {dragging && (
          <motion.div className="drop-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Upload size={40} />
            <b>Drop files or images to attach</b>
            <span>Images, PDF, DOCX, XLSX, CSV, TXT, and code files</span>
          </motion.div>
        )}
      </AnimatePresence>

      <Topbar
        title={chat.title}
        contextInfo={contextInfo}
        breakdown={{ messages: chat.messages.length, attachments: attachmentCount }}
        sidebarCollapsed={sidebarCollapsed}
        onExpandSidebar={onExpandSidebar}
        onOpenMobileMenu={onOpenMobileMenu}
        searchWithin={searchWithin}
        setSearchWithin={setSearchWithin}
        hasChat
        chat={chat}
        onRename={onRename}
        onPin={onPin}
        onArchive={onArchive}
        onExport={onExport}
        onDelete={onDelete}
        onOpenStudio={onOpenStudio}
        onOpenSettings={() => onOpenSettings('general')}
        onOpenTools={onOpenTools}
      />

      <section className="messages">
        <div className="messages-inner">
          {indexedMessages.length === 0 ? (
            <div className="chat-empty">
              <GlowingOrb size={40} />
              <h2>{query ? 'No matching messages' : 'Start a conversation'}</h2>
              <p>{query ? 'Try a different search term.' : 'Ask a question, upload an image, or drop a document/code file.'}</p>
            </div>
          ) : (
            indexedMessages.map(({ message, originalIndex }) => (
              <Message
                key={`${message.timestamp}-${originalIndex}`}
                message={message}
                index={originalIndex}
                isLastAssistant={originalIndex === lastAssistantIdx}
                generating={generating}
                onCopy={onCopy}
                onEdit={onEdit}
                onRegenerate={onRegenerate}
                onFeedback={onFeedback}
                onBranch={onBranch}
                onSpeak={onSpeak}
                onFollowUp={onFollowUp}
                onPreviewImage={onPreviewImage}
                onOpenStudio={code => onOpenStudio(code)}
              />
            ))
          )}

          {!generating && chat.messages.length > 0 && chat.messages.at(-1)?.role === 'assistant' && !chat.messages.at(-1)?.error && (
            <div className="continue-row">
              <button type="button" className="continue-button" onClick={onContinue}>
                <RotateCcw size={13} /> Continue generating
              </button>
            </div>
          )}
          <div ref={bottom} />
        </div>
      </section>

      <Composer
        value={value}
        setValue={setValue}
        attachments={attachments}
        setAttachments={setAttachments}
        onSend={onSend}
        generating={generating}
        listening={listening}
        onStop={onStop}
        onVoice={onVoice}
        onDraft={onDraft}
        onToast={onToast}
        onPreviewImage={onPreviewImage}
        prefs={prefs}
        onSelectModel={onSelectModel}
        availableModels={availableModels}
        webSearchEnabled={webSearchEnabled}
        onToggleWebSearch={onToggleWebSearch}
        onOpenStudio={() => onOpenStudio()}
        onOpenSettings={onOpenSettings}
        statusCaption={statusCaption}
      />
    </motion.main>
  );
}

function ModuleView({ module, prefs, onBack, onOpenChat, onToast, onPreviewImage, onOpenStudio, onOpenSettings, onOpenTools }) {
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState([]);
  const abortRef = useRef();
  const Icon = ICONS[module.icon] || Sparkles;

  useEffect(() => {
    setPrompt('');
    setOutput('');
    setFiles([]);
  }, [module.id]);

  const accept = module.accepts === 'images' ? ACCEPT_IMAGES
    : module.accepts === 'pdf' ? '.pdf'
      : module.accepts === 'docs' ? ACCEPT_DOCS
        : module.accepts === 'code' ? ACCEPT_CODE
          : ACCEPT_ALL;

  const showFileDrop = Boolean(module.accepts);

  const run = async () => {
    if (!prompt.trim() && files.length === 0) return;
    setLoading(true);
    setOutput('');
    abortRef.current = new AbortController();
    try {
      if (module.id === 'research') {
        const data = await api.research({
          query: prompt,
          signal: abortRef.current.signal
        });
        const links = data.sources?.length
          ? `\n\n### Sources\n${data.sources.map(s => `- [${s.title || s.url}](${s.url})`).join('\n')}`
          : '';
        setOutput(`${data.answer || ''}${links}`);
        setLoading(false);
        return;
      }

      const system = `You are Mashal AI's ${module.label}. ${module.description} Be accurate, well-structured, and practical.`;
      const { images, docBlocks } = files.length ? await processAttachments(files) : { images: [], docBlocks: [] };
      const textPrompt = [docBlocks.join('\n\n'), prompt.trim() || (images.length ? 'Analyze the attached image(s) in detail.' : 'Analyze and summarize the attached file(s).')]
        .filter(Boolean)
        .join('\n\n');

      const userContent = images.length
        ? [{ type: 'text', text: textPrompt }, ...images.map(img => ({ type: 'image_url', image_url: { url: img.dataUrl } }))]
        : textPrompt;

      await api.streamChat({
        model: prefs.model,
        temperature: prefs.temperature,
        maxTokens: prefs.maxTokens,
        messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }],
        signal: abortRef.current.signal,
        onChunk: state => setOutput(state.content || '')
      });
    } catch (error) {
      if (error.name !== 'AbortError') setOutput(`**Error:** ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const saveToChat = () => {
    if (!output) return;
    const savedImages = files.filter(f => f.kind === 'image').map(f => ({ name: f.name, dataUrl: f.dataUrl }));
    const savedFiles = files.map(f => ({ name: f.name, kind: f.kind, size: f.size }));
    onOpenChat({
      title: `${module.label}: ${(prompt || files[0]?.name || 'New task').slice(0, 32)}`,
      messages: [
        { role: 'user', content: prompt || `Use ${module.label}`, displayContent: prompt || `Use ${module.label}`, images: savedImages, files: savedFiles, timestamp: Date.now() },
        { role: 'assistant', content: output, timestamp: Date.now() }
      ]
    });
  };

  const taskHints = module.id === 'writing' ? ['Write a professional email', 'Rewrite cleanly', 'Polish grammar & tone', 'Draft an essay outline']
    : module.id === 'python' ? ['Explain this Python code', 'Optimize performance', 'Write a script for', 'Fix this traceback']
      : module.id === 'cpp' ? ['Explain pointers & STL', 'Debug memory issue', 'Write fast algorithm for', 'Convert C++ to modern C++20']
        : module.id === 'javascript' ? ['Debug async/await', 'Refactor React hook', 'Write Node.js API route', 'Explain closures']
          : module.id === 'sql' ? ['Write a JOIN query', 'Optimize slow query', 'Design schema for', 'Explain window functions']
            : module.id === 'summarizer' ? ['Summarize in 5 bullet points', 'Executive summary', 'Key takeaways']
              : module.id === 'translate' ? ['Translate to Urdu', 'Translate to English', 'Translate to Arabic', 'Translate to Spanish']
                : module.id === 'math' ? ['Solve step by step', 'Explain this formula', 'Check my proof']
                  : module.id === 'study' ? ['Create a quiz', 'Make flashcards', 'Build a study plan', 'Explain simply']
                    : module.id === 'image' ? ['Describe this image', 'Extract all text (OCR)', 'Explain this diagram', 'Debug this screenshot']
                      : module.id === 'debug' ? ['Find the root cause', 'Suggest a clean fix', 'Check edge cases']
                        : [];

  const ctx = estimateChatContext([{ role: 'user', content: prompt }, { role: 'assistant', content: output }], prefs.model);

  return (
    <motion.main className="module-view" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <Topbar
        title={module.label}
        contextInfo={ctx}
        breakdown={{ messages: output ? 2 : 0, attachments: files.length }}
        showBack
        onBack={onBack}
        hasChat={false}
        onOpenStudio={() => onOpenStudio()}
        onOpenSettings={() => onOpenSettings('general')}
        onOpenTools={onOpenTools}
      />
      <div className="module-content">
        <div className="module-hero">
          <span className="module-hero-icon"><Icon size={26} /></span>
          <p className="eyebrow">SPECIALIZED AI TOOL</p>
          <h1>{module.label}</h1>
          <p>{module.description}</p>
        </div>
        {taskHints.length > 0 && (
          <div className="task-hints">
            {taskHints.map(task => <button key={task} type="button" onClick={() => setPrompt(task + ': ')}>{task}</button>)}
          </div>
        )}
        {showFileDrop && (
          <label className="file-drop">
            <Upload size={22} />
            <b>{files.length ? `${files.length} file(s) selected` : 'Click to choose file(s)'}</b>
            <small>{module.accepts === 'images' ? 'PNG, JPG, JPEG, WEBP, GIF · up to 10 MB' : 'Up to 10 MB per file'}</small>
            <input
              type="file"
              multiple
              hidden
              accept={accept}
              onChange={async e => {
                const added = await readFilesToAttachments(e.target.files, onToast);
                if (added.length) setFiles(prev => [...prev, ...added]);
                e.target.value = '';
              }}
            />
          </label>
        )}
        {files.length > 0 && (
          <div className="attachment-strip module-strip">
            {files.map(file => (
              <div key={file.id} className={`attachment-card ${file.kind === 'image' ? 'is-image' : ''}`}>
                {file.kind === 'image' ? (
                  <button type="button" className="attachment-thumb" onClick={() => onPreviewImage(file.dataUrl)}>
                    <img src={file.dataUrl} alt={file.name} />
                  </button>
                ) : (
                  <span className="attachment-icon"><FileText size={16} /></span>
                )}
                <div className="attachment-info"><span>{file.name}</span><small>{formatFileSize(file.size)}</small></div>
                <button type="button" className="attachment-remove" onClick={() => setFiles(prev => prev.filter(x => x.id !== file.id))}><X size={13} /></button>
              </div>
            ))}
          </div>
        )}
        {module.id === 'research' && (
          <div className="research-note"><Globe2 size={16} />Requires a Tavily API key configured in Settings → AI Providers.</div>
        )}
        <div className="module-input">
          <textarea
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder={module.id === 'research' ? 'What should I research?' : 'Describe your task or question…'}
          />
          <button type="button" onClick={loading ? () => abortRef.current?.abort() : run}>
            {loading ? <Square size={15} /> : <Sparkles size={16} />}
            {loading ? 'Stop' : 'Run task'}
          </button>
        </div>
        {output && (
          <div className="module-output">
            <div className="output-head">
              <b>Result</b>
              <div>
                <button type="button" onClick={async () => { await copyText(output); onToast?.('Copied!'); }}><Copy size={14} />Copy</button>
                <button type="button" onClick={saveToChat}><MessageSquare size={14} />Save to chat</button>
              </div>
            </div>
            <Markdown content={output} onOpenStudio={code => onOpenStudio(code)} />
          </div>
        )}
      </div>
    </motion.main>
  );
}

function SettingsPanel({
  open, initialSection = 'general', onClose, prefs, setPrefs, memories, setMemories, folders, setFolders,
  chats, setChats, templates, setTemplates, onClearHistory, onToast,
  userName, onChangeUserName, onModelsFetched, onServerUrlSaved
}) {
  const [section, setSection] = useState(initialSection);
  const [key, setKey] = useState('');
  const [searchKey, setSearchKey] = useState('');
  const [baseUrl, setBaseUrl] = useState(prefs.baseUrl);
  const [serverUrl, setServerUrlState] = useState(() => api.getServerUrl());
  const [status, setStatus] = useState('');
  const [memoryText, setMemoryText] = useState('');
  const [models, setModels] = useState([]);
  const [desktopStartup, setDesktopStartup] = useState(false);
  const importRef = useRef();

  useEffect(() => {
    if (open && initialSection) setSection(initialSection);
  }, [open, initialSection]);

  useEffect(() => {
    if (open) {
      setServerUrlState(api.getServerUrl());
      api.getSettings().then(data => {
        setBaseUrl(data.baseUrl || prefs.baseUrl);
        setStatus(data.hasKey ? 'API key is securely saved.' : 'No API key saved yet.');
      }).catch(() => setStatus('Could not read provider settings.'));
      window.mashal?.desktop?.getStartup?.().then?.(setDesktopStartup);
    }
  }, [open, prefs.baseUrl]);

  const saveProvider = async (opts = {}) => {
    setStatus('Saving...');
    try {
      await api.saveSettings({
        apiKey: key,
        searchApiKey: searchKey,
        baseUrl,
        serverUrl,
        ...opts
      });
      setStatus('Provider settings saved.');
      setPrefs(p => ({ ...p, baseUrl }));
      onServerUrlSaved?.(api.getServerUrl());
      setKey('');
      setSearchKey('');
    } catch (err) {
      setStatus(err.message || 'Could not save settings.');
    }
  };

  const testProvider = async () => {
    setStatus('Testing connection...');
    try {
      const data = await api.testProvider({ apiKey: key, baseUrl, model: prefs.model });
      setStatus('Connection successful.');
      if (data.models) {
        setModels(data.models);
        onModelsFetched?.(data.models);
      }
    } catch (err) {
      setStatus(err.message || 'Connection failed.');
    }
  };

  const backup = async () => {
    await api.shareOrDownloadText({
      filename: 'mashal-ai-backup.json',
      content: JSON.stringify({ chats, prefs, memories, folders }, null, 2),
      mimeType: 'application/json'
    });
    onToast('Backup downloaded.');
  };

  const restore = async file => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.chats) setChats(data.chats);
      if (data.prefs) setPrefs(mergePrefs(data.prefs));
      if (data.memories) setMemories(data.memories);
      if (data.folders) setFolders(data.folders);
      onToast('Backup restored.');
    } catch {
      onToast('This backup file is not valid.');
    }
  };

  const addMemory = () => {
    if (!memoryText.trim()) return;
    setMemories(m => [...m, { id: uid(), text: memoryText.trim(), createdAt: Date.now() }]);
    setMemoryText('');
  };

  const sections = [
    ['general', 'General', Globe2],
    ['appearance', 'Appearance', Sparkles],
    ['providers', 'AI Providers', Bot],
    ['models', 'Model Management', Settings],
    ['voice', 'Voice', Volume2],
    ['chat', 'Chat Preferences', MessageSquare],
    ['memory', 'Memory', Heart],
    ['privacy', 'Data & Privacy', Shield],
    ['shortcuts', 'Keyboard Shortcuts', Keyboard],
    ['notifications', 'Notifications', Info],
    ['backup', 'Backup & Restore', Download],
    ['about', 'About', Info]
  ];
  const voices = typeof window !== 'undefined' && window.speechSynthesis ? speechSynthesis.getVoices() : [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="settings-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.section className="settings-panel" initial={{ scale: 0.96, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 14 }} onClick={e => e.stopPropagation()}>
            <header>
              <div><p className="eyebrow">CONTROL CENTER</p><h2>Settings</h2></div>
              <button type="button" className="icon-button" onClick={onClose} aria-label="Close settings"><X size={20} /></button>
            </header>
            <div className="settings-layout">
              <nav>
                {sections.map(([id, label, Icon]) => (
                  <button key={id} type="button" className={section === id ? 'active' : ''} onClick={() => setSection(id)}>
                    <Icon size={15} />{label}
                  </button>
                ))}
              </nav>
              <div className="settings-content">
                {section === 'general' && <>
                  <h3>General</h3>
                  <label>Display name
                    <input
                      value={userName}
                      onChange={e => onChangeUserName(e.target.value)}
                      placeholder="Enter your name"
                      maxLength={40}
                    />
                  </label>
                  <label>AI personality
                    <select value={prefs.personality} onChange={e => setPrefs(p => ({ ...p, personality: e.target.value }))}>
                      {Object.keys(PERSONAS).map(k => <option key={k}>{k}</option>)}
                    </select>
                  </label>
                  <label>Custom system instructions
                    <textarea value={prefs.system} onChange={e => setPrefs(p => ({ ...p, system: e.target.value }))} />
                  </label>
                  <label>Launch on startup (desktop only)
                    <input type="checkbox" checked={desktopStartup} onChange={async e => { setDesktopStartup(e.target.checked); await window.mashal?.desktop?.setStartup?.(e.target.checked); }} />
                  </label>
                </>}
                {section === 'appearance' && <>
                  <h3>Appearance</h3>
                  <div className="theme-options">
                    <button type="button" className={prefs.theme === 'light' ? 'active' : ''} onClick={() => setPrefs(p => ({ ...p, theme: 'light' }))}>
                      <Sun size={16} /> Clean Light
                    </button>
                    <button type="button" className={prefs.theme === 'dark' ? 'active' : ''} onClick={() => setPrefs(p => ({ ...p, theme: 'dark' }))}>
                      <Moon size={16} /> Midnight Dark
                    </button>
                  </div>
                  <label>Font size
                    <select value={prefs.fontSize} onChange={e => setPrefs(p => ({ ...p, fontSize: e.target.value }))}>
                      <option value="small">Small</option>
                      <option value="medium">Medium (Default)</option>
                      <option value="large">Large</option>
                    </select>
                  </label>
                  <label>Compact layout
                    <input type="checkbox" checked={prefs.compact} onChange={e => setPrefs(p => ({ ...p, compact: e.target.checked }))} />
                  </label>
                </>}
                {section === 'providers' && <>
                  <h3>AI Providers</h3>
                  <label>Custom API endpoint
                    <input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://openrouter.ai/api/v1" />
                  </label>
                  <label>API key ({api.isNativeAndroid() ? 'stored on device' : 'stored on server'})
                    <input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="Leave blank to keep saved key" />
                  </label>
                  <label>Tavily search API key
                    <input type="password" value={searchKey} onChange={e => setSearchKey(e.target.value)} placeholder="Leave blank to keep saved key" />
                  </label>
                  <label>Mashal Server URL (for Android Connected Mode)
                    <input
                      value={serverUrl}
                      onChange={e => setServerUrlState(e.target.value)}
                      placeholder="Optional, e.g. http://192.168.1.50:3000"
                    />
                  </label>
                  <div className="setting-actions">
                    <button type="button" onClick={() => saveProvider()}>Save provider</button>
                    <button type="button" onClick={testProvider}>Test connection</button>
                    <button type="button" className="danger-button" onClick={() => saveProvider({ clearKey: true })}>Clear API key</button>
                  </div>
                  <p className="status-text">{status}</p>
                  <small>Supports OpenRouter, OpenAI, Ollama, and any OpenAI-compatible API. Vision image analysis requires a vision-capable model.</small>
                </>}
                {section === 'models' && <>
                  <h3>Model Management</h3>
                  <label>Current model
                    <input value={prefs.model} onChange={e => setPrefs(p => ({ ...p, model: e.target.value }))} />
                  </label>
                  <label>Temperature ({prefs.temperature})
                    <input type="range" min="0" max="2" step="0.1" value={prefs.temperature} onChange={e => setPrefs(p => ({ ...p, temperature: +e.target.value }))} />
                  </label>
                  <label>Max response tokens
                    <input type="number" min="128" max="32768" step="128" value={prefs.maxTokens} onChange={e => setPrefs(p => ({ ...p, maxTokens: Math.max(128, Math.min(32768, Number(e.target.value) || 2048)) }))} />
                  </label>
                  <p><b>Vision-capable models (recommended for images):</b></p>
                  <div className="model-chips">
                    {VISION_MODEL_SUGGESTIONS.map(m => (
                      <button type="button" key={m} className={prefs.model === m ? 'active' : ''} onClick={() => setPrefs(p => ({ ...p, model: m }))}>{m}</button>
                    ))}
                  </div>
                  {models.length > 0 && <>
                    <p><b>Available models from provider:</b></p>
                    <div className="model-list">
                      {models.map(model => <button type="button" key={model} onClick={() => setPrefs(p => ({ ...p, model }))}>{model}</button>)}
                    </div>
                  </>}
                </>}
                {section === 'voice' && <>
                  <h3>Voice</h3>
                  <label>Voice
                    <select value={prefs.voice} onChange={e => setPrefs(p => ({ ...p, voice: e.target.value }))}>
                      <option value="">System default</option>
                      {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
                    </select>
                  </label>
                  <label>Rate ({prefs.rate})
                    <input type="range" min="0.5" max="2" step="0.1" value={prefs.rate} onChange={e => setPrefs(p => ({ ...p, rate: +e.target.value }))} />
                  </label>
                  <label>Pitch ({prefs.pitch})
                    <input type="range" min="0.5" max="2" step="0.1" value={prefs.pitch} onChange={e => setPrefs(p => ({ ...p, pitch: +e.target.value }))} />
                  </label>
                </>}
                {section === 'chat' && <>
                  <h3>Chat Preferences</h3>
                  <label>Enable memory
                    <input type="checkbox" checked={prefs.memoryEnabled} onChange={e => setPrefs(p => ({ ...p, memoryEnabled: e.target.checked }))} />
                  </label>
                  <h3>Prompt library</h3>
                  <div className="prompt-library">
                    {templates.map(prompt => (
                      <button type="button" key={prompt.id} onClick={() => setTemplates(items => items.map(item => item.id === prompt.id ? { ...item, favorite: !item.favorite } : item))}>
                        <Heart size={15} fill={prompt.favorite ? 'currentColor' : 'none'} />
                        <span><b>{prompt.title}</b><small>{prompt.text}</small></span>
                      </button>
                    ))}
                  </div>
                </>}
                {section === 'memory' && <>
                  <h3>User-controlled memory</h3>
                  <p>Save preferences or facts you want Mashal AI to remember across conversations.</p>
                  <div className="memory-add">
                    <input value={memoryText} onChange={e => setMemoryText(e.target.value)} placeholder="For example: I prefer concise Python examples." />
                    <button type="button" onClick={addMemory}>Save memory</button>
                  </div>
                  <div className="memory-list">
                    {memories.map(memory => (
                      <div key={memory.id}>
                        <input defaultValue={memory.text} onBlur={e => setMemories(m => m.map(x => x.id === memory.id ? { ...x, text: e.target.value } : x))} />
                        <button type="button" onClick={() => setMemories(m => m.filter(x => x.id !== memory.id))}><Trash2 size={15} /></button>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="danger-button" onClick={() => setMemories([])}>Clear all memories</button>
                </>}
                {section === 'privacy' && <>
                  <h3>Data &amp; Privacy</h3>
                  <p>Conversations are stored locally on your machine (`mashal-db.json` or device storage). Desktop/server API keys are encrypted via Windows safeStorage and never stored in browser `localStorage`.</p>
                  <div className="setting-actions">
                    <button type="button" className="danger-button" onClick={onClearHistory}>Clear all conversations</button>
                    <button
                      type="button"
                      className="danger-button"
                      onClick={async () => {
                        await api.clearAllLocalData();
                        onChangeUserName('');
                        setChats([]);
                        setMemories([]);
                        setPrefs(mergePrefs(DEFAULT_PREFS));
                        onToast('All local data cleared.');
                      }}
                    >
                      Clear all local data
                    </button>
                  </div>
                </>}
                {section === 'shortcuts' && <>
                  <h3>Keyboard Shortcuts</h3>
                  <div className="shortcut-list">
                    <span>New chat <kbd>Ctrl N</kbd></span>
                    <span>Open settings <kbd>Ctrl ,</kbd></span>
                    <span>Search conversations <kbd>Ctrl K</kbd></span>
                    <span>Send message <kbd>Enter</kbd></span>
                    <span>New line <kbd>Shift Enter</kbd></span>
                    <span>Paste image <kbd>Ctrl V</kbd></span>
                  </div>
                </>}
                {section === 'notifications' && <>
                  <h3>Notifications</h3>
                  <label>Desktop notifications
                    <input type="checkbox" checked={prefs.notifications} onChange={e => setPrefs(p => ({ ...p, notifications: e.target.checked }))} />
                  </label>
                  <button type="button" onClick={() => window.mashal?.desktop?.notify?.('Mashal AI', 'Desktop notifications are ready.')}>Test notification</button>
                </>}
                {section === 'backup' && <>
                  <h3>Backup &amp; Restore</h3>
                  <p>Export or restore all conversations, preferences, folders, and memories as JSON.</p>
                  <div className="setting-actions">
                    <button type="button" onClick={backup}>Download backup</button>
                    <button type="button" onClick={() => importRef.current?.click()}>Restore backup</button>
                  </div>
                  <input ref={importRef} type="file" hidden accept=".json" onChange={e => { restore(e.target.files[0]); e.target.value = ''; }} />
                </>}
                {section === 'about' && <>
                  <h3>About Mashal AI</h3>
                  <Logo />
                  <p><b>Your Intelligent AI Companion.</b></p>
                  <p>Version 3.1.0 · Web + Windows Desktop + Android.</p>
                  <p><b>Developer Portfolio</b></p>
                  <p>Created &amp; maintained by <b>Mashal Khan</b> — building modern AI workspaces across web, Windows desktop, and Android.</p>
                  <p>
                    <b>GitHub Repository: </b>
                    <a
                      href={GITHUB_REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={e => {
                        if (window.mashal?.desktop?.openExternal) {
                          e.preventDefault();
                          window.mashal.desktop.openExternal(GITHUB_REPO_URL);
                        }
                      }}
                    >
                      {GITHUB_REPO_GIT}
                    </a>
                  </p>
                  <p><b>What&apos;s new in v3.1.0</b></p>
                  <ul style={{ margin: '6px 0 0 18px', lineHeight: 1.7 }}>
                    <li>Upgraded upper-right header with a clear labeled <b>GitHub</b> button linking to <code>Mashal-ai</code>.</li>
                    <li>Fixed microphone input on Electron desktop &amp; browsers with proper audio permissions, clear error feedback, and automatic <code>MediaRecorder</code> + <code>/api/transcribe</code> fallback.</li>
                    <li>Hardened security across server, Electron IPC/navigation, Markdown URL filtering, and Android backup settings.</li>
                    <li>Verified desktop (1280×800) and mobile (390×844) layouts with zero overflow or console errors.</li>
                  </ul>
                </>}
              </div>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  const [chats, setChats] = useState(() => readStore(STORAGE_KEYS.chats, []));
  const [prefs, setPrefs] = useState(() => mergePrefs(readStore(STORAGE_KEYS.prefs, DEFAULT_PREFS)));
  const [userName, setUserName] = useState(() => {
    const stored = readStore(STORAGE_KEYS.userName, '');
    if (typeof stored === 'string' && stored.trim()) return stored.trim();
    const prefName = readStore(STORAGE_KEYS.prefs, {})?.userName;
    return typeof prefName === 'string' ? prefName.trim() : '';
  });
  const [memories, setMemories] = useState(() => readStore(STORAGE_KEYS.memories, []));
  const [folders, setFolders] = useState(() => readStore(STORAGE_KEYS.folders, ['Personal', 'Work']));
  const [templates, setTemplates] = useState(() => readStore(STORAGE_KEYS.prompts, PROMPTS));
  const [dbLoaded, setDbLoaded] = useState(false);

  const [activeChatId, setActiveChatId] = useState(null);
  const [view, setView] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState('general');
  const [studioState, setStudioState] = useState({ open: false, tab: 'preview', code: '' });
  const [toolsOpen, setToolsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeFolder, setActiveFolder] = useState('all');
  const [value, setValue] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [listening, setListening] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [availableModels, setAvailableModels] = useState([]);
  const [serverUrl, setServerUrl] = useState(() => api.getServerUrl());
  const [searchWithin, setSearchWithin] = useState('');
  const [toast, setToast] = useState('');
  const [dialog, setDialog] = useState(null);
  const [lightboxSrc, setLightboxSrc] = useState(null);

  const abortRef = useRef();
  const recognitionRef = useRef();
  const mediaRecorderRef = useRef();
  const mediaStreamRef = useRef();
  const audioChunksRef = useRef([]);
  const generatingRef = useRef(false);
  const activeChat = useMemo(() => chats.find(c => c.id === activeChatId), [chats, activeChatId]);

  useEffect(() => { generatingRef.current = generating; }, [generating]);

  // Mark desktop shell class on <body> for Electron titleBarOverlay clearance
  useEffect(() => {
    const isDesktop = Boolean(window.mashal?.desktop);
    document.body.classList.toggle('is-desktop', isDesktop);
    document.body.classList.toggle('desktop-shell', isDesktop);
  }, []);

  // Load persistent DB on startup
  useEffect(() => {
    let cancelled = false;
    api.getDb()
      .then(data => {
        if (cancelled || !data) { setDbLoaded(true); return; }
        if (Array.isArray(data.chats) && data.chats.length > 0) setChats(data.chats);
        if (data.prefs) {
          setPrefs(mergePrefs(data.prefs));
          const serverName = typeof data.prefs.userName === 'string' ? data.prefs.userName.trim() : '';
          if (serverName) {
            setUserName(prev => {
              if (prev.trim()) return prev;
              writeStore(STORAGE_KEYS.userName, serverName);
              return serverName;
            });
          }
        }
        if (Array.isArray(data.memories) && data.memories.length > 0) setMemories(data.memories);
        if (Array.isArray(data.folders) && data.folders.length > 0) setFolders(data.folders);
        if (Array.isArray(data.templates) && data.templates.length > 0) setTemplates(data.templates);
        setDbLoaded(true);
      })
      .catch(() => setDbLoaded(true));
    return () => { cancelled = true; };
  }, []);

  // Load available provider models quietly when configured
  useEffect(() => {
    api.listModels().then(data => {
      if (Array.isArray(data?.models) && data.models.length > 0) {
        setAvailableModels(data.models);
      }
    }).catch(() => {});
  }, [prefs.baseUrl]);

  const updateUserName = nextName => {
    setUserName(nextName);
    const trimmed = nextName.trim();
    writeStore(STORAGE_KEYS.userName, trimmed);
    setPrefs(p => ({ ...p, userName: trimmed }));
  };

  // Save changes to localStorage immediately
  useEffect(() => writeStore(STORAGE_KEYS.chats, chats), [chats]);
  useEffect(() => writeStore(STORAGE_KEYS.prefs, prefs), [prefs]);
  useEffect(() => writeStore(STORAGE_KEYS.memories, memories), [memories]);
  useEffect(() => writeStore(STORAGE_KEYS.folders, folders), [folders]);
  useEffect(() => writeStore(STORAGE_KEYS.prompts, templates), [templates]);

  // Debounced sync to server/transport database
  useEffect(() => {
    if (!dbLoaded) return;
    const timer = setTimeout(() => {
      api.saveDb({ chats, prefs, memories, folders, templates }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [chats, prefs, memories, folders, templates, dbLoaded]);

  // Theme & typography attributes + Electron titleBarOverlay sync + meta theme-color
  useEffect(() => {
    const theme = prefs.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.fontSize = prefs.fontSize || 'medium';
    document.documentElement.classList.toggle('compact', Boolean(prefs.compact));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0F1115' : '#FFFFFF');
    window.mashal?.setTheme?.(theme);
    window.mashal?.desktop?.setTheme?.(theme);
  }, [prefs.theme, prefs.fontSize, prefs.compact]);

  useEffect(() => {
    const draft = readStore(STORAGE_KEYS.draft, '');
    setValue(draft || '');
  }, []);

  useEffect(() => {
    const handler = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (generatingRef.current) abortRef.current?.abort();
        setActiveChatId(null);
        setView('dashboard');
        setMobileSidebarOpen(false);
        setValue('');
        setAttachments([]);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarCollapsed(false);
        setMobileSidebarOpen(true);
        setTimeout(() => document.querySelector('.search-field input')?.focus(), 40);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setSettingsSection('general');
        setSettingsOpen(true);
      }
      if (e.key === 'Escape') {
        if (lightboxSrc) setLightboxSrc(null);
        else if (dialog) setDialog(null);
        else if (toolsOpen) setToolsOpen(false);
        else { setSettingsOpen(false); setMobileSidebarOpen(false); }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [dialog, lightboxSrc, toolsOpen]);

  useEffect(() => window.mashal?.desktop?.onUpdateStatus?.(status => {
    if (status === 'update-available') setToast('A Mashal AI update is available.');
    if (status === 'update-downloaded') setToast('Update downloaded. Restart to install.');
  }), []);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timeout);
  }, [toast]);

  const showToast = text => setToast(text);
  const updateChat = (id, updater) => setChats(items => items.map(chat => chat.id === id ? updater(chat) : chat));

  const newChat = () => {
    if (generatingRef.current) abortRef.current?.abort();
    setActiveChatId(null);
    setView('dashboard');
    setMobileSidebarOpen(false);
    setValue('');
    setAttachments([]);
  };
  const openChat = id => { setActiveChatId(id); setView('chat'); setMobileSidebarOpen(false); setSearchWithin(''); };
  const openModule = id => { setView(`module:${id}`); setMobileSidebarOpen(false); };
  const openSettings = (sec = 'general') => { setSettingsSection(sec); setSettingsOpen(true); };
  const openStudio = (code = '') => {
    setStudioState({ open: true, tab: 'preview', code: typeof code === 'string' ? code : '' });
    setMobileSidebarOpen(false);
  };

  const createChat = (title, messages = [], extra = {}) => {
    const chat = {
      id: uid(),
      title,
      messages,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinned: false,
      archived: false,
      folder: '',
      ...extra
    };
    setChats(items => [chat, ...items]);
    setActiveChatId(chat.id);
    setView('chat');
    return chat;
  };

  const reply = async (chatId, historyOverride, options = {}) => {
    const baseMessages = Array.isArray(historyOverride) ? historyOverride : [];
    const initialTools = Array.isArray(options.initialTools) ? options.initialTools : [];
    const useWebSearch = Boolean(options.webSearch);
    const searchQuery = String(options.searchQuery || '').trim();

    const searchToolId = useWebSearch ? uid() : null;
    const startingTools = useWebSearch
      ? [...initialTools, { id: searchToolId, name: 'web_search', summary: 'Searching...', status: 'running' }]
      : initialTools;

    const assistant = {
      role: 'assistant',
      content: '',
      thoughtText: '',
      thoughtDurationMs: 0,
      isThinking: true,
      toolCalls: startingTools,
      sources: [],
      followUps: [],
      timestamp: Date.now(),
      feedback: ''
    };

    updateChat(chatId, c => ({ ...c, updatedAt: Date.now(), messages: [...c.messages, assistant] }));
    abortRef.current = new AbortController();
    setGenerating(true);

    let searchSources = [];
    let searchPromptBlock = '';

    try {
      if (useWebSearch && searchQuery) {
        try {
          const searchData = await api.research({
            query: searchQuery,
            signal: abortRef.current.signal
          });
          searchSources = Array.isArray(searchData.sources) ? searchData.sources : [];
          const summary = `${searchSources.length} source${searchSources.length === 1 ? '' : 's'}`;
          const detail = searchSources.map((s, idx) => `[${idx + 1}] ${s.title || s.url}`).join('\n');

          updateChat(chatId, c => ({
            ...c,
            messages: c.messages.map((m, i) => i === c.messages.length - 1 ? {
              ...m,
              sources: searchSources,
              toolCalls: (m.toolCalls || []).map(t => t.id === searchToolId ? { ...t, status: 'done', summary, detail } : t)
            } : m)
          }));

          if (searchSources.length > 0) {
            searchPromptBlock = `Web search results for "${searchQuery}":\n${searchSources
              .map((s, idx) => `[${idx + 1}] ${s.title || s.url} (${s.url})\n${s.content || ''}`)
              .join('\n\n')}\n\nCite relevant facts inline using [1], [2], etc.`;
          }
        } catch (searchErr) {
          if (searchErr.name === 'AbortError') throw searchErr;
          updateChat(chatId, c => ({
            ...c,
            messages: c.messages.map((m, i) => i === c.messages.length - 1 ? {
              ...m,
              toolCalls: (m.toolCalls || []).map(t => t.id === searchToolId ? {
                ...t,
                status: 'error',
                summary: 'Search unavailable',
                detail: searchErr.message
              } : t)
            } : m)
          }));
          showToast(searchErr.message || 'Web search failed; continuing without search.');
        }
      }

      const memory = prefs.memoryEnabled && memories.length
        ? `Relevant user memories:\n${memories.map(m => m.text).join('\n')}`
        : '';
      const personality = PERSONAS[prefs.personality] || prefs.system;
      const system = [personality, prefs.system !== DEFAULT_PREFS.system ? prefs.system : '', memory, searchPromptBlock]
        .filter(Boolean)
        .join('\n\n');

      const trimmedHistory = buildChatContext(baseMessages, 40);
      const messages = [
        { role: 'system', content: system },
        ...trimmedHistory.map(m => ({ role: m.role, content: buildApiContent(m) }))
      ];

      const finalState = await api.streamChat({
        model: prefs.model,
        temperature: prefs.temperature,
        maxTokens: prefs.maxTokens,
        messages,
        signal: abortRef.current.signal,
        onChunk: chunk => {
          updateChat(chatId, c => ({
            ...c,
            messages: c.messages.map((m, i) => i === c.messages.length - 1 ? {
              ...m,
              content: chunk.content,
              thoughtText: chunk.thoughtText,
              thoughtDurationMs: chunk.thoughtDurationMs,
              isThinking: chunk.isThinking
            } : m)
          }));
        }
      });

      const parsedFollow = parseFollowUpsFromText(finalState.content || '');
      const lastUserText = baseMessages.at(-1)?.displayContent ?? baseMessages.at(-1)?.content ?? '';
      const followUps = parsedFollow.followUps.length > 0
        ? parsedFollow.followUps
        : (parsedFollow.text.trim() ? generateFollowUps(lastUserText, parsedFollow.text, useWebSearch ? 'research' : '') : []);

      updateChat(chatId, c => ({
        ...c,
        updatedAt: Date.now(),
        messages: c.messages.map((m, i) => i === c.messages.length - 1 ? {
          ...m,
          content: parsedFollow.text,
          thoughtText: finalState.thoughtText,
          thoughtDurationMs: finalState.thoughtDurationMs,
          isThinking: false,
          followUps
        } : m)
      }));
    } catch (error) {
      if (error.name !== 'AbortError') {
        updateChat(chatId, c => ({
          ...c,
          messages: c.messages.map((m, i) => i === c.messages.length - 1 ? {
            ...m,
            content: '',
            isThinking: false,
            error: error.message
          } : m)
        }));
      } else {
        updateChat(chatId, c => ({
          ...c,
          messages: c.messages.map((m, i) => i === c.messages.length - 1 ? {
            ...m,
            isThinking: false
          } : m)
        }));
      }
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const send = async (overrideText = null) => {
    const rawText = typeof overrideText === 'string' ? overrideText : value;
    const text = rawText.trim();
    const currentAttachments = typeof overrideText === 'string' ? [] : attachments;
    if ((!text && currentAttachments.length === 0) || generating) return;

    let processed = { images: [], docBlocks: [], fileMeta: [] };
    const initialTools = [];

    if (currentAttachments.length > 0) {
      showToast('Processing attachment(s)...');
      try {
        processed = await processAttachments(currentAttachments);
        if (processed.fileMeta.length > 0) {
          initialTools.push({
            id: uid(),
            name: 'analyze_files',
            summary: `${processed.fileMeta.length} file${processed.fileMeta.length === 1 ? '' : 's'}`,
            status: 'done',
            detail: processed.fileMeta.map(f => `${f.name} (${formatFileSize(f.size)})`).join('\n')
          });
        }
      } catch (err) {
        showToast(err.message || 'Could not process attachment.');
        return;
      }
    }

    let chatId = activeChatId;
    let chat = activeChat;
    if (!chat) {
      const title = inferChatTitle(text, processed.fileMeta);
      chat = createChat(title, []);
      chatId = chat.id;
    }

    const displayContent = text || (processed.images.length ? 'Analyze the attached image(s).' : 'Analyze the attached file(s).');
    const content = [text, ...processed.docBlocks].filter(Boolean).join('\n\n').trim()
      || (processed.images.length ? 'Analyze the attached image(s).' : '');

    const userMessage = {
      role: 'user',
      content,
      displayContent,
      images: processed.images,
      files: processed.fileMeta,
      timestamp: Date.now()
    };

    updateChat(chatId, c => ({ ...c, updatedAt: Date.now(), messages: [...c.messages, userMessage] }));
    if (typeof overrideText !== 'string') {
      setValue('');
      setAttachments([]);
      writeStore(STORAGE_KEYS.draft, '');
    }

    await reply(chatId, [...(chat.messages || []), userMessage], {
      initialTools,
      webSearch: webSearchEnabled,
      searchQuery: text
    });
  };

  const stop = () => abortRef.current?.abort();
  const copy = async text => {
    try { await copyText(text); showToast('Copied to clipboard.'); }
    catch { showToast('Could not copy text.'); }
  };

  const editMessage = index => {
    if (!activeChat || !activeChat.messages[index]) return;
    const msg = activeChat.messages[index];
    setValue(msg.displayContent ?? msg.content ?? '');
    updateChat(activeChat.id, c => ({ ...c, messages: c.messages.slice(0, index) }));
  };

  const regenerate = index => {
    if (!activeChat) return;
    const history = activeChat.messages.slice(0, index);
    updateChat(activeChat.id, c => ({ ...c, messages: history }));
    const lastUser = history.at(-1);
    reply(activeChat.id, history, {
      webSearch: webSearchEnabled,
      searchQuery: lastUser?.displayContent ?? lastUser?.content ?? ''
    });
  };

  const branch = index => {
    if (!activeChat) return;
    const branchChat = createChat(`${activeChat.title} · branch`, activeChat.messages.slice(0, index + 1));
    showToast('Conversation branch created.');
    openChat(branchChat.id);
  };

  const feedback = (index, val) => updateChat(activeChat.id, c => ({
    ...c,
    messages: c.messages.map((m, i) => i === index ? { ...m, feedback: val } : m)
  }));

  const speak = content => {
    if (!window.speechSynthesis) { showToast('Text-to-speech is not supported.'); return; }
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(content);
    const voice = speechSynthesis.getVoices().find(v => v.voiceURI === prefs.voice);
    if (voice) utterance.voice = voice;
    utterance.rate = prefs.rate;
    utterance.pitch = prefs.pitch;
    speechSynthesis.speak(utterance);
  };

  const stopMediaRecording = () => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {}
  };

  const releaseMediaStream = () => {
    try {
      mediaStreamRef.current?.getTracks?.().forEach(track => track.stop());
    } catch {}
    mediaStreamRef.current = null;
  };

  const startMediaRecorderFallback = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Microphone recording is not supported in this environment.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find(t => {
        try { return MediaRecorder.isTypeSupported(t); } catch { return false; }
      }) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = ev => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        setListening(false);
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        releaseMediaStream();
        mediaRecorderRef.current = null;

        if (!chunks.length) {
          showToast('No audio was captured. Try speaking closer to the mic.');
          return;
        }
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        showToast('Transcribing audio...');
        try {
          const dataUrl = await fileToDataUrl(blob);
          const base64 = String(dataUrl).split(',')[1] || '';
          if (!base64) throw new Error('Could not encode recorded audio.');
          const res = await api.transcribeAudio({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            language: 'en'
          });
          if (res?.text?.trim()) {
            setValue(v => `${v}${v ? ' ' : ''}${res.text.trim()}`);
            showToast('Voice transcribed.');
          } else {
            showToast('No speech detected in the recording.');
          }
        } catch (err) {
          showToast(err?.message || 'Audio recorded, but transcription failed. Configure a Whisper-compatible API key in Settings.');
        }
      };

      recorder.onerror = () => {
        setListening(false);
        releaseMediaStream();
        mediaRecorderRef.current = null;
        showToast('Microphone recording error. Check Windows Privacy → Microphone.');
      };

      recorder.start();
      setListening(true);
      showToast('Recording… Tap the mic again to stop & transcribe.');
    } catch (err) {
      setListening(false);
      releaseMediaStream();
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        showToast('Microphone blocked. Allow mic access in Windows Settings → Privacy → Microphone.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        showToast('No microphone device found. Connect a mic and try again.');
      } else {
        showToast(`Could not start microphone: ${err?.message || 'unknown error'}`);
      }
    }
  };

  useEffect(() => () => {
    try { recognitionRef.current?.stop?.(); } catch {}
    stopMediaRecording();
    releaseMediaStream();
  }, []);

  const voiceInput = () => {
    if (listening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        stopMediaRecording();
        return;
      }
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
        setListening(false);
        return;
      }
    }

    // In Electron desktop, Web Speech API lacks Google's cloud key and fails with "network".
    // Use MediaRecorder + /api/transcribe directly on desktop.
    const isDesktop = Boolean(window.mashal?.desktop);
    if (isDesktop) {
      startMediaRecorderFallback();
      return;
    }

    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      startMediaRecorderFallback();
      return;
    }

    const recognition = new Speech();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    let fellBack = false;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => {
      if (!fellBack) setListening(false);
    };
    recognition.onresult = event => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setValue(v => `${v}${v ? ' ' : ''}${transcript}`);
    };
    recognition.onerror = event => {
      const code = event?.error || '';
      if (code === 'network' || code === 'service-not-allowed') {
        fellBack = true;
        try { recognition.abort(); } catch {}
        startMediaRecorderFallback();
        return;
      }
      setListening(false);
      if (code === 'not-allowed') {
        showToast('Microphone permission denied. Allow mic access in browser/system settings.');
      } else if (code === 'audio-capture') {
        showToast('No microphone detected. Check your audio input device.');
      } else if (code === 'no-speech') {
        showToast('No speech detected. Try again.');
      } else {
        showToast(`Voice recognition error (${code || 'unknown'}).`);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      startMediaRecorderFallback();
    }
  };

  const continueGenerating = () => {
    if (!activeChat) return;
    const msg = {
      role: 'user',
      content: 'Continue your previous response from where you stopped.',
      displayContent: 'Continue generating',
      timestamp: Date.now()
    };
    updateChat(activeChat.id, c => ({ ...c, messages: [...c.messages, msg] }));
    reply(activeChat.id, [...activeChat.messages, msg]);
  };

  const renameChat = id => {
    const chat = chats.find(c => c.id === id);
    if (!chat) return;
    setDialog({
      type: 'prompt',
      title: 'Rename conversation',
      defaultValue: chat.title,
      confirmLabel: 'Rename',
      onConfirm: title => updateChat(id, c => ({ ...c, title }))
    });
  };

  const deleteChat = id => {
    setDialog({
      type: 'confirm',
      title: 'Delete conversation?',
      description: 'This conversation will be permanently removed.',
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => {
        setChats(items => items.filter(c => c.id !== id));
        if (activeChatId === id) newChat();
        showToast('Conversation deleted.');
      }
    });
  };

  const clearHistory = () => {
    setDialog({
      type: 'confirm',
      title: 'Clear all chat history?',
      description: 'All saved conversations will be permanently deleted.',
      confirmLabel: 'Clear all',
      danger: true,
      onConfirm: () => {
        setChats([]);
        newChat();
        api.clearDb().catch(() => {});
        showToast('Chat history cleared.');
      }
    });
  };

  const pinChat = id => updateChat(id, c => ({ ...c, pinned: !c.pinned }));
  const archiveChat = id => updateChat(id, c => ({ ...c, archived: !c.archived }));

  const createFolder = () => {
    setDialog({
      type: 'prompt',
      title: 'Create folder',
      placeholder: 'Folder name',
      confirmLabel: 'Create',
      onConfirm: name => {
        if (!folders.includes(name)) setFolders(f => [...f, name]);
        showToast(`Folder "${name}" created.`);
      }
    });
  };

  const assignFolder = id => {
    const chat = chats.find(c => c.id === id);
    setDialog({
      type: 'prompt',
      title: 'Move to folder',
      defaultValue: chat?.folder || (activeFolder === 'all' || activeFolder === 'archived' ? '' : activeFolder),
      placeholder: 'Folder name',
      confirmLabel: 'Move',
      onConfirm: folder => {
        if (!folders.includes(folder)) setFolders(f => [...f, folder]);
        updateChat(id, c => ({ ...c, folder }));
        showToast(`Moved to "${folder}".`);
      }
    });
  };

  const exportChat = async () => {
    if (!activeChat) return;
    await api.shareOrDownloadText({
      filename: `${activeChat.title.replace(/[^\w-]+/g, '-')}.md`,
      content: buildMarkdownExport(activeChat),
      mimeType: 'text/markdown;charset=utf-8'
    });
    showToast('Conversation exported.');
  };

  const mode = api.getMode();
  const statusCaption = mode === 'android-standalone'
    ? 'Mashal AI · Android standalone (keys stored on device)'
    : (mode === 'android-connected'
      ? `Mashal AI · Connected to ${serverUrl || 'your Mashal server'}`
      : 'Mashal AI · Local workspace · Responses saved on device');

  const module = view.startsWith('module:') ? MODULES.find(m => m.id === view.split(':')[1]) : null;

  return (
    <div className="app-shell">
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        view={view}
        search={search}
        setSearch={setSearch}
        onNew={newChat}
        onOpen={openChat}
        onOpenTools={() => { setToolsOpen(true); setMobileSidebarOpen(false); }}
        onSettings={() => openSettings('general')}
        onStudio={() => openStudio()}
        onRename={renameChat}
        onDelete={deleteChat}
        onPin={pinChat}
        onArchive={archiveChat}
        onFolder={createFolder}
        onAssignFolder={assignFolder}
        onClearHistory={clearHistory}
        folders={folders}
        activeFolder={activeFolder}
        setActiveFolder={setActiveFolder}
        sidebarCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(c => !c)}
        mobileOpen={mobileSidebarOpen}
        setMobileOpen={setMobileSidebarOpen}
        userName={userName}
      />

      <div className="app-content">
        {view === 'dashboard' && (
          <EmptyChatView
            prefs={prefs}
            templates={templates}
            value={value}
            setValue={setValue}
            attachments={attachments}
            setAttachments={setAttachments}
            onSend={() => send()}
            generating={generating}
            listening={listening}
            onStop={stop}
            onVoice={voiceInput}
            onDraft={text => writeStore(STORAGE_KEYS.draft, text)}
            onToast={showToast}
            onPreviewImage={setLightboxSrc}
            onSelectModel={m => setPrefs(p => ({ ...p, model: m }))}
            availableModels={availableModels}
            webSearchEnabled={webSearchEnabled}
            onToggleWebSearch={() => setWebSearchEnabled(w => !w)}
            onOpenStudio={() => openStudio()}
            onOpenSettings={openSettings}
            onOpenTools={() => setToolsOpen(true)}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onOpenMobileMenu={() => setMobileSidebarOpen(true)}
            statusCaption={statusCaption}
            onQuickPrompt={text => {
              setValue(text);
              setTimeout(() => document.querySelector('.composer-card textarea')?.focus(), 20);
            }}
          />
        )}

        {view === 'chat' && activeChat && (
          <ChatView
            chat={activeChat}
            prefs={prefs}
            generating={generating}
            listening={listening}
            value={value}
            setValue={setValue}
            attachments={attachments}
            setAttachments={setAttachments}
            onSend={() => send()}
            onStop={stop}
            onVoice={voiceInput}
            onDraft={text => writeStore(STORAGE_KEYS.draft, text)}
            onCopy={copy}
            onEdit={editMessage}
            onRegenerate={regenerate}
            onFeedback={feedback}
            onBranch={branch}
            onSpeak={speak}
            onContinue={continueGenerating}
            onExport={exportChat}
            onRename={() => renameChat(activeChat.id)}
            onPin={() => pinChat(activeChat.id)}
            onArchive={() => archiveChat(activeChat.id)}
            onDelete={() => deleteChat(activeChat.id)}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onOpenMobileMenu={() => setMobileSidebarOpen(true)}
            searchWithin={searchWithin}
            setSearchWithin={setSearchWithin}
            onToast={showToast}
            onPreviewImage={setLightboxSrc}
            onSelectModel={m => setPrefs(p => ({ ...p, model: m }))}
            availableModels={availableModels}
            webSearchEnabled={webSearchEnabled}
            onToggleWebSearch={() => setWebSearchEnabled(w => !w)}
            onOpenStudio={code => openStudio(code)}
            onOpenSettings={openSettings}
            onOpenTools={() => setToolsOpen(true)}
            statusCaption={statusCaption}
            onFollowUp={prompt => send(prompt)}
          />
        )}

        {module && (
          <ModuleView
            module={module}
            prefs={prefs}
            onBack={() => setView(activeChatId ? 'chat' : 'dashboard')}
            onOpenChat={data => createChat(data.title, data.messages)}
            onToast={showToast}
            onPreviewImage={setLightboxSrc}
            onOpenStudio={code => openStudio(code)}
            onOpenSettings={openSettings}
            onOpenTools={() => setToolsOpen(true)}
          />
        )}
      </div>

      <SettingsPanel
        open={settingsOpen}
        initialSection={settingsSection}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        setPrefs={setPrefs}
        memories={memories}
        setMemories={setMemories}
        folders={folders}
        setFolders={setFolders}
        chats={chats}
        setChats={setChats}
        templates={templates}
        setTemplates={setTemplates}
        onClearHistory={clearHistory}
        onToast={showToast}
        userName={userName}
        onChangeUserName={updateUserName}
        onModelsFetched={setAvailableModels}
        onServerUrlSaved={setServerUrl}
      />

      <ToolsDrawerModal
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        onSelectModule={openModule}
        onOpenStudio={() => openStudio()}
      />

      <Suspense fallback={null}>
        <ArtifactsStudio
          open={studioState.open}
          initialTab={studioState.tab}
          initialCode={studioState.code}
          onClose={() => setStudioState(s => ({ ...s, open: false }))}
          onToast={showToast}
        />
      </Suspense>

      <WelcomeNameModal
        open={dbLoaded && !settingsOpen && !userName.trim()}
        onSave={name => {
          updateUserName(name);
          showToast(`Welcome, ${name}!`);
        }}
      />

      <DialogModal dialog={dialog} onClose={() => setDialog(null)} />
      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

      <AnimatePresence>
        {toast && <motion.div className="toast" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{toast}</motion.div>}
      </AnimatePresence>
    </div>
  );
}
