import { useEffect, useMemo, useState } from 'react';
import {
  Code2, Copy, Download, Eye, FileSpreadsheet, FileText, Image as ImageIcon,
  Play, Plus, Sparkles, Trash2, X
} from 'lucide-react';
import { api } from './api';
import { copyText } from './utils';
import './ArtifactsStudio.css';

const DEFAULT_FILES = [
  {
    id: 'f-html',
    name: 'index.html',
    lang: 'html',
    content: `<div class="card">
  <span class="badge">Mashal AI Artifact</span>
  <h1>Hello from your live workspace</h1>
  <p>Edit the HTML, CSS, or JavaScript tabs to see instant updates here.</p>
  <button id="btn">Click me</button>
  <p id="status" class="status"></p>
</div>`,
  },
  {
    id: 'f-css',
    name: 'styles.css',
    lang: 'css',
    content: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #f7f7f8;
  font-family: Inter, system-ui, sans-serif;
  color: #18181b;
}
.card {
  max-width: 380px;
  padding: 28px;
  border-radius: 20px;
  background: #ffffff;
  border: 1px solid rgba(17, 24, 39, 0.08);
  box-shadow: 0 12px 32px -12px rgba(17, 24, 39, 0.12);
}
.badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 99px;
  background: #eceef2;
  color: #111214;
  font-size: 11px;
  font-weight: 600;
}
h1 { font-size: 22px; margin: 14px 0 8px; }
p { font-size: 14px; color: #6b7280; line-height: 1.5; }
button {
  margin-top: 12px;
  padding: 10px 18px;
  border: 0;
  border-radius: 10px;
  background: #111214;
  color: #fff;
  font-weight: 500;
  cursor: pointer;
}
button:hover { background: #27272a; }
.status { margin-top: 12px; font-weight: 600; color: #16a34a; }`,
  },
  {
    id: 'f-js',
    name: 'script.js',
    lang: 'javascript',
    content: `let clicks = 0;
const btn = document.getElementById('btn');
const status = document.getElementById('status');
if (btn && status) {
  btn.addEventListener('click', () => {
    clicks += 1;
    status.textContent = 'Clicked ' + clicks + (clicks === 1 ? ' time!' : ' times!');
  });
}`,
  },
];

const EXPORT_FORMATS = [
  { id: 'xlsx', label: 'Excel (.xlsx)' },
  { id: 'docx', label: 'Word (.docx)' },
  { id: 'pdf', label: 'PDF (.pdf)' },
  { id: 'pptx', label: 'PowerPoint (.pptx)' },
  { id: 'csv', label: 'CSV (.csv)' },
  { id: 'md', label: 'Markdown (.md)' },
  { id: 'txt', label: 'Text (.txt)' },
  { id: 'json', label: 'JSON (.json)' },
  { id: 'py', label: 'Python (.py)' },
  { id: 'html', label: 'HTML (.html)' },
  { id: 'css', label: 'CSS (.css)' },
  { id: 'js', label: 'JavaScript (.js)' },
];

const EXCEL_TEMPLATES = [
  { id: 'attendance', label: 'Attendance Sheet', desc: 'COUNTIF Present/Absent + % formulas' },
  { id: 'results', label: 'Student Results', desc: 'SUM, AVERAGE, Grade & Pass/Fail formulas' },
  { id: 'expense', label: 'Expense Report', desc: 'Categorized expenses + SUM totals row' },
  { id: 'monthly', label: 'Monthly & Yearly Report', desc: '2 worksheets with cross-sheet formulas' },
];

function isSafeImageUrl(raw) {
  const value = String(raw || '').trim();
  if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function ArtifactsStudio({ open, onClose, initialTab = 'preview', initialCode = '', onToast }) {
  const [tab, setTab] = useState(initialTab);
  const [files, setFiles] = useState(() =>
    initialCode
      ? [
          { id: 'f-custom', name: 'index.html', lang: 'html', content: initialCode },
          ...DEFAULT_FILES.slice(1),
        ]
      : DEFAULT_FILES
  );
  const [activeFileId, setActiveFileId] = useState(files[0].id);
  const [newFileName, setNewFileName] = useState('');
  const [previewKey, setPreviewKey] = useState(0);

  // Sync incoming initialCode / initialTab when Studio opens from a code block
  useEffect(() => {
    if (!open) return;
    if (initialTab) setTab(initialTab);
    if (initialCode) {
      const custom = { id: 'f-custom', name: 'index.html', lang: 'html', content: initialCode };
      setFiles([custom, ...DEFAULT_FILES.slice(1)]);
      setActiveFileId('f-custom');
      setPreviewKey(k => k + 1);
    }
  }, [open, initialTab, initialCode]);

  // File & Excel Generator state
  const [fileTitle, setFileTitle] = useState('Mashal AI Report');
  const [fileFormat, setFileFormat] = useState('xlsx');
  const [fileContent, setFileContent] = useState(
    `# Project Summary\n\n| Item | Status | Hours | Budget |\n| --- | --- | --- | --- |\n| UI Design | Completed | 24 | 4200 |\n| Backend API | In Progress | 32 | 5600 |\n| QA & Testing | Planned | 14 | 2100 |\n\n- Built with Mashal AI\n- Ready for instant export`
  );
  const [generatingFile, setGeneratingFile] = useState(false);

  // Image Generator state
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgModel, setImgModel] = useState('dall-e-3');
  const [imgSize, setImgSize] = useState('1024x1024');
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState('');
  const [generatedImg, setGeneratedImg] = useState(null);

  const activeFile = files.find(f => f.id === activeFileId) || files[0];

  const srcDoc = useMemo(() => {
    const html = files.find(f => f.name.endsWith('.html'))?.content || '';
    const css = files.filter(f => f.name.endsWith('.css')).map(f => f.content).join('\n');
    const js = files.filter(f => f.name.endsWith('.js')).map(f => f.content).join('\n');
    return `<!doctype html><html><head><meta charset="utf-8" /><style>${css}</style></head><body>${html}<script>${js}</script></body></html>`;
  }, [files, previewKey]);

  if (!open) return null;

  const updateActiveContent = value => {
    setFiles(prev => prev.map(f => (f.id === activeFile.id ? { ...f, content: value } : f)));
  };

  const addFile = () => {
    const name = newFileName.trim();
    if (!name) return;
    const id = `f-${Date.now()}`;
    setFiles(prev => [...prev, { id, name, lang: name.split('.').pop() || 'txt', content: '' }]);
    setActiveFileId(id);
    setNewFileName('');
  };

  const removeFile = id => {
    if (files.length <= 1) return;
    const next = files.filter(f => f.id !== id);
    setFiles(next);
    if (activeFileId === id) setActiveFileId(next[0].id);
  };

  const downloadBundle = async () => {
    await api.shareOrDownloadText({
      filename: 'mashal-ai-artifact.html',
      content: srcDoc,
      mimeType: 'text/html;charset=utf-8'
    });
    onToast?.('Downloaded mashal-ai-artifact.html');
  };

  const handleGenerateFile = async (overrideTemplate = null) => {
    setGeneratingFile(true);
    try {
      const data = await api.generateFile({
        format: overrideTemplate ? 'xlsx' : fileFormat,
        filename: overrideTemplate || fileTitle,
        title: overrideTemplate
          ? EXCEL_TEMPLATES.find(t => t.id === overrideTemplate)?.label
          : fileTitle,
        content: fileContent,
        template: overrideTemplate || undefined,
      });
      await api.downloadBase64File(data.filename, data.mime, data.base64);
      onToast?.(`Downloaded ${data.filename}`);
    } catch (err) {
      onToast?.(err.message || 'Could not generate file.');
    } finally {
      setGeneratingFile(false);
    }
  };

  const handleGenerateImage = async e => {
    e.preventDefault();
    if (!imgPrompt.trim()) return;
    setImgLoading(true);
    setImgError('');
    try {
      const data = await api.generateImage({
        prompt: imgPrompt.trim(),
        model: imgModel,
        size: imgSize
      });
      setGeneratedImg(data);
    } catch (err) {
      setImgError(err.message || 'Could not generate image.');
    } finally {
      setImgLoading(false);
    }
  };

  return (
    <div className="studio-overlay" onClick={onClose}>
      <div className="studio-panel" onClick={e => e.stopPropagation()}>
        <header className="studio-head">
          <div className="studio-title">
            <Sparkles size={17} />
            <span>Mashal AI Studio</span>
          </div>
          <div className="studio-tabs">
            <button type="button" className={tab === 'preview' ? 'active' : ''} onClick={() => setTab('preview')}>
              <Code2 size={15} /> Artifacts &amp; Preview
            </button>
            <button type="button" className={tab === 'files' ? 'active' : ''} onClick={() => setTab('files')}>
              <FileSpreadsheet size={15} /> Excel &amp; File Creator
            </button>
            <button type="button" className={tab === 'images' ? 'active' : ''} onClick={() => setTab('images')}>
              <ImageIcon size={15} /> Image Generator
            </button>
          </div>
          <button type="button" className="icon-button" aria-label="Close studio" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        {tab === 'preview' && (
          <div className="studio-split">
            <div className="studio-editor-col">
              <div className="studio-filebar">
                {files.map(f => (
                  <div key={f.id} className={`studio-file-tab ${f.id === activeFile.id ? 'active' : ''}`}>
                    <button type="button" onClick={() => setActiveFileId(f.id)}>{f.name}</button>
                    {files.length > 1 && (
                      <button type="button" aria-label={`Remove ${f.name}`} onClick={() => removeFile(f.id)}>
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
                <div className="studio-new-file">
                  <input
                    value={newFileName}
                    onChange={e => setNewFileName(e.target.value)}
                    placeholder="app.js"
                    onKeyDown={e => e.key === 'Enter' && addFile()}
                  />
                  <button type="button" aria-label="Add file" onClick={addFile}><Plus size={14} /></button>
                </div>
              </div>
              <textarea
                className="studio-code-input"
                value={activeFile.content}
                onChange={e => updateActiveContent(e.target.value)}
                spellCheck={false}
              />
              <div className="studio-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await copyText(activeFile.content);
                    onToast?.('Code copied.');
                  }}
                >
                  <Copy size={14} /> Copy File
                </button>
                <button type="button" className="btn-secondary" onClick={() => setPreviewKey(k => k + 1)}>
                  <Play size={14} /> Run Preview
                </button>
                <button type="button" className="btn-primary" onClick={downloadBundle}>
                  <Download size={14} /> Download HTML
                </button>
              </div>
            </div>
            <div className="studio-preview-col">
              <div className="studio-preview-head"><Eye size={14} /> Live Sandboxed Preview</div>
              <iframe
                key={previewKey}
                title="Mashal AI Live Preview"
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                srcDoc={srcDoc}
                className="studio-iframe"
              />
            </div>
          </div>
        )}

        {tab === 'files' && (
          <div className="studio-body">
            <div className="studio-templates">
              <p className="studio-section-label">ONE-CLICK STYLED EXCEL TEMPLATES (WITH REAL FORMULAS)</p>
              <div className="studio-template-grid">
                {EXCEL_TEMPLATES.map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    disabled={generatingFile}
                    onClick={() => handleGenerateFile(tpl.id)}
                  >
                    <FileSpreadsheet size={18} />
                    <span><b>{tpl.label}</b><small>{tpl.desc}</small></span>
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-creator-form">
              <p className="studio-section-label">CUSTOM FILE GENERATOR (.XLSX, .DOCX, .PDF, .PPTX, .CSV, .PY, .HTML…)</p>
              <div className="studio-row">
                <input
                  value={fileTitle}
                  onChange={e => setFileTitle(e.target.value)}
                  placeholder="Document or spreadsheet title"
                />
                <select value={fileFormat} onChange={e => setFileFormat(e.target.value)}>
                  {EXPORT_FORMATS.map(fmt => (
                    <option key={fmt.id} value={fmt.id}>{fmt.label}</option>
                  ))}
                </select>
              </div>
              <textarea
                rows={9}
                value={fileContent}
                onChange={e => setFileContent(e.target.value)}
                placeholder="Paste markdown tables, headings, bullets, code, or report text..."
              />
              <div className="studio-actions" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={generatingFile}
                  onClick={() => handleGenerateFile(null)}
                >
                  <FileText size={15} />
                  {generatingFile ? 'Generating…' : `Create & Download .${fileFormat}`}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'images' && (
          <div className="studio-body">
            <form className="studio-creator-form" onSubmit={handleGenerateImage}>
              <p className="studio-section-label">AI IMAGE GENERATOR (USES CONFIGURED API PROVIDER)</p>
              <textarea
                rows={3}
                value={imgPrompt}
                onChange={e => setImgPrompt(e.target.value)}
                placeholder="Describe the image you want to create..."
              />
              <div className="studio-row">
                <input value={imgModel} onChange={e => setImgModel(e.target.value)} placeholder="dall-e-3" />
                <select value={imgSize} onChange={e => setImgSize(e.target.value)}>
                  <option value="1024x1024">1024 × 1024</option>
                  <option value="1792x1024">1792 × 1024 (Wide)</option>
                  <option value="1024x1792">1024 × 1792 (Portrait)</option>
                </select>
                <button type="submit" className="btn-primary" disabled={imgLoading}>
                  <ImageIcon size={15} /> {imgLoading ? 'Generating…' : 'Generate'}
                </button>
              </div>
              {imgError && <div className="error-note">{imgError}</div>}
              {generatedImg?.url && isSafeImageUrl(generatedImg.url) && (
                <div className="studio-img-result">
                  <img src={generatedImg.url} alt={generatedImg.revisedPrompt} referrerPolicy="no-referrer" />
                  <a className="btn-primary" href={generatedImg.url} download="mashal-ai-image.png" target="_blank" rel="noopener noreferrer">
                    <Download size={15} /> Download Image
                  </a>
                </div>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
