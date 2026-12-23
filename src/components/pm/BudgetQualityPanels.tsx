import { Check, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  BudgetLineItem,
  ControlPointItem,
  QualityCheckItem,
  QualityDefectItem,
  QualitySuiteData,
  TableDef,
} from '../../types/workspace';
import { cellToString, formatCurrency } from '../../utils/viewEngine';

const BUDGET_CATEGORIES: BudgetLineItem['category'][] = [
  'Engineering',
  'Design',
  'Operations',
  'Security',
  'Marketing',
  'Contingency',
];

export function BudgetPlanPanel({
  budgetItems,
  contingencyPercent,
  currencySymbol,
  table,
  onSave,
}: {
  budgetItems: BudgetLineItem[];
  contingencyPercent: number;
  currencySymbol: string;
  table: TableDef;
  onSave: (items: BudgetLineItem[], contingencyPercent: number) => Promise<void>;
}) {
  const [items, setItems] = useState<BudgetLineItem[]>(budgetItems);
  const [contingency, setContingency] = useState<number>(contingencyPercent);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [newRow, setNewRow] = useState<{
    wbsCode: string;
    category: BudgetLineItem['category'];
    description: string;
    plannedAmount: string;
    actualAmount: string;
    owner: string;
  }>({
    wbsCode: '',
    category: 'Engineering',
    description: '',
    plannedAmount: '',
    actualAmount: '',
    owner: '',
  });

  useEffect(() => {
    setItems(budgetItems);
    setContingency(contingencyPercent);
  }, [budgetItems, contingencyPercent]);

  const totals = useMemo(() => {
    const planned = items.reduce((s, x) => s + Number(x.plannedAmount || 0), 0);
    const actual = items.reduce((s, x) => s + Number(x.actualAmount || 0), 0);
    const reserve = Math.round((planned * contingency) / 100);
    const totalAuthorized = planned + reserve;
    const variance = planned - actual;
    return { planned, actual, reserve, totalAuthorized, variance };
  }, [items, contingency]);

  const categorySummary = useMemo(() => {
    const map = new Map<string, { planned: number; actual: number }>();
    for (const item of items) {
      const cur = map.get(item.category) || { planned: 0, actual: 0 };
      cur.planned += Number(item.plannedAmount || 0);
      cur.actual += Number(item.actualAmount || 0);
      map.set(item.category, cur);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].planned - a[1].planned);
  }, [items]);

  const handleSyncFromTable = () => {
    const budgetField = table.fields.find(
      (f) => f.type === 'currency' || /budget|cost|value|amount/i.test(f.name)
    );
    if (!budgetField) return;
    const titleField = table.fields[0];
    const ownerField = table.fields.find((f) => /owner|lead|assignee/i.test(f.name));

    const existingByDesc = new Map(items.map((it) => [it.description.toLowerCase(), it]));
    const merged: BudgetLineItem[] = [...items];

    table.records.forEach((rec, idx) => {
      const desc = cellToString(rec.cells[titleField?.id || '']);
      const amt = Number(rec.cells[budgetField.id] || 0);
      if (!desc || !Number.isFinite(amt) || amt <= 0) return;
      const existing = existingByDesc.get(desc.toLowerCase());
      if (existing) {
        existing.plannedAmount = amt;
      } else {
        merged.push({
          id: `bdg_${rec.id}`,
          wbsCode: rec.wbsCode || `1.${idx + 1}`,
          category: 'Operations',
          description: desc,
          plannedAmount: amt,
          actualAmount: 0,
          owner: ownerField ? cellToString(rec.cells[ownerField.id]) || 'Unassigned' : 'Unassigned',
        });
      }
    });
    setItems(merged);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(items, contingency);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            05. Project Budget Plan & Variance Control
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Track planned baseline, actual spend, contingency reserve, and WBS cost variance.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSyncFromTable}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync from {table.name}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : savedToast ? 'Saved' : 'Save Budget'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl glass-card p-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Planned Baseline
          </div>
          <div className="text-2xl font-bold text-slate-950 dark:text-white font-mono tabular-nums mt-1">
            {formatCurrency(totals.planned, currencySymbol)}
          </div>
        </div>
        <div className="rounded-2xl glass-card p-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Actual Spend to Date
          </div>
          <div className="text-2xl font-bold text-blue-700 dark:text-blue-300 font-mono tabular-nums mt-1">
            {formatCurrency(totals.actual, currencySymbol)}
          </div>
        </div>
        <div className="rounded-2xl glass-card p-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Baseline Variance
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              totals.variance >= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {totals.variance >= 0 ? '+' : ''}
            {formatCurrency(totals.variance, currencySymbol)}
          </div>
        </div>
        <div className="rounded-2xl glass-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>Authorized (+{contingency}% Reserve)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={contingency}
              onChange={(e) => setContingency(Number(e.target.value || 0))}
              aria-label="Contingency percentage"
              className="w-12 px-1.5 py-0.5 text-right text-[11px] font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
            />
          </div>
          <div className="text-2xl font-bold text-slate-950 dark:text-white font-mono tabular-nums mt-1">
            {formatCurrency(totals.totalAuthorized, currencySymbol)}
          </div>
        </div>
      </div>

      {/* Category Utilization Bars */}
      <div className="rounded-2xl glass-card p-5 space-y-3">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          Category Burn & Utilization
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {categorySummary.map(([cat, vals]) => {
            const pct = vals.planned > 0 ? Math.min(100, Math.round((vals.actual / vals.planned) * 100)) : 0;
            const over = vals.actual > vals.planned;
            return (
              <div key={cat} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-100">{cat}</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatCurrency(vals.actual, currencySymbol)} /{' '}
                    {formatCurrency(vals.planned, currencySymbol)} ({pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/45 dark:bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full ${
                      over ? 'bg-rose-500' : 'bg-blue-600 dark:bg-blue-400'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Line Items Table */}
      <div className="rounded-2xl glass-card p-5 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-3">WBS</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Cost Line Item</th>
                <th className="py-2 pr-3">Owner</th>
                <th className="py-2 pr-3 text-right">Planned</th>
                <th className="py-2 pr-3 text-right">Actual</th>
                <th className="py-2 pr-3 text-right">Variance</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const diff = Number(it.plannedAmount) - Number(it.actualAmount);
                return (
                  <tr
                    key={it.id}
                    className="border-b border-white/30 dark:border-white/10 hover:bg-white/25 dark:hover:bg-white/5"
                  >
                    <td className="py-2 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {it.wbsCode}
                    </td>
                    <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">
                      {it.category}
                    </td>
                    <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                      {it.description}
                    </td>
                    <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">
                      {it.owner}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      <input
                        type="number"
                        value={it.plannedAmount}
                        onChange={(e) =>
                          setItems(
                            items.map((r) =>
                              r.id === it.id
                                ? { ...r, plannedAmount: Number(e.target.value || 0) }
                                : r
                            )
                          )
                        }
                        className="w-24 px-2 py-1 text-right text-xs font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                      />
                    </td>
                    <td className="py-2 pr-3 text-right">
                      <input
                        type="number"
                        value={it.actualAmount}
                        onChange={(e) =>
                          setItems(
                            items.map((r) =>
                              r.id === it.id
                                ? { ...r, actualAmount: Number(e.target.value || 0) }
                                : r
                            )
                          )
                        }
                        className="w-24 px-2 py-1 text-right text-xs font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                      />
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-mono tabular-nums font-semibold ${
                        diff >= 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {diff >= 0 ? '+' : ''}
                      {formatCurrency(diff, currencySymbol)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((r) => r.id !== it.id))}
                        className="p-1 text-slate-500 hover:text-rose-600"
                        aria-label="Remove cost line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Add Cost Line Item */}
        <div className="pt-2 border-t border-white/35 dark:border-white/10 grid grid-cols-1 md:grid-cols-7 gap-2">
          <input
            type="text"
            placeholder="WBS"
            value={newRow.wbsCode}
            onChange={(e) => setNewRow({ ...newRow, wbsCode: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <select
            value={newRow.category}
            onChange={(e) =>
              setNewRow({
                ...newRow,
                category: e.target.value as BudgetLineItem['category'],
              })
            }
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          >
            {BUDGET_CATEGORIES.map((c) => (
              <option key={c} value={c} className="bg-white dark:bg-slate-900">
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Line item description..."
            value={newRow.description}
            onChange={(e) => setNewRow({ ...newRow, description: e.target.value })}
            className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number"
            placeholder="Planned"
            value={newRow.plannedAmount}
            onChange={(e) => setNewRow({ ...newRow, plannedAmount: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number"
            placeholder="Actual"
            value={newRow.actualAmount}
            onChange={(e) => setNewRow({ ...newRow, actualAmount: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => {
              if (!newRow.description.trim()) return;
              setItems([
                ...items,
                {
                  id: `bdg_${Date.now()}`,
                  wbsCode: newRow.wbsCode.trim() || `${items.length + 1}.0`,
                  category: newRow.category,
                  description: newRow.description.trim(),
                  plannedAmount: Number(newRow.plannedAmount || 0),
                  actualAmount: Number(newRow.actualAmount || 0),
                  owner: newRow.owner.trim() || 'PMO',
                },
              ]);
              setNewRow({
                wbsCode: '',
                category: 'Engineering',
                description: '',
                plannedAmount: '',
                actualAmount: '',
                owner: '',
              });
            }}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function QualityToolsPanel({
  quality,
  onSave,
}: {
  quality: QualitySuiteData;
  onSave: (next: QualitySuiteData) => Promise<void>;
}) {
  const [draft, setDraft] = useState<QualitySuiteData>(quality);
  const [activeTool, setActiveTool] = useState<'pareto' | 'control' | 'checklist'>('pareto');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [newDefect, setNewDefect] = useState({
    category: '',
    count: '5',
    severity: 'Major' as QualityDefectItem['severity'],
    rootCause: '',
  });
  const [newPoint, setNewPoint] = useState({ sampleLabel: '', value: '' });
  const [newCheck, setNewCheck] = useState({
    criterion: '',
    category: 'QA Gate',
    targetMetric: '',
    actualResult: '',
  });

  useEffect(() => {
    setDraft(quality);
  }, [quality]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  // Tool 1: Pareto calculations (sorted descending + cumulative %)
  const paretoData = useMemo(() => {
    const sorted = [...draft.defects].sort((a, b) => b.count - a.count);
    const total = sorted.reduce((s, d) => s + Math.max(0, d.count), 0);
    let running = 0;
    return {
      total,
      bars: sorted.map((d) => {
        running += Math.max(0, d.count);
        const pct = total > 0 ? Math.round((d.count / total) * 100) : 0;
        const cumPct = total > 0 ? Math.round((running / total) * 100) : 0;
        return { ...d, pct, cumPct };
      }),
    };
  }, [draft.defects]);

  // Tool 2: SPC Control Chart calculations (Mean, UCL = Mean + 3*sigma, LCL = Mean - 3*sigma)
  const controlStats = useMemo(() => {
    const pts = draft.controlPoints;
    if (pts.length === 0) {
      return { mean: 0, sigma: 0, ucl: 0, lcl: 0, minAxis: 0, maxAxis: 100 };
    }
    const vals = pts.map((p) => Number(p.value));
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const variance =
      vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / Math.max(1, vals.length);
    const sigma = Math.sqrt(variance);
    const ucl = Number((mean + 3 * sigma).toFixed(2));
    const lcl = Number((mean - 3 * sigma).toFixed(2));
    const minVal = Math.min(lcl, ...vals);
    const maxVal = Math.max(ucl, ...vals);
    const pad = Math.max(1, (maxVal - minVal) * 0.15);
    return {
      mean: Number(mean.toFixed(2)),
      sigma: Number(sigma.toFixed(2)),
      ucl,
      lcl,
      minAxis: minVal - pad,
      maxAxis: maxVal + pad,
    };
  }, [draft.controlPoints]);

  const checklistStats = useMemo(() => {
    const total = draft.checklist.length;
    const passed = draft.checklist.filter((c) => c.status === 'Pass').length;
    const failed = draft.checklist.filter((c) => c.status === 'Fail').length;
    return {
      total,
      passed,
      failed,
      rate: total > 0 ? Math.round((passed / total) * 100) : 0,
    };
  }, [draft.checklist]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            06. Quality Assurance Tools (Pareto, Control Chart & QA Checklist)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            Three interactive quality tools: 80/20 Pareto Chart · SPC Control Chart · Gate Checklist ({checklistStats.rate}% pass)
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? 'Saving...' : savedToast ? 'Saved' : 'Save Quality Data'}</span>
        </button>
      </div>

      {/* Tool Selector Segmented Bar */}
      <div className="inline-flex items-center p-1 rounded-xl glass-input gap-1 flex-wrap">
        <button
          type="button"
          onClick={() => setActiveTool('pareto')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTool === 'pareto'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              : 'text-slate-700 dark:text-slate-200 hover:bg-white/50 dark:hover:bg-white/10'
          }`}
        >
          Tool 1: Pareto Chart (80/20)
        </button>
        <button
          type="button"
          onClick={() => setActiveTool('control')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTool === 'control'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              : 'text-slate-700 dark:text-slate-200 hover:bg-white/50 dark:hover:bg-white/10'
          }`}
        >
          Tool 2: Control Chart (SPC)
        </button>
        <button
          type="button"
          onClick={() => setActiveTool('checklist')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTool === 'checklist'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              : 'text-slate-700 dark:text-slate-200 hover:bg-white/50 dark:hover:bg-white/10'
          }`}
        >
          Tool 3: Quality Checklist ({checklistStats.passed}/{checklistStats.total})
        </button>
      </div>

      {/* TOOL 1: PARETO CHART */}
      {activeTool === 'pareto' && (
        <div className="space-y-5">
          <div className="rounded-2xl glass-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Pareto Defect Analysis (Total Issues: {paretoData.total})
              </h3>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                Blue bars: Defect count · Amber line: Cumulative % · Dashed line: 80% threshold
              </span>
            </div>

            {paretoData.bars.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Add defect categories below to plot the Pareto chart.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <svg viewBox="0 0 700 260" className="w-full min-w-[540px] h-64">
                  {/* Horizontal grid + 80% cutoff */}
                  {[0, 25, 50, 75, 80, 100].map((pct) => {
                    const y = 215 - (pct / 100) * 185;
                    const is80 = pct === 80;
                    return (
                      <g key={pct}>
                        <line
                          x1={50}
                          y1={y}
                          x2={650}
                          y2={y}
                          stroke={is80 ? 'rgba(217,119,6,0.85)' : 'rgba(148,163,184,0.28)'}
                          strokeDasharray={is80 ? '5 4' : undefined}
                          strokeWidth={is80 ? 1.5 : 1}
                        />
                        <text x={656} y={y + 3} fontSize={10} fill={is80 ? '#d97706' : '#64748b'}>
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars */}
                  {(() => {
                    const n = paretoData.bars.length;
                    const maxCount = Math.max(1, ...paretoData.bars.map((b) => b.count));
                    const slotW = 580 / n;
                    const barW = Math.min(64, slotW * 0.62);

                    const linePoints = paretoData.bars
                      .map((b, i) => {
                        const cx = 60 + i * slotW + slotW / 2;
                        const cy = 215 - (b.cumPct / 100) * 185;
                        return `${cx},${cy}`;
                      })
                      .join(' ');

                    return (
                      <>
                        {paretoData.bars.map((b, i) => {
                          const cx = 60 + i * slotW + slotW / 2;
                          const h = (b.count / maxCount) * 185;
                          const y = 215 - h;
                          return (
                            <g key={b.id}>
                              <rect
                                x={cx - barW / 2}
                                y={y}
                                width={barW}
                                height={Math.max(2, h)}
                                rx={5}
                                fill={b.cumPct <= 82 ? 'rgba(37,99,235,0.82)' : 'rgba(100,116,139,0.55)'}
                              />
                              <text
                                x={cx}
                                y={y - 5}
                                textAnchor="middle"
                                fontSize={10}
                                fontWeight={600}
                                fill="#1e293b"
                              >
                                {b.count}
                              </text>
                              <text
                                x={cx}
                                y={236}
                                textAnchor="middle"
                                fontSize={10}
                                fill="#475569"
                              >
                                {b.category.slice(0, 14)}
                                {b.category.length > 14 ? '..' : ''}
                              </text>
                            </g>
                          );
                        })}

                        <polyline
                          fill="none"
                          stroke="#d97706"
                          strokeWidth={2.5}
                          points={linePoints}
                        />
                        {paretoData.bars.map((b, i) => {
                          const cx = 60 + i * slotW + slotW / 2;
                          const cy = 215 - (b.cumPct / 100) * 185;
                          return (
                            <circle
                              key={`pt-${b.id}`}
                              cx={cx}
                              cy={cy}
                              r={4}
                              fill="#d97706"
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            />
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}
          </div>

          <div className="rounded-2xl glass-card p-5 space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Defect Categories & Root Causes
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Severity</th>
                    <th className="py-2 pr-3">Root Cause</th>
                    <th className="py-2 pr-3 text-right">Count</th>
                    <th className="py-2 pr-3 text-right">Cumulative %</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paretoData.bars.map((d) => (
                    <tr
                      key={d.id}
                      className="border-b border-white/30 dark:border-white/10"
                    >
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                        {d.category}
                      </td>
                      <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">
                        {d.severity}
                      </td>
                      <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                        {d.rootCause}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={d.count}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              defects: draft.defects.map((item) =>
                                item.id === d.id
                                  ? { ...item, count: Number(e.target.value || 0) }
                                  : item
                              ),
                            })
                          }
                          className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                        />
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300">
                        {d.cumPct}%
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              defects: draft.defects.filter((item) => item.id !== d.id),
                            })
                          }
                          className="p-1 text-slate-500 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 border-t border-white/35 dark:border-white/10 grid grid-cols-1 md:grid-cols-6 gap-2">
              <input
                type="text"
                placeholder="Defect category..."
                value={newDefect.category}
                onChange={(e) => setNewDefect({ ...newDefect, category: e.target.value })}
                className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              />
              <select
                value={newDefect.severity}
                onChange={(e) =>
                  setNewDefect({
                    ...newDefect,
                    severity: e.target.value as QualityDefectItem['severity'],
                  })
                }
                className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              >
                <option value="Minor" className="bg-white dark:bg-slate-900">Minor</option>
                <option value="Major" className="bg-white dark:bg-slate-900">Major</option>
                <option value="Critical" className="bg-white dark:bg-slate-900">Critical</option>
              </select>
              <input
                type="text"
                placeholder="Root cause..."
                value={newDefect.rootCause}
                onChange={(e) => setNewDefect({ ...newDefect, rootCause: e.target.value })}
                className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min={1}
                placeholder="Count"
                value={newDefect.count}
                onChange={(e) => setNewDefect({ ...newDefect, count: e.target.value })}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newDefect.category.trim()) return;
                  setDraft({
                    ...draft,
                    defects: [
                      ...draft.defects,
                      {
                        id: `def_${Date.now()}`,
                        category: newDefect.category.trim(),
                        count: Number(newDefect.count || 1),
                        severity: newDefect.severity,
                        rootCause: newDefect.rootCause.trim() || 'Under investigation',
                      },
                    ],
                  });
                  setNewDefect({ category: '', count: '5', severity: 'Major', rootCause: '' });
                }}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Defect</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 2: SPC CONTROL CHART */}
      {activeTool === 'control' && (
        <div className="space-y-5">
          <div className="rounded-2xl glass-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {draft.controlMetricName} — Statistical Process Control (3σ)
                </h3>
                <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                  UCL: {controlStats.ucl}{draft.controlUnit} · Mean: {controlStats.mean}{draft.controlUnit} · LCL: {controlStats.lcl}{draft.controlUnit}
                </p>
              </div>
              <input
                type="text"
                value={draft.controlMetricName}
                onChange={(e) => setDraft({ ...draft, controlMetricName: e.target.value })}
                aria-label="Control metric name"
                className="px-2.5 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              />
            </div>

            {draft.controlPoints.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Add process samples below to compute UCL, Mean, and LCL.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <svg viewBox="0 0 700 250" className="w-full min-w-[540px] h-64">
                  {(() => {
                    const range = Math.max(0.01, controlStats.maxAxis - controlStats.minAxis);
                    const yOf = (val: number) =>
                      210 - ((val - controlStats.minAxis) / range) * 180;
                    const uclY = yOf(controlStats.ucl);
                    const meanY = yOf(controlStats.mean);
                    const lclY = yOf(controlStats.lcl);

                    const n = draft.controlPoints.length;
                    const stepX = n > 1 ? 560 / (n - 1) : 0;
                    const ptsStr = draft.controlPoints
                      .map((p, i) => `${70 + i * stepX},${yOf(p.value)}`)
                      .join(' ');

                    return (
                      <>
                        {/* UCL */}
                        <line
                          x1={60}
                          y1={uclY}
                          x2={640}
                          y2={uclY}
                          stroke="rgba(225,29,72,0.75)"
                          strokeDasharray="5 4"
                          strokeWidth={1.5}
                        />
                        <text x={12} y={uclY + 3} fontSize={10} fill="#e11d48">
                          UCL {controlStats.ucl}
                        </text>

                        {/* Mean */}
                        <line
                          x1={60}
                          y1={meanY}
                          x2={640}
                          y2={meanY}
                          stroke="rgba(16,185,129,0.8)"
                          strokeWidth={1.5}
                        />
                        <text x={12} y={meanY + 3} fontSize={10} fill="#059669">
                          Mean {controlStats.mean}
                        </text>

                        {/* LCL */}
                        <line
                          x1={60}
                          y1={lclY}
                          x2={640}
                          y2={lclY}
                          stroke="rgba(225,29,72,0.75)"
                          strokeDasharray="5 4"
                          strokeWidth={1.5}
                        />
                        <text x={12} y={lclY + 3} fontSize={10} fill="#e11d48">
                          LCL {controlStats.lcl}
                        </text>

                        <polyline
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth={2.5}
                          points={ptsStr}
                        />

                        {draft.controlPoints.map((p, i) => {
                          const cx = 70 + i * stepX;
                          const cy = yOf(p.value);
                          const out =
                            p.value > controlStats.ucl || p.value < controlStats.lcl;
                          return (
                            <g key={p.id}>
                              <circle
                                cx={cx}
                                cy={cy}
                                r={5}
                                fill={out ? '#e11d48' : '#2563eb'}
                                stroke="#ffffff"
                                strokeWidth={1.5}
                              />
                              <text
                                x={cx}
                                y={cy - 9}
                                textAnchor="middle"
                                fontSize={10}
                                fontWeight={600}
                                fill={out ? '#be123c' : '#1e293b'}
                              >
                                {p.value}
                              </text>
                              <text
                                x={cx}
                                y={232}
                                textAnchor="middle"
                                fontSize={10}
                                fill="#475569"
                              >
                                {p.sampleLabel}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}
          </div>

          <div className="rounded-2xl glass-card p-5 space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Process Checkpoints
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {draft.controlPoints.map((cp) => (
                <div
                  key={cp.id}
                  className="p-2.5 rounded-xl glass-input flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {cp.sampleLabel}
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {cp.value}{cp.unit}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        controlPoints: draft.controlPoints.filter((x) => x.id !== cp.id),
                      })
                    }
                    className="p-1 text-slate-500 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-white/35 dark:border-white/10 flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Sample label (e.g. RC-3)"
                value={newPoint.sampleLabel}
                onChange={(e) => setNewPoint({ ...newPoint, sampleLabel: e.target.value })}
                className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Value (${draft.controlUnit})`}
                value={newPoint.value}
                onChange={(e) => setNewPoint({ ...newPoint, value: e.target.value })}
                className="w-32 px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newPoint.sampleLabel.trim() || newPoint.value === '') return;
                  const pt: ControlPointItem = {
                    id: `cp_${Date.now()}`,
                    sampleLabel: newPoint.sampleLabel.trim(),
                    value: Number(newPoint.value),
                    unit: draft.controlUnit,
                  };
                  setDraft({ ...draft, controlPoints: [...draft.controlPoints, pt] });
                  setNewPoint({ sampleLabel: '', value: '' });
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Sample</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 3: QA CHECKLIST */}
      {activeTool === 'checklist' && (
        <div className="rounded-2xl glass-card p-5 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2 pr-3">Criterion</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Target Metric</th>
                  <th className="py-2 pr-3">Actual Result</th>
                  <th className="py-2 pr-3">Gate Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {draft.checklist.map((c) => (
                  <tr key={c.id} className="border-b border-white/30 dark:border-white/10">
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                      {c.criterion}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                      {c.category}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {c.targetMetric}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">
                      {c.actualResult}
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={c.status}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            checklist: draft.checklist.map((x) =>
                              x.id === c.id
                                ? { ...x, status: e.target.value as QualityCheckItem['status'] }
                                : x
                            ),
                          })
                        }
                        className={`px-2 py-1 text-xs font-semibold rounded glass-input ${
                          c.status === 'Pass'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : c.status === 'Fail'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <option value="Pass" className="bg-white dark:bg-slate-900">Pass</option>
                        <option value="Fail" className="bg-white dark:bg-slate-900">Fail</option>
                        <option value="Pending" className="bg-white dark:bg-slate-900">Pending</option>
                      </select>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            checklist: draft.checklist.filter((x) => x.id !== c.id),
                          })
                        }
                        className="p-1 text-slate-500 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2 border-t border-white/35 dark:border-white/10 grid grid-cols-1 md:grid-cols-5 gap-2">
            <input
              type="text"
              placeholder="QA criterion..."
              value={newCheck.criterion}
              onChange={(e) => setNewCheck({ ...newCheck, criterion: e.target.value })}
              className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <input
              type="text"
              placeholder="Target metric..."
              value={newCheck.targetMetric}
              onChange={(e) => setNewCheck({ ...newCheck, targetMetric: e.target.value })}
              className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <input
              type="text"
              placeholder="Actual result..."
              value={newCheck.actualResult}
              onChange={(e) => setNewCheck({ ...newCheck, actualResult: e.target.value })}
              className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newCheck.criterion.trim()) return;
                setDraft({
                  ...draft,
                  checklist: [
                    ...draft.checklist,
                    {
                      id: `qc_${Date.now()}`,
                      criterion: newCheck.criterion.trim(),
                      category: newCheck.category,
                      targetMetric: newCheck.targetMetric.trim() || '100%',
                      actualResult: newCheck.actualResult.trim() || 'Pending check',
                      status: 'Pending',
                    },
                  ],
                });
                setNewCheck({
                  criterion: '',
                  category: 'QA Gate',
                  targetMetric: '',
                  actualResult: '',
                });
              }}
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Gate</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
