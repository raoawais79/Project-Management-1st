import {
  AlertTriangle,
  BarChart3,
  FileBarChart2,
  LineChart,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ExportDataset } from '../types/export';
import type {
  AggregationType,
  AiAnalysisResult,
  CustomReportConfig,
  DynamicFilterField,
  FilterGroup,
  ReportMetricSpec,
  ReportPreviewResult,
  ReportType,
} from '../types/workspace';
import { api } from '../utils/api';
import {
  createFilterGroup,
  summarizeFilterGroup,
} from '../utils/filterEngine';
import { useRegisterExportDatasets } from './ExportProvider';
import { SmartFilterBuilder } from './SmartFilterBuilder';

interface DataSourceMeta {
  key: string;
  label: string;
  group: string;
  rowCount: number;
  fields: DynamicFilterField[];
}

const REPORT_TYPES: Array<{ id: ReportType; label: string }> = [
  { id: 'detailed', label: 'Detailed Report' },
  { id: 'summary', label: 'Summary Report' },
  { id: 'comparison', label: 'Comparison Report' },
  { id: 'trend', label: 'Trend Analysis' },
  { id: 'performance', label: 'Performance Report' },
  { id: 'financial', label: 'Financial Analysis' },
  { id: 'operational', label: 'Operational Analysis' },
  { id: 'custom', label: 'Custom Analytical' },
];

const EXAMPLE_AI_PROMPTS = [
  'Compare this month with last month and summarize key changes',
  'Show categories with the highest total budget and record counts',
  'Find unusual or outlier values across numeric records',
  'Analyze schedule or metric trends over time',
];

