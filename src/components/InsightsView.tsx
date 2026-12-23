import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DashboardConfig,
  DashboardWidgetId,
  FieldDef,
  RecordRow,
  SelectTone,
  WorkspaceView,
} from '../types/workspace';
import { api } from '../utils/api';
import {
  cellToString,
  formatCurrency,
  getDisplayCellValue,
  getToneClasses,
} from '../utils/viewEngine';

const DEFAULT_WIDGET_ORDER: DashboardWidgetId[] = [
  'kpi_total',
  'kpi_primary',
  'kpi_secondary',
  'kpi_leading',
  'chart_breakdown',
  'chart_trend',
  'table_records',
];

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  kpi_total: 'KPI: Total Records',
  kpi_primary: 'KPI: Primary Metric / Segments',
  kpi_secondary: 'KPI: Average / Completion Rate',
  kpi_leading: 'KPI: Leading Segment',
  chart_breakdown: 'Chart: Segment Breakdown',
  chart_trend: 'Chart: Trend Line',
  table_records: 'Table: Drill-Down Records',
};

const KPI_WIDGET_IDS = new Set<DashboardWidgetId>([
  'kpi_total',
  'kpi_primary',
  'kpi_secondary',
  'kpi_leading',
]);

interface InsightsViewProps {
  fields: FieldDef[];
  records: RecordRow[];
  totalTableCount: number;
  view: WorkspaceView;
  currencySymbol: string;
  ownerId?: string;
  onUpdateView: (patch: Partial<WorkspaceView>) => Promise<void>;
  onExpandRecord: (record: RecordRow) => void;
}

const TONE_BAR_COLOR: Record<SelectTone, string> = {
  blue: 'bg-blue-500 dark:bg-blue-400',
  emerald: 'bg-emerald-500 dark:bg-emerald-400',
  amber: 'bg-amber-500 dark:bg-amber-400',
  rose: 'bg-rose-500 dark:bg-rose-400',
  indigo: 'bg-indigo-500 dark:bg-indigo-400',
  slate: 'bg-slate-500 dark:bg-slate-400',
};

const FALLBACK_TONES: SelectTone[] = ['blue', 'emerald', 'amber', 'indigo', 'rose', 'slate'];

