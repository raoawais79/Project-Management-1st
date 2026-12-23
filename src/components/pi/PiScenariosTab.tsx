import { Activity, BarChart3, Scale, SlidersHorizontal } from 'lucide-react';
import type {
  PiComputedBundle,
  PiOfferFeasibilityStatus,
  PiProjectAnalysis,
  PiScenarioParameters,
} from '../../types/projectIntelligence';
import { formatPiCurrency } from '../../utils/piCatalog';

interface PiScenariosTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
}

function statusPillClass(status: PiOfferFeasibilityStatus): string {
  if (status === 'FINANCIALLY ACCEPTABLE') {
    return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200';
  }
  if (status === 'NEGOTIATION REQUIRED') {
    return 'bg-amber-500/15 text-amber-800 dark:text-amber-200';
  }
  if (status === 'FINANCIALLY UNACCEPTABLE') {
    return 'bg-rose-500/15 text-rose-800 dark:text-rose-200';
  }
  return 'bg-slate-500/15 text-slate-700 dark:text-slate-300';
}

export function PiScenariosTab({ analysis, computed, onSavePatch }: PiScenariosTabProps) {
  const curr = computed.financials.currency;
  const c = analysis.customScenario;
  const { scenarios, sensitivity, monteCarlo, negotiationScenarios } = computed;

  const updateCustom = (patch: Partial<PiScenarioParameters>) => {
    void onSavePatch({ customScenario: { ...c, ...patch } });
  };

  const maxHist = Math.max(...monteCarlo.histogram.map((b) => b.count), 1);
  const maxSwing = Math.max(...sensitivity.map((d) => d.swing), 1);

  return (
    <div className="space-y-5">
      {/* PART 8: 7 Deterministic What-If & Negotiation Scenarios (A–G) */}
      <div className="p-4 rounded-2xl glass-card border border-blue-500/25 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-blue-600" />
              <span>What-If &amp; Negotiation Scenarios (A–G) — Deterministic</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Exact rule-based commercial alternatives linked to your Client Offer, safe savings, and Weather/Ramadan/Holiday calendar. Separate from probabilistic Monte Carlo simulation below.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-800 dark:text-blue-200">
            Deterministic Model
          </span>
        </div>

        <table className="w-full text-xs tabular-nums">
          <thead>
            <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 pr-3">Scenario</th>
              <th className="py-2 px-2 text-right">Est. Cost</th>
              <th className="py-2 px-2 text-right">Offer / Price</th>
              <th className="py-2 px-2 text-right">Profit / Loss</th>
              <th className="py-2 px-2 text-right">Margin</th>
              <th className="py-2 px-2 text-right">Duration</th>
              <th className="py-2 px-2">Completion</th>
              <th className="py-2 pl-2">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/25 dark:divide-white/10">
            {negotiationScenarios.map((ns) => (
              <tr key={ns.code} className="hover:bg-white/25 dark:hover:bg-white/5 align-top">
                <td className="py-2 pr-2 font-mono font-bold text-blue-700 dark:text-blue-300">
                  {ns.code}
                </td>
                <td className="py-2 pr-3 min-w-[200px]">
                  <div className="font-semibold text-slate-950 dark:text-white">{ns.name}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{ns.description}</div>
                  <div className="text-[10px] text-slate-600 dark:text-slate-300 italic mt-0.5">{ns.riskNote}</div>
                </td>
                <td className="py-2 px-2 text-right whitespace-nowrap">{formatPiCurrency(ns.estimatedCost, curr)}</td>
                <td className="py-2 px-2 text-right whitespace-nowrap">
                  {ns.offeredOrTargetPrice !== null ? formatPiCurrency(ns.offeredOrTargetPrice, curr) : 'Not entered'}
                </td>
                <td
                  className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${
                    ns.expectedProfit === null
                      ? 'text-slate-500'
                      : ns.expectedProfit >= 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {ns.expectedProfit !== null ? formatPiCurrency(ns.expectedProfit, curr) : '—'}
                </td>
                <td className="py-2 px-2 text-right whitespace-nowrap">
                  {ns.profitMarginPct !== null ? `${ns.profitMarginPct}%` : '—'}
                </td>
                <td className="py-2 px-2 text-right whitespace-nowrap">{ns.durationDays}d</td>
                <td className="py-2 px-2 whitespace-nowrap">{ns.completionDate}</td>
                <td className="py-2 pl-2 whitespace-nowrap">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${statusPillClass(ns.feasibilityStatus)}`}>
                    {ns.feasibilityStatus === 'FINANCIALLY ACCEPTABLE'
                      ? 'ACCEPTABLE'
                      : ns.feasibilityStatus === 'NEGOTIATION REQUIRED'
                        ? 'NEGOTIATE'
                        : ns.feasibilityStatus === 'FINANCIALLY UNACCEPTABLE'
                          ? 'UNACCEPTABLE'
                          : 'INCOMPLETE'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Side-by-side Financial Sensitivity Scenario Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {scenarios.map((s) => (
          <div
            key={s.key}
            className={`p-4 rounded-2xl glass-card space-y-2 ${
              s.key === 'custom' ? 'border border-indigo-500/50 bg-indigo-500/8' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{s.params.name}</h4>
              <span className="text-[10px] uppercase tracking-wider text-slate-500">{s.key}</span>
            </div>
            <div className={`text-xl font-bold tabular-nums ${s.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
              {formatPiCurrency(s.netProfit, curr)}
            </div>
            <div className="text-[10px] text-slate-500 tabular-nums">
              Net Profit ({s.deltaProfit >= 0 ? '+' : ''}{formatPiCurrency(s.deltaProfit, curr)} vs base)
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums pt-1 border-t border-white/30 dark:border-white/10">
              <div>Budget: <strong>{formatPiCurrency(s.totalBudget, curr)}</strong></div>
              <div>ROI: <strong>{s.roiPct !== null ? `${s.roiPct}%` : '—'}</strong></div>
              <div>NPV: <strong>{formatPiCurrency(s.npv, curr)}</strong></div>
              <div>Duration: <strong>{s.projectDurationDays}d</strong></div>
              <div>Break-Even: <strong>{formatPiCurrency(s.breakEvenRevenue, curr)}</strong></div>
              <div>Δ Budget: <strong>{s.deltaBudgetPct > 0 ? '+' : ''}{s.deltaBudgetPct}%</strong></div>
            </div>
          </div>
        ))}
      </div>

      {/* Custom Scenario Simulator Controls */}
      <div className="p-4 rounded-2xl glass-card space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          <span>Custom Scenario Simulator</span>
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Material Price Δ (%)', key: 'materialPriceDeltaPct' },
            { label: 'Labor Cost Δ (%)', key: 'laborCostDeltaPct' },
            { label: 'Project Delay (days)', key: 'delayDays' },
            { label: 'Revenue Δ (%)', key: 'revenueDeltaPct' },
            { label: 'Weather Disruption (d)', key: 'weatherDisruptionDays' },
            { label: `Equipment Failure (${curr})`, key: 'equipmentFailureCost' },
            { label: 'Productivity Δ (%)', key: 'workforceProductivityDeltaPct' },
            { label: 'FX Fluctuation (%)', key: 'currencyFluctuationPct' },
            { label: 'Inflation Δ (%)', key: 'inflationDeltaPct' },
          ].map((ctrl) => (
            <label key={ctrl.key} className="block space-y-1">
              <span className="text-[11px] text-slate-600 dark:text-slate-300">{ctrl.label}</span>
              <input
                type="number"
                step="any"
                value={Number(c[ctrl.key as keyof PiScenarioParameters] ?? 0)}
                onChange={(e) =>
                  updateCustom({ [ctrl.key]: Number(e.target.value) || 0 } as Partial<PiScenarioParameters>)
                }
                className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Probabilistic Sensitivity & Monte Carlo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl glass-card space-y-3">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-blue-600" />
            <span>Sensitivity Tornado Analysis</span>
          </h4>
          <div className="space-y-3 text-xs">
            {sensitivity.map((d) => {
              const widthPct = Math.max(8, Math.round((d.swing / maxSwing) * 100));
              return (
                <div key={d.driver} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800 dark:text-slate-100">{d.driver}</span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      Swing: {formatPiCurrency(d.swing, curr)}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-white/35 dark:bg-white/10 overflow-hidden flex">
                    <div
                      className="h-full bg-gradient-to-r from-rose-500 via-slate-400 to-emerald-500 rounded-full"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                    <span>{d.lowLabel}: {formatPiCurrency(d.lowProfit, curr)}</span>
                    <span>{d.highLabel}: {formatPiCurrency(d.highProfit, curr)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 rounded-2xl glass-card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              <span>Monte Carlo Simulation ({monteCarlo.iterations} runs) — Probabilistic</span>
            </h4>
            <span className="text-[10px] font-mono text-slate-500">Seed {monteCarlo.seed}</span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Profit P10</div>
              <div className="font-bold">{formatPiCurrency(monteCarlo.profitP10, curr)}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Profit P50</div>
              <div className="font-bold text-blue-700 dark:text-blue-300">{formatPiCurrency(monteCarlo.profitP50, curr)}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">P(NPV &gt; 0)</div>
              <div className="font-bold text-emerald-700 dark:text-emerald-300">{monteCarlo.probabilityPositiveNpvPct}%</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">P(≤ +10% Budget)</div>
              <div className="font-bold">{monteCarlo.probabilityWithinBudgetPct}%</div>
            </div>
          </div>

          <div className="h-36 flex items-end gap-1 pt-2 px-1">
            {monteCarlo.histogram.map((bin, idx) => (
              <div key={idx} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t ${bin.min >= 0 ? 'bg-emerald-500/80' : 'bg-rose-500/75'}`}
                    style={{ height: `${Math.max(4, Math.round((bin.count / maxHist) * 100))}%` }}
                    title={`${formatPiCurrency(bin.min, curr)} to ${formatPiCurrency(bin.max, curr)}: ${bin.count} runs`}
                  />
                </div>
                <div className="text-[9px] text-slate-500 truncate w-full text-center tabular-nums">
                  {bin.label}
                </div>
              </div>
            ))}
          </div>

          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            {monteCarlo.distributionNote}
          </p>
        </div>
      </div>
    </div>
  );
}
