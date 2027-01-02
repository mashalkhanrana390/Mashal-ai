const path = require('path');
const ExcelJS = require('exceljs');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ShadingType,
} = require('docx');
const PptxGenJS = require('pptxgenjs');

const BURGUNDY = '791B42';
const DARK_BURGUNDY = '351B29';
const SOFT_PINK = 'F2DCE4';
const CREAM = 'F8F1EB';

function safeBaseName(name, fallback = 'mashal-ai-file') {
  const cleaned = path.basename(String(name || fallback))
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim();
  return (cleaned || fallback).slice(0, 120);
}

function getTemplateSpec(template, title) {
  if (template === 'attendance') {
    return {
      title: title || 'Monthly Attendance Sheet',
      sheets: [
        {
          name: 'Attendance',
          title: title || 'Monthly Attendance Sheet',
          headers: ['Roll No', 'Student Name', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Present', 'Absent', 'Attendance %'],
          rows: [
            ['01', 'Amina Tariq', 'P', 'P', 'P', 'P', 'P', { formula: 'COUNTIF(C4:G4,"P")' }, { formula: 'COUNTIF(C4:G4,"A")' }, { formula: 'H4/5', numFmt: '0%' }],
            ['02', 'Hamza Ahmed', 'P', 'A', 'P', 'P', 'P', { formula: 'COUNTIF(C5:G5,"P")' }, { formula: 'COUNTIF(C5:G5,"A")' }, { formula: 'H5/5', numFmt: '0%' }],
            ['03', 'Sara Noor', 'P', 'P', 'L', 'P', 'P', { formula: 'COUNTIF(C6:G6,"P")' }, { formula: 'COUNTIF(C6:G6,"A")' }, { formula: 'H6/5', numFmt: '0%' }],
            ['04', 'Ali Raza', 'P', 'P', 'P', 'A', 'P', { formula: 'COUNTIF(C7:G7,"P")' }, { formula: 'COUNTIF(C7:G7,"A")' }, { formula: 'H7/5', numFmt: '0%' }],
            ['05', 'Zainab Latif', 'P', 'P', 'P', 'P', 'P', { formula: 'COUNTIF(C8:G8,"P")' }, { formula: 'COUNTIF(C8:G8,"A")' }, { formula: 'H8/5', numFmt: '0%' }],
          ],
        },
      ],
    };
  }

  if (template === 'results') {
    return {
      title: title || 'Student Result Sheet',
      sheets: [
        {
          name: 'Results',
          title: title || 'Student Result Sheet',
          headers: ['Roll No', 'Student Name', 'Math', 'Physics', 'CS', 'English', 'Total', 'Average', 'Grade', 'Status'],
          rows: [
            ['101', 'Amina Tariq', 92, 88, 95, 90, { formula: 'SUM(C4:F4)' }, { formula: 'AVERAGE(C4:F4)', numFmt: '0.0' }, { formula: 'IF(H4>=85,"A",IF(H4>=70,"B",IF(H4>=50,"C","F")))' }, { formula: 'IF(H4>=50,"Pass","Fail")' }],
            ['102', 'Hamza Ahmed', 78, 74, 84, 80, { formula: 'SUM(C5:F5)' }, { formula: 'AVERAGE(C5:F5)', numFmt: '0.0' }, { formula: 'IF(H5>=85,"A",IF(H5>=70,"B",IF(H5>=50,"C","F")))' }, { formula: 'IF(H5>=50,"Pass","Fail")' }],
            ['103', 'Sara Noor', 88, 91, 90, 86, { formula: 'SUM(C6:F6)' }, { formula: 'AVERAGE(C6:F6)', numFmt: '0.0' }, { formula: 'IF(H6>=85,"A",IF(H6>=70,"B",IF(H6>=50,"C","F")))' }, { formula: 'IF(H6>=50,"Pass","Fail")' }],
            ['104', 'Ali Raza', 62, 58, 71, 66, { formula: 'SUM(C7:F7)' }, { formula: 'AVERAGE(C7:F7)', numFmt: '0.0' }, { formula: 'IF(H7>=85,"A",IF(H7>=70,"B",IF(H7>=50,"C","F")))' }, { formula: 'IF(H7>=50,"Pass","Fail")' }],
          ],
          totalsRow: ['TOTAL', 'Class Average', { formula: 'AVERAGE(C4:C7)', numFmt: '0.0' }, { formula: 'AVERAGE(D4:D7)', numFmt: '0.0' }, { formula: 'AVERAGE(E4:E7)', numFmt: '0.0' }, { formula: 'AVERAGE(F4:F7)', numFmt: '0.0' }, { formula: 'AVERAGE(G4:G7)', numFmt: '0.0' }, { formula: 'AVERAGE(H4:H7)', numFmt: '0.0' }, '', ''],
        },
      ],
    };
  }

  if (template === 'expense') {
    return {
      title: title || 'Monthly Expense Report',
      sheets: [
        {
          name: 'Expenses',
          title: title || 'Monthly Expense Report',
          headers: ['Date', 'Category', 'Description', 'Payment Method', 'Amount ($)'],
          rows: [
            ['2026-12-01', 'Cloud', 'API Hosting & Compute', 'Corporate Card', 420],
            ['2026-12-04', 'Software', 'Design & Dev Subscriptions', 'Corporate Card', 185],
            ['2026-12-09', 'Marketing', 'Campaign Creative Assets', 'Bank Transfer', 640],
            ['2026-12-14', 'Operations', 'Office Supplies & Internet', 'Corporate Card', 230],
            ['2026-12-20', 'Travel', 'Client Review Transport', 'Corporate Card', 165],
          ],
          totalsRow: ['', '', '', 'Total Expenses', { formula: 'SUM(E4:E8)', numFmt: '$#,##0.00' }],
        },
      ],
    };
  }

  if (template === 'monthly') {
    return {
      title: title || 'Annual Performance Report',
      sheets: [
        {
          name: 'Monthly Breakdown',
          title: title || 'Monthly Revenue & Profit Breakdown',
          headers: ['Month', 'Revenue ($)', 'Expenses ($)', 'Net Profit ($)', 'Margin %'],
          rows: [
            ['Jan', 12400, 7200, { formula: 'B4-C4', numFmt: '$#,##0' }, { formula: 'D4/B4', numFmt: '0.0%' }],
            ['Feb', 13900, 7800, { formula: 'B5-C5', numFmt: '$#,##0' }, { formula: 'D5/B5', numFmt: '0.0%' }],
            ['Mar', 15600, 8100, { formula: 'B6-C6', numFmt: '$#,##0' }, { formula: 'D6/B6', numFmt: '0.0%' }],
            ['Apr', 14800, 7900, { formula: 'B7-C7', numFmt: '$#,##0' }, { formula: 'D7/B7', numFmt: '0.0%' }],
            ['May', 17200, 8600, { formula: 'B8-C8', numFmt: '$#,##0' }, { formula: 'D8/B8', numFmt: '0.0%' }],
            ['Jun', 18900, 9200, { formula: 'B9-C9', numFmt: '$#,##0' }, { formula: 'D9/B9', numFmt: '0.0%' }],
          ],
          totalsRow: ['TOTAL', { formula: 'SUM(B4:B9)', numFmt: '$#,##0' }, { formula: 'SUM(C4:C9)', numFmt: '$#,##0' }, { formula: 'SUM(D4:D9)', numFmt: '$#,##0' }, { formula: 'D10/B10', numFmt: '0.0%' }],
        },
        {
          name: 'Summary',
          title: 'Executive Summary',
          headers: ['Metric', 'Formula Result'],
          rows: [
            ['Total Revenue', { formula: "'Monthly Breakdown'!B10", numFmt: '$#,##0' }],
            ['Total Expenses', { formula: "'Monthly Breakdown'!C10", numFmt: '$#,##0' }],
            ['Total Net Profit', { formula: "'Monthly Breakdown'!D10", numFmt: '$#,##0' }],
            ['Best Monthly Revenue', { formula: "MAX('Monthly Breakdown'!B4:B9)", numFmt: '$#,##0' }],
            ['Average Monthly Profit', { formula: "AVERAGE('Monthly Breakdown'!D4:D9)", numFmt: '$#,##0' }],
          ],
        },
      ],
    };
  }

  return null;
}

function parseMarkdownTables(content) {
  const lines = String(content || '').split(/\r?\n/);
  const rows = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) continue;
    const cells = trimmed.slice(1, -1).split('|').map(c => c.trim());
    if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
    rows.push(cells.map(c => {
      const numeric = c.replace(/[$,]/g, '');
      return numeric !== '' && !Number.isNaN(Number(numeric)) && /^-?\d+(\.\d+)?$/.test(numeric) ? Number(numeric) : c;
    }));
  }
  return rows;
}

