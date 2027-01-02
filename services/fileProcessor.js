const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const JSZip = require('jszip');

let XLSX = null;
try { XLSX = require('xlsx'); } catch { XLSX = null; }

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_CHARS = 120000;

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const DOC_EXTENSIONS = new Set(['.pdf', '.docx', '.doc', '.txt', '.csv', '.xlsx', '.xls', '.json', '.md', '.zip']);
const CODE_EXTENSIONS = new Set([
  '.py', '.js', '.jsx', '.ts', '.tsx', '.html', '.htm', '.css',
  '.java', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.c',
  '.sql', '.php', '.xml', '.sh', '.yaml', '.yml'
]);

const IMAGE_MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'file')).replace(/[\r\n\t\0<>:"/\\|?*]/g, '_').trim();
  return (base || 'file').slice(0, 180);
}

function sniffImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'image/gif';
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return 'image/webp';
  return null;
}

function parseDataUrl(dataUrl) {
  const str = String(dataUrl || '');
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(str);
  if (!match || !match[2]) throw new Error('Invalid file encoding. Expected a base64 data URL.');
  const declaredMime = (match[1] || 'application/octet-stream').toLowerCase().trim();
  const buffer = Buffer.from(match[3], 'base64');
  if (!buffer.length) throw new Error('The uploaded file is empty.');
  if (buffer.length > MAX_FILE_BYTES) throw new Error('File size must be below 10 MB.');
  return { declaredMime, buffer };
}

function chunkText(text, maxChars = 60000) {
  const value = String(text || '');
  if (value.length <= maxChars) return value;
  const head = value.slice(0, Math.floor(maxChars * 0.7));
  const tail = value.slice(-Math.floor(maxChars * 0.2));
  const omitted = value.length - head.length - tail.length;
  return `${head}\n\n[... ${omitted.toLocaleString()} characters omitted from middle for context limit ...]\n\n${tail}`;
}

