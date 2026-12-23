import { Plus, Star } from 'lucide-react';
import { useState } from 'react';
import type { CellValue, FieldDef, RecordRow, WorkspaceView } from '../types/workspace';
import {
  cellToString,
  formatCurrency,
  getDisplayCellValue,
  getToneClasses,
} from '../utils/viewEngine';

interface KanbanViewProps {
  fields: FieldDef[];
  records: RecordRow[];
  view: WorkspaceView;
  currencySymbol: string;
  onUpdateView: (patch: Partial<WorkspaceView>) => Promise<void>;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => Promise<void>;
  onAddRecord: (initialCells?: Record<string, CellValue>) => Promise<void>;
  onExpandRecord: (record: RecordRow) => void;
}

export function KanbanView({
  fields,
  records,
  view,
  currencySymbol,
  onUpdateView,
  onUpdateCell,
  onAddRecord,
  onExpandRecord,
}: KanbanViewProps) {
  const [draggedRecordId, setDraggedRecordId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const selectFields = fields.filter((f) => f.type === 'singleSelect');
  const stackField =
    selectFields.find((f) => f.id === view.kanbanFieldId) || selectFields[0];

  if (!stackField) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-sm space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No Single Select field available
          </h3>
          <p className="text-xs text-slate-500">
            Add a Single Select field (such as Status or Stage) to organize records into Kanban columns.
          </p>
        </div>
      </div>
    );
  }

  const columns = [
    ...(stackField.options || []).map((o) => ({ label: o.label, tone: o.tone })),
    { label: 'Uncategorized', tone: 'slate' as const },
  ];

  const primaryField = fields[0];
  const secondaryFields = fields
    .filter((f) => f.id !== primaryField?.id && f.id !== stackField.id && !view.hiddenFieldIds.includes(f.id))
    .slice(0, 3);

  const handleDrop = async (columnLabel: string) => {
    setDragOverCol(null);
    if (!draggedRecordId) return;
    const nextVal = columnLabel === 'Uncategorized' ? null : columnLabel;
    await onUpdateCell(draggedRecordId, stackField.id, nextVal);
    setDraggedRecordId(null);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-transparent">
      <div className="px-5 py-2 border-b border-white/45 dark:border-white/15 bg-white/20 dark:bg-white/4 flex items-center gap-3 text-xs">
        <span className="text-slate-700 dark:text-slate-300 font-medium">Stack columns by:</span>
        <select
          value={stackField.id}
          onChange={(e) => onUpdateView({ kanbanFieldId: e.target.value })}
          className="px-2.5 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        >
          {selectFields.map((f) => (
            <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
              {f.name}
            </option>
          ))}
        </select>
        <span className="text-slate-600 dark:text-slate-300">Drag cards between columns to update {stackField.name}.</span>
      </div>

      <div className="flex-1 overflow-x-auto p-5 flex items-start gap-4">
        {columns.map((col) => {
          const colRecords = records.filter((rec) => {
            const val = cellToString(rec.cells[stackField.id]);
            return col.label === 'Uncategorized'
              ? !val || !stackField.options?.some((o) => o.label === val)
              : val === col.label;
          });

          if (col.label === 'Uncategorized' && colRecords.length === 0) return null;

          const isOver = dragOverCol === col.label;

          return (
            <div
              key={col.label}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.label);
              }}
              onDragLeave={() => setDragOverCol(null)}
              onDrop={() => handleDrop(col.label)}
              className={`w-76 shrink-0 rounded-2xl transition-colors flex flex-col max-h-full ${
                isOver
                  ? 'border border-blue-500 bg-blue-500/15 backdrop-blur-xl shadow-lg'
                  : 'glass-sidebar'
              }`}
            >
              <div className="px-3.5 py-2.5 border-b border-white/40 dark:border-white/12 flex items-center justify-between">
                <span
                  className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${getToneClasses(
                    col.tone
                  )}`}
                >
                  {col.label}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {colRecords.length}
                </span>
              </div>

              <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                {colRecords.map((rec) => (
                  <div
                    key={rec.id}
                    draggable
                    onDragStart={() => setDraggedRecordId(rec.id)}
                    onDragEnd={() => {
                      setDraggedRecordId(null);
                      setDragOverCol(null);
                    }}
                    onClick={() => onExpandRecord(rec)}
                    className="p-3 rounded-xl glass-card hover:bg-white/60 dark:hover:bg-white/14 cursor-pointer transition-colors space-y-2"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                      {cellToString(rec.cells[primaryField?.id || '']) || 'Untitled Record'}
                    </div>

                    <div className="space-y-1">
                      {secondaryFields.map((sf) => {
                        const val = getDisplayCellValue(rec, sf, fields);
                        if (val === null || val === undefined || val === '') return null;
                        return (
                          <div
                            key={sf.id}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-slate-600 dark:text-slate-300 truncate">{sf.name}</span>
                            <span className="text-slate-800 dark:text-slate-100 font-medium truncate tabular-nums">
                              {sf.type === 'currency'
                                ? formatCurrency(val, sf.currencySymbol || currencySymbol)
                                : sf.type === 'rating'
                                  ? (
                                    <span className="inline-flex items-center gap-0.5 text-amber-500">
                                      <Star className="w-3 h-3 fill-amber-400" />
                                      {String(val)}
                                    </span>
                                    )
                                  : cellToString(val)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {col.label !== 'Uncategorized' && (
                <button
                  type="button"
                  onClick={() =>
                    onAddRecord({
                      [primaryField?.id || '']: `New ${col.label} Item`,
                      [stackField.id]: col.label,
                    })
                  }
                  className="m-2.5 mt-1 px-3 py-1.5 rounded-xl border border-dashed border-white/60 dark:border-white/20 bg-white/20 dark:bg-white/5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-white/12 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add card</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
