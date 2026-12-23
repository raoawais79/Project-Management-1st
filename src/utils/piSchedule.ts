import type {
  PiResourceConflict,
  PiScheduleResult,
  PiScheduleTask,
} from '../types/projectIntelligence.ts';
import { compareWbsCodes, parseDateToUtcMs, utcMsToIso } from './cpm.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Computes WBS-ordered Critical Path Method (CPM) schedule, float, bottlenecks,
 * and resource overlaps deterministically. Auto-recalculates dates when task
 * durations or predecessor dependencies change.
 */
export function computePiSchedule(
  rawTasks: PiScheduleTask[],
  projectStartIso?: string
): PiScheduleResult {
  const warnings: string[] = [];
  if (!rawTasks || rawTasks.length === 0) {
    const today = projectStartIso || utcMsToIso(Date.now());
    return {
      tasks: [],
      criticalPathIds: [],
      projectStartDate: today,
      projectEndDate: today,
      totalDurationDays: 0,
      hasCycle: false,
      bottlenecks: [],
      resourceConflicts: [],
      warnings: ['No schedule tasks added yet.'],
    };
  }

  const baseAnchorMs =
    parseDateToUtcMs(projectStartIso) ??
    Math.min(
      ...rawTasks
        .map((t) => parseDateToUtcMs(t.startDate))
        .filter((v): v is number => v !== null),
      Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())
    );

  const validIds = new Set(rawTasks.map((t) => t.id));
  const nodeMap = new Map<
    string,
    PiScheduleTask & {
      durationDays: number;
      cleanDeps: string[];
      successors: string[];
      es: number;
      ef: number;
      ls: number;
      lf: number;
    }
  >();

  for (const t of rawTasks) {
    const duration = t.isMilestone
      ? 0
      : Math.max(1, Math.round(Number(t.durationDays) || 1));
    nodeMap.set(t.id, {
      ...t,
      durationDays: duration,
      cleanDeps: (t.dependsOn || []).filter((id) => id !== t.id && validIds.has(id)),
      successors: [],
      es: 0,
      ef: duration,
      ls: 0,
      lf: duration,
    });
  }

  for (const node of nodeMap.values()) {
    for (const predId of node.cleanDeps) {
      const pred = nodeMap.get(predId);
      if (pred && !pred.successors.includes(node.id)) {
        pred.successors.push(node.id);
      }
    }
  }

  // Topological sort (Kahn's algorithm)
  const inDeg = new Map<string, number>();
  for (const node of nodeMap.values()) {
    inDeg.set(node.id, node.cleanDeps.length);
  }
  const queue: string[] = [];
  for (const [id, deg] of inDeg.entries()) {
    if (deg === 0) queue.push(id);
  }

  const topo: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topo.push(id);
    const node = nodeMap.get(id)!;
    for (const succId of node.successors) {
      const next = (inDeg.get(succId) || 0) - 1;
      inDeg.set(succId, next);
      if (next === 0) queue.push(succId);
    }
  }

  const hasCycle = topo.length < nodeMap.size;
  if (hasCycle) {
    warnings.push('Circular dependency detected in task predecessors; affected tasks were ordered safely.');
    for (const id of nodeMap.keys()) {
      if (!topo.includes(id)) topo.push(id);
    }
  }

  // Forward pass: ES / EF
  for (const id of topo) {
    const node = nodeMap.get(id)!;
    if (node.cleanDeps.length === 0) {
      const parsedStart = parseDateToUtcMs(node.startDate);
      node.es = parsedStart !== null ? Math.max(0, Math.round((parsedStart - baseAnchorMs) / DAY_MS)) : 0;
    } else {
      let maxPredEf = 0;
      for (const predId of node.cleanDeps) {
        const pred = nodeMap.get(predId);
        if (pred && pred.ef > maxPredEf) maxPredEf = pred.ef;
      }
      node.es = maxPredEf;
    }
    node.ef = node.es + node.durationDays;
  }

  const totalDurationDays = Math.max(...Array.from(nodeMap.values()).map((n) => n.ef), 1);

  // Backward pass: LS / LF
  for (let i = topo.length - 1; i >= 0; i--) {
    const node = nodeMap.get(topo[i])!;
    if (node.successors.length === 0) {
      node.lf = totalDurationDays;
    } else {
      let minSuccLs = totalDurationDays;
      for (const succId of node.successors) {
        const succ = nodeMap.get(succId);
        if (succ && succ.ls < minSuccLs) minSuccLs = succ.ls;
      }
      node.lf = minSuccLs;
    }
    node.ls = node.lf - node.durationDays;
  }

  const computedTasks: PiScheduleTask[] = Array.from(nodeMap.values())
    .map((n) => {
      const totalFloatDays = Math.max(0, n.ls - n.es);
      const startMs = baseAnchorMs + n.es * DAY_MS;
      const endMs = baseAnchorMs + Math.max(n.es, n.ef - (n.isMilestone ? 0 : 1)) * DAY_MS;
      return {
        id: n.id,
        wbsCode: n.wbsCode,
        phase: n.phase,
        name: n.name,
        isMilestone: Boolean(n.isMilestone),
        startDate: utcMsToIso(startMs),
        endDate: utcMsToIso(endMs),
        durationDays: n.durationDays,
        dependsOn: n.cleanDeps,
        requiredWorkforce: n.requiredWorkforce,
        requiredMaterials: n.requiredMaterials,
        assignedRole: n.assignedRole,
        owner: n.owner,
        estimatedCost: n.estimatedCost,
        status: n.status,
        earlyStartDay: n.es,
        earlyFinishDay: n.ef,
        lateStartDay: n.ls,
        lateFinishDay: n.lf,
        totalFloatDays,
        isCritical: totalFloatDays <= 0,
      };
    })
    .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode));

  const criticalPathIds = topo.filter((id) => {
    const found = computedTasks.find((t) => t.id === id);
    return found?.isCritical;
  });

  // Identify bottlenecks (tasks with >= 2 successors or longest critical tasks)
  const bottlenecks: string[] = [];
  for (const node of nodeMap.values()) {
    if (node.successors.length >= 2) {
      bottlenecks.push(`${node.wbsCode} ${node.name} blocks ${node.successors.length} downstream activities.`);
    }
  }
  const longestCritical = computedTasks
    .filter((t) => t.isCritical && !t.isMilestone)
    .sort((a, b) => b.durationDays - a.durationDays)[0];
  if (longestCritical && longestCritical.durationDays >= 14) {
    bottlenecks.push(
      `Longest critical task: ${longestCritical.wbsCode} ${longestCritical.name} (${longestCritical.durationDays} days, zero float).`
    );
  }

  // Resource conflict detection: overlapping non-milestone tasks assigned to the same role or owner
  const resourceConflicts: PiResourceConflict[] = [];
  const activeTasks = computedTasks.filter((t) => !t.isMilestone);
  for (let i = 0; i < activeTasks.length; i++) {
    for (let j = i + 1; j < activeTasks.length; j++) {
      const a = activeTasks[i];
      const b = activeTasks[j];
      const sameRole =
        a.assignedRole?.trim() &&
        b.assignedRole?.trim() &&
        a.assignedRole.trim().toLowerCase() === b.assignedRole.trim().toLowerCase();
      const sameOwner =
        a.owner?.trim() &&
        b.owner?.trim() &&
        a.owner.trim().toLowerCase() === b.owner.trim().toLowerCase();
      if (!sameRole && !sameOwner) continue;

      const aStart = a.earlyStartDay ?? 0;
      const aEnd = a.earlyFinishDay ?? 0;
      const bStart = b.earlyStartDay ?? 0;
      const bEnd = b.earlyFinishDay ?? 0;
      const overlapStart = Math.max(aStart, bStart);
      const overlapEnd = Math.min(aEnd, bEnd);
      const overlapDays = overlapEnd - overlapStart;
      if (overlapDays > 0) {
        resourceConflicts.push({
          resource: sameRole ? a.assignedRole : a.owner,
          taskAId: a.id,
          taskAName: `${a.wbsCode} ${a.name}`,
          taskBId: b.id,
          taskBName: `${b.wbsCode} ${b.name}`,
          overlapDays,
          startDate: utcMsToIso(baseAnchorMs + overlapStart * DAY_MS),
          endDate: utcMsToIso(baseAnchorMs + Math.max(overlapStart, overlapEnd - 1) * DAY_MS),
        });
      }
    }
  }

  if (resourceConflicts.length > 0) {
    warnings.push(
      `Detected ${resourceConflicts.length} resource scheduling overlap(s). Consider staggering tasks or increasing headcount.`
    );
  }

  return {
    tasks: computedTasks,
    criticalPathIds,
    projectStartDate: utcMsToIso(baseAnchorMs),
    projectEndDate: utcMsToIso(baseAnchorMs + Math.max(0, totalDurationDays - 1) * DAY_MS),
    totalDurationDays,
    hasCycle,
    bottlenecks,
    resourceConflicts: resourceConflicts.slice(0, 25),
    warnings,
  };
}
