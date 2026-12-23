import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  DollarSign,
  Info,
  ShieldAlert,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  PiComputedBundle,
  PiOfferFeasibilityStatus,
  PiOfferInputUnit,
  PiProjectAnalysis,
} from '../../types/projectIntelligence';
import {
  formatPiCurrency,
  formatSouthAsianUnit,
  offerUnitMultiplier,
} from '../../utils/piCatalog';
import { getDefaultClientOfferConfig } from '../../utils/piConstructionIntel';

interface PiDashboardTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onNavigateTab: (tab: string) => void;
  onSavePatch?: (patch: Partial<PiProjectAnalysis>, reason?: string, createVersion?: boolean) => Promise<void>;
}

function statusBadgeMeta(status: PiOfferFeasibilityStatus): {
  classes: string;
  Icon: typeof CheckCircle2;
} {
  if (status === 'FINANCIALLY ACCEPTABLE') {
    return {
      classes: 'bg-emerald-500/15 text-emerald-800 border-emerald-500/40 dark:text-emerald-200',
      Icon: CheckCircle2,
    };
  }
  if (status === 'NEGOTIATION REQUIRED') {
    return {
      classes: 'bg-amber-500/15 text-amber-800 border-amber-500/40 dark:text-amber-200',
      Icon: AlertTriangle,
    };
  }
  if (status === 'FINANCIALLY UNACCEPTABLE') {
    return {
      classes: 'bg-rose-500/15 text-rose-800 border-rose-500/40 dark:text-rose-200',
      Icon: XCircle,
    };
  }
  return {
    classes: 'bg-slate-500/15 text-slate-700 border-slate-400/40 dark:text-slate-200',
    Icon: Info,
  };
}

