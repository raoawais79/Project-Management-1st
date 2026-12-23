import { AlertTriangle, CalendarClock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type {
  PiComputedBundle,
  PiProjectAnalysis,
  PiScheduleTask,
} from '../../types/projectIntelligence';

interface PiScheduleTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
}

export function PiScheduleTab({ analysis, computed, onSavePatch }: PiScheduleTabProps) {
  const { schedule } = computed;
  const totalDays = Math.max(1, schedule.totalDurationDays || 1);

  const [newName, setNewName] = useState('');
  const [newPhase, setNewPhase] = useState('Execution');
  const [newDuration, setNewDuration] = useState('10');
  const [newRole, setNewRole] = useState('');

  const updateTask = (id: string, patch: Partial<PiScheduleTask>) => {
    const next = analysis.scheduleTasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
    void onSavePatch({ scheduleTasks: next });
  };

  const addTask = () => {
    if (!newName.trim()) return;
    const nextIdx = analysis.scheduleTasks.length + 1;
    const task: PiScheduleTask = {
      id: `pitask_${Date.now().toString(36)}`,
      wbsCode: `1.${nextIdx}`,
      phase: newPhase.trim() || 'Execution',
      name: newName.trim(),
      startDate: analysis.basicInfo.startDate,
      endDate: analysis.basicInfo.startDate,
      durationDays: Math.max(1, Math.round(Number(newDuration) || 5)),
      dependsOn: [],
      requiredWorkforce: newRole || 'Project team',
      requiredMaterials: 'Per BoQ',
      assignedRole: newRole.trim() || 'Project Lead',
      owner: analysis.basicInfo.owner,
      estimatedCost: 0,
      status: 'Planned',
    };
    void onSavePatch(
      { scheduleTasks: [...analysis.scheduleTasks, task] },
      `Added schedule task "${task.name}"`
    );
    setNewName('');
  };

  const removeTask = (id: string) => {
    const next = analysis.scheduleTasks
      .filter((t) => t.id !== id)
      .map((t) => ({ ...t, dependsOn: t.dependsOn.filter((d) => d !== id) }));
    void onSavePatch({ scheduleTasks: next }, 'Removed schedule task');
  };

  return (
    <div className="space-y-5">
      {/* Schedule KPI Header */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { k: 'Project Window', v: `${schedule.totalDurationDays} days`, sub: `${schedule.projectStartDate} → ${schedule.projectEndDate}` },
          { k: 'Critical Path Tasks', v: String(schedule.criticalPathIds.length), sub: 'Zero schedule float' },
          { k: 'Bottlenecks', v: String(schedule.bottlenecks.length), sub: 'High fan-out / long tasks' },
          { k: 'Resource Conflicts', v: String(schedule.resourceConflicts.length), sub: 'Overlapping role/owner' },
        ].map((card) => (
          <div key={card.k} className="p-3.5 rounded-xl glass-card space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{card.k}</div>
            <div className="text-base font-bold tabular-nums text-slate-950 dark:text-white">{card.v}</div>
            <div className="text-[10px] text-slate-500">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Warnings / Bottlenecks / Conflicts */}
      {(schedule.warnings.length > 0 || schedule.bottlenecks.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {schedule.bottlenecks.length > 0 && (
            <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Schedule Bottlenecks</span>
              </div>
              {schedule.bottlenecks.map((b, i) => (
                <div key={i}>• {b}</div>
              ))}
            </div>
          )}
          {schedule.resourceConflicts.length > 0 && (
            <div className="p-3.5 rounded-xl border border-rose-400/50 bg-rose-500/12 text-xs text-rose-900 dark:text-rose-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Resource Conflicts Detected ({schedule.resourceConflicts.length})</span>
              </div>
              {schedule.resourceConflicts.slice(0, 5).map((c, i) => (
                <div key={i}>
                  • <strong>{c.resource}:</strong> {c.taskAName} overlaps {c.taskBName} ({c.overlapDays}d)
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive Gantt Chart */}
      <div className="p-4 rounded-2xl glass-card space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-blue-600" />
            <span>Critical Path Gantt Timeline</span>
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Critical Path (0 float)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Non-critical (with float)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rotate-45 bg-amber-500 inline-block" /> Milestone
            </span>
          </div>
        </div>

        <div className="min-w-[680px] space-y-1.5">
          {schedule.tasks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Add WBS tasks below or generate via AI Analysis to render the Gantt chart.
            </div>
          ) : (
            schedule.tasks.map((t) => {
              const es = t.earlyStartDay ?? 0;
              const dur = t.isMilestone ? 0 : Math.max(1, t.durationDays);
              const leftPct = Math.min(98, (es / totalDays) * 100);
              const widthPct = t.isMilestone ? 0 : Math.max(2, (dur / totalDays) * 100);
              const floatPct = ((t.totalFloatDays ?? 0) / totalDays) * 100;
              return (
                <div key={t.id} className="flex items-center gap-3 text-xs">
                  <div className="w-56 shrink-0 truncate" title={`${t.wbsCode} ${t.name}`}>
                    <span className="font-mono text-[11px] text-slate-500 mr-1.5">{t.wbsCode}</span>
                    <span className="font-medium text-slate-900 dark:text-white">{t.name}</span>
                  </div>
                  <div className="flex-1 h-6 rounded bg-white/30 dark:bg-white/5 relative">
                    {t.isMilestone ? (
                      <div
                        className="absolute top-1.5 w-3 h-3 rotate-45 bg-amber-500 border border-white"
                        style={{ left: `${leftPct}%` }}
                        title={`Milestone: ${t.endDate}`}
                      />
                    ) : (
                      <>
                        {floatPct > 0 && (
                          <div
                            className="absolute top-2.5 h-1 rounded bg-slate-400/50"
                            style={{ left: `${leftPct + widthPct}%`, width: `${Math.min(100 - leftPct - widthPct, floatPct)}%` }}
                            title={`Total float: ${t.totalFloatDays} days`}
                          />
                        )}
                        <div
                          className={`absolute top-1 h-4 rounded-sm flex items-center px-1.5 text-[10px] font-semibold text-white whitespace-nowrap overflow-hidden ${
                            t.isCritical ? 'bg-rose-500/90' : 'bg-blue-600/85'
                          }`}
                          style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                          title={`${t.startDate} → ${t.endDate} (${dur}d, Float: ${t.totalFloatDays ?? 0}d)`}
                        >
                          {dur}d
                        </div>
                      </>
                    )}
                  </div>
                  <div className="w-16 shrink-0 text-right font-mono text-[10px] text-slate-500 tabular-nums">
                    F:{t.totalFloatDays ?? 0}d
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Editable WBS & Dependency Table */}
      <div className="p-4 rounded-2xl glass-card space-y-3 overflow-x-auto">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
          Editable WBS, Durations &amp; Predecessors
        </h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
              <th className="py-2 pr-2">WBS</th>
              <th className="py-2 px-2">Task</th>
              <th className="py-2 px-2">Phase</th>
              <th className="py-2 px-2 text-right">Days</th>
              <th className="py-2 px-2">Dates</th>
              <th className="py-2 px-2">Role</th>
              <th className="py-2 px-2">Critical</th>
              <th className="py-2 pl-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/25 dark:divide-white/10">
            {schedule.tasks.map((t) => (
              <tr key={t.id}>
                <td className="py-1.5 pr-2 font-mono text-[11px]">{t.wbsCode}</td>
                <td className="py-1.5 px-2 min-w-[200px]">
                  <input
                    type="text"
                    value={t.name}
                    onChange={(e) => updateTask(t.id, { name: e.target.value })}
                    className="w-full px-2 py-1 text-xs rounded glass-input text-slate-900 dark:text-white"
                  />
                </td>
                <td className="py-1.5 px-2">{t.phase}</td>
                <td className="py-1.5 px-2 text-right">
                  {t.isMilestone ? (
                    <span className="text-[11px] text-amber-700 dark:text-amber-300">MS</span>
                  ) : (
                    <input
                      type="number"
                      min={1}
                      value={t.durationDays}
                      onChange={(e) => updateTask(t.id, { durationDays: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-16 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                    />
                  )}
                </td>
                <td className="py-1.5 px-2 whitespace-nowrap tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  {t.startDate} → {t.endDate}
                </td>
                <td className="py-1.5 px-2">
                  <input
                    type="text"
                    value={t.assignedRole}
                    onChange={(e) => updateTask(t.id, { assignedRole: e.target.value })}
                    className="w-28 px-2 py-1 text-xs rounded glass-input text-slate-900 dark:text-white"
                  />
                </td>
                <td className="py-1.5 px-2">
                  {t.isCritical ? (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300">
                      Critical
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">+{t.totalFloatDays}d float</span>
                  )}
                </td>
                <td className="py-1.5 pl-2">
                  <button
                    type="button"
                    onClick={() => removeTask(t.id)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                    aria-label={`Remove ${t.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Add Task */}
        <div className="pt-3 border-t border-white/30 dark:border-white/10 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New activity name"
            className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={newPhase}
            onChange={(e) => setNewPhase(e.target.value)}
            placeholder="Phase"
            className="w-28 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={1}
            value={newDuration}
            onChange={(e) => setNewDuration(e.target.value)}
            placeholder="Days"
            className="w-20 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            placeholder="Assigned role"
            className="w-32 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={addTask}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </div>
      </div>
    </div>
  );
}
