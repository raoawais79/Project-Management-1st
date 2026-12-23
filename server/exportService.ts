import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AiExtractionResult,
  ExportCellValue,
  ExportColumn,
  ExportFormat,
  ExportRequestPayload,
  ExportRow,
} from '../src/types/export.ts';
import { appendAiLog, getDb } from './store.ts';

const MAX_EXPORT_ROWS = 20000;
const MAX_EXPORT_COLS = 100;
const MAX_CELL_CHARS = 32000;
const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;
const PURE_NUMBER_STRING_REGEX = /^-?\d+(\.\d+)?$/;

export function sanitizeFilename(raw: string, ext: ExportFormat): string {
  const cleaned = String(raw || 'export')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '_')
    .toLowerCase()
    .slice(0, 80);
  const base = cleaned || 'folio_harbor_export';
  const safeExt = ext === 'xlsx' || ext === 'csv' || ext === 'pdf' ? ext : 'csv';
  return `${base}.${safeExt}`;
}

function stripControlChars(str: string): string {
  return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/**
 * Prevents spreadsheet formula injection (CSV/Excel DDE & formula evaluation attacks)
 * while preserving legitimate JavaScript numbers and plain negative numeric values.
 */
export function neutralizeFormulaCell(val: ExportCellValue): string | number | boolean {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : '';
  }
  if (typeof val === 'boolean') return val;
  const cleaned = stripControlChars(String(val)).slice(0, MAX_CELL_CHARS);
  if (!cleaned) return '';
  if (PURE_NUMBER_STRING_REGEX.test(cleaned.trim())) {
    return cleaned;
  }
  if (FORMULA_TRIGGER_REGEX.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function toDisplayString(val: ExportCellValue, col?: ExportColumn): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    if (col?.type === 'currency') {
      const sym = col.currencySymbol || '$';
      return `${sym}${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    }
    return val.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  return stripControlChars(String(val)).slice(0, MAX_CELL_CHARS);
}

export function deduplicateRows(rows: ExportRow[]): ExportRow[] {
  const seen = new Set<string>();
  const result: ExportRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== 'object') continue;
    const key = typeof row.id === 'string' && row.id.trim() ? row.id.trim() : `row_${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      id: key,
      values: row.values && typeof row.values === 'object' ? row.values : {},
    });
  }
  return result;
}

export function validateAndNormalizePayload(raw: unknown): ExportRequestPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid export request payload.');
  }
  const input = raw as Partial<ExportRequestPayload>;
  const format = input.format;
  if (format !== 'xlsx' && format !== 'csv' && format !== 'pdf') {
    throw new Error('Unsupported export format. Use xlsx, csv, or pdf.');
  }

  const title = stripControlChars(String(input.title || 'Folio Harbor Export')).trim().slice(0, 140) || 'Folio Harbor Export';
  const subtitle = input.subtitle
    ? stripControlChars(String(input.subtitle)).trim().slice(0, 260)
    : undefined;
  const sourcePage = input.sourcePage
    ? stripControlChars(String(input.sourcePage)).trim().slice(0, 100)
    : undefined;

  if (!Array.isArray(input.columns) || input.columns.length === 0) {
    throw new Error('At least one column must be selected for export.');
  }

  const seenCols = new Set<string>();
  const columns: ExportColumn[] = [];
  for (const col of input.columns.slice(0, MAX_EXPORT_COLS)) {
    if (!col || typeof col.key !== 'string' || !col.key.trim()) continue;
    const key = col.key.trim().slice(0, 128);
    if (seenCols.has(key)) continue;
    seenCols.add(key);
    columns.push({
      key,
      label: stripControlChars(String(col.label || key)).trim().slice(0, 120) || key,
      type:
        col.type === 'number' ||
        col.type === 'currency' ||
        col.type === 'date' ||
        col.type === 'boolean'
          ? col.type
          : 'text',
      currencySymbol:
        typeof col.currencySymbol === 'string'
          ? stripControlChars(col.currencySymbol).slice(0, 6)
          : undefined,
    });
  }

  if (columns.length === 0) {
    throw new Error('No valid columns provided for export.');
  }

  const rawRows = Array.isArray(input.rows) ? input.rows : [];
  if (rawRows.length > MAX_EXPORT_ROWS) {
    throw new Error(`Export exceeds maximum limit of ${MAX_EXPORT_ROWS.toLocaleString()} rows.`);
  }

  const deduped = deduplicateRows(rawRows);
  const metadata: Record<string, string> = {};
  if (input.metadata && typeof input.metadata === 'object') {
    for (const [k, v] of Object.entries(input.metadata).slice(0, 20)) {
      const cleanK = stripControlChars(String(k)).trim().slice(0, 60);
      const cleanV = stripControlChars(String(v ?? '')).trim().slice(0, 200);
      if (cleanK && cleanV) metadata[cleanK] = cleanV;
    }
  }

  return {
    format,
    title,
    subtitle,
    sourcePage,
    scope: input.scope,
    columns,
    rows: deduped,
    metadata,
  };
}

