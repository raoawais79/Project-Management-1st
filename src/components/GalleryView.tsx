import { Image as ImageIcon, Plus } from 'lucide-react';
import type { CellValue, FieldDef, RecordRow, WorkspaceView } from '../types/workspace';
import { cellToString, formatCurrency, getDisplayCellValue } from '../utils/viewEngine';

interface GalleryViewProps {
  fields: FieldDef[];
  records: RecordRow[];
  view: WorkspaceView;
  currencySymbol: string;
  onAddRecord: (initialCells?: Record<string, CellValue>) => Promise<void>;
  onExpandRecord: (record: RecordRow) => void;
}

export function GalleryView({
  fields,
  records,
  view,
  currencySymbol,
  onAddRecord,
  onExpandRecord,
}: GalleryViewProps) {
  const primaryField = fields[0];
  const coverField =
    fields.find((f) => f.id === view.coverFieldId) ||
    fields.find((f) => f.type === 'attachment');

  const displayFields = fields
    .filter(
      (f) =>
        f.id !== primaryField?.id &&
        f.id !== coverField?.id &&
        !view.hiddenFieldIds.includes(f.id)
    )
    .slice(0, 4);

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-transparent">
      {records.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center py-16">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No cards match this gallery view
          </p>
          <button
            type="button"
            onClick={() => onAddRecord()}
            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Card</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 max-w-6xl">
          {records.map((rec) => {
            const coverSrc = coverField ? cellToString(rec.cells[coverField.id]) : '';
            const title = cellToString(rec.cells[primaryField?.id || '']) || 'Untitled Record';

            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onExpandRecord(rec)}
                className="text-left rounded-2xl glass-card overflow-hidden hover:bg-white/60 dark:hover:bg-white/14 transition-colors flex flex-col"
              >
                <div className="h-40 w-full bg-white/30 dark:bg-white/5 border-b border-white/40 dark:border-white/12 overflow-hidden flex items-center justify-center">
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-white/50 via-white/25 to-white/10 dark:from-white/10 dark:via-white/5 dark:to-transparent flex flex-col items-center justify-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <ImageIcon className="w-5 h-5" />
                      <span className="text-[11px] font-medium px-4 text-center truncate max-w-full">
                        {title}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                    {title}
                  </h3>

                  <dl className="space-y-1.5 pt-2 border-t border-white/40 dark:border-white/12">
                    {displayFields.map((df) => {
                      const val = getDisplayCellValue(rec, df, fields);
                      const text =
                        df.type === 'currency' && val !== null && val !== ''
                          ? formatCurrency(val, df.currencySymbol || currencySymbol)
                          : cellToString(val) || '—';
                      return (
                        <div key={df.id} className="flex items-center justify-between gap-3 text-xs">
                          <dt className="text-slate-600 dark:text-slate-300 shrink-0">{df.name}</dt>
                          <dd className="text-slate-900 dark:text-slate-100 font-medium truncate tabular-nums">
                            {text}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
