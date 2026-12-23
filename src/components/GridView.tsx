import {
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  DollarSign,
  ExternalLink,
  Hash,
  Image as ImageIcon,
  ListChecks,
  Mail,
  Maximize2,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Type as TypeIcon,
} from 'lucide-react';
import { useState } from 'react';
import type {
  CellValue,
  FieldDef,
  FieldType,
  RecordRow,
  WorkspaceView,
} from '../types/workspace';
import {
  cellToString,
  formatCurrency,
  getDisplayCellValue,
  getToneClasses,
  groupRecords,
} from '../utils/viewEngine';

interface GridViewProps {
  fields: FieldDef[];
  records: RecordRow[];
  view: WorkspaceView;
  currencySymbol: string;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => Promise<void>;
  onAddRecord: (initialCells?: Record<string, CellValue>) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onExpandRecord: (record: RecordRow) => void;
  onOpenAddField: () => void;
  onDeleteField: (fieldId: string) => Promise<void>;
  onEnrichAiCell: (recordId: string, fieldId: string) => Promise<void>;
  selectedRecordIds?: Set<string>;
  onToggleSelectRecord?: (recordId: string) => void;
  onToggleSelectAll?: (recordIds: string[]) => void;
}

const FIELD_ICON: Record<FieldType, typeof TypeIcon> = {
  text: TypeIcon,
  number: Hash,
  currency: DollarSign,
  singleSelect: ListChecks,
  multiSelect: ListChecks,
  date: Calendar,
  checkbox: Check,
  url: ExternalLink,
  email: Mail,
  rating: Star,
  formula: Calculator,
  ai: Sparkles,
  attachment: ImageIcon,
};

function isSafeHttpUrl(val: string): boolean {
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return val.startsWith('/src/assets/');
  }
}