function MiniSvgChart({
  kind,
  groups,
  trend,
}: {
  kind: 'bar' | 'line';
  groups: ReportPreviewResult['groups'];
  trend: ReportPreviewResult['trend'];
}) {
  if (kind === 'line' && trend.length > 0) {
    const w = 520;
    const h = 160;
    const padX = 28;
    const padY = 18;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;
    const maxVal = Math.max(...trend.map((t) => Math.abs(t.value)), 1);
    const pts = trend.map((t, idx) => ({
      x: trend.length === 1 ? w / 2 : padX + (idx / (trend.length - 1)) * innerW,
      y: padY + innerH - (Math.max(0, t.value) / maxVal) * innerH,
      label: t.label,
      value: t.value,
    }));
    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padY + innerH} L ${pts[0].x} ${padY + innerH} Z`;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-40 overflow-visible" role="img" aria-label="Trend analysis chart">
        <defs>
          <linearGradient id="rptAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#rptAreaGrad)" />
        <path d={linePath} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
        {pts.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r="4" className="fill-blue-600 dark:fill-blue-400" />
            <text x={p.x} y={h - 2} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-mono">
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  const topGroups = groups.slice(0, 8);
  const firstVal = (g: ReportPreviewResult['groups'][number]) => {
    const keys = Object.keys(g.metrics).filter((k) => k !== 'count');
    return keys.length > 0 ? g.metrics[keys[0]] : g.count;
  };
  const maxVal = Math.max(...topGroups.map((g) => Math.abs(firstVal(g))), 1);

  return (
    <div className="space-y-2.5">
      {topGroups.map((g) => {
        const val = firstVal(g);
        const pct = Math.max(4, Math.min(100, Math.round((Math.abs(val) / maxVal) * 100)));
        return (
          <div key={g.key} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-medium text-slate-900 dark:text-white truncate">{g.key}</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                {val.toLocaleString('en-US', { maximumFractionDigits: 2 })} ({g.count} rows)
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/45 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-blue-600 dark:bg-blue-400" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ReportBuilderView() {
  const [activeTab, setActiveTab] = useState<'builder' | 'ai'>('builder');
  const [sources, setSources] = useState<DataSourceMeta[]>([]);
  const [savedReports, setSavedReports] = useState<CustomReportConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Builder form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('Custom Executive Report');
  const [description, setDescription] = useState('');
  const [reportType, setReportType] = useState<ReportType>('summary');
  const [dataSourceKey, setDataSourceKey] = useState('');
  const [columnIds, setColumnIds] = useState<string[]>([]);
  const [dateFieldId, setDateFieldId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterGroup, setFilterGroup] = useState<FilterGroup>(() => createFilterGroup('and'));
  const [groupByFieldId, setGroupByFieldId] = useState('');
  const [sortFieldId, setSortFieldId] = useState('');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [layout, setLayout] = useState<'table' | 'cards' | 'split'>('split');
  const [metrics, setMetrics] = useState<ReportMetricSpec[]>([]);
  const [preview, setPreview] = useState<ReportPreviewResult | null>(null);
  const [busyPreview, setBusyPreview] = useState(false);
  const [busySave, setBusySave] = useState(false);

  // AI Data Analysis state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiSourceKey, setAiSourceKey] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    setLoading(true);
    try {
      const [srcRes, rptRes] = await Promise.all([
        api.get<DataSourceMeta[]>('/api/analytics/sources'),
        api.get<CustomReportConfig[]>('/api/reports'),
      ]);
      setSources(srcRes);
      setSavedReports(rptRes);
      if (srcRes.length > 0 && !dataSourceKey) {
        const first = srcRes[0];
        setDataSourceKey(first.key);
        setColumnIds(first.fields.map((f) => f.id));
        const numField = first.fields.find((f) => f.kind === 'currency' || f.kind === 'number');
        const dateField = first.fields.find((f) => f.kind === 'date');
        const catField = first.fields.find((f) => f.kind === 'select');
        if (dateField) setDateFieldId(dateField.id);
        if (catField) setGroupByFieldId(catField.id);
        setMetrics([
          { id: 'm_count', fieldId: '__count__', aggregation: 'count', label: 'Record Count' },
          ...(numField
            ? [{ id: 'm_sum', fieldId: numField.id, aggregation: 'sum' as AggregationType, label: `Total ${numField.label}` }]
            : []),
        ]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load analytics catalog.');
    } finally {
      setLoading(false);
    }
  }, [dataSourceKey]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const activeSource = sources.find((s) => s.key === dataSourceKey) || sources[0];
  const numericFields = useMemo(
    () => (activeSource?.fields || []).filter((f) => f.kind === 'number' || f.kind === 'currency'),
    [activeSource]
  );
  const dateFields = useMemo(
    () => (activeSource?.fields || []).filter((f) => f.kind === 'date'),
    [activeSource]
  );

  // Register live report or AI analysis results with the existing Global Export System (Excel/CSV/PDF)
  const exportDatasets = useMemo<ExportDataset[]>(() => {
    const out: ExportDataset[] = [];
    if (preview) {
      out.push({
        id: 'custom_report_preview',
        name: preview.title,
        description: `${preview.reportType} report from ${preview.sourceLabel}`,
        sourcePage: 'Reports & AI Analysis',
        columns: preview.columns.map((c) => ({
          key: c.id,
          label: c.label,
          type: c.kind === 'currency' ? 'currency' : c.kind === 'number' ? 'number' : c.kind === 'date' ? 'date' : c.kind === 'boolean' ? 'boolean' : 'text',
        })),
        allRows: preview.rows.map((r, i) => ({ id: String(r.id || `rpt_${i}`), values: r })),
        filteredRows: preview.rows.map((r, i) => ({ id: String(r.id || `rpt_${i}`), values: r })),
        authorized: true,
      });
    }
    if (aiResult) {
      out.push({
        id: 'ai_analysis_result',
        name: aiResult.plan.title,
        description: `AI-guided deterministic analysis: ${aiResult.question}`,
        sourcePage: 'AI Data Analysis',
        columns: aiResult.report.columns.map((c) => ({
          key: c.id,
          label: c.label,
          type: c.kind === 'currency' ? 'currency' : c.kind === 'number' ? 'number' : c.kind === 'date' ? 'date' : c.kind === 'boolean' ? 'boolean' : 'text',
        })),
        allRows: aiResult.report.rows.map((r, i) => ({ id: String(r.id || `ai_${i}`), values: r })),
        filteredRows: aiResult.report.rows.map((r, i) => ({ id: String(r.id || `ai_${i}`), values: r })),
        authorized: true,
      });
    }
    return out;
  }, [preview, aiResult]);
  useRegisterExportDatasets('reports-analysis', exportDatasets);

  const handleSourceChange = (nextKey: string) => {
    setDataSourceKey(nextKey);
    const nextSrc = sources.find((s) => s.key === nextKey);
    if (!nextSrc) return;
    setColumnIds(nextSrc.fields.map((f) => f.id));
    setDateFieldId(nextSrc.fields.find((f) => f.kind === 'date')?.id || '');
    setGroupByFieldId(nextSrc.fields.find((f) => f.kind === 'select')?.id || '');
    setSortFieldId('');
    setFilterGroup(createFilterGroup('and'));
    const nf = nextSrc.fields.find((f) => f.kind === 'currency' || f.kind === 'number');
    setMetrics([
      { id: 'm_count', fieldId: '__count__', aggregation: 'count', label: 'Record Count' },
      ...(nf
        ? [{ id: 'm_sum', fieldId: nf.id, aggregation: 'sum' as AggregationType, label: `Total ${nf.label}` }]
        : []),
    ]);
    setPreview(null);
  };

  const handlePreview = async () => {
    if (!dataSourceKey) return;
    setBusyPreview(true);
    setErrorMsg(null);
    try {
      const res = await api.post<ReportPreviewResult>('/api/reports/preview', {
        name,
        reportType,
        dataSourceKey,
        columnIds,
        dateFieldId: dateFieldId || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        filterGroup,
        groupByFieldId: groupByFieldId || undefined,
        sortFieldId: sortFieldId || undefined,
        sortDirection,
        metrics,
        layout,
      });
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate preview.');
    } finally {
      setBusyPreview(false);
    }
  };

  const handleSaveReport = async () => {
    if (!name.trim() || !dataSourceKey) return;
    setBusySave(true);
    setErrorMsg(null);
    try {
      const saved = await api.post<CustomReportConfig>('/api/reports', {
        ...(editingId ? { id: editingId } : {}),
        name: name.trim(),
        description,
        reportType,
        dataSourceKey,
        columnIds,
        dateFieldId: dateFieldId || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        filterGroup,
        groupByFieldId: groupByFieldId || undefined,
        sortFieldId: sortFieldId || undefined,
        sortDirection,
        metrics,
        layout,
      });
      setEditingId(saved.id);
      const rptRes = await api.get<CustomReportConfig[]>('/api/reports');
      setSavedReports(rptRes);
      await handlePreview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save report.');
    } finally {
      setBusySave(false);
    }
  };

  const loadSavedReport = (rpt: CustomReportConfig) => {
    setEditingId(rpt.id);
    setName(rpt.name);
    setDescription(rpt.description || '');
    setReportType(rpt.reportType);
    setDataSourceKey(rpt.dataSourceKey);
    setColumnIds(rpt.columnIds);
    setDateFieldId(rpt.dateFieldId || '');
    setDateFrom(rpt.dateFrom || '');
    setDateTo(rpt.dateTo || '');
    setFilterGroup(rpt.filterGroup || createFilterGroup('and'));
    setGroupByFieldId(rpt.groupByFieldId || '');
    setSortFieldId(rpt.sortFieldId || '');
    setSortDirection(rpt.sortDirection || 'desc');
    setMetrics(rpt.metrics || []);
    setLayout(rpt.layout || 'split');
    setActiveTab('builder');
  };

  const handleDeleteReport = async (id: string) => {
    await api.delete(`/api/reports/${id}`);
    setSavedReports((cur) => cur.filter((r) => r.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const toggleColumn = (id: string) => {
    setColumnIds((cur) =>
      cur.includes(id)
        ? cur.length > 1
          ? cur.filter((c) => c !== id)
          : cur
        : [...cur, id]
    );
  };

  const handleRunAiAnalysis = async (promptOverride?: string) => {
    const q = (promptOverride ?? aiQuestion).trim();
    if (!q) return;
    if (promptOverride) setAiQuestion(promptOverride);
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await api.post<AiAnalysisResult>('/api/ai/analyze-data', {
        question: q,
        dataSourceKey: aiSourceKey || undefined,
      });
      setAiResult(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const aiSourceFields = useMemo(() => {
    if (!aiResult) return {};
    const src = sources.find((s) => s.key === aiResult.plan.dataSourceKey);
    const map: Record<string, string> = {};
    for (const f of src?.fields || []) map[f.id] = f.label;
    return map;
  }, [aiResult, sources]);

  return (
    <div className="flex-1 flex overflow-hidden bg-transparent">
      {/* Left Sidebar: Saved Reports */}
      <aside className="w-72 shrink-0 m-3 mr-0 rounded-2xl glass-sidebar flex flex-col overflow-hidden">
        <div className="p-4 border-b border-white/40 dark:border-white/12 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Reports & AI
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Custom BI & natural language
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setName('New Custom Report');
              setDescription('');
              setPreview(null);
              setActiveTab('builder');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="p-3 border-b border-white/35 dark:border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
              activeTab === 'builder'
                ? 'bg-blue-600/18 text-blue-800 dark:text-blue-200 border border-blue-500/40'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10'
            }`}
          >
            <FileBarChart2 className="w-4 h-4" />
            <span>Custom Report Builder</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
              activeTab === 'ai'
                ? 'bg-blue-600/18 text-blue-800 dark:text-blue-200 border border-blue-500/40'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>AI Data Analysis</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            My Saved Reports ({savedReports.length})
          </div>
          {savedReports.length === 0 ? (
            <div className="p-3 text-xs text-slate-500 dark:text-slate-400 text-center">
              Build a report and click Save to reuse it anytime.
            </div>
          ) : (
            savedReports.map((rpt) => (
              <div
                key={rpt.id}
                onClick={() => loadSavedReport(rpt)}
                className={`p-3 rounded-xl cursor-pointer transition-colors space-y-1 ${
                  editingId === rpt.id
                    ? 'border border-blue-500/60 bg-blue-500/15'
                    : 'glass-card hover:bg-white/60 dark:hover:bg-white/12'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                    {rpt.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteReport(rpt.id);
                    }}
                    className="p-0.5 text-slate-400 hover:text-rose-600"
                    title="Delete report"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 capitalize">
                  {rpt.reportType} · {rpt.layout}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-5 space-y-5">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-300">
            Loading available workspace data sources...
          </div>
        ) : activeTab === 'builder' ? (
          <>
            <div className="rounded-2xl glass-card p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/40 dark:border-white/12 pb-4">
                <div className="flex-1 min-w-[220px] space-y-1.5">
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Report title..."
                    className="w-full text-base font-semibold bg-transparent text-slate-950 dark:text-white focus:outline-none border-b border-transparent focus:border-blue-500 pb-0.5"
                  />
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional report notes or objective..."
                    className="w-full text-xs bg-transparent text-slate-600 dark:text-slate-300 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyPreview}
                    onClick={() => void handlePreview()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg glass-input text-xs font-semibold text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-white/15 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{busyPreview ? 'Computing...' : 'Preview Report'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busySave || !name.trim()}
                    onClick={() => void handleSaveReport()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{busySave ? 'Saving...' : 'Save Report'}</span>
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg border border-rose-400/50 bg-rose-500/15 text-xs text-rose-800 dark:text-rose-200">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Data Source
                  </label>
                  <select
                    value={dataSourceKey}
                    onChange={(e) => handleSourceChange(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    {sources.map((s) => (
                      <option key={s.key} value={s.key} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        {s.label} ({s.rowCount} rows)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Report Type
                  </label>
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value as ReportType)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    {REPORT_TYPES.map((rt) => (
                      <option key={rt.id} value={rt.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        {rt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Report Layout
                  </label>
                  <select
                    value={layout}
                    onChange={(e) => setLayout(e.target.value as 'table' | 'cards' | 'split')}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    <option value="split" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">KPIs + Charts + Table</option>
                    <option value="cards" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">KPIs & Grouped Cards</option>
                    <option value="table" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Detailed Data Table</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Group By
                  </label>
                  <select
                    value={groupByFieldId}
                    onChange={(e) => setGroupByFieldId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">None</option>
                    {(activeSource?.fields || []).map((f) => (
                      <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Sort By
                  </label>
                  <select
                    value={sortFieldId}
                    onChange={(e) => setSortFieldId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Default order</option>
                    {(activeSource?.fields || []).map((f) => (
                      <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Sort Direction
                  </label>
                  <select
                    value={sortDirection}
                    onChange={(e) => setSortDirection(e.target.value as 'asc' | 'desc')}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    <option value="desc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Descending (High → Low)</option>
                    <option value="asc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Ascending (Low → High)</option>
                  </select>
                </div>
                {dateFields.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Date Field
                    </label>
                    <select
                      value={dateFieldId}
                      onChange={(e) => setDateFieldId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                    >
                      <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">No date filter</option>
                      {dateFields.map((f) => (
                        <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {dateFieldId && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Date Range:</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white"
                  />
                  <span className="text-slate-500">to</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white"
                  />
                  {(dateFrom || dateTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Clear dates
                    </button>
                  )}
                </div>
              )}

              {/* Column Picker */}
              {activeSource && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Included Columns ({columnIds.length}/{activeSource.fields.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSource.fields.map((f) => {
                      const active = columnIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => toggleColumn(f.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                              : 'bg-white/40 dark:bg-white/8 text-slate-600 dark:text-slate-300 border-white/50 dark:border-white/15'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Calculations / Metrics */}
              {numericFields.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Calculations & KPI Metrics
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMetrics((cur) => [
                          ...cur,
                          {
                            id: `m_${Date.now().toString(36)}`,
                            fieldId: numericFields[0].id,
                            aggregation: 'avg',
                          },
                        ])
                      }
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      + Add calculation
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {metrics.map((m) => (
                      <div
                        key={m.id}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/45 dark:bg-white/8 border border-white/50 dark:border-white/15 text-xs"
                      >
                        <select
                          value={m.aggregation}
                          onChange={(e) =>
                            setMetrics((cur) =>
                              cur.map((x) =>
                                x.id === m.id ? { ...x, aggregation: e.target.value as AggregationType, label: undefined } : x
                              )
                            )
                          }
                          className="bg-transparent font-semibold text-slate-900 dark:text-white focus:outline-none"
                        >
                          <option value="count" className="bg-white dark:bg-slate-900">COUNT</option>
                          <option value="sum" className="bg-white dark:bg-slate-900">SUM</option>
                          <option value="avg" className="bg-white dark:bg-slate-900">AVG</option>
                          <option value="min" className="bg-white dark:bg-slate-900">MIN</option>
                          <option value="max" className="bg-white dark:bg-slate-900">MAX</option>
                        </select>
                        <select
                          value={m.fieldId}
                          onChange={(e) =>
                            setMetrics((cur) =>
                              cur.map((x) =>
                                x.id === m.id ? { ...x, fieldId: e.target.value, label: undefined } : x
                              )
                            )
                          }
                          className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none"
                        >
                          <option value="__count__" className="bg-white dark:bg-slate-900">Records</option>
                          {numericFields.map((nf) => (
                            <option key={nf.id} value={nf.id} className="bg-white dark:bg-slate-900">
                              {nf.label}
                            </option>
                          ))}
                        </select>
                        {metrics.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setMetrics((cur) => cur.filter((x) => x.id !== m.id))}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Nested Smart Filters */}
              {activeSource && (
                <div className="pt-3 border-t border-white/40 dark:border-white/12">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 mb-2">
                    Report Filters (Nested AND/OR)
                  </div>
                  <SmartFilterBuilder
                    fields={activeSource.fields}
                    value={filterGroup}
                    onChange={setFilterGroup}
                    scopeKey={`report:${dataSourceKey}`}
                    compact
                  />
                </div>
              )}
            </div>

            {/* Report Preview Canvas */}
            {preview && (
              <div className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                      {preview.title}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Showing {preview.matchedRows} of {preview.totalSourceRows} records from {preview.sourceLabel} · Use the top-bar Export button to download Excel, CSV, or PDF.
                    </p>
                  </div>
                </div>

                {layout !== 'table' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {preview.kpis.map((kpi) => (
                      <div key={kpi.label} className="rounded-2xl glass-card p-4 space-y-1">
                        <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {kpi.label}
                        </div>
                        <div className="text-xl font-bold text-slate-950 dark:text-white tabular-nums">
                          {kpi.formatted}
                        </div>
                      </div>
                    ))}
                    {preview.comparison && (
                      <div className="rounded-2xl glass-card p-4 space-y-1">
                        <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {preview.comparison.currentLabel} vs {preview.comparison.previousLabel}
                        </div>
                        <div
                          className={`text-xl font-bold tabular-nums ${
                            preview.comparison.delta >= 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {preview.comparison.deltaPercent !== null
                            ? `${preview.comparison.delta >= 0 ? '+' : ''}${preview.comparison.deltaPercent.toFixed(1)}%`
                            : preview.comparison.delta.toLocaleString()}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {layout !== 'table' && (preview.groups.length > 0 || preview.trend.length >= 2) && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {preview.groups.length > 0 && (
                      <div className="rounded-2xl glass-card p-5 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Grouped Breakdown</span>
                        </div>
                        <MiniSvgChart kind="bar" groups={preview.groups} trend={preview.trend} />
                      </div>
                    )}
                    {preview.trend.length >= 2 && (
                      <div className="rounded-2xl glass-card p-5 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <LineChart className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Trend Over Time</span>
                        </div>
                        <MiniSvgChart kind="line" groups={preview.groups} trend={preview.trend} />
                      </div>
                    )}
                  </div>
                )}

                {layout !== 'cards' && (
                  <div className="rounded-2xl glass-card overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-white/30 dark:bg-white/6 border-b border-white/40 dark:border-white/12 text-slate-700 dark:text-slate-200">
                          <tr>
                            {preview.columns.map((c) => (
                              <th
                                key={c.id}
                                className={`px-4 py-2.5 font-semibold whitespace-nowrap ${
                                  c.kind === 'number' || c.kind === 'currency' ? 'text-right' : ''
                                }`}
                              >
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={preview.columns.length}
                                className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                              >
                                No records match the current report filters.
                              </td>
                            </tr>
                          ) : (
                            preview.rows.map((row, idx) => (
                              <tr
                                key={String(row.id || idx)}
                                className="border-b last:border-b-0 border-white/25 dark:border-white/8 hover:bg-white/40 dark:hover:bg-white/8"
                              >
                                {preview.columns.map((c) => (
                                  <td
                                    key={c.id}
                                    className={`px-4 py-2 text-slate-900 dark:text-slate-100 whitespace-nowrap ${
                                      c.kind === 'number' || c.kind === 'currency'
                                        ? 'text-right font-mono tabular-nums'
                                        : ''
                                    }`}
                                  >
                                    {row[c.id] === null || row[c.id] === undefined || row[c.id] === ''
                                      ? '—'
                                      : typeof row[c.id] === 'boolean'
                                        ? row[c.id]
                                          ? 'Yes'
                                          : 'No'
                                        : String(row[c.id])}
                                  </td>
                                ))}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* AI-Powered Data Analysis Tab */
          <div className="space-y-5">
            <div className="rounded-2xl glass-card p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                    AI-Powered Data Analysis
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Describe what you want to analyze in plain English. Gemini selects the relevant dataset, filters, and calculations—and every number is computed deterministically from your real workspace data.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-3">
                  <input
                    type="text"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && aiQuestion.trim()) {
                        void handleRunAiAnalysis();
                      }
                    }}
                    placeholder='e.g. "Compare this month budget with last month and highlight outliers"'
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl glass-input text-slate-900 dark:text-white placeholder:text-slate-500"
                  />
                </div>
                <select
                  value={aiSourceKey}
                  onChange={(e) => setAiSourceKey(e.target.value)}
                  className="px-2.5 py-2.5 text-xs rounded-xl glass-input text-slate-900 dark:text-white"
                >
                  <option value="" className="bg-white dark:bg-slate-900">Auto-select dataset</option>
                  {sources.map((s) => (
                    <option key={s.key} value={s.key} className="bg-white dark:bg-slate-900">
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLE_AI_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void handleRunAiAnalysis(sample)}
                      className="px-2.5 py-1 rounded-lg bg-white/45 dark:bg-white/8 hover:bg-white/75 dark:hover:bg-white/15 border border-white/50 dark:border-white/15 text-[11px] text-slate-800 dark:text-slate-200 transition-colors"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={aiBusy || !aiQuestion.trim()}
                  onClick={() => void handleRunAiAnalysis()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiBusy ? 'Analyzing...' : 'Analyze Data'}</span>
                </button>
              </div>

              {aiError && (
                <div className="p-3 rounded-lg border border-rose-400/50 bg-rose-500/15 text-xs text-rose-800 dark:text-rose-200">
                  {aiError}
                </div>
              )}
            </div>

            {aiResult && (
              <div className="space-y-4">
                {/* Transparency Panel: Shows exact filters, source, calculations & chart chosen */}
                <div className="rounded-2xl glass-card p-5 space-y-3 border border-blue-500/35">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                        {aiResult.plan.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {aiResult.plan.summary}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-600/15 text-blue-800 dark:text-blue-200 text-[11px] font-medium">
                      Suggested view: {aiResult.plan.suggestedChart.toUpperCase()}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] bg-white/35 dark:bg-white/6 rounded-xl p-3">
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">Source Selected:</span>{' '}
                      <span className="text-slate-800 dark:text-slate-100">{aiResult.report.sourceLabel}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">Filters Applied:</span>{' '}
                      <span className="text-slate-800 dark:text-slate-100">
                        {summarizeFilterGroup(aiResult.plan.filterGroup, aiSourceFields)}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">Calculation:</span>{' '}
                      <span className="text-slate-800 dark:text-slate-100">
                        {aiResult.plan.aggregation.toUpperCase()}
                        {aiResult.plan.metricFieldId
                          ? `(${aiSourceFields[aiResult.plan.metricFieldId] || aiResult.plan.metricFieldId})`
                          : ' records'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Key Deterministic Findings</span>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200 list-disc pl-5">
                      {aiResult.findings.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {aiResult.report.kpis.map((k) => (
                    <div key={k.label} className="rounded-2xl glass-card p-4">
                      <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {k.label}
                      </div>
                      <div className="text-2xl font-bold text-slate-950 dark:text-white tabular-nums mt-1">
                        {k.formatted}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Visualization */}
                {(aiResult.report.groups.length > 0 || aiResult.report.trend.length >= 2) && (
                  <div className="rounded-2xl glass-card p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Recommended Visualization ({aiResult.plan.suggestedChart})
                      </div>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        {aiResult.plan.suggestedChartReason}
                      </span>
                    </div>
                    <MiniSvgChart
                      kind={aiResult.plan.suggestedChart === 'line' && aiResult.report.trend.length >= 2 ? 'line' : 'bar'}
                      groups={aiResult.report.groups}
                      trend={aiResult.report.trend}
                    />
                  </div>
                )}

                {/* Outliers */}
                {aiResult.anomalies.length > 0 && (
                  <div className="rounded-2xl glass-card p-5 space-y-2 border border-amber-500/40">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Statistical Outliers Detected</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {aiResult.anomalies.map((a, idx) => (
                        <div key={idx} className="p-2.5 rounded-xl bg-amber-500/10 text-xs flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-white truncate">{a.label}</span>
                          <span className="font-mono text-[11px] text-amber-900 dark:text-amber-200 shrink-0">
                            {a.value.toLocaleString()} · {a.reason}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
