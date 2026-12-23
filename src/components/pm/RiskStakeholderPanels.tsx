import { Check, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  RiskRegisterItem,
  StakeholderMatrixItem,
  TableDef,
} from '../../types/workspace';
import { cellToString } from '../../utils/viewEngine';

function getRiskSeverity(score: number): {
  label: 'Low' | 'Medium' | 'High' | 'Critical';
  textClass: string;
} {
  if (score >= 15) return { label: 'Critical', textClass: 'text-rose-700 dark:text-rose-300' };
  if (score >= 10) return { label: 'High', textClass: 'text-amber-700 dark:text-amber-300' };
  if (score >= 5) return { label: 'Medium', textClass: 'text-blue-700 dark:text-blue-300' };
  return { label: 'Low', textClass: 'text-emerald-700 dark:text-emerald-300' };
}

function getQuadrantLabel(power: number, interest: number): string {
  if (power >= 3 && interest >= 3) return 'Manage Closely';
  if (power >= 3 && interest < 3) return 'Keep Satisfied';
  if (power < 3 && interest >= 3) return 'Keep Informed';
  return 'Monitor';
}

export function RiskRegisterPanel({
  risks,
  onSave,
}: {
  risks: RiskRegisterItem[];
  onSave: (next: RiskRegisterItem[]) => Promise<void>;
}) {
  const [items, setItems] = useState<RiskRegisterItem[]>(risks);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [matrixFilter, setMatrixFilter] = useState<{ p: number; i: number } | null>(null);

  const [newRisk, setNewRisk] = useState<{
    title: string;
    category: RiskRegisterItem['category'];
    probability: number;
    impact: number;
    mitigationPlan: string;
    owner: string;
  }>({
    title: '',
    category: 'Technical',
    probability: 3,
    impact: 4,
    mitigationPlan: '',
    owner: '',
  });

  useEffect(() => {
    setItems(risks);
  }, [risks]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(items);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const visibleItems = matrixFilter
    ? items.filter(
        (r) => r.probability === matrixFilter.p && r.impact === matrixFilter.i
      )
    : items;

  const criticalOpenCount = items.filter(
    (r) => r.status !== 'Closed' && r.probability * r.impact >= 12
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            07. Risk Register & Probability × Impact Matrix
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            {items.length} tracked risks · {criticalOpenCount} high/critical active risks
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? 'Saving...' : savedToast ? 'Saved' : 'Save Risk Register'}</span>
        </button>
      </div>

      {/* 5x5 Probability x Impact Heatmap */}
      <div className="rounded-2xl glass-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
            5×5 Risk Severity Matrix (Click a cell to filter)
          </h3>
          {matrixFilter && (
            <button
              type="button"
              onClick={() => setMatrixFilter(null)}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Clear filter (P={matrixFilter.p}, I={matrixFilter.i})
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[460px] max-w-2xl">
            <div className="grid grid-cols-6 gap-1.5 text-[11px]">
              <div className="flex items-center justify-center font-semibold text-slate-600 dark:text-slate-300">
                P \ I
              </div>
              {[1, 2, 3, 4, 5].map((imp) => (
                <div
                  key={imp}
                  className="text-center font-mono font-semibold text-slate-600 dark:text-slate-300 py-1"
                >
                  Impact {imp}
                </div>
              ))}

              {[5, 4, 3, 2, 1].map((prob) => (
                <div key={`row-${prob}`} className="contents">
                  <div className="flex items-center justify-center font-mono font-semibold text-slate-600 dark:text-slate-300">
                    Prob {prob}
                  </div>
                  {[1, 2, 3, 4, 5].map((imp) => {
                    const score = prob * imp;
                    const count = items.filter(
                      (r) => r.probability === prob && r.impact === imp && r.status !== 'Closed'
                    ).length;
                    const selected =
                      matrixFilter?.p === prob && matrixFilter?.i === imp;
                    const cellColor =
                      score >= 15
                        ? 'bg-rose-500/25 border-rose-400/50 text-rose-900 dark:text-rose-100'
                        : score >= 10
                          ? 'bg-amber-500/25 border-amber-400/50 text-amber-900 dark:text-amber-100'
                          : score >= 5
                            ? 'bg-blue-500/18 border-blue-400/40 text-blue-900 dark:text-blue-100'
                            : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-900 dark:text-emerald-100';

                    return (
                      <button
                        key={`${prob}-${imp}`}
                        type="button"
                        onClick={() =>
                          setMatrixFilter((cur) =>
                            cur?.p === prob && cur?.i === imp ? null : { p: prob, i: imp }
                          )
                        }
                        className={`h-11 rounded-lg border font-mono tabular-nums flex flex-col items-center justify-center transition-transform ${cellColor} ${
                          selected ? 'ring-2 ring-slate-900 dark:ring-white scale-[1.03]' : ''
                        }`}
                      >
                        <span className="text-[10px] opacity-75">{score}</span>
                        {count > 0 && (
                          <span className="text-xs font-bold">{count} active</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Risk Table */}
      <div className="rounded-2xl glass-card p-5 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Risk Event</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3 text-center">P (1–5)</th>
                <th className="py-2 pr-3 text-center">I (1–5)</th>
                <th className="py-2 pr-3 text-right">Score</th>
                <th className="py-2 pr-3">Mitigation Plan</th>
                <th className="py-2 pr-3">Owner</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((r) => {
                const score = r.probability * r.impact;
                const sev = getRiskSeverity(score);
                return (
                  <tr
                    key={r.id}
                    className="border-b border-white/30 dark:border-white/10 hover:bg-white/25 dark:hover:bg-white/5"
                  >
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {r.code}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white min-w-[180px]">
                      {r.title}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                      {r.category}
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={r.probability}
                        onChange={(e) =>
                          setItems(
                            items.map((x) =>
                              x.id === r.id
                                ? {
                                    ...x,
                                    probability: Math.max(1, Math.min(5, Number(e.target.value || 1))),
                                  }
                                : x
                            )
                          )
                        }
                        className="w-12 px-1.5 py-1 text-center font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={r.impact}
                        onChange={(e) =>
                          setItems(
                            items.map((x) =>
                              x.id === r.id
                                ? {
                                    ...x,
                                    impact: Math.max(1, Math.min(5, Number(e.target.value || 1))),
                                  }
                                : x
                            )
                          )
                        }
                        className="w-12 px-1.5 py-1 text-center font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                      />
                    </td>
                    <td className={`py-2.5 pr-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${sev.textClass}`}>
                      {score} · {sev.label}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200 max-w-xs">
                      {r.mitigationPlan}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {r.owner}
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={r.status}
                        onChange={(e) =>
                          setItems(
                            items.map((x) =>
                              x.id === r.id
                                ? { ...x, status: e.target.value as RiskRegisterItem['status'] }
                                : x
                            )
                          )
                        }
                        className="px-2 py-1 text-xs rounded glass-input text-slate-900 dark:text-white"
                      >
                        <option value="Open" className="bg-white dark:bg-slate-900">Open</option>
                        <option value="Mitigating" className="bg-white dark:bg-slate-900">Mitigating</option>
                        <option value="Accepted" className="bg-white dark:bg-slate-900">Accepted</option>
                        <option value="Closed" className="bg-white dark:bg-slate-900">Closed</option>
                      </select>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((x) => x.id !== r.id))}
                        className="p-1 text-slate-500 hover:text-rose-600"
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

        {/* Add Risk Row */}
        <div className="pt-2 border-t border-white/35 dark:border-white/10 grid grid-cols-1 md:grid-cols-7 gap-2">
          <input
            type="text"
            placeholder="Risk title..."
            value={newRisk.title}
            onChange={(e) => setNewRisk({ ...newRisk, title: e.target.value })}
            className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <select
            value={newRisk.category}
            onChange={(e) =>
              setNewRisk({
                ...newRisk,
                category: e.target.value as RiskRegisterItem['category'],
              })
            }
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          >
            <option value="Technical" className="bg-white dark:bg-slate-900">Technical</option>
            <option value="Schedule" className="bg-white dark:bg-slate-900">Schedule</option>
            <option value="Budget" className="bg-white dark:bg-slate-900">Budget</option>
            <option value="Security" className="bg-white dark:bg-slate-900">Security</option>
            <option value="Vendor" className="bg-white dark:bg-slate-900">Vendor</option>
            <option value="Compliance" className="bg-white dark:bg-slate-900">Compliance</option>
          </select>
          <input
            type="text"
            placeholder="Mitigation plan..."
            value={newRisk.mitigationPlan}
            onChange={(e) => setNewRisk({ ...newRisk, mitigationPlan: e.target.value })}
            className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="Owner..."
            value={newRisk.owner}
            onChange={(e) => setNewRisk({ ...newRisk, owner: e.target.value })}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => {
              if (!newRisk.title.trim()) return;
              const nextCode = `RSK-${String(items.length + 1).padStart(2, '0')}`;
              setItems([
                ...items,
                {
                  id: `rsk_${Date.now()}`,
                  code: nextCode,
                  title: newRisk.title.trim(),
                  category: newRisk.category,
                  probability: newRisk.probability,
                  impact: newRisk.impact,
                  mitigationPlan:
                    newRisk.mitigationPlan.trim() || 'Assign owner and monitor weekly.',
                  contingencyTrigger: 'Escalation threshold reached.',
                  owner: newRisk.owner.trim() || 'PMO',
                  status: 'Open',
                },
              ]);
              setNewRisk({
                title: '',
                category: 'Technical',
                probability: 3,
                impact: 4,
                mitigationPlan: '',
                owner: '',
              });
            }}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Risk</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function StakeholderMatrixPanel({
  stakeholders,
  stakeholderTable,
  onSave,
}: {
  stakeholders: StakeholderMatrixItem[];
  stakeholderTable?: TableDef;
  onSave: (next: StakeholderMatrixItem[]) => Promise<void>;
}) {
  const [items, setItems] = useState<StakeholderMatrixItem[]>(stakeholders);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [newPerson, setNewPerson] = useState({
    name: '',
    role: '',
    email: '',
    power: 3,
    interest: 4,
    communicationPlan: '',
  });

  useEffect(() => {
    setItems(stakeholders);
  }, [stakeholders]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(items);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncFromTable = () => {
    if (!stakeholderTable) return;
    const nameField = stakeholderTable.fields[0];
    const emailField = stakeholderTable.fields.find((f) => f.type === 'email');
    const deptField = stakeholderTable.fields.find((f) => f.type === 'singleSelect');
    const existingNames = new Set(items.map((s) => s.name.toLowerCase()));
    const merged = [...items];

    for (const rec of stakeholderTable.records) {
      const name = cellToString(rec.cells[nameField?.id || '']);
      if (!name || existingNames.has(name.toLowerCase())) continue;
      merged.push({
        id: `stk_${rec.id}`,
        name,
        role: deptField ? cellToString(rec.cells[deptField.id]) || 'Stakeholder' : 'Stakeholder',
        email: emailField ? cellToString(rec.cells[emailField.id]) : '',
        power: 3,
        interest: 4,
        currentEngagement: 'Supportive',
        desiredEngagement: 'Supportive',
        communicationPlan: 'Bi-weekly project review',
      });
    }
    setItems(merged);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            08. Stakeholder Power / Interest Matrix & Engagement Register
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            {items.length} stakeholders mapped across Manage Closely, Keep Satisfied, Keep Informed, and Monitor
          </p>
        </div>

        <div className="flex items-center gap-2">
          {stakeholderTable && (
            <button
              type="button"
              onClick={handleSyncFromTable}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync from {stakeholderTable.name}</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : savedToast ? 'Saved' : 'Save Matrix'}</span>
          </button>
        </div>
      </div>

      {/* 2x2 Power vs Interest Quadrant */}
      <div className="rounded-2xl glass-card p-5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            Power / Influence (Vertical) vs. Interest (Horizontal)
          </span>
          <span className="text-slate-600 dark:text-slate-300">
            Click any stakeholder to highlight in register
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            {
              title: 'Keep Satisfied (High Power · Low Interest)',
              list: items.filter((s) => s.power >= 3 && s.interest < 3),
              tone: 'bg-amber-500/12 border-amber-400/40',
            },
            {
              title: 'Manage Closely (High Power · High Interest)',
              list: items.filter((s) => s.power >= 3 && s.interest >= 3),
              tone: 'bg-blue-500/15 border-blue-400/45',
            },
            {
              title: 'Monitor (Low Power · Low Interest)',
              list: items.filter((s) => s.power < 3 && s.interest < 3),
              tone: 'bg-slate-500/10 border-slate-400/35',
            },
            {
              title: 'Keep Informed (Low Power · High Interest)',
              list: items.filter((s) => s.power < 3 && s.interest >= 3),
              tone: 'bg-emerald-500/12 border-emerald-400/40',
            },
          ].map((quad) => (
            <div
              key={quad.title}
              className={`rounded-xl border p-4 min-h-[135px] space-y-2.5 ${quad.tone}`}
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                {quad.title}
              </div>
              {quad.list.length === 0 ? (
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  No stakeholders in this quadrant.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {quad.list.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setSelectedId((cur) => (cur === s.id ? null : s.id))
                      }
                      className={`text-left px-2.5 py-1.5 rounded-lg glass-input text-xs transition-transform ${
                        selectedId === s.id
                          ? 'ring-2 ring-blue-600 scale-[1.02]'
                          : 'hover:bg-white/75 dark:hover:bg-white/15'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {s.name}
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        {s.role} · P{s.power}/I{s.interest}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Stakeholder Engagement Table */}
      <div className="rounded-2xl glass-card p-5 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-3">Stakeholder</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3 text-center">Power (1–5)</th>
                <th className="py-2 pr-3 text-center">Interest (1–5)</th>
                <th className="py-2 pr-3">Strategy Quadrant</th>
                <th className="py-2 pr-3">Engagement</th>
                <th className="py-2 pr-3">Communication Cadence</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr
                  key={s.id}
                  className={`border-b border-white/30 dark:border-white/10 ${
                    selectedId === s.id ? 'bg-blue-500/12' : ''
                  }`}
                >
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {s.name}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {s.email}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200">
                    {s.role}
                  </td>
                  <td className="py-2.5 pr-3 text-center">
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={s.power}
                      onChange={(e) =>
                        setItems(
                          items.map((x) =>
                            x.id === s.id
                              ? {
                                  ...x,
                                  power: Math.max(1, Math.min(5, Number(e.target.value || 1))),
                                }
                              : x
                          )
                        )
                      }
                      className="w-12 px-1.5 py-1 text-center font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                    />
                  </td>
                  <td className="py-2.5 pr-3 text-center">
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={s.interest}
                      onChange={(e) =>
                        setItems(
                          items.map((x) =>
                            x.id === s.id
                              ? {
                                  ...x,
                                  interest: Math.max(1, Math.min(5, Number(e.target.value || 1))),
                                }
                              : x
                          )
                        )
                      }
                      className="w-12 px-1.5 py-1 text-center font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white"
                    />
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-blue-800 dark:text-blue-200 whitespace-nowrap">
                    {getQuadrantLabel(s.power, s.interest)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={s.currentEngagement}
                      onChange={(e) =>
                        setItems(
                          items.map((x) =>
                            x.id === s.id
                              ? {
                                  ...x,
                                  currentEngagement: e.target
                                    .value as StakeholderMatrixItem['currentEngagement'],
                                }
                              : x
                          )
                        )
                      }
                      className="px-2 py-1 text-xs rounded glass-input text-slate-900 dark:text-white"
                    >
                      <option value="Unaware" className="bg-white dark:bg-slate-900">Unaware</option>
                      <option value="Resistant" className="bg-white dark:bg-slate-900">Resistant</option>
                      <option value="Neutral" className="bg-white dark:bg-slate-900">Neutral</option>
                      <option value="Supportive" className="bg-white dark:bg-slate-900">Supportive</option>
                      <option value="Leading" className="bg-white dark:bg-slate-900">Leading</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200 max-w-xs">
                    {s.communicationPlan}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setItems(items.filter((x) => x.id !== s.id))}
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

        {/* Add Stakeholder */}
        <div className="pt-2 border-t border-white/35 dark:border-white/10 grid grid-cols-1 md:grid-cols-6 gap-2">
          <input
            type="text"
            placeholder="Full name..."
            value={newPerson.name}
            onChange={(e) => setNewPerson({ ...newPerson, name: e.target.value })}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="Role / Department..."
            value={newPerson.role}
            onChange={(e) => setNewPerson({ ...newPerson, role: e.target.value })}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="email"
            placeholder="Email..."
            value={newPerson.email}
            onChange={(e) => setNewPerson({ ...newPerson, email: e.target.value })}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="Communication plan..."
            value={newPerson.communicationPlan}
            onChange={(e) =>
              setNewPerson({ ...newPerson, communicationPlan: e.target.value })
            }
            className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => {
              if (!newPerson.name.trim()) return;
              setItems([
                ...items,
                {
                  id: `stk_${Date.now()}`,
                  name: newPerson.name.trim(),
                  role: newPerson.role.trim() || 'Stakeholder',
                  email: newPerson.email.trim(),
                  power: newPerson.power,
                  interest: newPerson.interest,
                  currentEngagement: 'Supportive',
                  desiredEngagement: 'Leading',
                  communicationPlan:
                    newPerson.communicationPlan.trim() || 'Weekly status update',
                },
              ]);
              setNewPerson({
                name: '',
                role: '',
                email: '',
                power: 3,
                interest: 4,
                communicationPlan: '',
              });
            }}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stakeholder</span>
          </button>
        </div>
      </div>
    </div>
  );
}