async function generateExcelBuffer({ title, sheets, content, template }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mashal AI by Mashal Khan';
  wb.created = new Date();

  let sheetList = Array.isArray(sheets) && sheets.length ? sheets : null;
  if (!sheetList && template) {
    const spec = getTemplateSpec(template, title);
    if (spec) sheetList = spec.sheets;
  }
  if (!sheetList) {
    const parsedRows = parseMarkdownTables(content);
    if (parsedRows.length >= 2) {
      sheetList = [{
        name: 'Data',
        title: title || 'Mashal AI Export',
        headers: parsedRows[0],
        rows: parsedRows.slice(1),
      }];
    } else {
      const textLines = String(content || '')
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
      sheetList = [{
        name: 'Report',
        title: title || 'Mashal AI Report',
        headers: ['Line', 'Content'],
        rows: (textLines.length ? textLines : ['Generated by Mashal AI']).map((line, i) => [i + 1, line]),
      }];
    }
  }

  for (const rawSheet of sheetList.slice(0, 12)) {
    const wsName = String(rawSheet.name || 'Sheet').replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Sheet';
    const ws = wb.addWorksheet(wsName, { views: [{ state: 'frozen', ySplit: 3 }] });
    const headers = Array.isArray(rawSheet.headers) && rawSheet.headers.length
      ? rawSheet.headers
      : ['Column 1'];
    const colCount = headers.length;

    // Title Banner Row
    ws.mergeCells(1, 1, 1, colCount);
    const titleCell = ws.getCell(1, 1);
    titleCell.value = rawSheet.title || title || wsName;
    titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: DARK_BURGUNDY } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 30;

    // Subtitle row
    ws.mergeCells(2, 1, 2, colCount);
    const subCell = ws.getCell(2, 1);
    subCell.value = `Generated by Mashal AI · ${new Date().toLocaleDateString('en-US')}`;
    subCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: DARK_BURGUNDY } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT_PINK } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(2).height = 19;

    // Header Row
    const headerRow = ws.getRow(3);
    headers.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BURGUNDY } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: DARK_BURGUNDY } },
        bottom: { style: 'medium', color: { argb: DARK_BURGUNDY } },
        left: { style: 'thin', color: { argb: 'FFE5D0D8' } },
        right: { style: 'thin', color: { argb: 'FFE5D0D8' } },
      };
    });
    headerRow.height = 24;

    // Data Rows
    const dataRows = Array.isArray(rawSheet.rows) ? rawSheet.rows : [];
    dataRows.forEach((rowVals, rIdx) => {
      const excelRow = ws.getRow(4 + rIdx);
      const isAlt = rIdx % 2 === 1;
      for (let cIdx = 0; cIdx < colCount; cIdx += 1) {
        const val = rowVals[cIdx];
        const cell = excelRow.getCell(cIdx + 1);
        if (val && typeof val === 'object' && 'formula' in val) {
          cell.value = { formula: val.formula };
          if (val.numFmt) cell.numFmt = val.numFmt;
        } else {
          cell.value = val ?? '';
        }
        cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF29212A' } };
        if (isAlt) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } };
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal: typeof val === 'number' || (val && typeof val === 'object' && 'formula' in val) ? 'right' : 'left',
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE4D6DC' } },
          bottom: { style: 'thin', color: { argb: 'FFE4D6DC' } },
          left: { style: 'thin', color: { argb: 'FFE4D6DC' } },
          right: { style: 'thin', color: { argb: 'FFE4D6DC' } },
        };
      }
      excelRow.height = 21;
    });

    // Optional totals row
    if (Array.isArray(rawSheet.totalsRow) && rawSheet.totalsRow.length) {
      const totRow = ws.getRow(4 + dataRows.length);
      rawSheet.totalsRow.forEach((val, cIdx) => {
        const cell = totRow.getCell(cIdx + 1);
        if (val && typeof val === 'object' && 'formula' in val) {
          cell.value = { formula: val.formula };
          if (val.numFmt) cell.numFmt = val.numFmt;
        } else {
          cell.value = val ?? '';
        }
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: DARK_BURGUNDY } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT_PINK } };
        cell.alignment = { vertical: 'middle', horizontal: typeof val === 'object' ? 'right' : 'left' };
        cell.border = {
          top: { style: 'medium', color: { argb: BURGUNDY } },
          bottom: { style: 'medium', color: { argb: DARK_BURGUNDY } },
          left: { style: 'thin', color: { argb: 'FFD5BAC4' } },
          right: { style: 'thin', color: { argb: 'FFD5BAC4' } },
        };
      });
      totRow.height = 24;
    }

    // Auto column widths
    for (let cIdx = 1; cIdx <= colCount; cIdx += 1) {
      let maxLen = String(headers[cIdx - 1] || '').length + 4;
      for (const r of dataRows) {
        const v = r[cIdx - 1];
        const s = v && typeof v === 'object' ? '123456.00' : String(v ?? '');
        if (s.length + 3 > maxLen) maxLen = s.length + 3;
      }
      ws.getColumn(cIdx).width = Math.min(Math.max(maxLen, 12), 46);
    }
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function generateDocxBuffer({ title, content }) {
  const lines = String(content || '').split(/\r?\n/);
  const children = [
    new Paragraph({
      text: title || 'Mashal AI Document',
      heading: HeadingLevel.TITLE,
      spacing: { after: 180 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated by Mashal AI · ${new Date().toLocaleDateString('en-US')}`,
          italics: true,
          color: BURGUNDY,
          size: 18,
        }),
      ],
      spacing: { after: 280 },
    }),
  ];

  const tableRows = parseMarkdownTables(content);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) continue;
    if (trimmed.startsWith('### ')) {
      children.push(new Paragraph({ text: trimmed.slice(4), heading: HeadingLevel.HEADING_3, spacing: { before: 180, after: 80 } }));
    } else if (trimmed.startsWith('## ')) {
      children.push(new Paragraph({ text: trimmed.slice(3), heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 100 } }));
    } else if (trimmed.startsWith('# ')) {
      children.push(new Paragraph({ text: trimmed.slice(2), heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } }));
    } else if (/^[-*]\s+/.test(trimmed)) {
      children.push(new Paragraph({ text: trimmed.replace(/^[-*]\s+/, ''), bullet: { level: 0 }, spacing: { after: 60 } }));
    } else {
      children.push(new Paragraph({
        children: [new TextRun({ text: trimmed.replace(/\*\*/g, ''), size: 22 })],
        spacing: { after: 100 },
      }));
    }
  }

  if (tableRows.length >= 2) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tableRows.map((row, rIdx) =>
          new TableRow({
            children: row.map(cell =>
              new TableCell({
                shading: rIdx === 0 ? { fill: BURGUNDY, type: ShadingType.CLEAR } : undefined,
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: String(cell),
                        bold: rIdx === 0,
                        color: rIdx === 0 ? 'FFFFFF' : '29212A',
                        size: 20,
                      }),
                    ],
                  }),
                ],
              })
            ),
          })
        ),
      })
    );
  }

  const doc = new Document({ sections: [{ properties: {}, children }] });
  return Packer.toBuffer(doc);
}

async function generatePdfBuffer({ title, content }) {
  let PDFDocument;
  try {
    PDFDocument = require('pdfkit');
  } catch (err) {
    if (err && err.code === 'ERR_REQUIRE_ESM') {
      const mod = await import('pdfkit');
      PDFDocument = mod.default || mod;
    } else {
      throw err;
    }
  }
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 52, size: 'A4' });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Burgundy header bar
    doc.rect(0, 0, doc.page.width, 76).fill(`#${DARK_BURGUNDY}`);
    doc.fillColor('#FFFFFF').fontSize(20).text(title || 'Mashal AI Report', 52, 24, { width: doc.page.width - 104 });
    doc.fillColor('#F2DCE4').fontSize(9).text(`Generated by Mashal AI · ${new Date().toLocaleDateString('en-US')}`, 52, 52);

    doc.moveDown(3);
    doc.fillColor('#29212A').fontSize(11);

    const lines = String(content || '').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        doc.moveDown(0.5);
        continue;
      }
      if (/^#{1,3}\s+/.test(trimmed)) {
        doc.moveDown(0.4);
        doc.fillColor(`#${BURGUNDY}`).fontSize(trimmed.startsWith('# ') ? 15 : 13).text(trimmed.replace(/^#{1,3}\s+/, ''));
        doc.fillColor('#29212A').fontSize(11);
      } else if (/^[-*]\s+/.test(trimmed)) {
        doc.text(`• ${trimmed.replace(/^[-*]\s+/, '').replace(/\*\*/g, '')}`, { indent: 14, lineGap: 3 });
      } else {
        doc.text(trimmed.replace(/\*\*/g, ''), { lineGap: 4 });
      }
    }

    doc.end();
  });
}

async function generatePptxBuffer({ title, content }) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'Mashal AI by Mashal Khan';
  pptx.title = title || 'Mashal AI Presentation';

  // Title slide
  const cover = pptx.addSlide();
  cover.background = { color: DARK_BURGUNDY };
  cover.addText(title || 'Mashal AI Presentation', {
    x: 0.7, y: 1.9, w: 8.6, h: 1.3, fontSize: 34, bold: true, color: 'FFFFFF',
  });
  cover.addText(`Generated by Mashal AI · ${new Date().toLocaleDateString('en-US')}`, {
    x: 0.7, y: 3.3, w: 8.6, h: 0.5, fontSize: 15, color: SOFT_PINK,
  });

  // Content slides grouped by headings or chunks of 5 bullets
  const sections = [];
  let current = { heading: 'Overview', bullets: [] };
  for (const line of String(content || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^#{1,3}\s+/.test(trimmed)) {
      if (current.bullets.length) sections.push(current);
      current = { heading: trimmed.replace(/^#{1,3}\s+/, ''), bullets: [] };
    } else {
      current.bullets.push(trimmed.replace(/^[-*]\s+/, '').replace(/\*\*/g, ''));
      if (current.bullets.length >= 6) {
        sections.push(current);
        current = { heading: current.heading, bullets: [] };
      }
    }
  }
  if (current.bullets.length || sections.length === 0) sections.push(current);

  for (const sec of sections.slice(0, 15)) {
    const slide = pptx.addSlide();
    slide.background = { color: CREAM };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.18, fill: { color: BURGUNDY } });
    slide.addText(sec.heading, { x: 0.65, y: 0.45, w: 8.7, h: 0.65, fontSize: 24, bold: true, color: DARK_BURGUNDY });
    const body = sec.bullets.length
      ? sec.bullets.map(text => ({ text, options: { bullet: true, breakLine: true, fontSize: 16, color: '29212A' } }))
      : [{ text: 'Generated content from Mashal AI.', options: { fontSize: 16, color: '29212A' } }];
    slide.addText(body, { x: 0.75, y: 1.35, w: 8.5, h: 3.7, valign: 'top' });
  }

  return Buffer.from(await pptx.write({ outputType: 'nodebuffer' }));
}

async function generateFile({ format, filename, title, content, sheets, template }) {
  const fmt = String(format || 'xlsx').toLowerCase().replace(/^\./, '');
  const base = safeBaseName(filename || title || template || 'mashal-ai-file');

  if (fmt === 'xlsx') {
    const buffer = await generateExcelBuffer({ title, sheets, content, template });
    return {
      filename: `${base}.xlsx`,
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: buffer.toString('base64'),
    };
  }
  if (fmt === 'docx') {
    const buffer = await generateDocxBuffer({ title, content });
    return {
      filename: `${base}.docx`,
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      base64: buffer.toString('base64'),
    };
  }
  if (fmt === 'pdf') {
    const buffer = await generatePdfBuffer({ title, content });
    return {
      filename: `${base}.pdf`,
      mime: 'application/pdf',
      base64: buffer.toString('base64'),
    };
  }
  if (fmt === 'pptx') {
    const buffer = await generatePptxBuffer({ title, content });
    return {
      filename: `${base}.pptx`,
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      base64: buffer.toString('base64'),
    };
  }

  const textTypes = {
    csv: 'text/csv; charset=utf-8',
    txt: 'text/plain; charset=utf-8',
    md: 'text/markdown; charset=utf-8',
    json: 'application/json; charset=utf-8',
    py: 'text/x-python; charset=utf-8',
    html: 'text/html; charset=utf-8',
    css: 'text/css; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
  };
  if (textTypes[fmt]) {
    const buffer = Buffer.from(String(content || ''), 'utf8');
    return {
      filename: `${base}.${fmt}`,
      mime: textTypes[fmt],
      base64: buffer.toString('base64'),
    };
  }

  throw new Error(`Unsupported export format: .${fmt}`);
}

module.exports = { generateFile, safeBaseName };
