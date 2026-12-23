import type {
  CellValue,
  FieldDef,
  FilterRule,
  RecordRow,
  SelectTone,
  WorkspaceView,
} from '../types/workspace';
import { evaluateFilterGroup, fieldDefToKind, normalizeToFilterGroup } from './filterEngine';
import { evaluateFormula } from './formula';

export function getDisplayCellValue(
  record: RecordRow,
  field: FieldDef,
  allFields: FieldDef[]
): CellValue {
  if (field.type === 'formula') {
    return evaluateFormula(field.formula, allFields, record);
  }
  return record.cells[field.id] ?? null;
}

export function cellToString(val: CellValue): string {
  if (val === null || val === undefined) return '';
  if (Array.isArray(val)) return val.join(', ');
  return String(val);
}

export function applyViewPipeline(
  records: RecordRow[],
  fields: FieldDef[],
  view: WorkspaceView,
  searchQuery: string
): RecordRow[] {
  const query = searchQuery.trim().toLowerCase();
  const fieldMap = new Map<string, FieldDef>(fields.map((f) => [f.id, f]));
  const activeGroup = normalizeToFilterGroup(
    view.filterGroup,
    view.filters as FilterRule[],
    view.filterConjunction
  );

  const filtered = records.filter((rec) => {
    if (query) {
      const hit = fields.some((f) =>
        cellToString(getDisplayCellValue(rec, f, fields)).toLowerCase().includes(query)
      );
      if (!hit) return false;
    }

    return evaluateFilterGroup(
      activeGroup,
      (fieldId) => {
        const f = fieldMap.get(fieldId);
        return f ? getDisplayCellValue(rec, f, fields) : null;
      },
      (fieldId) => {
        const f = fieldMap.get(fieldId);
        return f ? fieldDefToKind(f) : undefined;
      }
    );
  });

  if (view.sorts.length === 0) return filtered;

  return [...filtered].sort((a, b) => {
    for (const sort of view.sorts) {
      const field = fields.find((f) => f.id === sort.fieldId);
      if (!field) continue;
      const va = getDisplayCellValue(a, field, fields);
      const vb = getDisplayCellValue(b, field, fields);

      let cmp = 0;
      if (field.type === 'number' || field.type === 'currency' || field.type === 'rating') {
        cmp = Number(va || 0) - Number(vb || 0);
      } else if (field.type === 'checkbox') {
        cmp = Number(Boolean(va)) - Number(Boolean(vb));
      } else {
        cmp = cellToString(va).localeCompare(cellToString(vb));
      }

      if (cmp !== 0) {
        return sort.direction === 'asc' ? cmp : -cmp;
      }
    }
    return 0;
  });
}

export function groupRecords(
  records: RecordRow[],
  groupField: FieldDef | undefined,
  allFields: FieldDef[]
): Array<{ key: string; records: RecordRow[] }> {
  if (!groupField) {
    return [{ key: 'All Records', records }];
  }

  const buckets = new Map<string, RecordRow[]>();
  if (groupField.options) {
    for (const opt of groupField.options) {
      buckets.set(opt.label, []);
    }
  }

  for (const rec of records) {
    const val = cellToString(getDisplayCellValue(rec, groupField, allFields)) || 'Uncategorized';
    const list = buckets.get(val) || [];
    list.push(rec);
    buckets.set(val, list);
  }

  return Array.from(buckets.entries())
    .filter(([, list]) => list.length > 0 || Boolean(groupField.options))
    .map(([key, recs]) => ({ key, records: recs }));
}

export function getToneClasses(tone: SelectTone): string {
  switch (tone) {
    case 'blue':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/80';
    case 'emerald':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80';
    case 'amber':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80';
    case 'rose':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80';
    case 'indigo':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80';
    case 'slate':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function formatCurrency(value: unknown, symbol = '$'): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return `${symbol}0`;
  return `${symbol}${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}
