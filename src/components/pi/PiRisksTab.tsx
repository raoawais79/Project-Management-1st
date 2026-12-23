import { ChevronDown, ChevronRight, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { Fragment, useState } from 'react';
import type {
  PiComputedBundle,
  PiProjectAnalysis,
  PiRiskCategory,
  PiRiskItem,
} from '../../types/projectIntelligence';
import { formatPiCurrency, PI_RISK_CATEGORIES } from '../../utils/piCatalog';
import { normalizePiRisk } from '../../utils/piRisk';

interface PiRisksTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
}

export function PiRisksTab({ analysis, computed, onSavePatch }: PiRisksTabProps) {
  const curr = computed.financials.currency;
  const { riskHeatmap, riskSummary } = computed;
  const [expandedId, setExpandedId] = useState<string | null>(analysis.risks[0]?.id || null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<PiRiskCategory>('Operational');
  const [newProb, setNewProb] = useState('3');
  const [newImpact, setNewImpact] = useState('3');
  const [newExposure, setNewExposure] = useState('5000');

  const updateRisk = (id: string, patch: Partial<PiRiskItem>) => {
    const next = analysis.risks.map((r) => (r.id === id ? normalizePiRisk({ ...r, ...patch }) : r));
    void onSavePatch({ risks: next });
  };

  const addRisk = () => {
    if (!newTitle.trim()) return;
    const p = Math.min(5, Math.max(1, Math.round(Number(newProb) || 3)));
    const im = Math.min(5, Math.max(1, Math.round(Number(newImpact) || 3)));
    const exp = Math.max(0, Number(newExposure) || 0);
    const created = normalizePiRisk({
      id: `pirisk_${Date.now().toString(36)}`,
      code: `RSK-${String(analysis.risks.length + 1).padStart(2, '0')}`,
      category: newCategory,
      title: newTitle.trim(),
      description: newTitle.trim(),
      probability: p,
      impact: im,
      riskScore: p * im,
      priority: 'Medium',
      financialExposure: exp,
      scheduleImpactDays: 7,
      responsiblePerson: analysis.basicInfo.owner || 'Project Manager',
      preventiveMeasures: 'Monitor risk triggers during weekly project review.',
      recoveryPlan: 'Activate contingency budget and escalate to sponsor.',
      provenance: 'user_entered',
      playbook: {
        whatCouldHappen: newTitle.trim(),
        whyCouldItHappen: 'Variance from planned assumptions.',
        whenCouldItHappen: 'During execution phase',
        howItAffectsProject: 'Potential budget and schedule slippage.',
        estimatedCostImpact: formatPiCurrency(exp, curr),
        howToPrevent: 'Establish early warning checks and contingency buffer.',
        responseIfOccurs: 'Mobilize mitigation owner and execute recovery checklist.',
        whoShouldHandle: analysis.basicInfo.owner || 'Project Manager',
        recoveryTimeDays: 7,
        estimatedRecoveryCost: Math.round(exp * 0.4),
      },
    });
    void onSavePatch({ risks: [...analysis.risks, created] }, `Added risk "${created.title}"`);
    setNewTitle('');
  };

  const removeRisk = (id: string) => {
    void onSavePatch(
      { risks: analysis.risks.filter((r) => r.id !== id) },
      'Removed risk item'
    );
  };

  const cellColor = (score: number) => {
    if (score >= 16) return 'bg-rose-500/35 border-rose-500/50 text-rose-950 dark:text-rose-100';
    if (score >= 10) return 'bg-orange-500/30 border-orange-500/45 text-orange-950 dark:text-orange-100';
    if (score >= 5) return 'bg-amber-400/28 border-amber-500/40 text-amber-950 dark:text-amber-100';
    return 'bg-emerald-500/20 border-emerald-500/35 text-emerald-950 dark:text-emerald-100';
  };

  const priorityBadge = (p: PiRiskItem['priority']) => {
    if (p === 'Critical') return 'bg-rose-500/20 text-rose-800 dark:text-rose-200 border-rose-500/40';
    if (p === 'High') return 'bg-orange-500/20 text-orange-800 dark:text-orange-200 border-orange-500/40';
    if (p === 'Medium') return 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/40';
    return 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-500/40';
  };

  return (
    <div className="space-y-5">
      {/* Top Row: Heatmap + Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-4 rounded-2xl glass-card space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              <span>5×5 Risk Heatmap (Probability × Impact)</span>
            </h3>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {analysis.risks.length} risks tracked
            </span>
          </div>
          <div className="space-y-1">
            {[5, 4, 3, 2, 1].map((prob) => (
              <div key={prob} className="grid grid-cols-6 gap-1 text-center text-[11px] tabular-nums">
                <div className="flex items-center justify-end pr-2 text-slate-500 font-medium">
                  P{prob}
                </div>
                {[1, 2, 3, 4, 5].map((imp) => {
                  const count = riskHeatmap[prob - 1]?.[imp - 1] ?? 0;
                  const score = prob * imp;
                  return (
                    <div
                      key={imp}
                      className={`h-9 rounded-lg border flex flex-col items-center justify-center ${cellColor(score)}`}
                      title={`P${prob} × I${imp} = ${score} (${count} risk${count === 1 ? '' : 's'})`}
                    >
                      <span className="font-bold">{count > 0 ? count : '·'}</span>
                    </div>
                  );
                })}
              </div>
            ))}
            <div className="grid grid-cols-6 gap-1 text-center text-[10px] text-slate-500 pt-0.5">
              <div />
              <div>I1</div><div>I2</div><div>I3</div><div>I4</div><div>I5</div>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl glass-card space-y-3 flex flex-col justify-center">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            Risk Exposure Totals
          </div>
          <div className="text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-300">
            {formatPiCurrency(riskSummary.totalExposure, curr)}
          </div>
          <div className="text-[11px] text-slate-500">
            Probability-weighted expected financial exposure across active risks.
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-rose-500/15 text-rose-800 dark:text-rose-200 font-semibold">Critical: {riskSummary.critical}</div>
            <div className="p-2 rounded-lg bg-orange-500/15 text-orange-800 dark:text-orange-200 font-semibold">High: {riskSummary.high}</div>
            <div className="p-2 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 font-semibold">Medium: {riskSummary.medium}</div>
            <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-semibold">Low: {riskSummary.low}</div>
          </div>
        </div>
      </div>

      {/* Risk Register + 10-Point Prevention Playbooks */}
      <div className="p-4 rounded-2xl glass-card space-y-3 overflow-x-auto">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
          Risk Register &amp; 10-Point AI Prevention &amp; Recovery Playbooks
        </h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
              <th className="py-2 w-6"></th>
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 px-2">Category</th>
              <th className="py-2 px-2">Risk</th>
              <th className="py-2 px-2 text-center">P</th>
              <th className="py-2 px-2 text-center">I</th>
              <th className="py-2 px-2">Score / Priority</th>
              <th className="py-2 px-2 text-right">Exposure ({curr})</th>
              <th className="py-2 pl-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/25 dark:divide-white/10">
            {analysis.risks.map((raw) => {
              const r = normalizePiRisk(raw);
              const open = expandedId === r.id;
              return (
                <Fragment key={r.id}>
                  <tr className="hover:bg-white/20 dark:hover:bg-white/5">
                    <td className="py-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(open ? null : r.id)}
                        className="p-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        aria-label="Toggle 10-point prevention playbook"
                      >
                        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    </td>
                    <td className="py-2 pr-2 font-mono text-[11px]">{r.code}</td>
                    <td className="py-2 px-2 whitespace-nowrap">{r.category}</td>
                    <td className="py-2 px-2 min-w-[200px] font-medium text-slate-900 dark:text-white">
                      {r.title}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <select
                        value={r.probability}
                        onChange={(e) => updateRisk(r.id, { probability: Number(e.target.value) })}
                        className="px-1.5 py-0.5 rounded glass-input tabular-nums text-slate-900 dark:text-white"
                      >
                        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n} className="text-slate-900">{n}</option>)}
                      </select>
                    </td>
                    <td className="py-2 px-2 text-center">
                      <select
                        value={r.impact}
                        onChange={(e) => updateRisk(r.id, { impact: Number(e.target.value) })}
                        className="px-1.5 py-0.5 rounded glass-input tabular-nums text-slate-900 dark:text-white"
                      >
                        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n} className="text-slate-900">{n}</option>)}
                      </select>
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border tabular-nums ${priorityBadge(r.priority)}`}>
                        {r.riskScore} · {r.priority}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">
                      {formatPiCurrency(r.financialExposure, curr)}
                    </td>
                    <td className="py-2 pl-2">
                      <button
                        type="button"
                        onClick={() => removeRisk(r.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        aria-label={`Remove ${r.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                  {open && (
                    <tr className="bg-white/30 dark:bg-white/5">
                      <td colSpan={9} className="p-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-[11px]">
                          <div><strong>1. What could happen?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.playbook.whatCouldHappen}</p></div>
                          <div><strong>2. Why could it happen?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.playbook.whyCouldItHappen}</p></div>
                          <div><strong>3. When could it happen?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.playbook.whenCouldItHappen}</p></div>
                          <div><strong>4. Project impact?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.playbook.howItAffectsProject}</p></div>
                          <div><strong>5. Estimated cost impact?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.playbook.estimatedCostImpact}</p></div>
                          <div><strong>6. How to prevent?</strong><p className="text-emerald-800 dark:text-emerald-300 mt-0.5">{r.playbook.howToPrevent}</p></div>
                          <div><strong>7. Response if it occurs?</strong><p className="text-blue-800 dark:text-blue-300 mt-0.5">{r.playbook.responseIfOccurs}</p></div>
                          <div><strong>8. Who should handle?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.playbook.whoShouldHandle}</p></div>
                          <div><strong>9. Recovery time?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">{r.playbook.recoveryTimeDays} days</p></div>
                          <div><strong>10. Recovery cost?</strong><p className="text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">{formatPiCurrency(r.playbook.estimatedRecoveryCost, curr)}</p></div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>

        {/* Add risk */}
        <div className="pt-3 border-t border-white/30 dark:border-white/10 flex flex-wrap items-center gap-2">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as PiRiskCategory)}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          >
            {PI_RISK_CATEGORIES.map((c) => <option key={c} value={c} className="text-slate-900">{c}</option>)}
          </select>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Risk description"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number" min={1} max={5} value={newProb} onChange={(e) => setNewProb(e.target.value)}
            placeholder="P (1-5)" className="w-16 px-2 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <input
            type="number" min={1} max={5} value={newImpact} onChange={(e) => setNewImpact(e.target.value)}
            placeholder="I (1-5)" className="w-16 px-2 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <input
            type="number" min={0} value={newExposure} onChange={(e) => setNewExposure(e.target.value)}
            placeholder={`Exposure (${curr})`} className="w-28 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={addRisk}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Risk</span>
          </button>
        </div>
      </div>
    </div>
  );
}