function escapeCsvField(raw: string | number | boolean): string {
  const str = String(raw);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvBuffer(payload: ExportRequestPayload): Buffer {
  const headerLine = payload.columns
    .map((c) => escapeCsvField(neutralizeFormulaCell(c.label)))
    .join(',');

  const lines = payload.rows.map((row) =>
    payload.columns
      .map((col) => {
        const val = row.values[col.key] ?? null;
        if (typeof val === 'boolean') return val ? 'Yes' : 'No';
        return escapeCsvField(neutralizeFormulaCell(val));
      })
      .join(',')
  );

  // Prefix UTF-8 BOM so Microsoft Excel accurately renders Unicode characters
  const csvContent = '\uFEFF' + [headerLine, ...lines].join('\r\n');
  return Buffer.from(csvContent, 'utf8');
}

export async function generateXlsxBuffer(payload: ExportRequestPayload): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Folio Harbor';
  workbook.created = new Date();

  const sheetName =
    payload.title.replace(/[\\/*?:[\]]/g, '').trim().slice(0, 31) || 'Export';
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const colCount = payload.columns.length;
  const lastColLetter = sheet.getColumn(colCount).letter;

  // Title Row
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = neutralizeFormulaCell(payload.title);
  titleCell.font = { size: 14, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 24;

  // Metadata Summary Row
  const metaParts: string[] = [];
  if (payload.sourcePage) metaParts.push(`Source: ${payload.sourcePage}`);
  if (payload.scope) metaParts.push(`Scope: ${payload.scope.replace('_', ' ')}`);
  metaParts.push(`Rows: ${payload.rows.length}`);
  metaParts.push(`Exported: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  if (payload.metadata) {
    for (const [k, v] of Object.entries(payload.metadata).slice(0, 4)) {
      metaParts.push(`${k}: ${v}`);
    }
  }
  sheet.mergeCells(`A2:${lastColLetter}2`);
  const metaCell = sheet.getCell('A2');
  metaCell.value = neutralizeFormulaCell(metaParts.join('  |  '));
  metaCell.font = { size: 9, italic: true, color: { argb: 'FF475569' } };
  sheet.getRow(2).height = 18;

  // Spacer row
  sheet.getRow(3).height = 8;

  // Column Header Row
  const headerRow = sheet.getRow(4);
  payload.columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = neutralizeFormulaCell(col.label);
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = { vertical: 'middle', horizontal: col.type === 'number' || col.type === 'currency' ? 'right' : 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
  });
  headerRow.height = 22;

  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: colCount },
  };

  // Data Rows
  payload.rows.forEach((row, rIdx) => {
    const excelRow = sheet.getRow(5 + rIdx);
    const isAlt = rIdx % 2 === 1;
    payload.columns.forEach((col, cIdx) => {
      const raw = row.values[col.key] ?? null;
      const cell = excelRow.getCell(cIdx + 1);

      if (raw === null || raw === undefined || raw === '') {
        cell.value = '';
      } else if (typeof raw === 'number' && Number.isFinite(raw)) {
        cell.value = raw;
        if (col.type === 'currency') {
          const sym = col.currencySymbol || '$';
          cell.numFmt = `"${sym}"#,##0.00`;
        } else {
          cell.numFmt = Number.isInteger(raw) ? '#,##0' : '#,##0.##';
        }
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else if (typeof raw === 'boolean') {
        cell.value = raw ? 'Yes' : 'No';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (col.type === 'date' && /^\d{4}-\d{2}-\d{2}/.test(String(raw))) {
        const d = new Date(String(raw));
        if (!Number.isNaN(d.getTime())) {
          cell.value = d;
          cell.numFmt = 'yyyy-mm-dd';
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        } else {
          cell.value = neutralizeFormulaCell(raw);
        }
      } else {
        cell.value = neutralizeFormulaCell(raw);
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      }

      cell.font = { size: 10, color: { argb: 'FF0F172A' } };
      if (isAlt) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } },
      };
    });
  });

  // Auto-fit column widths (clamped cleanly)
  payload.columns.forEach((col, cIdx) => {
    let maxLen = col.label.length + 2;
    for (const row of payload.rows.slice(0, 200)) {
      const str = toDisplayString(row.values[col.key] ?? null, col);
      if (str.length > maxLen) maxLen = str.length;
    }
    sheet.getColumn(cIdx + 1).width = Math.min(52, Math.max(12, maxLen + 2));
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function generatePdfBuffer(payload: ExportRequestPayload): Buffer {
  const isLandscape = payload.columns.length > 5;
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(payload.title, marginX, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const metaParts: string[] = [];
  if (payload.sourcePage) metaParts.push(`Source: ${payload.sourcePage}`);
  if (payload.scope) metaParts.push(`Scope: ${payload.scope.replace('_', ' ')}`);
  metaParts.push(`Records: ${payload.rows.length}`);
  metaParts.push(`Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  doc.text(metaParts.join('   |   '), marginX, 58);

  let startY = 72;
  if (payload.subtitle) {
    const splitSub = doc.splitTextToSize(payload.subtitle, pageWidth - marginX * 2);
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(splitSub, marginX, startY);
    startY += splitSub.length * 12 + 8;
  }

  // Table
  const head = [payload.columns.map((c) => c.label)];
  const body = payload.rows.map((row) =>
    payload.columns.map((col) => toDisplayString(row.values[col.key] ?? null, col))
  );

  const columnStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
  payload.columns.forEach((col, idx) => {
    if (col.type === 'number' || col.type === 'currency') {
      columnStyles[idx] = { halign: 'right' };
    } else if (col.type === 'boolean') {
      columnStyles[idx] = { halign: 'center' };
    }
  });

  autoTable(doc, {
    startY,
    head,
    body: body.length > 0 ? body : [payload.columns.map((_, i) => (i === 0 ? 'No records to display' : ''))],
    margin: { left: marginX, right: marginX, bottom: 38 },
    theme: 'striped',
    styles: {
      fontSize: payload.columns.length > 8 ? 7 : 8,
      cellPadding: 4.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.4,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    didDrawPage: () => {
      const currentPage = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${payload.title}  •  Page ${currentPage}`,
        marginX,
        pageHeight - 18
      );
    },
  });

  const pdfOutput = doc.output('arraybuffer');
  return Buffer.from(pdfOutput);
}

export async function generateExportFile(payload: ExportRequestPayload): Promise<{
  buffer: Buffer;
  contentType: string;
  filename: string;
}> {
  const filename = sanitizeFilename(payload.title, payload.format);
  if (payload.format === 'csv') {
    return {
      buffer: generateCsvBuffer(payload),
      contentType: 'text/csv; charset=utf-8',
      filename,
    };
  }
  if (payload.format === 'xlsx') {
    return {
      buffer: await generateXlsxBuffer(payload),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename,
    };
  }
  return {
    buffer: generatePdfBuffer(payload),
    contentType: 'application/pdf',
    filename,
  };
}

export async function extractStructuredDataWithAI(params: {
  datasetName: string;
  instruction: string;
  columns: ExportColumn[];
  rows: ExportRow[];
}): Promise<AiExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI extraction.'
    );
  }

  const db = await getDb();
  const model = db.preferences.defaultModel || 'gemini-4-hydrogen';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const startedAt = Date.now();
  const safeRows = deduplicateRows(params.rows).slice(0, 120);
  const compactData = safeRows.map((row) => {
    const obj: Record<string, ExportCellValue> = {};
    for (const col of params.columns.slice(0, 30)) {
      obj[col.label] = row.values[col.key] ?? null;
    }
    return obj;
  });

  const prompt = `You are a precise data extraction and reporting engine.
Source dataset: "${params.datasetName}"
User extraction instruction: "${params.instruction}"

Source rows (${compactData.length} authorized records):
${JSON.stringify(compactData).slice(0, 24000)}

Extract, organize, or summarize ONLY from the source data provided above. Do not fabricate missing numbers or facts.
Return a clean structured table with clear column headings and rows represented as arrays of string values matching the columns order.`;

  try {
    const thinkingLevel =
      model === 'gemini-4-carbon'
        ? ThinkingLevel.HIGH
        : model === 'gemini-3.1-flash-lite'
          ? ThinkingLevel.MINIMAL
          : ThinkingLevel.LOW;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            columns: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            rows: {
              type: Type.ARRAY,
              items: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
          required: ['title', 'summary', 'columns', 'rows'],
        },
      },
    });

    const text = response.text || '';
    const parsed = JSON.parse(text) as {
      title?: string;
      summary?: string;
      columns?: string[];
      rows?: string[][];
    };

    const colLabels = Array.isArray(parsed.columns) && parsed.columns.length > 0
      ? parsed.columns.slice(0, 20).map((c) => stripControlChars(String(c)).trim() || 'Column')
      : ['Item', 'Detail'];

    const columns: ExportColumn[] = colLabels.map((label, i) => ({
      key: `ai_col_${i}`,
      label,
      type: 'text',
    }));

    const rows: ExportRow[] = (Array.isArray(parsed.rows) ? parsed.rows : [])
      .slice(0, 200)
      .map((arr, rIdx) => {
        const values: Record<string, ExportCellValue> = {};
        columns.forEach((col, cIdx) => {
          values[col.key] = Array.isArray(arr) && arr[cIdx] !== undefined ? String(arr[cIdx]) : '';
        });
        return { id: `ai_row_${rIdx + 1}`, values };
      });

    const result: AiExtractionResult = {
      title: stripControlChars(parsed.title || `${params.datasetName} — AI Extract`).slice(0, 120),
      summary: stripControlChars(parsed.summary || '').slice(0, 800),
      columns,
      rows,
    };

    await appendAiLog({
      kind: 'enrich',
      model,
      thinkingLevel: String(thinkingLevel),
      promptPreview: `AI Export Extract: ${params.instruction.slice(0, 120)}`,
      responsePreview: `${rows.length} rows × ${columns.length} cols extracted`,
      latencyMs: Date.now() - startedAt,
      status: 'success',
    });

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI extraction failed.';
    await appendAiLog({
      kind: 'enrich',
      model,
      thinkingLevel: 'LOW',
      promptPreview: `AI Export Extract: ${params.instruction.slice(0, 120)}`,
      responsePreview: '',
      latencyMs: Date.now() - startedAt,
      status: 'error',
      errorMessage: message,
    });
    throw new Error(message);
  }
}
