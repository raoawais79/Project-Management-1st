import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type {
  PiComputedBundle,
  PiFinancialAssumptions,
  PiOfferInputUnit,
  PiProjectAnalysis,
} from '../../types/projectIntelligence';
import {
  formatPiCurrency,
  formatSouthAsianUnit,
  offerUnitMultiplier,
  PI_CURRENCIES,
  PI_PROVENANCE_META,
} from '../../utils/piCatalog';
import { getDefaultClientOfferConfig } from '../../utils/piConstructionIntel';

interface PiFinancialsTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
  onRefreshFx: (currency: string) => Promise<void>;
  busyAction: string | null;
}

export function PiFinancialsTab({
  analysis,
  computed,
  onSavePatch,
  onRefreshFx,
  busyAction,
}: PiFinancialsTabProps) {
  const a = analysis.financialAssumptions;
  const f = computed.financials;
  const ofr = computed.offerFeasibility;
  const curr = f.currency;
  const fxProv = PI_PROVENANCE_META[a.exchangeRateProvenance] || PI_PROVENANCE_META.estimated_market;
  const offerCfg = getDefaultClientOfferConfig(analysis);
  const unitMult = offerUnitMultiplier(offerCfg.inputUnit);
  const offerInputVal =
    offerCfg.offeredPrice === null ? '' : String(Number((offerCfg.offeredPrice / unitMult).toFixed(4)));
  const hasRevenueEntered = ofr.revenueState !== 'not_entered' && ofr.revenueState !== 'missing_revenue';

  const update = (patch: Partial<PiFinancialAssumptions>) => {
    void onSavePatch({ financialAssumptions: { ...a, ...patch } });
  };

  const updateOffer = (patch: Partial<typeof offerCfg>) => {
    update({ clientOffer: { ...offerCfg, ...patch } });
  };

  const numInput = (label: string, key: keyof PiFinancialAssumptions, suffix = '') => (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
        {label} {suffix ? `(${suffix})` : ''}
      </span>
      <input
        type="number"
        step="any"
        value={Number(a[key] ?? 0)}
        onChange={(e) => update({ [key]: Number(e.target.value) || 0 } as Partial<PiFinancialAssumptions>)}
        className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
      />
    </label>
  );

  const statusTone =
    ofr.status === 'FINANCIALLY ACCEPTABLE'
      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
      : ofr.status === 'NEGOTIATION REQUIRED'
        ? 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
        : ofr.status === 'FINANCIALLY UNACCEPTABLE'
          ? 'bg-rose-500/15 border-rose-500/40 text-rose-900 dark:text-rose-200'
          : 'bg-slate-500/12 border-slate-400/40 text-slate-800 dark:text-slate-200';
  const StatusIcon =
    ofr.status === 'FINANCIALLY ACCEPTABLE'
      ? CheckCircle2
      : ofr.status === 'NEGOTIATION REQUIRED'
        ? AlertTriangle
        : ofr.status === 'FINANCIALLY UNACCEPTABLE'
          ? XCircle
          : Info;

  return (
    <div className="space-y-5">
      {/* Client Offer vs. Construction Cost Feasibility (A–M) */}
      <div className="p-4 rounded-2xl glass-card space-y-4 border border-blue-500/25">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">
              Client Offer &amp; Commercial Feasibility (A–M Breakdown)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Blank offer stays &quot;Not Entered&quot; (never silently zero). Indicative unaccepted offers are separated from signed contracts.
            </p>
          </div>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${statusTone}`}>
            <StatusIcon className="w-3.5 h-3.5" />
            {ofr.status}
          </span>
        </div>

        <div className={`p-3 rounded-xl border text-xs ${statusTone}`}>
          <strong>Verdict:</strong> {ofr.statusReason}
          {ofr.missingItems.length > 0 && (
            <ul className="list-disc pl-4 mt-1 space-y-0.5 opacity-90">
              {ofr.missingItems.map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Input Unit</span>
            <select
              value={offerCfg.inputUnit}
              onChange={(e) => updateOffer({ inputUnit: e.target.value as PiOfferInputUnit })}
              className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
            >
              <option value="rupees" className="text-slate-900">Full Amount ({curr})</option>
              <option value="thousands" className="text-slate-900">Thousands (×1,000)</option>
              <option value="lakhs" className="text-slate-900">Lakhs (×100,000)</option>
              <option value="crores" className="text-slate-900">Crores (×10,000,000)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Client Max Offer ({offerCfg.inputUnit})
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={offerInputVal}
              onChange={(e) => {
                const raw = e.target.value.trim();
                updateOffer({
                  offeredPrice: raw === '' ? null : Math.max(0, Number(raw) * unitMult),
                });
              }}
              placeholder="Not entered"
              className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Tax Mode</span>
            <select
              value={offerCfg.taxMode}
              onChange={(e) => updateOffer({ taxMode: e.target.value as 'exclusive' | 'inclusive' })}
              className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
            >
              <option value="exclusive" className="text-slate-900">Tax Exclusive</option>
              <option value="inclusive" className="text-slate-900">Tax Inclusive</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Target Profit Margin (%)</span>
            <input
              type="number"
              min={0}
              max={85}
              step="any"
              value={offerCfg.targetProfitMarginPct}
              onChange={(e) => updateOffer({ targetProfitMarginPct: Math.max(0, Math.min(85, Number(e.target.value) || 0)) })}
              className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Min. Acceptable Margin (%)</span>
            <input
              type="number"
              min={0}
              max={85}
              step="any"
              value={offerCfg.minAcceptableMarginPct}
              onChange={(e) => updateOffer({ minAcceptableMarginPct: Math.max(0, Math.min(85, Number(e.target.value) || 0)) })}
              className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-200">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={offerCfg.isApprovedContract}
              onChange={(e) => updateOffer({ isApprovedContract: e.target.checked })}
            />
            <span>Approved signed contract (unchecked = indicative offer)</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={offerCfg.includeWeatherRamadanHolidayCosts}
              onChange={(e) => updateOffer({ includeWeatherRamadanHolidayCosts: e.target.checked })}
            />
            <span>Include Weather / Ramadan / Holiday costs</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={offerCfg.includeRiskExposure}
              onChange={(e) => updateOffer({ includeRiskExposure: e.target.checked })}
            />
            <span>Include weighted Risk Exposure</span>
          </label>
        </div>

        {/* A-M Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
                <th className="py-1.5 pr-3 w-10">Ref</th>
                <th className="py-1.5 pr-3">Metric</th>
                <th className="py-1.5 px-3 text-right">Value</th>
                <th className="py-1.5 pl-3 text-right">Formatted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/25 dark:divide-white/10">
              {[
                ['A', 'Client Maximum Offered Price', ofr.clientOfferedPrice !== null ? formatPiCurrency(ofr.clientOfferedPrice, curr) : 'Not Entered', ofr.clientOfferedPrice !== null ? formatSouthAsianUnit(ofr.clientOfferedPrice, curr) : '—'],
                ['B', 'Base Estimated Project Cost', formatPiCurrency(ofr.baseEstimatedCost, curr), formatSouthAsianUnit(ofr.baseEstimatedCost, curr)],
                ['C', 'Weather / Ramadan / Holiday Cost', formatPiCurrency(ofr.weatherRamadanHolidayCost, curr), formatSouthAsianUnit(ofr.weatherRamadanHolidayCost, curr)],
                ['D', 'Contingency Reserve (included in B)', formatPiCurrency(ofr.contingencyAmount, curr), formatSouthAsianUnit(ofr.contingencyAmount, curr)],
                ['E', 'Total Expected Delivery Cost (B + C + M)', formatPiCurrency(ofr.totalExpectedDeliveryCost, curr), formatSouthAsianUnit(ofr.totalExpectedDeliveryCost, curr)],
                ['F', 'Expected Profit / Loss (A − E)', ofr.expectedProfit !== null ? formatPiCurrency(ofr.expectedProfit, curr) : 'Awaiting Offer', ofr.expectedProfit !== null ? formatSouthAsianUnit(ofr.expectedProfit, curr) : '—'],
                ['G', 'Profit Margin % (Profit / Offer × 100)', ofr.profitMarginPct !== null ? `${ofr.profitMarginPct}%` : '—', `Target ${offerCfg.targetProfitMarginPct}%`],
                ['H', 'Return on Cost % (Profit / Total Cost × 100)', ofr.returnOnCostPct !== null ? `${ofr.returnOnCostPct}%` : '—', '—'],
                ['I', 'Break-Even Price (= Total Delivery Cost)', formatPiCurrency(ofr.breakEvenPrice, curr), formatSouthAsianUnit(ofr.breakEvenPrice, curr)],
                ['J', 'Minimum Acceptable Price (E + Required Profit)', formatPiCurrency(ofr.minimumAcceptablePrice, curr), formatSouthAsianUnit(ofr.minimumAcceptablePrice, curr)],
                ['K', 'Offer Gap vs. Min. Acceptable (A − J)', ofr.offerGap !== null ? formatPiCurrency(ofr.offerGap, curr) : '—', ofr.offerGap !== null ? formatSouthAsianUnit(ofr.offerGap, curr) : '—'],
                ['L', 'Required Cost Reduction / Price Increase', ofr.requiredCostReduction !== null ? formatPiCurrency(ofr.requiredCostReduction, curr) : '—', ofr.requiredCostReduction !== null ? formatSouthAsianUnit(ofr.requiredCostReduction, curr) : '—'],
                ['M', 'Risk Exposure Included in Delivery Cost', formatPiCurrency(ofr.riskExposureCost, curr), offerCfg.includeRiskExposure ? 'Included' : 'Excluded'],
              ].map(([ref, label, val, sub]) => (
                <tr key={ref} className={ref === 'E' || ref === 'F' || ref === 'J' ? 'font-semibold text-slate-950 dark:text-white' : ''}>
                  <td className="py-1.5 pr-3 font-mono text-slate-500">{ref}</td>
                  <td className="py-1.5 pr-3">{label}</td>
                  <td className="py-1.5 px-3 text-right">{val}</td>
                  <td className="py-1.5 pl-3 text-right text-slate-500 dark:text-slate-400">{sub}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Currency & Assumptions */}
      <div className="p-4 rounded-2xl glass-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-blue-600" />
              <span>Deterministic Financial Engine &amp; Assumptions</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Decimal arithmetic only — AI never calculates or invents financial results. All metrics recalculate immediately.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={a.currency}
              onChange={(e) => void onRefreshFx(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            >
              {PI_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code} className="text-slate-900">
                  {c.code}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busyAction === 'fx'}
              onClick={() => void onRefreshFx(a.currency)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-blue-600 text-white text-xs font-medium hover:opacity-90 disabled:opacity-60"
            >
              {busyAction === 'fx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Live FX</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <span className={`px-2 py-0.5 rounded border font-medium ${fxProv.className}`}>
            {fxProv.short}
          </span>
          <span className="tabular-nums">
            1 USD = <strong>{a.exchangeRateToUsd} {a.currency}</strong>
          </span>
          <span>· {a.exchangeRateSource} ({a.exchangeRateDate})</span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <input
            id="pi_fin_comm"
            type="checkbox"
            checked={a.isCommercial}
            onChange={(e) => update({ isCommercial: e.target.checked })}
          />
          <label htmlFor="pi_fin_comm" className="text-slate-800 dark:text-slate-200">
            Commercial revenue model (uncheck for non-commercial cost savings / benefit model)
          </label>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {a.isCommercial ? (
            <>
              {numInput('Expected Revenue', 'expectedRevenue', curr)}
              {numInput('Expected Units', 'expectedUnits')}
              {numInput('Unit Price', 'unitPrice', curr)}
              {numInput('Variable Cost / Unit', 'variableCostPerUnit', curr)}
            </>
          ) : (
            numInput('Annual Cost Savings / Benefit', 'annualBenefitOrSavings', curr)
          )}
          {numInput('Horizon', 'projectHorizonYears', 'years')}
          {numInput('Discount Rate', 'discountRatePercent', '%')}
          {numInput('Inflation Rate', 'inflationRatePercent', '%')}
          {numInput('Admin Overhead', 'adminPercent', '%')}
          {numInput('Taxes', 'taxPercent', '%')}
          {numInput('Insurance', 'insurancePercent', '%')}
          {numInput('Financing Cost', 'financingPercent', '%')}
          {numInput('Contingency Reserve', 'contingencyPercent', '%')}
          {numInput('Unexpected Buffer', 'unexpectedExpensePercent', '%')}
          {numInput('Transport Allowance', 'transportationAllowance', curr)}
        </div>
      </div>

      {/* Key Financial Indicators */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {[
          { k: 'Initial Investment', v: formatPiCurrency(f.initialInvestment, curr) },
          { k: 'Total Project Cost', v: formatPiCurrency(f.totalProjectCost, curr) },
          {
            k: f.isCommercial ? 'Expected Revenue' : 'Total Benefits',
            v: hasRevenueEntered ? formatPiCurrency(f.expectedRevenueOrBenefit, curr) : 'Not entered',
          },
          {
            k: 'Gross Profit',
            v: hasRevenueEntered ? formatPiCurrency(f.grossProfit, curr) : '—',
            sub: hasRevenueEntered && f.grossProfitMarginPct !== null ? `${f.grossProfitMarginPct}% margin` : undefined,
          },
          {
            k: 'Net Profit / Value',
            v: hasRevenueEntered ? formatPiCurrency(f.netProfit, curr) : '—',
            sub: hasRevenueEntered && f.netProfitMarginPct !== null ? `${f.netProfitMarginPct}% margin` : undefined,
          },
          { k: 'ROI', v: hasRevenueEntered && f.roiPct !== null ? `${f.roiPct}%` : '—' },
          {
            k: 'Break-Even Revenue',
            v: formatPiCurrency(f.breakEvenRevenue, curr),
            sub: f.breakEvenUnits !== null ? `${f.breakEvenUnits.toLocaleString()} units` : undefined,
          },
          { k: 'Payback Period', v: hasRevenueEntered && f.paybackPeriodYears !== null ? `${f.paybackPeriodYears} yrs` : '—' },
          { k: 'NPV', v: hasRevenueEntered ? formatPiCurrency(f.npv, curr) : '—' },
          {
            k: 'IRR / Prof. Index',
            v: hasRevenueEntered && f.irrPct !== null ? `${f.irrPct}%` : '—',
            sub: hasRevenueEntered && f.profitabilityIndex !== null ? `PI: ${f.profitabilityIndex}` : undefined,
          },
        ].map((item) => (
          <div key={item.k} className="p-3.5 rounded-xl glass-card space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{item.k}</div>
            <div className="text-base font-bold tabular-nums text-slate-950 dark:text-white">{item.v}</div>
            {item.sub && <div className="text-[10px] text-slate-500 tabular-nums">{item.sub}</div>}
          </div>
        ))}
      </div>

      {/* Cost Breakdown & Cash Flow */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl glass-card space-y-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Full Project Cost Breakdown
          </h4>
          <table className="w-full text-xs tabular-nums">
            <tbody className="divide-y divide-white/25 dark:divide-white/10">
              {[
                ['Direct Materials', f.costs.directMaterials],
                ['Labor & Workforce', f.costs.laborAndWorkforce],
                ['Equipment', f.costs.equipment],
                ['Machinery', f.costs.machinery],
                ['Technology & Software', f.costs.technologyAndSoftware],
                ['Professional Services & Contractors', f.costs.professionalServicesAndContractors],
                ['Transportation & Freight', f.costs.transportation],
                ['Utilities & Operational', f.costs.utilitiesAndOperational],
                ['Licenses & Permissions', f.costs.licensesAndPermissions],
                ['Maintenance', f.costs.maintenance],
                ['Direct Subtotal', f.costs.subtotalDirect],
                ['Administrative Overhead', f.costs.administrative],
                ['Taxes & Duties', f.costs.taxesAndDuties],
                ['Insurance', f.costs.insurance],
                ['Financing Costs', f.costs.financing],
                ['Contingency Reserve', f.costs.contingency],
                ['Unexpected Expenses Buffer', f.costs.unexpectedExpenses],
                ['TOTAL PROJECT COST', f.costs.totalProjectCost],
              ].map(([label, val]) => {
                const isTotal = label === 'TOTAL PROJECT COST' || label === 'Direct Subtotal';
                return (
                  <tr key={label as string} className={isTotal ? 'font-bold text-slate-950 dark:text-white' : ''}>
                    <td className="py-1.5 pr-3">{label}</td>
                    <td className="py-1.5 text-right">{formatPiCurrency(val as number, curr)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="p-4 rounded-2xl glass-card space-y-3 overflow-x-auto">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Discounted Cash Flow Schedule
          </h4>
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
                <th className="py-1.5 pr-2">Period</th>
                <th className="py-1.5 px-2 text-right">Inflow</th>
                <th className="py-1.5 px-2 text-right">Outflow</th>
                <th className="py-1.5 px-2 text-right">Net CF</th>
                <th className="py-1.5 px-2 text-right">Disc. CF</th>
                <th className="py-1.5 pl-2 text-right">Cumul.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/25 dark:divide-white/10">
              {f.cashFlows.map((cf) => (
                <tr key={cf.period}>
                  <td className="py-1.5 pr-2 font-medium">{cf.label}</td>
                  <td className="py-1.5 px-2 text-right">{formatPiCurrency(cf.inflow, curr)}</td>
                  <td className="py-1.5 px-2 text-right">{formatPiCurrency(cf.outflow, curr)}</td>
                  <td className={`py-1.5 px-2 text-right font-semibold ${cf.netCashFlow >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {formatPiCurrency(cf.netCashFlow, curr)}
                  </td>
                  <td className="py-1.5 px-2 text-right">{formatPiCurrency(cf.discountedCashFlow, curr)}</td>
                  <td className="py-1.5 pl-2 text-right">{formatPiCurrency(cf.cumulativeCashFlow, curr)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pt-2 border-t border-white/25 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
            {f.breakdownNotes.map((n, i) => (
              <div key={i}>• {n}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
