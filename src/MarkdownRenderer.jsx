import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeKatex from 'rehype-katex';
import { Check, Copy, Download, Eye } from 'lucide-react';
import { api } from './api';
import { copyText, getExtensionForLanguage } from './utils';
import 'katex/dist/katex.min.css';

const SyntaxHighlighter = lazy(() => import('./CodeHighlighter'));

const EMPTY_SOURCES = [];
const REHYPE_PLUGINS = [rehypeKatex];
const CITE_REGEX = /\[(\d{1,2})\]/g;

function safeUrlTransform(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (value.startsWith('#')) return value;
  // Allow single-leading-slash relative paths only; reject protocol-relative (//) and backslash (/\) URLs
  if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.href;
    }
  } catch {}
  return '';
}

function SafeLink({ href, children, ...props }) {
  const safeHref = safeUrlTransform(href);
  if (!safeHref) return <span>{children}</span>;
  const isExternal = /^https?:/i.test(safeHref);
  const handleClick = e => {
    if (isExternal && window.mashal?.desktop?.openExternal) {
      e.preventDefault();
      window.mashal.desktop.openExternal(safeHref);
    }
  };
  return (
    <a
      {...props}
      href={safeHref}
      onClick={handleClick}
      target={isExternal ? '_blank' : undefined}
      rel={isExternal ? 'noopener noreferrer' : undefined}
    >
      {children}
    </a>
  );
}

function createRemarkCitations(maxSourceIndex) {
  return () => tree => {
    if (!maxSourceIndex || maxSourceIndex < 1) return;

    const transformNode = node => {
      if (!node || !Array.isArray(node.children)) return;
      const nextChildren = [];

      for (const child of node.children) {
        if (child.type === 'code' || child.type === 'inlineCode' || child.type === 'html' || child.type === 'link' || child.type === 'linkReference') {
          nextChildren.push(child);
          continue;
        }

        if (child.type === 'text' && typeof child.value === 'string') {
          const text = child.value;
          CITE_REGEX.lastIndex = 0;
          let lastIdx = 0;
          let match;
          let found = false;

          while ((match = CITE_REGEX.exec(text)) !== null) {
            const num = Number(match[1]);
            if (num < 1 || num > maxSourceIndex) continue;
            found = true;
            if (match.index > lastIdx) {
              nextChildren.push({ type: 'text', value: text.slice(lastIdx, match.index) });
            }
            nextChildren.push({
              type: 'citationPill',
              data: {
                hName: 'cite-pill',
                hProperties: { 'data-cite-index': String(num) },
                hChildren: [{ type: 'text', value: String(num) }]
              }
            });
            lastIdx = match.index + match[0].length;
          }

          if (!found) {
            nextChildren.push(child);
          } else if (lastIdx < text.length) {
            nextChildren.push({ type: 'text', value: text.slice(lastIdx) });
          }
          continue;
        }

        transformNode(child);
        nextChildren.push(child);
      }

      node.children = nextChildren;
    };

    transformNode(tree);
  };
}

function MarkdownRenderer({ content, sources = EMPTY_SOURCES, onCitationClick, onOpenStudio }) {
  const safeContent = typeof content === 'string' ? content : (content == null ? '' : String(content));
  const safeSources = Array.isArray(sources) ? sources : EMPTY_SOURCES;
  const sourceCount = safeSources.length;

  const remarkPlugins = useMemo(() => {
    if (sourceCount > 0) {
      return [remarkGfm, createRemarkCitations(sourceCount)];
    }
    return [remarkGfm];
  }, [sourceCount]);

  const components = useMemo(() => ({
    code: ({ className, children, ...props }) => {
      const match = /language-([\w-]+)/.exec(className || '');
      const code = String(children ?? '').replace(/\n$/, '');
      if (match || code.includes('\n')) {
        const lang = match ? match[1] : 'text';
        return <CodeBlockBlock lang={lang} code={code} onOpenStudio={onOpenStudio} {...props} />;
      }
      return <code className={className} {...props}>{children}</code>;
    },
    a: SafeLink,
    'cite-pill': ({ 'data-cite-index': rawIdx, children }) => {
      const idx = Number(rawIdx || children);
      const src = safeSources[idx - 1];
      const titleText = src?.title || src?.url || `Source ${idx}`;
      return (
        <button
          type="button"
          className="cite-pill"
          onClick={() => onCitationClick?.(idx)}
          title={titleText}
          aria-label={`Source ${idx}${src?.title ? `: ${src.title}` : ''}`}
        >
          {idx}
        </button>
      );
    }
  }), [safeSources, onCitationClick, onOpenStudio]);

  return (
    <ReactMarkdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={REHYPE_PLUGINS}
      urlTransform={safeUrlTransform}
      components={components}
    >
      {safeContent}
    </ReactMarkdown>
  );
}

const CodeBlockBlock = memo(function CodeBlockBlock({ lang, code, onOpenStudio, ...props }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef();

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copyCode = async () => {
    try {
      await copyText(code);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1200);
    } catch {}
  };

  const downloadCode = () => {
    const ext = getExtensionForLanguage(lang);
    Promise.resolve(api.shareOrDownloadText({
      filename: `mashal-code.${ext}`,
      content: code,
      mimeType: 'text/plain;charset=utf-8'
    })).catch(() => {});
  };

  const canPreview = Boolean(onOpenStudio) && /^(html?|svg)$/i.test(lang);
  const skipHighlight = code.length > 100000;

  return (
    <div className="code-block">
      <div className="code-head">
        <span>{lang}</span>
        <div className="code-head-actions">
          {canPreview && (
            <button type="button" onClick={() => onOpenStudio(code)} title="Preview in Studio">
              <Eye size={13} />
              Preview
            </button>
          )}
          <button type="button" onClick={copyCode} title="Copy code">
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" onClick={downloadCode} title="Download code">
            <Download size={13} />
            Download
          </button>
        </div>
      </div>
      {skipHighlight ? (
        <pre>{code}</pre>
      ) : (
        <Suspense fallback={<pre>{code}</pre>}>
          <SyntaxHighlighter {...props} language={lang} PreTag="div">{code}</SyntaxHighlighter>
        </Suspense>
      )}
    </div>
  );
});

export default memo(MarkdownRenderer);
