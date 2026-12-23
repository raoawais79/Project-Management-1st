import { CheckCircle2, Plus, Scale, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import type {
  PiComputedBundle,
  PiProjectAnalysis,
  PiWorkforceRole,
  PiWorkforceScenarioKey,
} from '../../types/projectIntelligence';
import { formatPiCurrency } from '../../utils/piCatalog';

interface PiWorkforceTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
}

export function PiWorkforceTab({ analysis, computed, onSavePatch }: PiWorkforceTabProps) {
  const curr = computed.financials.currency;
  const [newTitle, setNewTitle] = useState('');
  const [newCount, setNewCount] = useState('1');
  const [newWage, setNewWage] = useState('120');
  const [newDays, setNewDays] = useState('30');

  const selectScenario = (key: PiWorkforceScenarioKey) => {
    void onSavePatch({ selectedWorkforceScenario: key }, `Selected ${key} workforce scenario`);
  };

  const updateRole = (id: string, patch: Partial<PiWorkforceRole>) => {
    const next = analysis.workforceRoles.map((r) => (r.id === id ? { ...r, ...patch } : r));
    void onSavePatch({ workforceRoles: next });
  };

  const addRole = () => {
    if (!newTitle.trim()) return;
    const wage = Math.max(0, Number(newWage) || 0);
    const count = Math.max(1, Math.round(Number(newCount) || 1));
    const days = Math.max(1, Math.round(Number(newDays) || 1));
    const role: PiWorkforceRole = {
      id: `wf_${Date.now().toString(36)}`,
      jobTitle: newTitle.trim(),
      tier: 'mid',
      qualification: 'Relevant Certification',
      experience: '3+ years',
      countRequired: count,
      dailyHours: 8,
      dailyWage: wage,
      monthlySalary: Math.round(wage * 22 * 100) / 100,
      expectedProductivityPct: 100,
      responsibilities: 'Assigned project delivery',
      durationDays: days,
      totalCost: Math.round(count * wage * days * 100) / 100,
      provenance: 'user_entered',
    };
    void onSavePatch(
      { workforceRoles: [...analysis.workforceRoles, role] },
      `Added workforce role "${role.jobTitle}"`
    );
    setNewTitle('');
  };

  const removeRole = (id: string) => {
    void onSavePatch(
      { workforceRoles: analysis.workforceRoles.filter((r) => r.id !== id) },
      'Removed workforce role'
    );
  };

  return (
    <div className="space-y-5">
      {/* 3-Scenario Comparison Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {computed.workforceScenarios.map((sc) => {
          const active = analysis.selectedWorkforceScenario === sc.key;
          return (
            <div
              key={sc.key}
              className={`p-4 rounded-2xl flex flex-col justify-between gap-3 transition-colors ${
                active
                  ? 'border-2 border-blue-500 bg-blue-500/12 dark:bg-blue-500/16 shadow-sm'
                  : 'glass-card'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                      {sc.label}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                      {sc.description}
                    </p>
                  </div>
                  {active && <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0" />}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums pt-1">
                  <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="text-[10px] text-slate-500">Total Loaded Cost</div>
                    <div className="font-bold text-slate-950 dark:text-white">
                      {formatPiCurrency(sc.totalWorkforceCost, curr)}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="text-[10px] text-slate-500">Eff. Duration</div>
                    <div className="font-bold text-slate-950 dark:text-white">
                      {sc.effectiveDurationDays} days
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="text-[10px] text-slate-500">Base Wages</div>
                    <div>{formatPiCurrency(sc.baseWageCost, curr)}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="text-[10px] text-slate-500">Rework + Training</div>
                    <div>{formatPiCurrency(sc.reworkAllowance + sc.trainingCost, curr)}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="text-[10px] text-slate-500">Supervision + Safety</div>
                    <div>{formatPiCurrency(sc.supervisionCost + sc.safetyAllowance, curr)}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="text-[10px] text-slate-500">Productivity</div>
                    <div>{sc.avgProductivityPct}%</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/30 dark:border-white/10 tabular-nums">
                  <span>Quality: <strong>{sc.qualityScore}/100</strong></span>
                  <span>Safety: <strong>{sc.safetyScore}/100</strong></span>
                  <span>Rework Risk: <strong>{sc.reworkRiskPct}%</strong></span>
                </div>

                <div className="p-2.5 rounded-lg bg-white/40 dark:bg-white/10 text-xs tabular-nums flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Projected Net Profit
                  </span>
                  <span className={`font-bold ${sc.projectedNetProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {formatPiCurrency(sc.projectedNetProfit, curr)}
                  </span>
                </div>

                {sc.legalNote && (
                  <div className="flex items-start gap-1.5 text-[10px] text-amber-800 dark:text-amber-200 bg-amber-500/12 p-2 rounded-lg">
                    <Scale className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{sc.legalNote}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => selectScenario(sc.key)}
                disabled={active}
                className={`w-full py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-blue-600/20 text-blue-800 dark:text-blue-200 cursor-default'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                {active ? 'Active in Budget Model' : `Use ${sc.label}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Editable Baseline Roles Table */}
      <div className="p-4 rounded-2xl glass-card space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600" />
            <span>Baseline Workforce Roles ({analysis.workforceRoles.length})</span>
          </h3>
          <span className="text-[11px] text-slate-500">
            Edit Mixed baseline roles below — all 3 scenarios recalculate automatically.
          </span>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
              <th className="py-2 pr-2">Job Title &amp; Qualification</th>
              <th className="py-2 px-2 text-right">Count</th>
              <th className="py-2 px-2 text-right">Daily Wage ({curr})</th>
              <th className="py-2 px-2 text-right">Monthly Equiv.</th>
              <th className="py-2 px-2 text-right">Prod. %</th>
              <th className="py-2 px-2 text-right">Days</th>
              <th className="py-2 px-2 text-right">Base Total</th>
              <th className="py-2 pl-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/25 dark:divide-white/10">
            {analysis.workforceRoles.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  No workforce roles added yet. Add roles below or generate via AI Analysis.
                </td>
              </tr>
            ) : (
              analysis.workforceRoles.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-2 min-w-[210px]">
                    <input
                      type="text"
                      value={r.jobTitle}
                      onChange={(e) => updateRole(r.id, { jobTitle: e.target.value })}
                      className="w-full px-2 py-1 text-xs rounded glass-input font-medium text-slate-900 dark:text-white"
                    />
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {r.qualification} · {r.experience} · {r.dailyHours}h/day
                    </div>
                  </td>
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      min={1}
                      value={r.countRequired}
                      onChange={(e) => updateRole(r.id, { countRequired: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-16 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                    />
                  </td>
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      min={0}
                      value={r.dailyWage}
                      onChange={(e) => updateRole(r.id, { dailyWage: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-24 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                    />
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatPiCurrency(r.monthlySalary, curr)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      min={40}
                      max={150}
                      value={r.expectedProductivityPct}
                      onChange={(e) => updateRole(r.id, { expectedProductivityPct: Number(e.target.value) || 100 })}
                      className="w-16 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                    />
                  </td>
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      min={1}
                      value={r.durationDays}
                      onChange={(e) => updateRole(r.id, { durationDays: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-16 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                    />
                  </td>
                  <td className="py-2 px-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatPiCurrency(r.countRequired * r.dailyWage * r.durationDays, curr)}
                  </td>
                  <td className="py-2 pl-2">
                    <button
                      type="button"
                      onClick={() => removeRole(r.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      aria-label={`Delete ${r.jobTitle}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Add role */}
        <div className="pt-3 border-t border-white/30 dark:border-white/10 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Job title (e.g., Site Engineer)"
            className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={1}
            value={newCount}
            onChange={(e) => setNewCount(e.target.value)}
            placeholder="Count"
            className="w-20 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={0}
            value={newWage}
            onChange={(e) => setNewWage(e.target.value)}
            placeholder={`Daily wage (${curr})`}
            className="w-28 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={1}
            value={newDays}
            onChange={(e) => setNewDays(e.target.value)}
            placeholder="Days"
            className="w-20 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={addRole}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Role</span>
          </button>
        </div>
      </div>
    </div>
  );
}
