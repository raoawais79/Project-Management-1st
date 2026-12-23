import { Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  CellValue,
  FieldDef,
  RecordRow,
  RecordTemplate,
} from '../types/workspace';
import { cellToString } from '../utils/viewEngine';

interface RecordTemplateModalProps {
  open: boolean;
  fields: FieldDef[];
  records: RecordRow[];
  initialTemplate: RecordTemplate | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    description: string;
    cells: Record<string, CellValue>;
  }) => Promise<void>;
}

export function RecordTemplateModal({
  open,
  fields,
  records,
  initialTemplate,
  onClose,
  onSave,
}: RecordTemplateModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [cells, setCells] = useState<Record<string, CellValue>>({});
  const [busy, setBusy] = useState(false);

  const editableFields = fields.filter(
    (f) => f.type !== 'formula' && f.type !== 'ai'
  );

  useEffect(() => {
    if (!open) return;
    if (initialTemplate) {
      setName(initialTemplate.name);
      setDescription(initialTemplate.description || '');
      setCells({ ...initialTemplate.cells });
    } else {
      setName('');
      setDescription('');
      setCells({});
    }
  }, [open, initialTemplate]);

  if (!open) return null;

  const setCell = (fieldId: string, value: CellValue) => {
    setCells((prev) => {
      const next = { ...prev };
      if (
        value === '' ||
        value === null ||
        value === undefined ||
        (Array.isArray(value) && value.length === 0)
      ) {
        delete next[fieldId];
      } else {
        next[fieldId] = value;
      }
      return next;
    });
  };

  const handleCopyFromRecord = (recordId: string) => {
    const rec = records.find((r) => r.id === recordId);
    if (!rec) return;
    const copied: Record<string, CellValue> = {};
    for (const f of editableFields) {
      const v = rec.cells[f.id];
      if (v !== undefined && v !== null && v !== '') {
        copied[f.id] = Array.isArray(v) ? [...v] : v;
      }
    }
    setCells(copied);
    if (!name.trim()) {
      const firstTitle = cellToString(rec.cells[fields[0]?.id || '']);
      if (firstTitle) {
        setName(`${firstTitle} Template`);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSave({
        ...(initialTemplate ? { id: initialTemplate.id } : {}),
        name: name.trim(),
        description: description.trim(),
        cells,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const primaryFieldId = fields[0]?.id || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 dark:bg-black/45 backdrop-blur-md p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[88vh] rounded-[22px] glass-window flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/45 dark:border-white/15 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {initialTemplate ? 'Edit Record Template' : 'Create Record Template'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Define default field values to pre-fill when creating new records.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Template Name
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Q4 Marketing Initiative"
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>

            {records.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Pre-fill From Existing Record (Optional)
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) handleCopyFromRecord(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                >
                  <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">-- Choose a record to copy --</option>
                  {records.slice(0, 25).map((r) => (
                    <option key={r.id} value={r.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      {cellToString(r.cells[primaryFieldId]) || r.id}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="When should team members use this template?"
              className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="pt-3 border-t border-white/40 dark:border-white/12 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Pre-filled Field Values
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                {Object.keys(cells).length} of {editableFields.length} fields configured
              </span>
            </div>

            <div className="space-y-3">
              {editableFields.map((field) => {
                const raw = cells[field.id];
                return (
                  <div
                    key={field.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center py-1.5 border-b last:border-b-0 border-white/30 dark:border-white/10"
                  >
                    <div className="sm:col-span-4 flex items-center justify-between pr-2">
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                        {field.name}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 ml-2 shrink-0">
                        {field.type}
                      </span>
                    </div>

                    <div className="sm:col-span-8">
                      {field.type === 'checkbox' ? (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(raw)}
                            onChange={(e) =>
                              setCell(field.id, e.target.checked ? true : null)
                            }
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                          <span>{Boolean(raw) ? 'Checked by default' : 'Leave unchecked'}</span>
                        </label>
                      ) : field.type === 'rating' ? (
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() =>
                                setCell(field.id, Number(raw) === n ? null : n)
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
                          onChange={(e) => setCell(field.id, e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                        >
                          <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">-- Leave blank --</option>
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
                                  setCell(field.id, next);
                                }}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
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
                      ) : field.type === 'date' ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="date"
                            value={raw === '__TODAY__' ? '' : cellToString(raw)}
                            disabled={raw === '__TODAY__'}
                            onChange={(e) => setCell(field.id, e.target.value)}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setCell(field.id, raw === '__TODAY__' ? null : '__TODAY__')
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors ${
                              raw === '__TODAY__'
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'glass-input text-slate-800 dark:text-slate-200 hover:bg-white/65 dark:hover:bg-white/14'
                            }`}
                          >
                            Use Today
                          </button>
                        </div>
                      ) : (
                        <input
                          type={
                            field.type === 'number' || field.type === 'currency'
                              ? 'number'
                              : field.type === 'email'
                                ? 'email'
                                : 'text'
                          }
                          value={cellToString(raw)}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (field.type === 'number' || field.type === 'currency') {
                              setCell(field.id, v === '' ? null : Number(v));
                            } else {
                              setCell(field.id, v);
                            }
                          }}
                          placeholder={`Default ${field.name}...`}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/45 dark:border-white/15 flex justify-end gap-2 bg-white/15 dark:bg-white/4">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
          >
            {busy ? 'Saving...' : initialTemplate ? 'Update Template' : 'Save Template'}
          </button>
        </div>
      </form>
    </div>
  );
}
