import { AlertTriangle, CheckCircle2, ShieldCheck, TrendingDown } from 'lucide-react';
import type { PiComputedBundle, PiProjectAnalysis } from '../../types/projectIntelligence';
import { formatPiCurrency, formatSouthAsianUnit, PI_PROVENANCE_META } from '../../utils/piCatalog';

interface PiOptimizationsTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
}

export function PiOptimizationsTab({ analysis, computed }: PiOptimizationsTabProps) {
  const curr = computed.financials.currency;
  const ofr = computed.offerFeasibility;
  const totalSavings = ofr.verifiedSavingsAvailable + ofr.hypotheticalSavingsAvailable;
  const reqGap = ofr.requiredCostReduction ?? 0;
  const verifiedPct = reqGap > 0 ? Math.min(100, Math.round((ofr.verifiedSavingsAvailable / reqGap) * 100)) : 100;
  const totalPct = reqGap > 0 ? Math.min(100, Math.round((totalSavings / reqGap) * 100)) : 100;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="p-4 rounded-2xl glass-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4 text-emerald-600" />
            <span>Budget &amp; Profit Optimization Recommendations</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Ranked by financial benefit, practicality, and risk. Safety, legal compliance, and required quality are strictly preserved.
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Total Identified Savings</div>
          <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {formatPiCurrency(totalSavings, curr)}
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums">
            Verified: {formatSouthAsianUnit(ofr.verifiedSavingsAvailable, curr)} · Hypothetical: {formatSouthAsianUnit(ofr.hypotheticalSavingsAvailable, curr)}
          </div>
        </div>
      </div>

      {/* PART 4: Client Offer Gap Coverage Meter */}
      <div className="p-4 rounded-2xl glass-card border border-blue-500/25 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-950 dark:text-white">
            Client Offer Gap Coverage &amp; Viability Check
          </h4>
          {ofr.clientOfferedPrice === null ? (
            <span className="px-2 py-0.5 rounded bg-slate-500/15 text-slate-600 dark:text-slate-300 font-medium">
              Offer Not Entered
            </span>
          ) : ofr.viableAfterOptimizations ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Potentially Viable After Savings
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-800 dark:text-rose-200 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> Remains Unviable — Negotiation Required
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 tabular-nums">
          <div className="p-2.5 rounded-lg bg-white/35 dark:bg-white/5">
            <div className="text-[10px] text-slate-500">Required Cost Cut</div>
            <div className="font-bold text-slate-950 dark:text-white">
              {ofr.requiredCostReduction !== null ? formatPiCurrency(ofr.requiredCostReduction, curr) : '—'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-500/10">
            <div className="text-[10px] text-emerald-700 dark:text-emerald-300">Verified / Entered Savings</div>
            <div className="font-bold text-emerald-800 dark:text-emerald-200">
              {formatPiCurrency(ofr.verifiedSavingsAvailable, curr)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-500/10">
            <div className="text-[10px] text-amber-700 dark:text-amber-300">Hypothetical Savings (Verify)</div>
            <div className="font-bold text-amber-800 dark:text-amber-200">
              {formatPiCurrency(ofr.hypotheticalSavingsAvailable, curr)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/35 dark:bg-white/5">
            <div className="text-[10px] text-slate-500">Optimized Delivery Cost</div>
            <div className="font-bold text-slate-950 dark:text-white">
              {formatPiCurrency(ofr.optimizedDeliveryCost, curr)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/35 dark:bg-white/5">
            <div className="text-[10px] text-slate-500">Revised Profit / Margin</div>
            <div className="font-bold text-slate-950 dark:text-white">
              {ofr.revisedProfitAfterSavings !== null
                ? `${formatSouthAsianUnit(ofr.revisedProfitAfterSavings, curr)} (${ofr.revisedMarginAfterSavingsPct ?? '—'}%)`
                : '—'}
            </div>
          </div>
        </div>

        {reqGap > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
              <span>Gap Coverage vs. {formatPiCurrency(reqGap, curr)} required</span>
              <span>{verifiedPct}% verified · {totalPct}% incl. hypothetical</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/40 dark:bg-white/10 overflow-hidden flex">
              <div className="h-full bg-emerald-600" style={{ width: `${verifiedPct}%` }} />
              <div
                className="h-full bg-amber-400"
                style={{ width: `${Math.max(0, totalPct - verifiedPct)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {analysis.optimizations.length === 0 ? (
        <div className="p-8 rounded-2xl glass-card text-center text-xs text-slate-500">
          Add cost items, workforce roles, or run AI Analysis to generate ranked profit optimization recommendations.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from(new Map(analysis.optimizations.map((o) => [o.id, o])).values()).map((opt, idx) => {
            const prov = PI_PROVENANCE_META[opt.provenance] || PI_PROVENANCE_META.ai_prediction;
            const isVerified =
              opt.provenance === 'verified_external' ||
              opt.provenance === 'historical_data' ||
              opt.provenance === 'user_entered';
            return (
              <div key={`${opt.id}_${idx}`} className="p-4 rounded-2xl glass-card space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Rank #{opt.rank} · {opt.category} · {isVerified ? 'Verified/Entered' : 'Hypothetical'}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-950 dark:text-white mt-0.5">
                      {opt.title}
                    </h4>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      -{formatPiCurrency(opt.estimatedSavings, curr)}
                    </div>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${prov.className}`}>
                      {prov.short}
                    </span>
                  </div>
                </div>

                <div className="space-y-1 text-slate-700 dark:text-slate-300">
                  <div><strong>Proposed Change:</strong> {opt.proposedChange}</div>
                  <div><strong>Reason:</strong> {opt.reason}</div>
                  <div><strong>Financial Impact:</strong> {opt.financialImpact}</div>
                  <div><strong>Associated Risks:</strong> {opt.associatedRisks}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/30 dark:border-white/10 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-white/40 dark:bg-white/10">
                    Quality: <strong>{opt.qualityImpact}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/40 dark:bg-white/10 tabular-nums">
                    Time Impact: <strong>{opt.timeImpactDays > 0 ? `+${opt.timeImpactDays}` : opt.timeImpactDays}d</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/40 dark:bg-white/10">
                    Practicality: <strong>{opt.practicality}</strong>
                  </span>
                  {opt.complianceSafe && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-medium">
                      <ShieldCheck className="w-3 h-3" /> Compliance Safe
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