export function PiDashboardTab({ analysis, computed, onNavigateTab, onSavePatch }: PiDashboardTabProps) {
  const {
    financials: f,
    schedule,
    workforceScenarios,
    riskSummary,
    scenarios,
    constructionImpact: ci,
    offerFeasibility: ofr,
  } = computed;
  const curr = f.currency;
  const activeWf =
    workforceScenarios.find((w) => w.key === analysis.selectedWorkforceScenario) ||
    workforceScenarios[1];
  const offerCfg = getDefaultClientOfferConfig(analysis);
  const unitMult = offerUnitMultiplier(offerCfg.inputUnit);
  const badge = statusBadgeMeta(ofr.status);
  const BadgeIcon = badge.Icon;

  const updateOfferInline = (patch: Partial<typeof offerCfg>) => {
    if (!onSavePatch) return;
    void onSavePatch({
      financialAssumptions: {
        ...analysis.financialAssumptions,
        clientOffer: {
          ...offerCfg,
          ...patch,
        },
      },
    });
  };

  const offerDisplayVal =
    offerCfg.offeredPrice === null ? '' : String(Number((offerCfg.offeredPrice / unitMult).toFixed(4)));

  const weatherAdjustedDays = ci.baselineDurationDays + ci.combinedDelayDays;
  const hasRevenueEntered = ofr.revenueState !== 'not_entered' && ofr.revenueState !== 'missing_revenue';

  const costSlices = [
    { label: 'Materials', value: f.costs.directMaterials, color: 'bg-blue-600' },
    { label: 'Workforce', value: f.costs.laborAndWorkforce, color: 'bg-indigo-600' },
    { label: 'Equipment', value: f.costs.equipment + f.costs.machinery, color: 'bg-cyan-600' },
    { label: 'Tech / SW', value: f.costs.technologyAndSoftware, color: 'bg-emerald-600' },
    { label: 'Services', value: f.costs.professionalServicesAndContractors, color: 'bg-amber-500' },
    {
      label: 'Overheads & Res.',
      value:
        f.costs.administrative +
        f.costs.taxesAndDuties +
        f.costs.insurance +
        f.costs.financing +
        f.costs.contingency +
        f.costs.unexpectedExpenses +
        f.costs.transportation +
        f.costs.utilitiesAndOperational +
        f.costs.licensesAndPermissions +
        f.costs.maintenance,
      color: 'bg-slate-500',
    },
  ].filter((s) => s.value > 0);
  const maxCost = Math.max(...costSlices.map((s) => s.value), 1);

  const cfMaxAbs = Math.max(
    ...f.cashFlows.map((c) => Math.max(Math.abs(c.netCashFlow), Math.abs(c.cumulativeCashFlow))),
    1
  );

  const tenKpis: Array<{
    label: string;
    value: string;
    sub: string;
    tab: string;
    tone?: string;
  }> = [
    {
      label: 'Client Offered Price',
      value:
        ofr.clientOfferedPrice !== null
          ? formatSouthAsianUnit(ofr.clientOfferedPrice, curr)
          : 'Not Entered',
      sub:
        ofr.revenueState === 'approved_contract'
          ? 'Approved contract'
          : ofr.revenueState === 'indicative_offer'
            ? 'Indicative offer (unaccepted)'
            : ofr.revenueState === 'confirmed_zero'
              ? 'Confirmed zero'
              : 'Enter offer to evaluate',
      tab: 'financials',
    },
    {
      label: 'Est. Delivery Cost',
      value: formatSouthAsianUnit(ofr.totalExpectedDeliveryCost, curr),
      sub: `Base ${formatSouthAsianUnit(ofr.baseEstimatedCost, curr)}`,
      tab: 'financials',
    },
    {
      label: 'Expected Profit / Loss',
      value:
        ofr.expectedProfit !== null
          ? formatSouthAsianUnit(ofr.expectedProfit, curr)
          : 'Awaiting Offer',
      sub:
        ofr.returnOnCostPct !== null
          ? `RoC ${ofr.returnOnCostPct}%`
          : 'No -100% distortion',
      tone:
        ofr.expectedProfit === null
          ? 'text-slate-600 dark:text-slate-300'
          : ofr.expectedProfit >= 0
            ? 'text-emerald-700 dark:text-emerald-300'
            : 'text-rose-700 dark:text-rose-300',
      tab: 'financials',
    },
    {
      label: 'Expected Profit Margin',
      value: ofr.profitMarginPct !== null ? `${ofr.profitMarginPct}%` : '—',
      sub: `Target ${offerCfg.targetProfitMarginPct}%`,
      tone:
        ofr.profitMarginPct === null
          ? undefined
          : ofr.profitMarginPct >= offerCfg.targetProfitMarginPct
            ? 'text-emerald-700 dark:text-emerald-300'
            : ofr.profitMarginPct >= 0
              ? 'text-amber-700 dark:text-amber-300'
              : 'text-rose-700 dark:text-rose-300',
      tab: 'financials',
    },
    {
      label: 'Min. Acceptable Price',
      value: formatSouthAsianUnit(ofr.minimumAcceptablePrice, curr),
      sub: `Break-even ${formatSouthAsianUnit(ofr.breakEvenPrice, curr)}`,
      tab: 'financials',
    },
    {
      label: 'Offer Feasibility Status',
      value:
        ofr.status === 'FINANCIALLY ACCEPTABLE'
          ? 'ACCEPTABLE'
          : ofr.status === 'NEGOTIATION REQUIRED'
            ? 'NEGOTIATE'
            : ofr.status === 'FINANCIALLY UNACCEPTABLE'
              ? 'UNACCEPTABLE'
              : 'INCOMPLETE',
      sub: ofr.offerGap !== null ? `Gap ${formatSouthAsianUnit(ofr.offerGap, curr)}` : 'Missing offer/cost',
      tone:
        ofr.status === 'FINANCIALLY ACCEPTABLE'
          ? 'text-emerald-700 dark:text-emerald-300'
          : ofr.status === 'NEGOTIATION REQUIRED'
            ? 'text-amber-700 dark:text-amber-300'
            : ofr.status === 'FINANCIALLY UNACCEPTABLE'
              ? 'text-rose-700 dark:text-rose-300'
              : 'text-slate-600 dark:text-slate-300',
      tab: 'optimizations',
    },
    {
      label: 'Weather-Adjusted Duration',
      value: `${weatherAdjustedDays}d`,
      sub: `Base ${ci.baselineDurationDays}d (+${ci.combinedDelayDays}d)`,
      tab: 'location',
    },
    {
      label: 'Weather / Ramadan / Hol.',
      value: `+${ci.combinedDelayDays}d`,
      sub: `${ci.overlapDaysSaved}d overlaps removed`,
      tab: 'location',
    },
    {
      label: 'Additional Risk Cost',
      value: formatSouthAsianUnit(ci.totalAdditionalCost + riskSummary.totalExposure, curr),
      sub: `Calendar ${formatSouthAsianUnit(ci.totalAdditionalCost, curr)}`,
      tab: 'risks',
    },
    {
      label: 'Est. Final Completion',
      value: ci.revisedEndDate || '—',
      sub: `Baseline ${ci.baselineEndDate || '—'}`,
      tab: 'schedule',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Client Offer & Project Feasibility Interactive Card */}
      <div className="p-4 rounded-2xl glass-card border border-blue-500/25 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                Client Offer &amp; Project Feasibility
              </h3>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${badge.classes}`}>
                <BadgeIcon className="w-3 h-3" />
                {ofr.status}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-white/50 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                {ofr.revenueState === 'approved_contract'
                  ? 'Approved Contract'
                  : ofr.revenueState === 'indicative_offer'
                    ? 'Indicative Offer (Not Guaranteed Revenue)'
                    : ofr.revenueState === 'confirmed_zero'
                      ? 'Confirmed Zero Revenue'
                      : 'Client Offer Not Entered'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{ofr.statusReason}</p>
          </div>
          {onSavePatch && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={offerCfg.inputUnit}
                onChange={(e) => updateOfferInline({ inputUnit: e.target.value as PiOfferInputUnit })}
                className="px-2 py-1.5 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                aria-label="Client offer input unit"
              >
                <option value="rupees" className="text-slate-900">Full ({curr})</option>
                <option value="thousands" className="text-slate-900">Thousands</option>
                <option value="lakhs" className="text-slate-900">Lakhs</option>
                <option value="crores" className="text-slate-900">Crores</option>
              </select>
              <input
                type="number"
                min={0}
                step="any"
                value={offerDisplayVal}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  updateOfferInline({
                    offeredPrice: raw === '' ? null : Math.max(0, Number(raw) * unitMult),
                  });
                }}
                placeholder={`Max client offer (${offerCfg.inputUnit})`}
                className="w-48 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
              />
              <button
                type="button"
                onClick={() => onNavigateTab('financials')}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                A–M Analysis
              </button>
            </div>
          )}
        </div>
        {ofr.clientOfferedPrice !== null && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums pt-2 border-t border-white/30 dark:border-white/10">
            <span>Offer: <strong>{formatPiCurrency(ofr.clientOfferedPrice, curr)}</strong></span>
            <span>Delivery Cost: <strong>{formatPiCurrency(ofr.totalExpectedDeliveryCost, curr)}</strong></span>
            <span>Profit/Loss: <strong className={(ofr.expectedProfit ?? 0) >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}>{formatPiCurrency(ofr.expectedProfit, curr)}</strong></span>
            <span>Margin: <strong>{ofr.profitMarginPct ?? '—'}%</strong></span>
            <span>RoC: <strong>{ofr.returnOnCostPct ?? '—'}%</strong></span>
            <span>Min Acceptable: <strong>{formatPiCurrency(ofr.minimumAcceptablePrice, curr)}</strong></span>
            {ofr.requiredCostReduction !== null && ofr.requiredCostReduction > 0 && (
              <span className="text-amber-700 dark:text-amber-300">
                Required Cost Cut / Price Lift: <strong>{formatPiCurrency(ofr.requiredCostReduction, curr)}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* 10 Clickable Decision KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {tenKpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigateTab(kpi.tab)}
            className="text-left p-3.5 rounded-xl glass-card hover:bg-white/60 dark:hover:bg-white/14 transition-colors space-y-1"
          >
            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {kpi.label}
            </div>
            <div className={`text-base font-bold tabular-nums truncate ${kpi.tone || 'text-slate-950 dark:text-white'}`}>
              {kpi.value}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {kpi.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Warnings */}
      {(f.warnings.length > 0 || !hasRevenueEntered) && (
        <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-200 text-xs space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Model Completeness Notices</span>
          </div>
          {!hasRevenueEntered && (
            <div>
              • Client offer / expected revenue has not been entered yet. Profit and ROI show &quot;Awaiting Offer&quot; instead of misleading zero revenue / -100% loss.
            </div>
          )}
          {f.warnings.map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

      {/* Middle Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Cost Breakdown */}
        <div className="p-4 rounded-2xl glass-card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-blue-600" />
              <span>Cost Structure Breakdown</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('financials')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              Details
            </button>
          </div>
          {costSlices.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              Add requirements or generate an AI feasibility draft to visualize cost breakdown.
            </div>
          ) : (
            <div className="space-y-2.5">
              {costSlices.map((s) => {
                const pct = f.totalProjectCost > 0 ? Math.round((s.value / f.totalProjectCost) * 100) : 0;
                return (
                  <div key={s.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-700 dark:text-slate-200 font-medium">{s.label}</span>
                      <span className="text-slate-900 dark:text-white font-semibold">
                        {formatPiCurrency(s.value, curr)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/40 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${s.color}`}
                        style={{ width: `${Math.max(2, (s.value / maxCost) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cash Flow Projection */}
        <div className="p-4 rounded-2xl glass-card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Cash Flow Projection</span>
            </h3>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {hasRevenueEntered
                ? `IRR: ${f.irrPct !== null ? `${f.irrPct}%` : 'N/A'} · PI: ${f.profitabilityIndex ?? '—'}`
                : 'Awaiting revenue / client offer'}
            </span>
          </div>
          <div className="h-44 flex items-end gap-3 pt-4 pb-2 px-2">
            {f.cashFlows.map((cf) => {
              const heightPct = Math.max(6, Math.round((Math.abs(cf.netCashFlow) / cfMaxAbs) * 100));
              const isPos = cf.netCashFlow >= 0;
              return (
                <div key={cf.period} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5">
                  <div className="text-[10px] font-medium tabular-nums text-slate-600 dark:text-slate-300">
                    {formatPiCurrency(cf.netCashFlow, curr)}
                  </div>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-md ${
                        isPos ? 'bg-emerald-500/80' : 'bg-rose-500/75'
                      }`}
                      style={{ height: `${heightPct}%` }}
                      title={`Cumulative: ${formatPiCurrency(cf.cumulativeCashFlow, curr)}`}
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Y{cf.period}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom 3 Domain Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl glass-card space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Users className="w-4 h-4 text-indigo-600" />
              <span>Workforce ({activeWf?.label || 'Mixed'})</span>
            </h3>
            <button type="button" onClick={() => onNavigateTab('workforce')} className="text-[11px] text-blue-600 hover:underline">
              Compare 3
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Total Staff</div>
              <div className="font-bold text-slate-900 dark:text-white">{activeWf?.headcount ?? 0}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Loaded Cost</div>
              <div className="font-bold text-slate-900 dark:text-white">{formatPiCurrency(activeWf?.totalWorkforceCost ?? 0, curr)}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Quality Score</div>
              <div className="font-bold text-emerald-700 dark:text-emerald-300">{activeWf?.qualityScore ?? 0}/100</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Safety Score</div>
              <div className="font-bold text-blue-700 dark:text-blue-300">{activeWf?.safetyScore ?? 0}/100</div>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl glass-card space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-cyan-600" />
              <span>Schedule &amp; Critical Path</span>
            </h3>
            <button type="button" onClick={() => onNavigateTab('schedule')} className="text-[11px] text-blue-600 hover:underline">
              Open Gantt
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Total Tasks</div>
              <div className="font-bold text-slate-900 dark:text-white">{schedule.tasks.length}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Critical Tasks</div>
              <div className="font-bold text-rose-700 dark:text-rose-300">{schedule.criticalPathIds.length}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Weather / Cal. Delay</div>
              <div className="font-bold text-amber-700 dark:text-amber-300">+{ci.combinedDelayDays}d</div>
            </div>
            <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
              <div className="text-[10px] text-slate-500">Resource Conflicts</div>
              <div className="font-bold text-slate-900 dark:text-white">{schedule.resourceConflicts.length}</div>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl glass-card space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              <span>Risk Exposure Summary</span>
            </h3>
            <button type="button" onClick={() => onNavigateTab('risks')} className="text-[11px] text-blue-600 hover:underline">
              Heatmap
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5 text-center text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-rose-500/15 text-rose-800 dark:text-rose-200">
              <div className="text-sm font-bold">{riskSummary.critical}</div>
              <div className="text-[10px]">Critical</div>
            </div>
            <div className="p-2 rounded-lg bg-orange-500/15 text-orange-800 dark:text-orange-200">
              <div className="text-sm font-bold">{riskSummary.high}</div>
              <div className="text-[10px]">High</div>
            </div>
            <div className="p-2 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200">
              <div className="text-sm font-bold">{riskSummary.medium}</div>
              <div className="text-[10px]">Medium</div>
            </div>
            <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-200">
              <div className="text-sm font-bold">{riskSummary.low}</div>
              <div className="text-[10px]">Low</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            Weighted Exposure: <strong>{formatPiCurrency(riskSummary.totalExposure, curr)}</strong>
          </div>
        </div>
      </div>

      {/* Scenario Comparison Table */}
      <div className="p-4 rounded-2xl glass-card space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Scenario Comparison Matrix
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('scenarios')}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
          >
            Simulate &amp; Negotiation (A–G)
          </button>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
              <th className="py-2 pr-3 font-medium">Scenario</th>
              <th className="py-2 px-3 font-medium text-right">Budget</th>
              <th className="py-2 px-3 font-medium text-right">Revenue / Benefit</th>
              <th className="py-2 px-3 font-medium text-right">Net Profit</th>
              <th className="py-2 px-3 font-medium text-right">ROI</th>
              <th className="py-2 px-3 font-medium text-right">NPV</th>
              <th className="py-2 pl-3 font-medium text-right">Duration</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/30 dark:divide-white/10 tabular-nums">
            {scenarios.map((s) => (
              <tr key={s.key} className="hover:bg-white/25 dark:hover:bg-white/5">
                <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">
                  {s.params.name}
                </td>
                <td className="py-2 px-3 text-right">{formatPiCurrency(s.totalBudget, curr)}</td>
                <td className="py-2 px-3 text-right">
                  {hasRevenueEntered ? formatPiCurrency(s.expectedRevenue, curr) : 'Not entered'}
                </td>
                <td
                  className={`py-2 px-3 text-right font-semibold ${
                    !hasRevenueEntered
                      ? 'text-slate-500'
                      : s.netProfit >= 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {hasRevenueEntered ? formatPiCurrency(s.netProfit, curr) : '—'}
                </td>
                <td className="py-2 px-3 text-right">
                  {hasRevenueEntered && s.roiPct !== null ? `${s.roiPct}%` : '—'}
                </td>
                <td className="py-2 px-3 text-right">
                  {hasRevenueEntered ? formatPiCurrency(s.npv, curr) : '—'}
                </td>
                <td className="py-2 pl-3 text-right">{s.projectDurationDays}d</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
