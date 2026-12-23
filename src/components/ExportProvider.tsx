import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  AiExtractionResult,
  ExportDataset,
  ExportFormat,
  ExportRow,
  ExportScope,
} from '../types/export';
import { downloadExportFile, runAiExtraction } from '../utils/exportClient';

interface ExportContextValue {
  datasets: ExportDataset[];
  registerSource: (sourceId: string, datasets: ExportDataset[]) => void;
  unregisterSource: (sourceId: string) => void;
  openExportModal: (preferredDatasetId?: string) => void;
  closeExportModal: () => void;
  isOpen: boolean;
}

const ExportContext = createContext<ExportContextValue | null>(null);

export function ExportProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<Record<string, ExportDataset[]>>({});
  const [isOpen, setIsOpen] = useState(false);
  const [preferredId, setPreferredId] = useState<string | undefined>(undefined);

  const registerSource = useCallback((sourceId: string, nextDatasets: ExportDataset[]) => {
    setSources((prev) => ({
      ...prev,
      [sourceId]: nextDatasets.filter((d) => d.authorized !== false),
    }));
  }, []);

  const unregisterSource = useCallback((sourceId: string) => {
    setSources((prev) => {
      if (!(sourceId in prev)) return prev;
      const copy = { ...prev };
      delete copy[sourceId];
      return copy;
    });
  }, []);

  const datasets = useMemo(() => {
    const seen = new Set<string>();
    const list: ExportDataset[] = [];
    for (const arr of Object.values(sources)) {
      for (const ds of arr) {
        if (ds.authorized === false || seen.has(ds.id)) continue;
        seen.add(ds.id);
        list.push(ds);
      }
    }
    return list;
  }, [sources]);

  const openExportModal = useCallback((datasetId?: string) => {
    setPreferredId(datasetId);
    setIsOpen(true);
  }, []);

  const closeExportModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  return (
    <ExportContext.Provider
      value={{
        datasets,
        registerSource,
        unregisterSource,
        openExportModal,
        closeExportModal,
        isOpen,
      }}
    >
      {children}
      {isOpen && datasets.length > 0 && (
        <GlobalExportModal
          datasets={datasets}
          preferredDatasetId={preferredId}
          onClose={closeExportModal}
        />
      )}
    </ExportContext.Provider>
  );
}

export function useExport(): ExportContextValue {
  const ctx = useContext(ExportContext);
  if (!ctx) {
    throw new Error('useExport must be used inside ExportProvider');
  }
  return ctx;
}

/**
 * Reusable hook that any existing or future page/component can call to
 * automatically expose its authorized datasets in the Global Export button.
 */
export function useRegisterExportDatasets(sourceId: string, datasets: ExportDataset[]): void {
  const { registerSource, unregisterSource } = useExport();
  useEffect(() => {
    registerSource(sourceId, datasets);
  }, [sourceId, datasets, registerSource]);

  useEffect(() => {
    return () => unregisterSource(sourceId);
  }, [sourceId, unregisterSource]);
}

const AI_PRESETS = [
  'Summarize key items, owners, and deadlines',
  'Extract high-priority risks, blockers, and recommended actions',
  'Create a concise executive KPI snapshot',
  'Normalize and clean columns for reporting',
];

function getRowsForScope(dataset: ExportDataset, scope: ExportScope): ExportRow[] {
  if (scope === 'selected') return dataset.selectedRows || [];
  if (scope === 'filtered') return dataset.filteredRows || dataset.allRows;
  if (scope === 'current_page') return dataset.currentPageRows || dataset.filteredRows || dataset.allRows;
  return dataset.allRows;
}

