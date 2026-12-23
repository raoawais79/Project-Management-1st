import type { CellValue, FieldDef, RecordRow } from '../types/workspace';
import { cellToString, getDisplayCellValue } from './viewEngine';

function escapeCsvCell(val: string): string {
  if (val.includes('"') || val.includes(',') || val.includes('\n') || val.includes('\r')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function exportTableToCsv(
  tableName: string,
  fields: FieldDef[],
  records: RecordRow[]
): void {
  const headers = fields.map((f) => escapeCsvCell(f.name)).join(',');
  const lines = records.map((rec) =>
    fields
      .map((f) => escapeCsvCell(cellToString(getDisplayCellValue(rec, f, fields))))
      .join(',')
  );
  const csv = [headers, ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${tableName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseCsvText(
  text: string,
  fields: FieldDef[]
): Array<Record<string, CellValue>> {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const mappedRows: Array<Record<string, CellValue>> = [];

  for (const rawRow of rows.slice(1)) {
    if (rawRow.every((c) => !c.trim())) continue;
    const cells: Record<string, CellValue> = {};
    fields.forEach((field, idx) => {
      const headerIdx = headers.indexOf(field.name.toLowerCase());
      const colIdx = headerIdx >= 0 ? headerIdx : idx;
      const raw = rawRow[colIdx]?.trim() ?? '';
      if (!raw) return;
      if (field.type === 'number' || field.type === 'currency' || field.type === 'rating') {
        const n = Number(raw.replace(/[^0-9.-]/g, ''));
        cells[field.id] = Number.isFinite(n) ? n : 0;
      } else if (field.type === 'checkbox') {
        cells[field.id] = /^(true|yes|1)$/i.test(raw);
      } else if (field.type === 'multiSelect') {
        cells[field.id] = raw.split(',').map((s) => s.trim()).filter(Boolean);
      } else if (field.type !== 'formula') {
        cells[field.id] = raw;
      }
    });
    mappedRows.push(cells);
  }
  return mappedRows;
}
