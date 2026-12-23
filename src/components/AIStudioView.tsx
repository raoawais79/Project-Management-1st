import { Calculator, Cpu, Search, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  AIInteractionLog,
  BaseDef,
  UserPreferences,
} from '../types/workspace';
import { api } from '../utils/api';
import { aiStudioToDatasets } from '../utils/exportAdapters';
import { useRegisterExportDatasets } from './ExportProvider';

interface AIStudioViewProps {
  bases: BaseDef[];
  activeBase: BaseDef;
  preferences: UserPreferences;
  logs: AIInteractionLog[];
  onClearLogs: () => Promise<void>;
  onOpenSchemaArchitect: () => void;
  onOpenChat: () => void;
  onCreateFormulaField: (
    baseId: string,
    tableId: string,
    name: string,
    formula: string
  ) => Promise<void>;
}

export function AIStudioView({
  bases,
  activeBase,
  preferences,
  logs,
  onClearLogs,
  onOpenSchemaArchitect,
  onOpenChat,
  onCreateFormulaField,
}: AIStudioViewProps) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | AIInteractionLog['kind']>('all');

  const [formulaBaseId, setFormulaBaseId] = useState(activeBase.id);
  const selectedBase = bases.find((b) => b.id === formulaBaseId) || activeBase;
  const [formulaTableId, setFormulaTableId] = useState(selectedBase.tables[0]?.id || '');
  const [formulaIntent, setFormulaIntent] = useState('');
  const [formulaName, setFormulaName] = useState('AI Computed Metric');
  const [formulaResult, setFormulaResult] = useState<{
    formula: string;
    explanation: string;
  } | null>(null);
  const [formulaBusy, setFormulaBusy] = useState(false);
  const [formulaError, setFormulaError] = useState<string | null>(null);

  const filteredLogs = useMemo(
    () =>
      logs.filter((l) => {
        if (kindFilter !== 'all' && l.kind !== kindFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            l.promptPreview.toLowerCase().includes(q) ||
            l.responsePreview.toLowerCase().includes(q) ||
            l.model.toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [logs, kindFilter, search]
  );

  const exportDatasets = useMemo(() => {
    const ds = aiStudioToDatasets(logs, filteredLogs);
    if (formulaResult) {
      ds.push({
        id: 'ai_formula_result',
        name: `Generated Formula (${formulaName.trim() || 'AI Formula'})`,
        sourcePage: 'AI Studio',
        columns: [
          { key: 'field', label: 'Property', type: 'text' },
          { key: 'value', label: 'Value', type: 'text' },
        ],
        allRows: [
          { id: 'f_name', values: { field: 'Formula Name', value: formulaName.trim() || 'AI Formula' } },
          { id: 'f_expr', values: { field: 'Formula Expression', value: formulaResult.formula } },
          { id: 'f_exp', values: { field: 'Explanation', value: formulaResult.explanation } },
          { id: 'f_intent', values: { field: 'Original Request', value: formulaIntent } },
        ],
        authorized: true,
      });
    }
    return ds;
  }, [logs, filteredLogs, formulaResult, formulaName, formulaIntent]);
  useRegisterExportDatasets('ai-studio', exportDatasets);

  const handleGenerateFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formulaIntent.trim()) return;
    setFormulaBusy(true);
    setFormulaError(null);
    try {
      const res = await api.post<{ formula: string; explanation: string }>(
        '/api/ai/formula-helper',
        {
          baseId: formulaBaseId,
          tableId: formulaTableId,
          intent: formulaIntent,
        }
      );
      setFormulaResult(res);
    } catch (err) {
      setFormulaError(err instanceof Error ? err.message : 'Formula generation failed.');
    } finally {
      setFormulaBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-transparent p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              AI Interactions & Formula Studio
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Active model: <span className="font-mono text-slate-900 dark:text-white">{preferences.defaultModel}</span> · Thinking mode: <span className="font-mono text-slate-900 dark:text-white">{preferences.thinkingMode.toUpperCase()}</span>
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSchemaArchitect}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg glass-input text-xs font-semibold text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>AI Table Architect</span>
            </button>
            <button
              type="button"
              onClick={onOpenChat}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Open Assistant</span>
            </button>
          </div>
        </div>

        {/* Formula Co-Pilot */}
        <div className="rounded-2xl glass-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Natural-Language Formula Builder
            </h2>
          </div>

          <form onSubmit={handleGenerateFormula} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <select
                value={formulaBaseId}
                onChange={(e) => {
                  const next = bases.find((b) => b.id === e.target.value);
                  setFormulaBaseId(e.target.value);
                  setFormulaTableId(next?.tables[0]?.id || '');
                }}
                className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {bases.map((b) => (
                  <option key={b.id} value={b.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={formulaTableId}
                onChange={(e) => setFormulaTableId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {selectedBase.tables.map((t) => (
                  <option key={t.id} value={t.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-4">
              <input
                type="text"
                value={formulaIntent}
                onChange={(e) => setFormulaIntent(e.target.value)}
                placeholder="e.g. Multiply Budget by 0.2 if Impact >= 4 else 0"
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={formulaBusy}
                className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-100 disabled:opacity-50 shadow-sm"
              >
                {formulaBusy ? 'Building...' : 'Build Formula'}
              </button>
            </div>
          </form>

          {formulaError && (
            <div className="text-xs text-rose-700 dark:text-rose-300">{formulaError}</div>
          )}

          {formulaResult && (
            <div className="p-4 rounded-xl glass-input flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <code className="text-xs font-mono text-blue-700 dark:text-blue-300 font-semibold">
                  {formulaResult.formula}
                </code>
                <p className="text-xs text-slate-600 dark:text-slate-300">{formulaResult.explanation}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={formulaName}
                  onChange={(e) => setFormulaName(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white w-40 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await onCreateFormulaField(
                      formulaBaseId,
                      formulaTableId,
                      formulaName.trim() || 'AI Formula',
                      formulaResult.formula
                    );
                    setFormulaResult(null);
                    setFormulaIntent('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
                >
                  Add Column to Table
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Interaction Audit Log */}
        <div className="rounded-2xl glass-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/40 dark:border-white/12 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                AI Interaction History
              </h2>
              <div className="flex items-center gap-1 p-0.5 rounded-lg glass-input">
                {(['all', 'chat', 'schema', 'enrich', 'formula', 'automation'] as const).map(
                  (k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKindFilter(k)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                        kindFilter === k
                          ? 'bg-white/85 dark:bg-white/18 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {k}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter AI logs..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-full glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-input text-xs text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No AI interactions logged yet
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Ask the AI Assistant a question, enrich an AI Field cell, or generate a table schema to inspect live model telemetry here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-white/30 dark:bg-white/6 border-b border-white/40 dark:border-white/12 text-slate-700 dark:text-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Model & Thinking</th>
                    <th className="px-4 py-2.5 font-medium">Prompt Preview</th>
                    <th className="px-4 py-2.5 font-medium">Output Preview</th>
                    <th className="px-4 py-2.5 font-medium text-right">Latency</th>
                    <th className="px-4 py-2.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((log) => (
                    <tr
                      key={log.id}
                      className="border-b last:border-b-0 border-white/30 dark:border-white/10"
                    >
                      <td className="px-4 py-3 font-medium capitalize text-slate-900 dark:text-white">
                        {log.kind}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                        {log.model} · {log.thinkingLevel}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                        {log.promptPreview}
                      </td>
                      <td
                        className={`px-4 py-3 max-w-sm truncate ${
                          log.status === 'error'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {log.responsePreview}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {log.latencyMs}ms
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