export function InsightsView({
  fields,
  records,
  totalTableCount,
  view,
  currencySymbol,
  ownerId = 'local-workspace',
  onUpdateView,
  onExpandRecord,
}: InsightsViewProps) {
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Personalized dashboard state (scoped per user & view)
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [savedLayouts, setSavedLayouts] = useState<DashboardConfig[]>([]);
  const [activeLayoutId, setActiveLayoutId] = useState<string | null>(null);
  const [widgetOrder, setWidgetOrder] = useState<DashboardWidgetId[]>(DEFAULT_WIDGET_ORDER);
  const [hiddenWidgets, setHiddenWidgets] = useState<DashboardWidgetId[]>([]);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [layoutName, setLayoutName] = useState<string>('');
  const [setAsDefault, setSetAsDefault] = useState<boolean>(true);
  const [savingLayout, setSavingLayout] = useState<boolean>(false);
  const [layoutNotice, setLayoutNotice] = useState<string | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);

  const normalizeWidgetOrder = useCallback((order?: DashboardWidgetId[]) => {
    const valid = (order || []).filter((id): id is DashboardWidgetId =>
      DEFAULT_WIDGET_ORDER.includes(id)
    );
    const missing = DEFAULT_WIDGET_ORDER.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  }, []);

  const applyLayoutConfig = useCallback(
    (cfg: DashboardConfig) => {
      setActiveLayoutId(cfg.id);
      setLayoutName(cfg.name);
      setWidgetOrder(normalizeWidgetOrder(cfg.widgetOrder));
      setHiddenWidgets(
        (cfg.hiddenWidgets || []).filter((id): id is DashboardWidgetId =>
          DEFAULT_WIDGET_ORDER.includes(id)
        )
      );
      setDateFrom(cfg.dateFrom || '');
      setDateTo(cfg.dateTo || '');
      setCategoryFilter(cfg.categoryFilter || '');
      setSelectedSegment(null);

      const viewPatch: Partial<WorkspaceView> = {};
      if (cfg.groupByFieldId && cfg.groupByFieldId !== view.dashboardGroupFieldId) {
        viewPatch.dashboardGroupFieldId = cfg.groupByFieldId;
      }
      if (cfg.metricFieldId && cfg.metricFieldId !== view.dashboardMetricFieldId) {
        viewPatch.dashboardMetricFieldId = cfg.metricFieldId;
      }
      if (cfg.dateFieldId && cfg.dateFieldId !== view.dashboardDateFieldId) {
        viewPatch.dashboardDateFieldId = cfg.dateFieldId;
      }
      if (Object.keys(viewPatch).length > 0) {
        void onUpdateView(viewPatch);
      }
    },
    [normalizeWidgetOrder, onUpdateView, view.dashboardDateFieldId, view.dashboardGroupFieldId, view.dashboardMetricFieldId]
  );

  const resetPreferences = useCallback(() => {
    setActiveLayoutId(null);
    setLayoutName('');
    setWidgetOrder(DEFAULT_WIDGET_ORDER);
    setHiddenWidgets([]);
    setDateFrom('');
    setDateTo('');
    setCategoryFilter('');
    setSelectedSegment(null);
    setLayoutNotice('Reset to default layout');
    setTimeout(() => setLayoutNotice(null), 2500);
  }, []);

  // Load user-scoped saved dashboard layouts when user or view changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const items = await api.get<DashboardConfig[]>(
          `/api/dashboards?scopeKey=${encodeURIComponent(view.id)}`
        );
        if (cancelled) return;
        setSavedLayouts(items);
        const def = items.find((item) => item.isDefault);
        if (def) {
          setActiveLayoutId(def.id);
          setLayoutName(def.name);
          setWidgetOrder(normalizeWidgetOrder(def.widgetOrder));
          setHiddenWidgets(
            (def.hiddenWidgets || []).filter((id): id is DashboardWidgetId =>
              DEFAULT_WIDGET_ORDER.includes(id)
            )
          );
          setDateFrom(def.dateFrom || '');
          setDateTo(def.dateTo || '');
          setCategoryFilter(def.categoryFilter || '');
        } else {
          setActiveLayoutId(null);
          setWidgetOrder(DEFAULT_WIDGET_ORDER);
          setHiddenWidgets([]);
          setDateFrom('');
          setDateTo('');
          setCategoryFilter('');
        }
      } catch {
        if (!cancelled) setSavedLayouts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ownerId, view.id, normalizeWidgetOrder]);

  const groupableFields = useMemo(
    () =>
      fields.filter(
        (f) =>
          f.type === 'singleSelect' ||
          f.type === 'multiSelect' ||
          f.type === 'checkbox' ||
          (f.type === 'text' && f.id !== fields[0]?.id)
      ),
    [fields]
  );

  const numericFields = useMemo(
    () =>
      fields.filter(
        (f) =>
          f.type === 'currency' ||
          f.type === 'number' ||
          f.type === 'rating' ||
          f.type === 'formula'
      ),
    [fields]
  );

  const dateFields = useMemo(
    () => fields.filter((f) => f.type === 'date'),
    [fields]
  );

  const activeGroupField =
    groupableFields.find((f) => f.id === view.dashboardGroupFieldId) ||
    groupableFields[0];

  const activeMetricField =
    view.dashboardMetricFieldId === '__count__'
      ? undefined
      : numericFields.find((f) => f.id === view.dashboardMetricFieldId) ||
        numericFields[0];

  const activeDateField =
    dateFields.find((f) => f.id === view.dashboardDateFieldId) || dateFields[0];

  const checkboxField = fields.find((f) => f.type === 'checkbox');
  const primaryField = fields[0];

  const formatMetricValue = (val: number, field?: FieldDef) => {
    if (!field) return val.toLocaleString('en-US', { maximumFractionDigits: 1 });
    if (field.type === 'currency' || (field.type === 'formula' && !field.name.includes('%'))) {
      return formatCurrency(val, field.currencySymbol || currencySymbol);
    }
    if (field.type === 'rating') {
      return `${val.toFixed(1)} ★`;
    }
    return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
  };

  // Dynamic category options from active grouping field
  const categoryOptions = useMemo(() => {
    if (!activeGroupField) return [];
    const set = new Set<string>();
    if (activeGroupField.options) {
      for (const opt of activeGroupField.options) set.add(opt.label);
    }
    for (const rec of records) {
      const raw = getDisplayCellValue(rec, activeGroupField, fields);
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const s = String(item || '').trim();
          if (s) set.add(s);
        }
      } else if (activeGroupField.type === 'checkbox') {
        set.add(raw ? 'Yes' : 'No');
      } else {
        const s = cellToString(raw).trim();
        if (s) set.add(s);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeGroupField, records, fields]);

  // Apply dashboard-level date range and category filters consistently to every KPI, chart & table
  const scopedRecords = useMemo(() => {
    return records.filter((rec) => {
      if (activeDateField && (dateFrom || dateTo)) {
        const iso = cellToString(rec.cells[activeDateField.id]).slice(0, 10);
        if (!iso) return false;
        if (dateFrom && iso < dateFrom) return false;
        if (dateTo && iso > dateTo) return false;
      }
      if (activeGroupField && categoryFilter) {
        const raw = getDisplayCellValue(rec, activeGroupField, fields);
        if (Array.isArray(raw)) {
          if (!raw.map(String).includes(categoryFilter)) return false;
        } else if (activeGroupField.type === 'checkbox') {
          if ((raw ? 'Yes' : 'No') !== categoryFilter) return false;
        } else {
          if (cellToString(raw) !== categoryFilter) return false;
        }
      }
      return true;
    });
  }, [records, activeDateField, dateFrom, dateTo, activeGroupField, categoryFilter, fields]);

  // Compute metric values and segments
  const stats = useMemo(() => {
    let metricSum = 0;
    let metricCount = 0;
    let checkedCount = 0;

    const bucketMap = new Map<
      string,
      { label: string; count: number; metricSum: number; tone: SelectTone; records: RecordRow[] }
    >();

    if (activeGroupField?.options) {
      for (const opt of activeGroupField.options) {
        bucketMap.set(opt.label, {
          label: opt.label,
          count: 0,
          metricSum: 0,
          tone: opt.tone,
          records: [],
        });
      }
    }

    for (const rec of scopedRecords) {
      const mRaw = activeMetricField
        ? getDisplayCellValue(rec, activeMetricField, fields)
        : 1;
      const mVal = activeMetricField ? Number(mRaw || 0) : 1;
      if (Number.isFinite(mVal)) {
        metricSum += mVal;
        metricCount += 1;
      }

      if (checkboxField && Boolean(rec.cells[checkboxField.id])) {
        checkedCount += 1;
      }

      if (activeGroupField) {
        const gRaw = getDisplayCellValue(rec, activeGroupField, fields);
        const labels: string[] = Array.isArray(gRaw)
          ? gRaw.length > 0
            ? gRaw.map(String)
            : ['Uncategorized']
          : activeGroupField.type === 'checkbox'
            ? [gRaw ? 'Yes' : 'No']
            : [cellToString(gRaw) || 'Uncategorized'];

        for (const label of labels) {
          const existing = bucketMap.get(label);
          if (existing) {
            existing.count += 1;
            existing.metricSum += Number.isFinite(mVal) ? mVal : 0;
            existing.records.push(rec);
          } else {
            const optTone =
              activeGroupField.options?.find((o) => o.label === label)?.tone ||
              FALLBACK_TONES[bucketMap.size % FALLBACK_TONES.length];
            bucketMap.set(label, {
              label,
              count: 1,
              metricSum: Number.isFinite(mVal) ? mVal : 0,
              tone: label === 'Uncategorized' ? 'slate' : optTone,
              records: [rec],
            });
          }
        }
      }
    }

    const segments = Array.from(bucketMap.values())
      .filter((s) => s.count > 0)
      .sort((a, b) =>
        activeMetricField ? b.metricSum - a.metricSum : b.count - a.count
      );

    const avg = metricCount > 0 ? metricSum / metricCount : 0;
    const completionPct =
      scopedRecords.length > 0 && checkboxField
        ? Math.round((checkedCount / scopedRecords.length) * 100)
        : null;

    return {
      metricSum,
      avg,
      checkedCount,
      completionPct,
      segments,
      topSegment: segments[0] || null,
    };
  }, [scopedRecords, fields, activeGroupField, activeMetricField, checkboxField]);

  // Build SVG Trend Series (by date if available, else ordered records)
  const trendSeries = useMemo(() => {
    if (scopedRecords.length === 0) return [];
    if (activeDateField) {
      const byDate = new Map<string, number>();
      for (const rec of scopedRecords) {
        const rawDate = cellToString(rec.cells[activeDateField.id]).slice(0, 10);
        if (!rawDate) continue;
        const mVal = activeMetricField
          ? Number(getDisplayCellValue(rec, activeMetricField, fields) || 0)
          : 1;
        byDate.set(rawDate, (byDate.get(rawDate) || 0) + (Number.isFinite(mVal) ? mVal : 0));
      }
      const sorted = Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      if (sorted.length >= 2) {
        return sorted.map(([iso, value]) => ({
          label: iso,
          shortLabel: iso.slice(5),
          value,
        }));
      }
    }
    return scopedRecords.slice(0, 10).map((rec, idx) => {
      const title = cellToString(rec.cells[primaryField?.id || '']) || `Item ${idx + 1}`;
      const val = activeMetricField
        ? Number(getDisplayCellValue(rec, activeMetricField, fields) || 0)
        : 1;
      return {
        label: title,
        shortLabel: title.length > 10 ? `${title.slice(0, 9)}…` : title,
        value: Number.isFinite(val) ? val : 0,
      };
    });
  }, [scopedRecords, activeDateField, activeMetricField, fields, primaryField]);

  // SVG chart coordinates
  const chartGeometry = useMemo(() => {
    const w = 520;
    const h = 190;
    const padX = 24;
    const padY = 22;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;

    if (trendSeries.length === 0) {
      return { w, h, points: [], linePath: '', areaPath: '', maxVal: 0 };
    }

    const maxVal = Math.max(...trendSeries.map((d) => d.value), 1);
    const points = trendSeries.map((d, i) => {
      const x =
        trendSeries.length === 1
          ? padX + innerW / 2
          : padX + (i / (trendSeries.length - 1)) * innerW;
      const y = padY + innerH - (d.value / maxVal) * innerH;
      return { x, y, ...d };
    });

    // Smooth cubic bezier curve
    let linePath = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const cx = (prev.x + curr.x) / 2;
      linePath += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
    }

    const bottomY = padY + innerH;
    const areaPath = `${linePath} L ${points[points.length - 1].x} ${bottomY} L ${points[0].x} ${bottomY} Z`;

    return { w, h, points, linePath, areaPath, maxVal };
  }, [trendSeries]);

  const displayedRecords = useMemo(() => {
    const baseList = selectedSegment
      ? stats.segments.find((s) => s.label === selectedSegment)?.records || []
      : scopedRecords;
    if (!activeMetricField) return baseList.slice(0, 12);
    return [...baseList]
      .sort(
        (a, b) =>
          Number(getDisplayCellValue(b, activeMetricField, fields) || 0) -
          Number(getDisplayCellValue(a, activeMetricField, fields) || 0)
      )
      .slice(0, 12);
  }, [selectedSegment, stats.segments, scopedRecords, activeMetricField, fields]);

  const segmentDenominator = activeMetricField
    ? Math.max(stats.metricSum, 1)
    : Math.max(scopedRecords.length, 1);

  const toggleWidget = (id: DashboardWidgetId) => {
    setHiddenWidgets((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    );
  };

  const moveWidget = (id: DashboardWidgetId, dir: -1 | 1) => {
    setWidgetOrder((cur) => {
      const idx = cur.indexOf(id);
      if (idx === -1) return cur;
      const target = idx + dir;
      if (target < 0 || target >= cur.length) return cur;
      const next = [...cur];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSaveLayout = async () => {
    const trimmed = layoutName.trim();
    if (!trimmed) {
      setLayoutError('Enter a view name before saving.');
      return;
    }
    setSavingLayout(true);
    setLayoutError(null);
    try {
      const saved = await api.post<DashboardConfig>('/api/dashboards', {
        ...(activeLayoutId &&
        savedLayouts.some((l) => l.id === activeLayoutId && l.name === trimmed)
          ? { id: activeLayoutId }
          : {}),
        name: trimmed,
        scopeKey: view.id,
        isDefault: setAsDefault,
        widgetOrder,
        hiddenWidgets,
        groupByFieldId: activeGroupField?.id,
        metricFieldId: activeMetricField?.id || '__count__',
        dateFieldId: activeDateField?.id,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        categoryFilter: categoryFilter || undefined,
      });
      const refreshed = await api.get<DashboardConfig[]>(
        `/api/dashboards?scopeKey=${encodeURIComponent(view.id)}`
      );
      setSavedLayouts(refreshed);
      setActiveLayoutId(saved.id);
      setLayoutNotice(`Saved "${saved.name}"`);
      setTimeout(() => setLayoutNotice(null), 2500);
    } catch (err) {
      setLayoutError(err instanceof Error ? err.message : 'Failed to save layout.');
    } finally {
      setSavingLayout(false);
    }
  };

  const handleDeleteLayout = async (id: string) => {
    setLayoutError(null);
    try {
      await api.delete(`/api/dashboards/${id}`);
      const next = savedLayouts.filter((l) => l.id !== id);
      setSavedLayouts(next);
      if (activeLayoutId === id) {
        setActiveLayoutId(null);
        setLayoutName('');
      }
      setLayoutNotice('Deleted saved layout');
      setTimeout(() => setLayoutNotice(null), 2500);
    } catch (err) {
      setLayoutError(err instanceof Error ? err.message : 'Failed to delete layout.');
    }
  };

  const visibleOrdered = useMemo(
    () => widgetOrder.filter((id) => !hiddenWidgets.includes(id)),
    [widgetOrder, hiddenWidgets]
  );

  const visibleKpis = useMemo(
    () => visibleOrdered.filter((id) => KPI_WIDGET_IDS.has(id)),
    [visibleOrdered]
  );

  const visibleMainWidgets = useMemo(
    () => visibleOrdered.filter((id) => !KPI_WIDGET_IDS.has(id)),
    [visibleOrdered]
  );

  const activeDashboardFilterCount =
    (dateFrom ? 1 : 0) + (dateTo ? 1 : 0) + (categoryFilter ? 1 : 0) + hiddenWidgets.length;

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-transparent">
      {/* Control Strip */}
      <div className="px-5 py-2 border-b border-white/45 dark:border-white/15 bg-white/20 dark:bg-white/4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-slate-700 dark:text-slate-300 font-medium">Group by:</span>
            <select
              value={activeGroupField?.id || ''}
              onChange={(e) => {
                setSelectedSegment(null);
                onUpdateView({ dashboardGroupFieldId: e.target.value });
              }}
              className="px-2.5 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              {groupableFields.length === 0 ? (
                <option value="">No categorical field</option>
              ) : (
                groupableFields.map((f) => (
                  <option
                    key={f.id}
                    value={f.id}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {f.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-700 dark:text-slate-300 font-medium">Metric:</span>
            <select
              value={activeMetricField?.id || '__count__'}
              onChange={(e) => onUpdateView({ dashboardMetricFieldId: e.target.value })}
              className="px-2.5 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option
                value="__count__"
                className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                Record Count
              </option>
              {numericFields.map((f) => (
                <option
                  key={f.id}
                  value={f.id}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {dateFields.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-slate-700 dark:text-slate-300 font-medium">Timeline:</span>
              <select
                value={activeDateField?.id || ''}
                onChange={(e) => onUpdateView({ dashboardDateFieldId: e.target.value })}
                className="px-2.5 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {dateFields.map((df) => (
                  <option
                    key={df.id}
                    value={df.id}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {df.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {categoryOptions.length > 0 && (
            <select
              aria-label="Filter dashboard by category"
              value={categoryFilter}
              onChange={(e) => {
                setSelectedSegment(null);
                setCategoryFilter(e.target.value);
              }}
              className="px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="" className="bg-white dark:bg-slate-900">
                All {activeGroupField?.name || 'Categories'}
              </option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat} className="bg-white dark:bg-slate-900">
                  {cat}
                </option>
              ))}
            </select>
          )}

          {savedLayouts.length > 0 && (
            <select
              aria-label="Load saved dashboard view"
              value={activeLayoutId || ''}
              onChange={(e) => {
                const chosen = savedLayouts.find((l) => l.id === e.target.value);
                if (chosen) applyLayoutConfig(chosen);
                else resetPreferences();
              }}
              className="px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium max-w-[160px] truncate"
            >
              <option value="" className="bg-white dark:bg-slate-900">
                Default View
              </option>
              {savedLayouts.map((layout) => (
                <option key={layout.id} value={layout.id} className="bg-white dark:bg-slate-900">
                  {layout.name}{layout.isDefault ? ' (Default)' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setCustomizeOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
              customizeOpen
                ? 'bg-blue-600 text-white'
                : 'glass-input text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize</span>
            {activeDashboardFilterCount > 0 && (
              <span className="ml-0.5 text-[10px] font-mono opacity-90">
                ({activeDashboardFilterCount})
              </span>
            )}
          </button>

          <span className="hidden md:inline text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            {scopedRecords.length} of {totalTableCount} rows
          </span>
        </div>
      </div>

      {/* Collapsible Personalized Dashboard Customizer */}
      {customizeOpen && (
        <div className="px-5 py-3.5 border-b border-white/45 dark:border-white/15 bg-white/30 dark:bg-white/5 space-y-3 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Date Range & Category Filter */}
            <div className="lg:col-span-4 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-white">
                Dashboard Filters
              </div>
              {activeDateField ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                      From ({activeDateField.name})
                    </span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="w-full px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                      To ({activeDateField.name})
                    </span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="w-full px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white"
                    />
                  </label>
                </div>
              ) : (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Add a date field to enable date-range slicing.
                </p>
              )}

              {(dateFrom || dateTo || categoryFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                    setCategoryFilter('');
                    setSelectedSegment(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline"
                >
                  <X className="w-3 h-3" />
                  Clear dashboard filters
                </button>
              )}
            </div>

            {/* Widget Visibility & Order */}
            <div className="lg:col-span-4 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-white">
                Widgets & Order
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                {widgetOrder.map((wId, idx) => {
                  const isHidden = hiddenWidgets.includes(wId);
                  return (
                    <div
                      key={wId}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/40 dark:bg-white/6 border border-white/40 dark:border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => toggleWidget(wId)}
                        className={`flex items-center gap-1.5 text-[11px] font-medium truncate ${
                          isHidden
                            ? 'text-slate-500 dark:text-slate-400 line-through'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {isHidden ? (
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                        <span className="truncate">{WIDGET_LABELS[wId]}</span>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveWidget(wId, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${WIDGET_LABELS[wId]} up`}
                          className="p-0.5 rounded hover:bg-white/60 dark:hover:bg-white/15 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveWidget(wId, 1)}
                          disabled={idx === widgetOrder.length - 1}
                          aria-label={`Move ${WIDGET_LABELS[wId]} down`}
                          className="p-0.5 rounded hover:bg-white/60 dark:hover:bg-white/15 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Save / Restore / Delete Personalized Views */}
            <div className="lg:col-span-4 space-y-2">
              <div className="font-semibold text-slate-900 dark:text-white">
                Saved Views
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={layoutName}
                  onChange={(e) => setLayoutName(e.target.value)}
                  placeholder="e.g. Executive Monthly View"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveLayout()}
                  disabled={savingLayout}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setAsDefault}
                    onChange={(e) => setSetAsDefault(e.target.checked)}
                    className="rounded"
                  />
                  <span>Set as my default</span>
                </label>
                <button
                  type="button"
                  onClick={resetPreferences}
                  className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              {layoutError && (
                <div className="text-[11px] text-rose-700 dark:text-rose-300">{layoutError}</div>
              )}
              {layoutNotice && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  {layoutNotice}
                </div>
              )}

              {savedLayouts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {savedLayouts.map((layout) => (
                    <div
                      key={layout.id}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${
                        activeLayoutId === layout.id
                          ? 'bg-blue-600/15 border-blue-500/60 text-blue-800 dark:text-blue-200 font-semibold'
                          : 'bg-white/40 dark:bg-white/6 border-white/45 dark:border-white/15 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyLayoutConfig(layout)}
                        className="hover:underline"
                      >
                        {layout.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLayout(layout.id)}
                        title={`Delete ${layout.name}`}
                        className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Scrollable Analytics Canvas */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {visibleOrdered.length === 0 && (
          <div className="rounded-2xl glass-card p-8 text-center space-y-2 text-xs text-slate-700 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">
              All dashboard widgets are hidden.
            </p>
            <button
              type="button"
              onClick={resetPreferences}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Default Widgets
            </button>
          </div>
        )}

        {/* Ordered KPI Summary Cards */}
        {visibleKpis.length > 0 && (
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              visibleKpis.length >= 4
                ? 'lg:grid-cols-4'
                : visibleKpis.length === 3
                  ? 'lg:grid-cols-3'
                  : visibleKpis.length === 2
                    ? 'lg:grid-cols-2'
                    : 'lg:grid-cols-1'
            } gap-4`}
          >
            {visibleKpis.map((kpiId) => {
              if (kpiId === 'kpi_total') {
                return (
                  <div key={kpiId} className="rounded-2xl glass-card p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-medium">
                      <span>Total Records</span>
                      <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div className="text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                      {scopedRecords.length}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      {scopedRecords.length === totalTableCount
                        ? 'Showing full table'
                        : `${Math.round(
                            (scopedRecords.length / Math.max(totalTableCount, 1)) * 100
                          )}% of ${totalTableCount} records`}
                    </div>
                  </div>
                );
              }
              if (kpiId === 'kpi_primary') {
                return (
                  <div key={kpiId} className="rounded-2xl glass-card p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-medium">
                      <span>
                        {activeMetricField ? `Total ${activeMetricField.name}` : 'Active Segments'}
                      </span>
                      <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                      {activeMetricField
                        ? formatMetricValue(stats.metricSum, activeMetricField)
                        : stats.segments.length}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {activeMetricField
                        ? 'Aggregated across matching rows'
                        : `Grouped by ${activeGroupField?.name || 'field'}`}
                    </div>
                  </div>
                );
              }
              if (kpiId === 'kpi_secondary') {
                return (
                  <div key={kpiId} className="rounded-2xl glass-card p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-medium">
                      <span>
                        {activeMetricField
                          ? `Average ${activeMetricField.name}`
                          : checkboxField
                            ? `${checkboxField.name} Rate`
                            : 'Avg per Segment'}
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <div className="text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                      {activeMetricField
                        ? formatMetricValue(stats.avg, activeMetricField)
                        : stats.completionPct !== null
                          ? `${stats.completionPct}%`
                          : stats.segments.length > 0
                            ? (scopedRecords.length / stats.segments.length).toFixed(1)
                            : '0'}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      {stats.completionPct !== null && activeMetricField
                        ? `${stats.checkedCount} of ${scopedRecords.length} ${checkboxField?.name}`
                        : 'Per-record benchmark'}
                    </div>
                  </div>
                );
              }
              return (
                <div key={kpiId} className="rounded-2xl glass-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-medium">
                    <span>Leading Segment</span>
                    <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div className="text-xl font-bold text-slate-950 dark:text-white truncate">
                    {stats.topSegment ? stats.topSegment.label : '—'}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {stats.topSegment
                      ? `${stats.topSegment.count} records (${Math.round(
                          ((activeMetricField
                            ? stats.topSegment.metricSum
                            : stats.topSegment.count) /
                            segmentDenominator) *
                            100
                        )}% share)`
                      : 'No records available'}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Ordered Visualization & Drill-Down Widgets */}
        {(() => {
          const breakdownNode = (
            <div
              key="chart_breakdown"
              className="rounded-2xl glass-card p-5 flex flex-col justify-between space-y-4 h-full"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                    Breakdown by {activeGroupField?.name || 'Segment'}
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Click any bar to drill into matching records
                  </p>
                </div>
                {selectedSegment && (
                  <button
                    type="button"
                    onClick={() => setSelectedSegment(null)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg glass-input text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15"
                  >
                    <X className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {stats.segments.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-600 dark:text-slate-300">
                  No records match the current view filters.
                </div>
              ) : (
                <div className="space-y-3">
                  {stats.segments.map((seg) => {
                    const val = activeMetricField ? seg.metricSum : seg.count;
                    const pct = Math.min(100, Math.round((val / segmentDenominator) * 100));
                    const isSelected = selectedSegment === seg.label;
                    return (
                      <button
                        key={seg.label}
                        type="button"
                        onClick={() =>
                          setSelectedSegment((cur) => (cur === seg.label ? null : seg.label))
                        }
                        className={`w-full text-left p-2 rounded-xl transition-colors ${
                          isSelected
                            ? 'bg-blue-500/15 dark:bg-blue-500/20 ring-1 ring-blue-500/60'
                            : 'hover:bg-white/40 dark:hover:bg-white/8'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${getToneClasses(
                              seg.tone
                            )}`}
                          >
                            {seg.label}
                          </span>
                          <span className="font-mono tabular-nums text-slate-800 dark:text-slate-100 font-medium">
                            {activeMetricField
                              ? formatMetricValue(seg.metricSum, activeMetricField)
                              : `${seg.count} items`}{' '}
                            <span className="text-slate-600 dark:text-slate-300">({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/45 dark:bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${TONE_BAR_COLOR[seg.tone]}`}
                            style={{ width: `${Math.max(pct, 4)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );

          const trendNode = (
            <div
              key="chart_trend"
              className="rounded-2xl glass-card p-5 flex flex-col justify-between space-y-3 h-full"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                    {activeMetricField ? activeMetricField.name : 'Record Volume'} Trend
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {activeDateField
                      ? `Plotted across ${activeDateField.name}`
                      : 'Plotted across workspace entries'}
                  </p>
                </div>
                {hoverIdx !== null && chartGeometry.points[hoverIdx] && (
                  <div className="px-2.5 py-1 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-white tabular-nums">
                    {chartGeometry.points[hoverIdx].label}:{' '}
                    <span className="font-semibold text-blue-700 dark:text-blue-300">
                      {formatMetricValue(chartGeometry.points[hoverIdx].value, activeMetricField)}
                    </span>
                  </div>
                )}
              </div>

              {chartGeometry.points.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-slate-600 dark:text-slate-300">
                  Add records to visualize trend lines.
                </div>
              ) : (
                <div className="w-full">
                  <svg
                    viewBox={`0 0 ${chartGeometry.w} ${chartGeometry.h}`}
                    className="w-full h-48 overflow-visible"
                    role="img"
                    aria-label="Metric trend area chart"
                  >
                    <defs>
                      <linearGradient id="glassAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2563eb" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {[0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y = 22 + (1 - ratio) * (chartGeometry.h - 44);
                      return (
                        <line
                          key={ratio}
                          x1={24}
                          y1={y}
                          x2={chartGeometry.w - 24}
                          y2={y}
                          stroke="currentColor"
                          className="text-slate-500/20 dark:text-white/15"
                          strokeDasharray="3 4"
                        />
                      );
                    })}

                    <path d={chartGeometry.areaPath} fill="url(#glassAreaGrad)" />
                    <path
                      d={chartGeometry.linePath}
                      fill="none"
                      stroke="#2563eb"
                      className="dark:stroke-blue-400"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />

                    {chartGeometry.points.map((pt, idx) => (
                      <g key={pt.label + idx}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={hoverIdx === idx ? 5.5 : 3.5}
                          className="fill-blue-600 dark:fill-blue-400 stroke-white dark:stroke-slate-900 cursor-pointer transition-all"
                          strokeWidth="2"
                          onMouseEnter={() => setHoverIdx(idx)}
                          onMouseLeave={() => setHoverIdx(null)}
                        />
                        <text
                          x={pt.x}
                          y={chartGeometry.h - 4}
                          textAnchor="middle"
                          className="fill-slate-600 dark:fill-slate-300 text-[10px] font-mono"
                        >
                          {pt.shortLabel}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              )}
            </div>
          );

          const tableNode = (
            <div key="table_records" className="rounded-2xl glass-card overflow-hidden">
              <div className="px-5 py-3 border-b border-white/40 dark:border-white/12 flex items-center justify-between gap-3">
                <h3 className="text-xs font-semibold text-slate-950 dark:text-white">
                  {selectedSegment
                    ? `${activeGroupField?.name}: "${selectedSegment}" Records`
                    : activeMetricField
                      ? `Top Records by ${activeMetricField.name}`
                      : 'Recent Records'}
                </h3>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  {displayedRecords.length} shown · Click row to inspect
                </span>
              </div>

              {displayedRecords.length === 0 ? (
                <div className="p-6 text-xs text-slate-600 dark:text-slate-300 text-center">
                  No matching records found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-white/30 dark:bg-white/6 border-b border-white/40 dark:border-white/12 text-slate-700 dark:text-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">{primaryField?.name || 'Record'}</th>
                        {activeGroupField && (
                          <th className="px-4 py-2.5 font-medium">{activeGroupField.name}</th>
                        )}
                        {activeDateField && (
                          <th className="px-4 py-2.5 font-medium">{activeDateField.name}</th>
                        )}
                        {activeMetricField && (
                          <th className="px-4 py-2.5 font-medium text-right">
                            {activeMetricField.name}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {displayedRecords.map((rec) => {
                        const title =
                          cellToString(rec.cells[primaryField?.id || '']) || 'Untitled Record';
                        const grpVal = activeGroupField
                          ? cellToString(getDisplayCellValue(rec, activeGroupField, fields))
                          : '';
                        const grpTone =
                          activeGroupField?.options?.find((o) => o.label === grpVal)?.tone ||
                          'slate';
                        const metricVal = activeMetricField
                          ? Number(getDisplayCellValue(rec, activeMetricField, fields) || 0)
                          : 0;

                        return (
                          <tr
                            key={rec.id}
                            onClick={() => onExpandRecord(rec)}
                            className="border-b last:border-b-0 border-white/30 dark:border-white/10 hover:bg-white/45 dark:hover:bg-white/10 cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                              {title}
                            </td>
                            {activeGroupField && (
                              <td className="px-4 py-2.5">
                                {grpVal ? (
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getToneClasses(
                                      grpTone
                                    )}`}
                                  >
                                    {grpVal}
                                  </span>
                                ) : (
                                  <span className="text-slate-500 dark:text-slate-400">—</span>
                                )}
                              </td>
                            )}
                            {activeDateField && (
                              <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {cellToString(rec.cells[activeDateField.id]) || '—'}
                              </td>
                            )}
                            {activeMetricField && (
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                                {formatMetricValue(metricVal, activeMetricField)}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );

          const hasBothCharts =
            visibleMainWidgets.includes('chart_breakdown') &&
            visibleMainWidgets.includes('chart_trend');
          const breakdownIdx = visibleMainWidgets.indexOf('chart_breakdown');
          const trendIdx = visibleMainWidgets.indexOf('chart_trend');
          const chartPairAdjacent = hasBothCharts && Math.abs(breakdownIdx - trendIdx) === 1;

          const blocks: ReactNode[] = [];
          for (let i = 0; i < visibleMainWidgets.length; i++) {
            const wId = visibleMainWidgets[i];
            if (
              chartPairAdjacent &&
              (wId === 'chart_breakdown' || wId === 'chart_trend')
            ) {
              const first = visibleMainWidgets[i];
              const second = visibleMainWidgets[i + 1];
              blocks.push(
                <div key="charts_row" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className={first === 'chart_breakdown' ? 'lg:col-span-5' : 'lg:col-span-7'}>
                    {first === 'chart_breakdown' ? breakdownNode : trendNode}
                  </div>
                  <div className={second === 'chart_breakdown' ? 'lg:col-span-5' : 'lg:col-span-7'}>
                    {second === 'chart_breakdown' ? breakdownNode : trendNode}
                  </div>
                </div>
              );
              i += 1;
              continue;
            }
            if (wId === 'chart_breakdown') blocks.push(breakdownNode);
            else if (wId === 'chart_trend') blocks.push(trendNode);
            else if (wId === 'table_records') blocks.push(tableNode);
          }
          return blocks;
        })()}
      </div>
    </div>
  );
}