export function GridView({
  fields,
  records,
  view,
  currencySymbol,
  onUpdateCell,
  onAddRecord,
  onDeleteRecord,
  onExpandRecord,
  onOpenAddField,
  onDeleteField,
  onEnrichAiCell,
  selectedRecordIds,
  onToggleSelectRecord,
  onToggleSelectAll,
}: GridViewProps) {
  const [editingCell, setEditingCell] = useState<{ recordId: string; fieldId: string } | null>(
    null
  );
  const [draftValue, setDraftValue] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [enrichingKey, setEnrichingKey] = useState<string | null>(null);
  const [inlineNewTitle, setInlineNewTitle] = useState('');

  const visibleFields = fields.filter((f) => !view.hiddenFieldIds.includes(f.id));
  const groupField = view.groupByFieldId
    ? fields.find((f) => f.id === view.groupByFieldId)
    : undefined;
  const groups = groupRecords(records, groupField, fields);

  const rowHeightClass =
    view.rowDensity === 'compact'
      ? 'h-9'
      : view.rowDensity === 'tall'
        ? 'h-14'
        : 'h-10';

  const startEdit = (record: RecordRow, field: FieldDef) => {
    if (field.type === 'formula' || field.type === 'checkbox' || field.type === 'rating') return;
    const raw = record.cells[field.id];
    setEditingCell({ recordId: record.id, fieldId: field.id });
    setDraftValue(Array.isArray(raw) ? raw.join(', ') : raw == null ? '' : String(raw));
  };

  const commitEdit = async (record: RecordRow, field: FieldDef, nextRaw?: string) => {
    const valStr = nextRaw !== undefined ? nextRaw : draftValue;
    let parsed: CellValue = valStr;
    if (field.type === 'number' || field.type === 'currency') {
      const cleaned = valStr.replace(/[^0-9.-]/g, '');
      parsed = cleaned === '' ? null : Number(cleaned);
    } else if (field.type === 'multiSelect') {
      parsed = valStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    setEditingCell(null);
    if (record.cells[field.id] !== parsed) {
      await onUpdateCell(record.id, field.id, parsed);
    }
  };

  const handleEnrich = async (recordId: string, fieldId: string) => {
    const key = `${recordId}:${fieldId}`;
    setEnrichingKey(key);
    try {
      await onEnrichAiCell(recordId, fieldId);
    } finally {
      setEnrichingKey(null);
    }
  };

  const handleInlineQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const firstField = fields[0];
    if (!firstField) return;
    await onAddRecord(inlineNewTitle.trim() ? { [firstField.id]: inlineNewTitle.trim() } : {});
    setInlineNewTitle('');
  };

  const computeColumnSummary = (field: FieldDef): string => {
    if (field.type === 'currency' || field.type === 'number' || field.type === 'formula') {
      const nums = records
        .map((r) => Number(getDisplayCellValue(r, field, fields)))
        .filter((n) => Number.isFinite(n));
      if (nums.length === 0) return '';
      const sum = nums.reduce((acc, n) => acc + n, 0);
      if (field.type === 'currency' || (field.type === 'formula' && field.name.includes('%'))) {
        return `Sum ${formatCurrency(sum, field.currencySymbol || currencySymbol)}`;
      }
      return `Sum ${sum.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    }
    if (field.type === 'checkbox') {
      const checked = records.filter((r) => Boolean(r.cells[field.id])).length;
      return `${checked} checked`;
    }
    if (field.type === 'rating') {
      const vals = records.map((r) => Number(r.cells[field.id] || 0)).filter((n) => n > 0);
      if (!vals.length) return '';
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      return `Avg ${avg.toFixed(1)}/5`;
    }
    return '';
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-white/18 dark:bg-black/15">
      <div className="flex-1 overflow-auto">
        <table className="border-collapse text-left w-max min-w-full">
          <thead className="sticky top-0 z-20 bg-white/55 dark:bg-slate-900/65 backdrop-blur-xl border-b border-white/50 dark:border-white/15">
            <tr>
              <th className="w-16 px-2 py-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-r border-white/45 dark:border-white/12 text-center sticky left-0 z-30 bg-white/65 dark:bg-slate-900/75 backdrop-blur-xl">
                {onToggleSelectAll && records.length > 0 ? (
                  <label className="inline-flex items-center justify-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Select all visible rows"
                      checked={
                        records.length > 0 &&
                        records.every((r) => selectedRecordIds?.has(r.id))
                      }
                      onChange={() => onToggleSelectAll(records.map((r) => r.id))}
                      className="rounded border-slate-400 text-blue-600 focus:ring-blue-600"
                    />
                  </label>
                ) : (
                  '#'
                )}
              </th>
              {visibleFields.map((field, idx) => {
                const Icon = FIELD_ICON[field.type];
                const isFirst = idx === 0;
                return (
                  <th
                    key={field.id}
                    style={{ width: field.width, minWidth: field.width }}
                    className={`group px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 border-r border-white/45 dark:border-white/12 select-none ${
                      isFirst ? 'sticky left-16 z-30 bg-white/65 dark:bg-slate-900/75 backdrop-blur-xl' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate">
                        <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{field.name}</span>
                      </span>
                      {fields.length > 1 && idx > 0 && (
                        <button
                          type="button"
                          onClick={() => onDeleteField(field.id)}
                          title={`Remove ${field.name} column`}
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-600 transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </th>
                );
              })}
              <th className="w-28 px-3 py-2 text-xs font-medium text-slate-500">
                <button
                  type="button"
                  onClick={onOpenAddField}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Field</span>
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            {records.length === 0 ? (
              <tr>
                <td colSpan={visibleFields.length + 2} className="py-16 text-center">
                  <div className="max-w-sm mx-auto space-y-2">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No matching records in this view
                    </p>
                    <p className="text-xs text-slate-500">
                      Adjust your view filters or add a new record to begin organizing project data.
                    </p>
                    <button
                      type="button"
                      onClick={() => onAddRecord()}
                      className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add First Record</span>
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              groups.map((group) => {
                const isCollapsed = collapsedGroups[group.key];
                return (
                  <GroupFragment
                    key={group.key}
                    groupName={group.key}
                    showHeader={Boolean(groupField)}
                    collapsed={Boolean(isCollapsed)}
                    colSpan={visibleFields.length + 2}
                    count={group.records.length}
                    onToggle={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                  >
                    {!isCollapsed &&
                      group.records.map((record, rIdx) => (
                        <tr
                          key={record.id}
                          className={`group/row border-b border-white/40 dark:border-white/10 bg-white/15 dark:bg-transparent hover:bg-white/45 dark:hover:bg-white/10 transition-colors ${rowHeightClass}`}
                        >
                          <td className="px-2 border-r border-white/40 dark:border-white/10 text-center sticky left-0 z-10 bg-white/55 dark:bg-slate-900/65 backdrop-blur-xl group-hover/row:bg-white/75 dark:group-hover/row:bg-slate-900/80">
                            <div className="flex items-center justify-center gap-1">
                              {onToggleSelectRecord && (
                                <input
                                  type="checkbox"
                                  aria-label={`Select row ${rIdx + 1}`}
                                  checked={Boolean(selectedRecordIds?.has(record.id))}
                                  onChange={() => onToggleSelectRecord(record.id)}
                                  className={`rounded border-slate-400 text-blue-600 focus:ring-blue-600 cursor-pointer ${
                                    selectedRecordIds?.has(record.id)
                                      ? 'opacity-100'
                                      : 'opacity-40 group-hover/row:opacity-100'
                                  }`}
                                />
                              )}
                              <span
                                className={`text-[11px] tabular-nums text-slate-400 ${
                                  onToggleSelectRecord ? 'hidden' : 'group-hover/row:hidden'
                                }`}
                              >
                                {rIdx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => onExpandRecord(record)}
                                title="Expand record"
                                className="hidden group-hover/row:inline-flex p-0.5 rounded text-slate-500 hover:text-blue-600"
                              >
                                <Maximize2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>

                          {visibleFields.map((field, fIdx) => {
                            const isFirst = fIdx === 0;
                            const isEditing =
                              editingCell?.recordId === record.id &&
                              editingCell?.fieldId === field.id;
                            const rawVal = record.cells[field.id];
                            const displayVal = getDisplayCellValue(record, field, fields);
                            const isNumeric =
                              field.type === 'number' ||
                              field.type === 'currency' ||
                              (field.type === 'formula' && typeof displayVal === 'number');

                            return (
                              <td
                                key={field.id}
                                onClick={() => !isEditing && startEdit(record, field)}
                                className={`px-3 border-r border-white/40 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 align-middle cursor-pointer ${
                                  isFirst
                                    ? 'sticky left-16 z-10 bg-white/55 dark:bg-slate-900/65 backdrop-blur-xl group-hover/row:bg-white/75 dark:group-hover/row:bg-slate-900/80 font-medium'
                                    : ''
                                } ${isNumeric ? 'text-right font-mono tabular-nums' : ''} ${
                                  isEditing ? 'ring-2 ring-inset ring-blue-600 bg-white/80 dark:bg-slate-900/85' : ''
                                }`}
                              >
                                {isEditing ? (
                                  field.type === 'singleSelect' && field.options ? (
                                    <select
                                      autoFocus
                                      value={draftValue}
                                      onChange={(e) => commitEdit(record, field, e.target.value)}
                                      onBlur={() => setEditingCell(null)}
                                      className="w-full bg-transparent text-xs focus:outline-none py-1"
                                    >
                                      <option value="">-- Select --</option>
                                      {field.options.map((opt) => (
                                        <option key={opt.id} value={opt.label}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      autoFocus
                                      type={field.type === 'date' ? 'date' : 'text'}
                                      value={draftValue}
                                      onChange={(e) => setDraftValue(e.target.value)}
                                      onBlur={() => commitEdit(record, field)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitEdit(record, field);
                                        if (e.key === 'Escape') setEditingCell(null);
                                      }}
                                      className="w-full bg-transparent text-xs focus:outline-none py-1"
                                    />
                                  )
                                ) : (
                                  <CellDisplay
                                    field={field}
                                    rawVal={rawVal}
                                    displayVal={displayVal}
                                    currencySymbol={currencySymbol}
                                    isEnriching={enrichingKey === `${record.id}:${field.id}`}
                                    onToggleCheck={() =>
                                      onUpdateCell(record.id, field.id, !Boolean(rawVal))
                                    }
                                    onSetRating={(stars) =>
                                      onUpdateCell(record.id, field.id, stars)
                                    }
                                    onRunAi={() => handleEnrich(record.id, field.id)}
                                  />
                                )}
                              </td>
                            );
                          })}

                          <td className="px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteRecord(record.id)}
                              title="Delete row"
                              className="opacity-0 group-hover/row:opacity-100 p-1 rounded text-slate-400 hover:text-rose-600 transition-opacity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </GroupFragment>
                );
              })
            )}

            {/* Quick Inline Add Row */}
            <tr className="border-b border-white/40 dark:border-white/10 bg-white/25 dark:bg-white/5">
              <td className="px-2 py-2 text-center border-r border-white/40 dark:border-white/10 sticky left-0 bg-white/55 dark:bg-slate-900/65 backdrop-blur-xl">
                <Plus className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 mx-auto" />
              </td>
              <td colSpan={visibleFields.length + 1} className="px-3 py-1.5">
                <form onSubmit={handleInlineQuickAdd} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={inlineNewTitle}
                    onChange={(e) => setInlineNewTitle(e.target.value)}
                    placeholder={`+ Add new ${fields[0]?.name || 'record'} and press Enter...`}
                    className="w-80 max-w-full bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-600 dark:placeholder:text-slate-400 focus:outline-none py-1"
                  />
                  {inlineNewTitle.trim() && (
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700"
                    >
                      Save Row
                    </button>
                  )}
                </form>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Summary Footer Bar */}
      <div className="h-9 shrink-0 border-t border-white/45 dark:border-white/15 bg-white/35 dark:bg-white/5 backdrop-blur-xl px-4 flex items-center gap-6 overflow-x-auto text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
        <span className="font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
          {records.length} rows
        </span>
        {visibleFields.map((f) => {
          const summary = computeColumnSummary(f);
          if (!summary) return null;
          return (
            <span key={f.id} className="whitespace-nowrap">
              {f.name}: <strong className="font-mono text-slate-700 dark:text-slate-200">{summary}</strong>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function GroupFragment({
  groupName,
  showHeader,
  collapsed,
  colSpan,
  count,
  onToggle,
  children,
}: {
  groupName: string;
  showHeader: boolean;
  collapsed: boolean;
  colSpan: number;
  count: number;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      {showHeader && (
        <tr className="bg-white/45 dark:bg-white/8 backdrop-blur-md border-b border-white/45 dark:border-white/12">
          <td colSpan={colSpan} className="px-3 py-2">
            <button
              type="button"
              onClick={onToggle}
              className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              {collapsed ? (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>{groupName}</span>
              <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                ({count})
              </span>
            </button>
          </td>
        </tr>
      )}
      {children}
    </>
  );
}

function CellDisplay({
  field,
  rawVal,
  displayVal,
  currencySymbol,
  isEnriching,
  onToggleCheck,
  onSetRating,
  onRunAi,
}: {
  field: FieldDef;
  rawVal: CellValue | undefined;
  displayVal: CellValue;
  currencySymbol: string;
  isEnriching: boolean;
  onToggleCheck: () => void;
  onSetRating: (stars: number) => void;
  onRunAi: () => void;
}) {
  if (field.type === 'checkbox') {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleCheck();
        }}
        aria-label={`Toggle ${field.name}`}
        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
          Boolean(rawVal)
            ? 'bg-blue-600 border-blue-600 text-white'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        {Boolean(rawVal) && <Check className="w-3 h-3" />}
      </button>
    );
  }

  if (field.type === 'rating') {
    const score = Number(rawVal || 0);
    return (
      <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onSetRating(score === n ? 0 : n)}
            aria-label={`Set rating ${n}`}
            className="p-0.5"
          >
            <Star
              className={`w-3.5 h-3.5 ${
                n <= score
                  ? 'fill-amber-400 text-amber-500'
                  : 'text-slate-300 dark:text-slate-700'
              }`}
            />
          </button>
        ))}
      </div>
    );
  }

  if (field.type === 'singleSelect') {
    const label = cellToString(displayVal);
    if (!label) return <span className="text-slate-300 dark:text-slate-700">—</span>;
    const opt = field.options?.find((o) => o.label === label);
    return (
      <span
        className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${getToneClasses(
          opt?.tone || 'slate'
        )}`}
      >
        {label}
      </span>
    );
  }

  if (field.type === 'multiSelect') {
    const items = Array.isArray(displayVal)
      ? displayVal
      : cellToString(displayVal)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    if (items.length === 0) return <span className="text-slate-300 dark:text-slate-700">—</span>;
    return (
      <div className="flex items-center gap-1 overflow-hidden">
        {items.slice(0, 2).map((item) => {
          const opt = field.options?.find((o) => o.label === item);
          return (
            <span
              key={item}
              className={`px-1.5 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${getToneClasses(
                opt?.tone || 'slate'
              )}`}
            >
              {item}
            </span>
          );
        })}
        {items.length > 2 && (
          <span className="text-[11px] text-slate-400">+{items.length - 2}</span>
        )}
      </div>
    );
  }

  if (field.type === 'currency') {
    if (displayVal === null || displayVal === undefined || displayVal === '') {
      return <span className="text-slate-300 dark:text-slate-700">—</span>;
    }
    return <span>{formatCurrency(displayVal, field.currencySymbol || currencySymbol)}</span>;
  }

  if (field.type === 'formula') {
    if (typeof displayVal === 'number' && field.name.includes('%')) {
      return (
        <span className="text-slate-600 dark:text-slate-300">
          {formatCurrency(displayVal, currencySymbol)}
        </span>
      );
    }
    return (
      <span className="text-slate-600 dark:text-slate-300 font-mono text-xs">
        {cellToString(displayVal) || '—'}
      </span>
    );
  }

  if (field.type === 'url') {
    const str = cellToString(displayVal);
    if (!str) return <span className="text-slate-300 dark:text-slate-700">—</span>;
    if (isSafeHttpUrl(str)) {
      return (
        <a
          href={str}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-blue-600 dark:text-blue-400 hover:underline truncate block"
        >
          {str}
        </a>
      );
    }
    return <span className="truncate block">{str}</span>;
  }

  if (field.type === 'attachment') {
    const src = cellToString(displayVal);
    if (!src) return <span className="text-slate-300 dark:text-slate-700">No asset</span>;
    return (
      <div className="flex items-center gap-2">
        <img
          src={src}
          alt={field.name}
          referrerPolicy="no-referrer"
          className="w-8 h-5 object-cover rounded border border-slate-200 dark:border-slate-700 bg-slate-100"
        />
        <span className="text-[11px] text-slate-500 truncate">Image</span>
      </div>
    );
  }

  if (field.type === 'ai') {
    const text = cellToString(displayVal);
    return (
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="truncate text-slate-700 dark:text-slate-300">
          {isEnriching ? 'Thinking...' : text || 'Click spark to generate'}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRunAi();
          }}
          disabled={isEnriching}
          title="Run Gemini enrichment for this row"
          className="p-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 shrink-0 disabled:opacity-40"
        >
          <Sparkles className={`w-3.5 h-3.5 ${isEnriching ? 'animate-spin' : ''}`} />
        </button>
      </div>
    );
  }

  const str = cellToString(displayVal);
  return <span className="truncate block">{str || <span className="text-slate-300 dark:text-slate-700">—</span>}</span>;
}