function extractLegacyDocText(buffer) {
  const utf16 = buffer.toString('utf16le');
  const ascii = buffer.toString('latin1');
  const pickReadable = src =>
    src
      .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, ' ')
      .replace(/[ \t]{3,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  const a = pickReadable(ascii);
  const b = pickReadable(utf16);
  const best = b.length > a.length * 0.6 && !/^\s*$/.test(b) ? b : a;
  if (best.length < 20) {
    throw new Error('Could not extract readable text from this legacy .doc file. Please convert it to .docx or .pdf.');
  }
  return best;
}

function extractSpreadsheet(buffer) {
  if (!XLSX) throw new Error('Excel parser (xlsx) is not installed on the server.');
  const workbook = XLSX.read(buffer, { type: 'buffer', cellFormula: false, cellHTML: false, WTF: false });
  const parts = [];
  for (const sheetName of workbook.SheetNames.slice(0, 10)) {
    const safeSheetName = sanitizeFilename(sheetName);
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
    if (csv.trim()) {
      parts.push(`### Sheet: ${safeSheetName}\n\`\`\`csv\n${csv.slice(0, 40000)}\n\`\`\``);
    }
  }
  return parts.join('\n\n') || 'Spreadsheet is empty.';
}

async function processUploadedFile({ name, type, dataUrl }) {
  const safeName = sanitizeFilename(name);
  const ext = path.extname(safeName).toLowerCase();
  const { declaredMime, buffer } = parseDataUrl(dataUrl);

  // Image handling with magic-byte verification
  if (IMAGE_EXTENSIONS.has(ext) || declaredMime.startsWith('image/')) {
    const sniffed = sniffImageMime(buffer);
    if (!sniffed) {
      throw new Error(`Invalid or unsupported image file: ${safeName}. Supported: PNG, JPG, JPEG, WEBP, GIF.`);
    }
    const normalizedMime = IMAGE_MIME_BY_EXT[ext] || sniffed;
    if (sniffed !== normalizedMime && !(sniffed === 'image/jpeg' && ext === '.jpg')) {
      // Trust magic bytes over client-declared extension/MIME
    }
    return {
      kind: 'image',
      name: safeName,
      mime: sniffed,
      size: buffer.length,
      dataUrl: `data:${sniffed};base64,${buffer.toString('base64')}`
    };
  }

  // Document & Code extraction
  if (!DOC_EXTENSIONS.has(ext) && !CODE_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type (${ext || declaredMime}). Supported: images (PNG, JPG, WEBP, GIF), documents (PDF, DOCX, DOC, TXT, CSV, XLSX, XLS, JSON, MD), and code files (PY, JS, HTML, CSS, JAVA, CPP, C, SQL, PHP, XML).`);
  }

  let text = '';
  if (ext === '.pdf' || declaredMime === 'application/pdf') {
    const parsed = await pdfParse(buffer);
    text = parsed.text || '';
  } else if (ext === '.docx' || declaredMime.includes('wordprocessingml')) {
    const parsed = await mammoth.extractRawText({ buffer });
    text = parsed.value || '';
  } else if (ext === '.doc') {
    text = extractLegacyDocText(buffer);
  } else if (ext === '.xlsx' || ext === '.xls') {
    text = extractSpreadsheet(buffer);
  } else if (ext === '.zip') {
    const zip = await JSZip.loadAsync(buffer);
    const allEntries = Object.entries(zip.files);
    const MAX_ZIP_ENTRIES = 200;
    const MAX_ENTRY_BYTES = 256 * 1024;
    const MAX_TOTAL_BYTES = 1024 * 1024;
    const entries = [];
    let count = 0;
    let totalBytes = 0;
    for (const [entryName, file] of allEntries.slice(0, MAX_ZIP_ENTRIES)) {
      if (file.dir || count >= 25 || totalBytes >= MAX_TOTAL_BYTES) continue;
      // Reject path traversal / null byte archive entry names
      if (entryName.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(entryName)) {
        continue;
      }
      const safeEntryName = entryName.replace(/[\r\n]/g, '_').slice(0, 180);
      const entryExt = path.extname(safeEntryName).toLowerCase();
      if (['.txt', '.md', '.csv', '.json', '.py', '.js', '.jsx', '.ts', '.tsx', '.html', '.css', '.sql', '.xml', '.yml', '.yaml'].includes(entryExt)) {
        const chunks = [];
        let entryBytes = 0;
        let hitLimit = false;
        await new Promise((resolve, reject) => {
          const stream = file.nodeStream('nodebuffer');
          stream.on('data', chunk => {
            entryBytes += chunk.length;
            if (entryBytes > MAX_ENTRY_BYTES || totalBytes + entryBytes > MAX_TOTAL_BYTES) {
              hitLimit = true;
              stream.destroy();
              return resolve();
            }
            chunks.push(chunk);
          });
          stream.on('end', resolve);
          stream.on('error', reject);
        });
        totalBytes += Math.min(entryBytes, MAX_ENTRY_BYTES);
        const entryText = Buffer.concat(chunks).toString('utf8').slice(0, 8000);
        const note = hitLimit ? '\n[... truncated for archive safety limit ...]' : '';
        entries.push(`### File: ${safeEntryName}\n\`\`\`\n${entryText}${note}\n\`\`\``);
      } else {
        entries.push(`- ${safeEntryName} (binary / skipped)`);
      }
      count += 1;
    }
    text = `ZIP archive contents (${allEntries.length} entries):\n\n${entries.join('\n\n')}`;
  } else if (ext === '.json') {
    const raw = buffer.toString('utf8');
    try { text = JSON.stringify(JSON.parse(raw), null, 2); } catch { text = raw; }
  } else {
    text = buffer.toString('utf8');
  }

  const trimmed = text.slice(0, MAX_TEXT_CHARS);
  return {
    kind: CODE_EXTENSIONS.has(ext) ? 'code' : 'document',
    name: safeName,
    ext: ext.replace(/^\./, ''),
    mime: declaredMime,
    size: buffer.length,
    text: chunkText(trimmed, 60000),
    truncated: text.length > 60000
  };
}

module.exports = {
  MAX_FILE_BYTES,
  IMAGE_EXTENSIONS,
  DOC_EXTENSIONS,
  CODE_EXTENSIONS,
  sanitizeFilename,
  sniffImageMime,
  processUploadedFile,
  chunkText
};
