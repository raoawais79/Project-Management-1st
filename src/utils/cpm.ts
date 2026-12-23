import type { FieldDef, RecordRow } from '../types/workspace';
import { cellToString } from './viewEngine';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CpmTaskNode {
  record: RecordRow;
  wbsCode: string;
  wbsDepth: number;
  title: string;
  startMs: number;
  endMs: number;
  startIso: string;
  endIso: string;
  durationDays: number;
  dependsOn: string[];
  successors: string[];
  earlyStartDay: number;
  earlyFinishDay: number;
  lateStartDay: number;
  lateFinishDay: number;
  totalFloatDays: number;
  isCritical: boolean;
}

export interface CpmScheduleResult {
  tasks: CpmTaskNode[];
  tasksById: Record<string, CpmTaskNode>;
  criticalPathIds: string[];
  projectStartMs: number;
  projectEndMs: number;
  projectDurationDays: number;
  hasCycle: boolean;
}

export function parseDateToUtcMs(raw: unknown): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

export function utcMsToIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function compareWbsCodes(a: string, b: string): number {
  const pa = a.split('.').map((p) => Number.parseInt(p, 10));
  const pb = b.split('.').map((p) => Number.parseInt(p, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = Number.isFinite(pa[i]) ? pa[i] : -1;
    const nb = Number.isFinite(pb[i]) ? pb[i] : -1;
    if (na !== nb) return na - nb;
  }
  return a.localeCompare(b);
}

export function computeCpmSchedule(
  records: RecordRow[],
  fields: FieldDef[],
  startFieldId?: string,
  endFieldId?: string
): CpmScheduleResult {
  const dateFields = fields.filter((f) => f.type === 'date');
  const endField =
    dateFields.find((f) => f.id === endFieldId) ||
    dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
    dateFields[dateFields.length - 1] ||
    dateFields[0];
  const startField =
    dateFields.find((f) => f.id === startFieldId) ||
    dateFields.find((f) => /start|begin|kickoff/i.test(f.name)) ||
    (dateFields.length > 1 ? dateFields.find((f) => f.id !== endField?.id) : undefined);

  const primaryField = fields[0];
  const now = new Date();
  const fallbackTodayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const validIds = new Set(records.map((r) => r.id));

  const rawNodes = records.map((rec, index) => {
    const rawEnd = endField ? parseDateToUtcMs(rec.cells[endField.id]) : null;
    const rawStart =
      startField && startField.id !== endField?.id
        ? parseDateToUtcMs(rec.cells[startField.id])
        : null;

    let startMs: number;
    let endMs: number;
    if (rawStart !== null && rawEnd !== null) {
      startMs = Math.min(rawStart, rawEnd);
      endMs = Math.max(rawStart, rawEnd);
    } else if (rawEnd !== null) {
      endMs = rawEnd;
      startMs = rawEnd - 6 * DAY_MS;
    } else if (rawStart !== null) {
      startMs = rawStart;
      endMs = rawStart + 6 * DAY_MS;
    } else {
      startMs = fallbackTodayMs;
      endMs = fallbackTodayMs + 4 * DAY_MS;
    }

    const durationDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
    const wbsCode = rec.wbsCode?.trim() || `1.${index + 1}`;
    const wbsDepth = Math.max(0, wbsCode.split('.').filter(Boolean).length - 1);

    return {
      record: rec,
      wbsCode,
      wbsDepth,
      title: cellToString(rec.cells[primaryField?.id || '']) || 'Untitled Task',
      startMs,
      endMs,
      startIso: utcMsToIso(startMs),
      endIso: utcMsToIso(endMs),
      durationDays,
      dependsOn: (rec.dependsOn || []).filter((id) => id !== rec.id && validIds.has(id)),
      successors: [] as string[],
      earlyStartDay: 0,
      earlyFinishDay: durationDays,
      lateStartDay: 0,
      lateFinishDay: durationDays,
      totalFloatDays: 0,
      isCritical: false,
    };
  });

  if (rawNodes.length === 0) {
    return {
      tasks: [],
      tasksById: {},
      criticalPathIds: [],
      projectStartMs: fallbackTodayMs,
      projectEndMs: fallbackTodayMs,
      projectDurationDays: 0,
      hasCycle: false,
    };
  }

  const nodeMap = new Map<string, CpmTaskNode>();
  for (const n of rawNodes) {
    nodeMap.set(n.record.id, n);
  }
  for (const n of rawNodes) {
    for (const predId of n.dependsOn) {
      const pred = nodeMap.get(predId);
      if (pred && !pred.successors.includes(n.record.id)) {
        pred.successors.push(n.record.id);
      }
    }
  }

  // Topological sort (Kahn's algorithm)
  const inDegree = new Map<string, number>();
  for (const n of rawNodes) {
    inDegree.set(n.record.id, n.dependsOn.length);
  }
  const queue: string[] = rawNodes
    .filter((n) => (inDegree.get(n.record.id) || 0) === 0)
    .map((n) => n.record.id);
  const topoOrder: string[] = [];

  while (queue.length > 0) {
    const id = queue.shift()!;
    topoOrder.push(id);
    const node = nodeMap.get(id)!;
    for (const succId of node.successors) {
      const nextDeg = (inDegree.get(succId) || 0) - 1;
      inDegree.set(succId, nextDeg);
      if (nextDeg === 0) {
        queue.push(succId);
      }
    }
  }

  const hasCycle = topoOrder.length < rawNodes.length;
  if (hasCycle) {
    for (const n of rawNodes) {
      if (!topoOrder.includes(n.record.id)) {
        topoOrder.push(n.record.id);
      }
    }
  }

  const minStartMs = Math.min(...rawNodes.map((n) => n.startMs));

  // Forward Pass: Early Start / Early Finish (respecting scheduled anchor start or predecessor EF)
  for (const id of topoOrder) {
    const node = nodeMap.get(id)!;
    const scheduledStartOffset = Math.max(0, Math.round((node.startMs - minStartMs) / DAY_MS));
    let predFinishMax = 0;
    for (const predId of node.dependsOn) {
      const pred = nodeMap.get(predId);
      if (pred && pred.earlyFinishDay > predFinishMax) {
        predFinishMax = pred.earlyFinishDay;
      }
    }
    node.earlyStartDay =
      node.dependsOn.length > 0 ? predFinishMax : scheduledStartOffset;
    node.earlyFinishDay = node.earlyStartDay + node.durationDays;
  }

  const projectDurationDays = Math.max(...rawNodes.map((n) => n.earlyFinishDay), 1);

  // Backward Pass: Late Finish / Late Start
  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const node = nodeMap.get(topoOrder[i])!;
    if (node.successors.length === 0) {
      node.lateFinishDay = projectDurationDays;
    } else {
      let minSuccLs = projectDurationDays;
      for (const succId of node.successors) {
        const succ = nodeMap.get(succId);
        if (succ && succ.lateStartDay < minSuccLs) {
          minSuccLs = succ.lateStartDay;
        }
      }
      node.lateFinishDay = minSuccLs;
    }
    node.lateStartDay = node.lateFinishDay - node.durationDays;
    node.totalFloatDays = node.lateStartDay - node.earlyStartDay;
    node.isCritical = node.totalFloatDays <= 0;
  }

  // Order tasks cleanly by WBS code for display
  const ordered = [...rawNodes].sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode));
  const criticalPathIds = topoOrder.filter((id) => nodeMap.get(id)?.isCritical);

  const tasksById: Record<string, CpmTaskNode> = {};
  for (const n of ordered) {
    tasksById[n.record.id] = n;
  }

  return {
    tasks: ordered,
    tasksById,
    criticalPathIds,
    projectStartMs: minStartMs,
    projectEndMs: minStartMs + Math.max(0, projectDurationDays - 1) * DAY_MS,
    projectDurationDays,
    hasCycle,
  };
}
