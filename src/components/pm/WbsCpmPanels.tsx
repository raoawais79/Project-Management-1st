import { AlertTriangle, ExternalLink, GitBranch, Plus, Route } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CellValue, TableDef } from '../../types/workspace';
import { computeCpmSchedule } from '../../utils/cpm';

export function WbsSchedulePanel({
  table,
  onUpdateWbsCode,
  onUpdateRecordDates,
  onAddTask,
  onOpenInGantt,
}: {
  table: TableDef;
  onUpdateWbsCode: (tableId: string, recordId: string, wbsCode: string) => Promise<void>;
  onUpdateRecordDates: (
    tableId: string,
    recordId: string,
    updates: Record<string, CellValue>
  ) => Promise<void>;
  onAddTask: (tableId: string, cells: Record<string, CellValue>, wbsCode: string) => Promise<void>;
  onOpenInGantt: (tableId: string) => void;
}) {
  const dateFields = useMemo(
    () => table.fields.filter((f) => f.type === 'date'),
    [table.fields]
  );
  const startField =
    dateFields.find((f) => /start|begin|kickoff/i.test(f.name)) ||
    (dateFields.length > 1 ? dateFields[0] : undefined);
  const endField =
    dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
    dateFields[dateFields.length - 1];

  const cpm = useMemo(
    () => computeCpmSchedule(table.records, table.fields, startField?.id, endField?.id),
    [table.records, table.fields, startField?.id, endField?.id]
  );

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newWbs, setNewWbs] = useState('');

  const primaryField = table.fields[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            03. Work Breakdown Structure (WBS) & Gantt Schedule
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            {cpm.tasks.length} work packages · {cpm.projectDurationDays} days total span ·{' '}
            {cpm.criticalPathIds.length} critical path tasks
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenInGantt(table.id)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Open Interactive Gantt</span>
        </button>
      </div>

      <div className="rounded-2xl glass-card p-5 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-3 w-24">WBS Code</th>
                <th className="py-2 pr-3">Work Package / Deliverable</th>
                <th className="py-2 pr-3">Start Date</th>
                <th className="py-2 pr-3">Target End</th>
                <th className="py-2 pr-3 text-right">Duration</th>
                <th className="py-2 pr-3">Predecessors</th>
                <th className="py-2 text-right">Schedule Slack</th>
              </tr>
            </thead>
            <tbody>
              {cpm.tasks.map((node) => (
                <tr
                  key={node.record.id}
                  className="border-b border-white/30 dark:border-white/10 hover:bg-white/25 dark:hover:bg-white/5"
                >
                  <td className="py-2 pr-3">
                    <input
                      type="text"
                      defaultValue={node.wbsCode}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== node.wbsCode) {
                          onUpdateWbsCode(table.id, node.record.id, v);
                        }
                      }}
                      className="w-20 px-2 py-1 text-xs font-mono tabular-nums rounded-md glass-input text-slate-900 dark:text-white"
                    />
                  </td>
                  <td
                    style={{ paddingLeft: node.wbsDepth * 14 }}
                    className="py-2 pr-3 font-medium text-slate-900 dark:text-white"
                  >
                    {node.title}
                  </td>
                  <td className="py-2 pr-3">
                    {startField ? (
                      <input
                        type="date"
                        value={node.startIso}
                        onChange={(e) =>
                          onUpdateRecordDates(table.id, node.record.id, {
                            [startField.id]: e.target.value,
                          })
                        }
                        className="px-2 py-1 text-xs font-mono tabular-nums rounded-md glass-input text-slate-900 dark:text-white"
                      />
                    ) : (
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {node.startIso}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {endField ? (
                      <input
                        type="date"
                        value={node.endIso}
                        onChange={(e) =>
                          onUpdateRecordDates(table.id, node.record.id, {
                            [endField.id]: e.target.value,
                          })
                        }
                        className="px-2 py-1 text-xs font-mono tabular-nums rounded-md glass-input text-slate-900 dark:text-white"
                      />
                    ) : (
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {node.endIso}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {node.durationDays}d
                  </td>
                  <td className="py-2 pr-3 text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                    {node.dependsOn.length === 0
                      ? '—'
                      : node.dependsOn
                          .map((pid) => cpm.tasksById[pid]?.wbsCode || pid)
                          .join(', ')}
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums">
                    <span
                      className={
                        node.isCritical
                          ? 'text-rose-700 dark:text-rose-300 font-semibold'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }
                    >
                      {node.isCritical ? '0d (Critical)' : `+${node.totalFloatDays}d`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Quick Add WBS Work Package */}
        <div className="pt-3 border-t border-white/35 dark:border-white/10 flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="WBS (e.g. 2.4)"
            value={newWbs}
            onChange={(e) => setNewWbs(e.target.value)}
            className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="New work package title..."
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={async () => {
              if (!newTaskTitle.trim()) return;
              const today = new Date().toISOString().slice(0, 10);
              const plus5 = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
              const cells: Record<string, CellValue> = {
                [primaryField?.id || '']: newTaskTitle.trim(),
              };
              if (startField && endField && startField.id !== endField.id) {
                cells[startField.id] = today;
                cells[endField.id] = plus5;
              } else if (endField) {
                cells[endField.id] = plus5;
              }
              await onAddTask(
                table.id,
                cells,
                newWbs.trim() || `1.${cpm.tasks.length + 1}`
              );
              setNewTaskTitle('');
              setNewWbs('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Work Package</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function CriticalPathPanel({
  table,
  onOpenInGantt,
}: {
  table: TableDef;
  onOpenInGantt: (tableId: string) => void;
}) {
  const dateFields = useMemo(
    () => table.fields.filter((f) => f.type === 'date'),
    [table.fields]
  );
  const startField =
    dateFields.find((f) => /start|begin|kickoff/i.test(f.name)) ||
    (dateFields.length > 1 ? dateFields[0] : undefined);
  const endField =
    dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
    dateFields[dateFields.length - 1];

  const cpm = useMemo(
    () => computeCpmSchedule(table.records, table.fields, startField?.id, endField?.id),
    [table.records, table.fields, startField?.id, endField?.id]
  );

  // Build layered SVG network diagram positions by Early Start tier
  const networkLayout = useMemo(() => {
    const tiers = new Map<number, typeof cpm.tasks>();
    for (const t of cpm.tasks) {
      const list = tiers.get(t.earlyStartDay) || [];
      list.push(t);
      tiers.set(t.earlyStartDay, list);
    }
    const sortedTiers = Array.from(tiers.entries()).sort((a, b) => a[0] - b[0]);
    const colW = 225;
    const rowH = 92;
    const pos = new Map<string, { x: number; y: number }>();

    sortedTiers.forEach(([, list], colIdx) => {
      list.forEach((node, rowIdx) => {
        pos.set(node.record.id, {
          x: 24 + colIdx * colW,
          y: 24 + rowIdx * rowH,
        });
      });
    });

    const maxRows = Math.max(1, ...sortedTiers.map(([, l]) => l.length));
    return {
      pos,
      width: Math.max(640, sortedTiers.length * colW + 40),
      height: Math.max(220, maxRows * rowH + 36),
    };
  }, [cpm.tasks]);

  const criticalChainNames = cpm.criticalPathIds
    .map((id) => {
      const n = cpm.tasksById[id];
      return n ? `${n.wbsCode} ${n.title}` : id;
    })
    .join(' → ');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            04. Critical Path Method (CPM) Analyzer
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Forward & backward pass calculation identifying zero-float bottlenecks and schedule slack.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenInGantt(table.id)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>View Critical Path on Gantt</span>
        </button>
      </div>

      {cpm.hasCycle && (
        <div className="rounded-xl border border-amber-400/60 bg-amber-500/15 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Circular dependency detected in task predecessors. Remove a cycle in Gantt view for exact CPM float.
          </span>
        </div>
      )}

      {/* CPM Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl glass-card p-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Total Critical Path Duration
          </div>
          <div className="text-2xl font-bold text-slate-950 dark:text-white font-mono tabular-nums mt-1">
            {cpm.projectDurationDays} days
          </div>
        </div>
        <div className="rounded-2xl glass-card p-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Critical Tasks (Zero Float)
          </div>
          <div className="text-2xl font-bold text-rose-700 dark:text-rose-300 font-mono tabular-nums mt-1">
            {cpm.criticalPathIds.length} of {cpm.tasks.length}
          </div>
        </div>
        <div className="rounded-2xl glass-card p-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Max Non-Critical Float
          </div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-1">
            +{Math.max(0, ...cpm.tasks.map((t) => t.totalFloatDays))}d
          </div>
        </div>
      </div>

      {/* Critical Sequence Chain */}
      <div className="rounded-2xl glass-card p-4 flex items-start gap-3">
        <Route className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
        <div className="text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">Critical Chain: </span>
          <span className="text-slate-700 dark:text-slate-200">
            {criticalChainNames || 'Link predecessor dependencies to trace the critical path.'}
          </span>
        </div>
      </div>

      {/* Precedence Network Diagram (PERT / CPM SVG) */}
      <div className="rounded-2xl glass-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <GitBranch className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Precedence Network Diagram (ES / EF / LS / LF)</span>
          </h3>
          <span className="text-[11px] text-slate-600 dark:text-slate-300">
            Red border indicates Critical Path (Float = 0d)
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl bg-white/30 dark:bg-black/20 border border-white/40 dark:border-white/10">
          <svg
            width={networkLayout.width}
            height={networkLayout.height}
            className="block"
          >
            <defs>
              <marker
                id="cpm-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(59,130,246,0.7)" />
              </marker>
              <marker
                id="cpm-arrow-crit"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(225,29,72,0.9)" />
              </marker>
            </defs>

            {cpm.tasks.map((task) =>
              task.dependsOn.map((predId) => {
                const fromPos = networkLayout.pos.get(predId);
                const toPos = networkLayout.pos.get(task.record.id);
                const predNode = cpm.tasksById[predId];
                if (!fromPos || !toPos || !predNode) return null;
                const x1 = fromPos.x + 188;
                const y1 = fromPos.y + 34;
                const x2 = toPos.x - 2;
                const y2 = toPos.y + 34;
                const critEdge = predNode.isCritical && task.isCritical;
                const cx = (x1 + x2) / 2;

                return (
                  <path
                    key={`${predId}->${task.record.id}`}
                    d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={critEdge ? 'rgba(225,29,72,0.88)' : 'rgba(59,130,246,0.55)'}
                    strokeWidth={critEdge ? 2.2 : 1.5}
                    markerEnd={critEdge ? 'url(#cpm-arrow-crit)' : 'url(#cpm-arrow)'}
                  />
                );
              })
            )}

            {cpm.tasks.map((task) => {
              const p = networkLayout.pos.get(task.record.id);
              if (!p) return null;
              return (
                <g key={task.record.id} transform={`translate(${p.x}, ${p.y})`}>
                  <rect
                    width={188}
                    height={68}
                    rx={10}
                    fill={task.isCritical ? 'rgba(244, 63, 94, 0.14)' : 'rgba(255,255,255,0.68)'}
                    stroke={task.isCritical ? 'rgba(225, 29, 72, 0.85)' : 'rgba(148, 163, 184, 0.55)'}
                    strokeWidth={task.isCritical ? 2 : 1}
                  />
                  <text
                    x={10}
                    y={19}
                    fontSize={11}
                    fontWeight={700}
                    fill={task.isCritical ? '#9f1239' : '#0f172a'}
                  >
                    {task.wbsCode} · {task.title.slice(0, 18)}
                    {task.title.length > 18 ? '...' : ''}
                  </text>
                  <text x={10} y={38} fontSize={10} fill="#334155">
                    ES: d{task.earlyStartDay} · EF: d{task.earlyFinishDay} · Dur: {task.durationDays}d
                  </text>
                  <text
                    x={10}
                    y={54}
                    fontSize={10}
                    fontWeight={task.isCritical ? 700 : 500}
                    fill={task.isCritical ? '#be123c' : '#047857'}
                  >
                    LS: d{task.lateStartDay} · LF: d{task.lateFinishDay} · Float: {task.totalFloatDays}d
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* CPM Calculation Table */}
      <div className="rounded-2xl glass-card p-5 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <th className="py-2 pr-3">WBS</th>
              <th className="py-2 pr-3">Task</th>
              <th className="py-2 pr-3 text-right">Dur</th>
              <th className="py-2 pr-3 text-right">ES</th>
              <th className="py-2 pr-3 text-right">EF</th>
              <th className="py-2 pr-3 text-right">LS</th>
              <th className="py-2 pr-3 text-right">LF</th>
              <th className="py-2 pr-3 text-right">Total Float</th>
              <th className="py-2 text-right">Path Status</th>
            </tr>
          </thead>
          <tbody>
            {cpm.tasks.map((t) => (
              <tr
                key={t.record.id}
                className="border-b border-white/30 dark:border-white/10 hover:bg-white/25 dark:hover:bg-white/5"
              >
                <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {t.wbsCode}
                </td>
                <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                  {t.title}
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{t.durationDays}d</td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">Day {t.earlyStartDay}</td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">Day {t.earlyFinishDay}</td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">Day {t.lateStartDay}</td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">Day {t.lateFinishDay}</td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">
                  {t.totalFloatDays}d
                </td>
                <td className="py-2.5 text-right font-semibold">
                  <span
                    className={
                      t.isCritical
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }
                  >
                    {t.isCritical ? 'Critical Path' : 'Non-Critical'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
