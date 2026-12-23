import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import type { CellValue, FieldDef, RecordRow, WorkspaceView } from '../types/workspace';
import { cellToString } from '../utils/viewEngine';

interface CalendarViewProps {
  fields: FieldDef[];
  records: RecordRow[];
  view: WorkspaceView;
  onUpdateView: (patch: Partial<WorkspaceView>) => Promise<void>;
  onAddRecord: (initialCells?: Record<string, CellValue>) => Promise<void>;
  onExpandRecord: (record: RecordRow) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarView({
  fields,
  records,
  view,
  onUpdateView,
  onAddRecord,
  onExpandRecord,
}: CalendarViewProps) {
  const [cursor, setCursor] = useState(() => {
    const firstDated = records.find((r) => {
      const df = fields.find((f) => f.type === 'date');
      return df && r.cells[df.id];
    });
    if (firstDated) {
      const df = fields.find((f) => f.type === 'date')!;
      const parsed = new Date(String(firstDated.cells[df.id]));
      if (!Number.isNaN(parsed.getTime())) {
        return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
      }
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const dateFields = fields.filter((f) => f.type === 'date');
  const activeDateField =
    dateFields.find((f) => f.id === view.calendarFieldId) || dateFields[0];

  if (!activeDateField) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-sm space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No Date field available
          </h3>
          <p className="text-xs text-slate-500">
            Add a Date column to plot records on the interactive schedule calendar.
          </p>
        </div>
      </div>
    );
  }

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((firstDayOfMonth + daysInMonth) / 7) * 7;

  const primaryField = fields[0];

  const cells = Array.from({ length: totalCells }, (_, i) => {
    const dayNum = i - firstDayOfMonth + 1;
    if (dayNum < 1 || dayNum > daysInMonth) return null;
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const dayRecords = records.filter(
      (r) => cellToString(r.cells[activeDateField.id]).slice(0, 10) === iso
    );
    return { dayNum, iso, dayRecords };
  });

  const monthTitle = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-white/12 dark:bg-black/15">
      <div className="px-5 py-2.5 border-b border-white/45 dark:border-white/15 bg-white/20 dark:bg-white/4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center glass-input rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setCursor(new Date(year, month - 1, 1))}
              className="p-1.5 hover:bg-white/50 dark:hover:bg-white/12 text-slate-700 dark:text-slate-200 transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
              }}
              className="px-3 py-1 text-xs font-medium text-slate-800 dark:text-white border-x border-white/40 dark:border-white/15 hover:bg-white/50 dark:hover:bg-white/12 transition-colors"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date(year, month + 1, 1))}
              className="p-1.5 hover:bg-white/50 dark:hover:bg-white/12 text-slate-700 dark:text-slate-200 transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {monthTitle}
          </h3>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-medium">Date field:</span>
          <select
            value={activeDateField.id}
            onChange={(e) => onUpdateView({ calendarFieldId: e.target.value })}
            className="px-2.5 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          >
            {dateFields.map((df) => (
              <option key={df.id} value={df.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                {df.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-white/45 dark:border-white/15 bg-white/35 dark:bg-white/6 backdrop-blur-md">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="px-3 py-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 border-r last:border-r-0 border-white/40 dark:border-white/12"
          >
            {wd}
          </div>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto grid grid-cols-7 auto-rows-fr">
        {cells.map((cell, idx) => (
          <div
            key={idx}
            className={`group min-h-[110px] p-2 border-r border-b border-white/35 dark:border-white/10 flex flex-col gap-1 transition-colors ${
              cell ? 'bg-white/25 dark:bg-white/4 hover:bg-white/40 dark:hover:bg-white/8' : 'bg-white/8 dark:bg-black/10'
            }`}
          >
            {cell && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 font-medium">
                    {cell.dayNum}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onAddRecord({
                        [primaryField?.id || '']: `Scheduled ${cell.iso}`,
                        [activeDateField.id]: cell.iso,
                      })
                    }
                    title={`Add record on ${cell.iso}`}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/60 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-300 transition-opacity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1 overflow-y-auto">
                  {cell.dayRecords.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => onExpandRecord(rec)}
                      className="w-full text-left px-2 py-1 rounded-md bg-blue-500/18 dark:bg-blue-500/25 border border-blue-400/45 dark:border-blue-400/35 text-[11px] font-medium text-blue-900 dark:text-blue-100 truncate hover:bg-blue-500/28 transition-colors backdrop-blur-sm"
                    >
                      {cellToString(rec.cells[primaryField?.id || '']) || 'Untitled'}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