function GlobalExportModal({
  datasets,
  preferredDatasetId,
  onClose,
}: {
  datasets: ExportDataset[];
  preferredDatasetId?: string;
  onClose: () => void;
}) {
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(() => {
    if (preferredDatasetId && datasets.some((d) => d.id === preferredDatasetId)) {
      return preferredDatasetId;
    }
    return datasets[0]?.id || '';
  });

  const activeDataset =
    datasets.find((d) => d.id === selectedDatasetId) || datasets[0];

  const [scope, setScope] = useState<ExportScope>(() => {
    if (activeDataset?.selectedRows && activeDataset.selectedRows.length > 0) return 'selected';
    if (activeDataset?.filteredRows && activeDataset.filteredRows.length !== activeDataset.allRows.length) {
      return 'filtered';
    }
    return 'all';
  });

  const [selectedColKeys, setSelectedColKeys] = useState<Set<string>>(
    () =>
      new Set(
        activeDataset?.defaultSelectedColumns ||
          activeDataset?.columns.map((c) => c.key) ||
          []
      )
  );

  const [tab, setTab] = useState<'original' | 'ai'>('original');
  const [aiPrompt, setAiPrompt] = useState(AI_PRESETS[0]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AiExtractionResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!activeDataset) return;
    setSelectedColKeys(
      new Set(
        activeDataset.defaultSelectedColumns || activeDataset.columns.map((c) => c.key)
      )
    );
    if (scope === 'selected' && (!activeDataset.selectedRows || activeDataset.selectedRows.length === 0)) {
      setScope('all');
    }
    setAiResult(null);
    setAiError(null);
  }, [activeDataset?.id]);

  const counts = useMemo(() => {
    if (!activeDataset) {
      return { current_page: 0, filtered: 0, selected: 0, all: 0 };
    }
    return {
      current_page: getRowsForScope(activeDataset, 'current_page').length,
      filtered: getRowsForScope(activeDataset, 'filtered').length,
      selected: getRowsForScope(activeDataset, 'selected').length,
      all: activeDataset.allRows.length,
    };
  }, [activeDataset]);

  const scopedRows = useMemo(
    () => (activeDataset ? getRowsForScope(activeDataset, scope) : []),
    [activeDataset, scope]
  );

  const chosenColumns = useMemo(
    () =>
      activeDataset
        ? activeDataset.columns.filter((c) => selectedColKeys.has(c.key))
        : [],
    [activeDataset, selectedColKeys]
  );

  const toggleCol = (key: string) => {
    setSelectedColKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleRunAiExtract = async () => {
    if (!activeDataset) return;
    if (chosenColumns.length === 0) {
      setAiError('Select at least one source column before running AI extraction.');
      return;
    }
    setAiBusy(true);
    setAiError(null);
    try {
      const result = await runAiExtraction({
        datasetName: activeDataset.name,
        instruction: aiPrompt.trim() || AI_PRESETS[0],
        columns: chosenColumns,
        rows: scopedRows,
      });
      setAiResult(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (!activeDataset) return;
    setErrorMsg(null);
    setStatusNotice(null);

    const usingAi = tab === 'ai' && aiResult;
    const cols = usingAi ? aiResult.columns : chosenColumns;
    const rows = usingAi ? aiResult.rows : scopedRows;
    const title = usingAi ? aiResult.title : activeDataset.name;

    if (cols.length === 0) {
      setErrorMsg('Please select at least one column to export.');
      return;
    }
    if (!usingAi && scope === 'selected' && rows.length === 0) {
      setErrorMsg('No rows are currently selected. Select rows or choose another scope.');
      return;
    }

    setExportingFormat(format);
    try {
      const filename = await downloadExportFile({
        format,
        title,
        subtitle: usingAi ? aiResult.summary : activeDataset.description,
        sourcePage: activeDataset.sourcePage,
        scope,
        columns: cols,
        rows,
        metadata: activeDataset.metadata,
      });
      setStatusNotice(`Downloaded ${filename} (${rows.length} rows)`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportingFormat(null);
    }
  };

  if (!activeDataset) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Export Data"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl glass-card flex flex-col shadow-2xl border border-white/60 dark:border-white/20">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/45 dark:border-white/15 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                Data Extraction & Export
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Export authorized workspace data to Excel (.xlsx), CSV (.csv), or PDF (.pdf)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Dataset Selector */}
          {datasets.length > 1 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Select Dataset ({datasets.length} available)
              </label>
              <select
                value={activeDataset.id}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id} className="bg-white dark:bg-slate-900">
                    {d.sourcePage} — {d.name} ({d.allRows.length} rows)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-xl glass-input w-fit">
            <button
              type="button"
              onClick={() => setTab('original')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'original'
                  ? 'bg-white/90 dark:bg-white/20 text-slate-950 dark:text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Original Data ({scopedRows.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ai')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'ai'
                  ? 'bg-white/90 dark:bg-white/20 text-slate-950 dark:text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              AI Extract & Summarize
            </button>
          </div>

          {/* Scope Picker */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Record Scope
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'current_page', label: 'Current page' },
                  { id: 'filtered', label: 'Filtered results' },
                  { id: 'selected', label: 'Selected rows' },
                  { id: 'all', label: 'All authorized' },
                ] as Array<{ id: ExportScope; label: string }>
              ).map((opt) => {
                const cnt = counts[opt.id];
                const disabled = opt.id === 'selected' && cnt === 0;
                const active = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setScope(opt.id)}
                    className={`px-3 py-2 rounded-xl text-left border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'border-blue-500 bg-blue-500/15 dark:bg-blue-500/25 text-blue-950 dark:text-blue-100'
                        : 'border-white/50 dark:border-white/15 glass-input text-slate-800 dark:text-slate-200 hover:bg-white/65 dark:hover:bg-white/15'
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                    <div className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                      {cnt} {cnt === 1 ? 'row' : 'rows'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {tab === 'original' ? (
            /* Column Picker */
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Columns to Export ({chosenColumns.length} of {activeDataset.columns.length})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedColKeys(new Set(activeDataset.columns.map((c) => c.key)))}
                    className="text-blue-700 dark:text-blue-300 hover:underline font-medium"
                  >
                    Select all
                  </button>
                  <span className="text-slate-400">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedColKeys(new Set())}
                    className="text-slate-600 dark:text-slate-300 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2.5 rounded-xl glass-input">
                {activeDataset.columns.map((col) => {
                  const checked = selectedColKeys.has(col.key);
                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => toggleCol(col.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                        checked
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                          : 'bg-white/40 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-300/70 dark:border-white/15'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* AI Extraction Panel */
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Extraction Instruction
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {AI_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAiPrompt(preset)}
                      className="px-2 py-1 rounded-md glass-input text-[11px] text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Describe the structured data, summary, or columns to extract..."
                  className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
                <button
                  type="button"
                  onClick={handleRunAiExtract}
                  disabled={aiBusy || scopedRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {aiBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{aiBusy ? 'Extracting...' : `Extract from ${scopedRows.length} rows`}</span>
                </button>
              </div>

              {aiError && (
                <div className="text-xs text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg bg-rose-50/80 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800">
                  {aiError}
                </div>
              )}

              {aiResult && (
                <div className="rounded-xl glass-input p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {aiResult.title}
                    </span>
                    <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      {aiResult.rows.length} rows × {aiResult.columns.length} cols
                    </span>
                  </div>
                  {aiResult.summary && (
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {aiResult.summary}
                    </p>
                  )}
                  <div className="overflow-x-auto max-h-40 rounded-lg border border-white/40 dark:border-white/10">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="bg-slate-800 text-white">
                        <tr>
                          {aiResult.columns.map((c) => (
                            <th key={c.key} className="px-2 py-1 text-left font-medium whitespace-nowrap">
                              {c.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {aiResult.rows.slice(0, 6).map((r) => (
                          <tr key={r.id} className="border-t border-white/30 dark:border-white/10">
                            {aiResult.columns.map((c) => (
                              <td key={c.key} className="px-2 py-1 text-slate-800 dark:text-slate-200">
                                {String(r.values[c.key] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Feedback Notices */}
          {errorMsg && (
            <div className="text-xs text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg bg-rose-50/85 dark:bg-rose-950/65 border border-rose-200 dark:border-rose-800">
              {errorMsg}
            </div>
          )}
          {statusNotice && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Check className="w-3.5 h-3.5" />
              <span>{statusNotice}</span>
            </div>
          )}
        </div>

        {/* Footer Format Buttons */}
        <div className="px-6 py-4 border-t border-white/45 dark:border-white/15 bg-white/25 dark:bg-white/5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-slate-600 dark:text-slate-300">
            Formula injection protected · UTF-8 Unicode preserved
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(exportingFormat) || (tab === 'ai' && !aiResult)}
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {exportingFormat === 'xlsx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              Export to Excel
            </button>
            <button
              type="button"
              disabled={Boolean(exportingFormat) || (tab === 'ai' && !aiResult)}
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50"
            >
              {exportingFormat === 'csv' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Export to CSV
            </button>
            <button
              type="button"
              disabled={Boolean(exportingFormat) || (tab === 'ai' && !aiResult)}
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {exportingFormat === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              Export to PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
