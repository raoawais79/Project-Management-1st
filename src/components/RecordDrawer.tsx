import { GitBranch, MessageSquare, Send, Sparkles, Star, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { CellValue, FieldDef, RecordRow } from '../types/workspace';
import { cellToString, formatCurrency, getDisplayCellValue } from '../utils/viewEngine';

interface RecordDrawerProps {
  record: RecordRow | null;
  fields: FieldDef[];
  allRecords?: RecordRow[];
  ownerName: string;
  currencySymbol: string;
  onClose: () => void;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => Promise<void>;
  onUpdateDependencies?: (recordId: string, dependsOn: string[]) => Promise<void>;
  onAddComment: (recordId: string, text: string) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onEnrichAiCell: (recordId: string, fieldId: string) => Promise<void>;
}

export function RecordDrawer({
  record,
  fields,
  allRecords = [],
  ownerName,
  currencySymbol,
  onClose,
  onUpdateCell,
  onUpdateDependencies,
  onAddComment,
  onDeleteRecord,
  onEnrichAiCell,
}: RecordDrawerProps) {
  const [commentText, setCommentText] = useState('');
  const [enrichingFieldId, setEnrichingFieldId] = useState<string | null>(null);

  if (!record) return null;

  const title = cellToString(record.cells[fields[0]?.id || '']) || 'Record Detail';

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    await onAddComment(record.id, commentText.trim());
    setCommentText('');
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end p-2.5 sm:p-4 bg-slate-900/20 dark:bg-black/45 backdrop-blur-md">
      <div className="w-full max-w-xl rounded-[22px] glass-window h-full flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-white/45 dark:border-white/15 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums mt-0.5">
              {record.id} · Updated {new Date(record.updatedAt).toLocaleDateString()}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await onDeleteRecord(record.id);
                onClose();
              }}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-500/15 transition-colors"
              title="Delete record"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
              aria-label="Close drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="space-y-4">
            {fields.map((field) => {
              const raw = record.cells[field.id];
              const display = getDisplayCellValue(record, field, fields);

              return (
                <div key={field.id} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {field.name}
                    </label>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">{field.type}</span>
                  </div>

                  {field.type === 'formula' ? (
                    <div className="px-3 py-2 rounded-lg glass-input text-xs font-mono tabular-nums text-slate-800 dark:text-slate-100">
                      {typeof display === 'number' && field.name.includes('%')
                        ? formatCurrency(display, currencySymbol)
                        : cellToString(display) || '0'}
                      <span className="block text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                        Formula: {field.formula}
                      </span>
                    </div>
                  ) : field.type === 'checkbox' ? (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(raw)}
                        onChange={(e) => onUpdateCell(record.id, field.id, e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <span>{Boolean(raw) ? 'Checked' : 'Unchecked'}</span>
                    </label>
                  ) : field.type === 'rating' ? (
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            onUpdateCell(record.id, field.id, Number(raw) === n ? 0 : n)
                          }
                        >
                          <Star
                            className={`w-4 h-4 ${
                              n <= Number(raw || 0)
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  ) : field.type === 'singleSelect' && field.options ? (
                    <select
                      value={cellToString(raw)}
                      onChange={(e) => onUpdateCell(record.id, field.id, e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    >
                      <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">-- Unselected --</option>
                      {field.options.map((opt) => (
                        <option key={opt.id} value={opt.label} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'multiSelect' && field.options ? (
                    <div className="flex flex-wrap gap-1.5">
                      {field.options.map((opt) => {
                        const selectedList = Array.isArray(raw) ? raw : [];
                        const active = selectedList.includes(opt.label);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? selectedList.filter((item) => item !== opt.label)
                                : [...selectedList, opt.label];
                              onUpdateCell(record.id, field.id, next);
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                              active
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'glass-input text-slate-800 dark:text-slate-200 hover:bg-white/65 dark:hover:bg-white/14'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : field.type === 'ai' ? (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={cellToString(raw)}
                        onChange={(e) => onUpdateCell(record.id, field.id, e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                      />
                      <button
                        type="button"
                        disabled={enrichingFieldId === field.id}
                        onClick={async () => {
                          setEnrichingFieldId(field.id);
                          try {
                            await onEnrichAiCell(record.id, field.id);
                          } finally {
                            setEnrichingFieldId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-500/18 dark:bg-blue-500/25 border border-blue-400/50 dark:border-blue-400/40 text-blue-900 dark:text-blue-100 text-xs font-medium hover:bg-blue-500/28 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {enrichingFieldId === field.id ? 'Generating...' : 'Regenerate with Gemini'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <input
                      type={
                        field.type === 'date'
                          ? 'date'
                          : field.type === 'number' || field.type === 'currency'
                            ? 'number'
                            : 'text'
                      }
                      value={cellToString(raw)}
                      onChange={(e) => {
                        const v = e.target.value;
                        onUpdateCell(
                          record.id,
                          field.id,
                          field.type === 'number' || field.type === 'currency'
                            ? v === ''
                              ? null
                              : Number(v)
                            : v
                        );
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Schedule Dependencies */}
          {onUpdateDependencies && allRecords.length > 1 && (
            <div className="pt-5 border-t border-white/40 dark:border-white/12 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                <span className="inline-flex items-center gap-2">
                  <GitBranch className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                  <span>Predecessor Dependencies ({(record.dependsOn || []).length})</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allRecords
                  .filter((other) => other.id !== record.id)
                  .map((other) => {
                    const active = (record.dependsOn || []).includes(other.id);
                    const otherLabel =
                      cellToString(other.cells[fields[0]?.id || '']) || other.id;
                    return (
                      <button
                        key={other.id}
                        type="button"
                        onClick={() => {
                          const cur = record.dependsOn || [];
                          const next = active
                            ? cur.filter((id) => id !== other.id)
                            : [...cur, other.id];
                          onUpdateDependencies(record.id, next);
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors truncate max-w-[220px] ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'glass-input text-slate-800 dark:text-slate-200 hover:bg-white/65 dark:hover:bg-white/14'
                        }`}
                      >
                        {otherLabel}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Activity & Comments */}
          <div className="pt-5 border-t border-white/40 dark:border-white/12 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <MessageSquare className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span>Record Comments ({record.comments?.length || 0})</span>
            </div>

            <div className="space-y-2.5">
              {(record.comments || []).map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl glass-card space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {c.author}
                    </span>
                    <span className="tabular-nums">
                      {new Date(c.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-100">{c.text}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSubmitComment} className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={`Comment as ${ownerName}...`}
                className="flex-1 px-3 py-2 text-xs rounded-full glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
              <button
                type="submit"
                className="p-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
                aria-label="Send comment"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
