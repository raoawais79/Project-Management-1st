import {
  AlertTriangle,
  CalendarPlus,
  Check,
  GitBranch,
  Link2,
  Plus,
  Route,
  Sparkles,
  Unlink2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CellValue,
  FieldDef,
  RecordRow,
  SelectTone,
  WorkspaceView,
} from '../types/workspace';
import { computeCpmSchedule } from '../utils/cpm';
import { cellToString } from '../utils/viewEngine';

type GanttZoom = 'day' | 'week' | 'month';

interface GanttViewProps {
  fields: FieldDef[];
  records: RecordRow[];
  allRecords: RecordRow[];
  view: WorkspaceView;
  onUpdateView: (patch: Partial<WorkspaceView>) => Promise<void>;
  onUpdateRecordDates: (
    recordId: string,
    updates: Record<string, CellValue>
  ) => Promise<void>;
  onUpdateDependencies: (recordId: string, dependsOn: string[]) => Promise<void>;
  onUpdateWbsCode?: (recordId: string, wbsCode: string) => Promise<void>;
  onAddRecord: (initialCells?: Record<string, CellValue>) => Promise<void>;
  onCreateStartDateField: () => Promise<void>;
  onExpandRecord: (record: RecordRow) => void;
}

interface ParsedBar {
  record: RecordRow;
  title: string;
  startMs: number;
  endMs: number;
  startIso: string;
  endIso: string;
  durationDays: number;
  inferredStart: boolean;
  tone: SelectTone;
  statusLabel: string;
  ownerLabel: string;
  dependsOn: string[];
}

interface DragState {
  recordId: string;
  mode: 'move' | 'resize-start' | 'resize-end';
  initialClientX: number;
  origStartMs: number;
  origEndMs: number;
  deltaDays: number;
  moved: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const ROW_HEIGHT = 52;
const HEADER_HEIGHT = 56;
const SIDEBAR_WIDTH = 300;

const ZOOM_DAY_WIDTH: Record<GanttZoom, number> = {
  day: 38,
  week: 16,
  month: 7,
};

const BAR_TONE_CLASSES: Record<SelectTone, string> = {
  blue: 'bg-blue-500/85 dark:bg-blue-500/80 border-blue-300/80 dark:border-blue-300/40 text-white',
  emerald:
    'bg-emerald-500/85 dark:bg-emerald-500/80 border-emerald-300/80 dark:border-emerald-300/40 text-white',
  amber:
    'bg-amber-500/90 dark:bg-amber-500/85 border-amber-300/80 dark:border-amber-300/40 text-slate-950',
  rose: 'bg-rose-500/85 dark:bg-rose-500/80 border-rose-300/80 dark:border-rose-300/40 text-white',
  indigo:
    'bg-indigo-500/85 dark:bg-indigo-500/80 border-indigo-300/80 dark:border-indigo-300/40 text-white',
  slate:
    'bg-slate-600/85 dark:bg-slate-500/80 border-slate-400/80 dark:border-slate-300/40 text-white',
};

function parseIsoDayMs(raw: unknown): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return null;
    return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  }
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  return Date.UTC(y, m, d);
}

function msToIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function wouldCreateCycle(
  successorId: string,
  predecessorId: string,
  records: RecordRow[]
): boolean {
  if (successorId === predecessorId) return true;
  const map = new Map<string, string[]>();
  for (const r of records) {
    map.set(r.id, r.dependsOn || []);
  }
  const visited = new Set<string>();
  const stack = [predecessorId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === successorId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of map.get(cur) || []) {
      stack.push(next);
    }
  }
  return false;
}

export function GanttView({
  fields,
  records,
  allRecords,
  view,
  onUpdateView,
  onUpdateRecordDates,
  onUpdateDependencies,
  onUpdateWbsCode,
  onAddRecord,
  onCreateStartDateField,
  onExpandRecord,
}: GanttViewProps) {
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const leftListScrollRef = useRef<HTMLDivElement>(null);
  const syncingScrollRef = useRef(false);

  const [dragState, setDragState] = useState<DragState | null>(null);
  const [linkingFromId, setLinkingFromId] = useState<string | null>(null);
  const [openDepMenuId, setOpenDepMenuId] = useState<string | null>(null);
  const [hoveredRecordId, setHoveredRecordId] = useState<string | null>(null);
  const [creatingStartField, setCreatingStartField] = useState(false);
  const [resolvingConflicts, setResolvingConflicts] = useState(false);
  const [showCriticalPath, setShowCriticalPath] = useState(true);
  const [editingWbsId, setEditingWbsId] = useState<string | null>(null);
  const [wbsDraft, setWbsDraft] = useState('');

  const zoom: GanttZoom = view.ganttZoom || 'day';
  const dayWidth = ZOOM_DAY_WIDTH[zoom];

  const dateFields = useMemo(() => fields.filter((f) => f.type === 'date'), [fields]);
  const selectFields = useMemo(
    () => fields.filter((f) => f.type === 'singleSelect'),
    [fields]
  );

  const defaultEndField = useMemo(
    () =>
      dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
      dateFields[dateFields.length - 1] ||
      dateFields[0],
    [dateFields]
  );

  const defaultStartField = useMemo(
    () =>
      dateFields.find((f) => /start|begin|kickoff/i.test(f.name)) ||
      (dateFields.length > 1
        ? dateFields.find((f) => f.id !== defaultEndField?.id)
        : undefined),
    [dateFields, defaultEndField]
  );

  const startField =
    dateFields.find((f) => f.id === view.ganttStartFieldId) || defaultStartField;
  const endField =
    dateFields.find((f) => f.id === view.ganttEndFieldId) || defaultEndField;
  const colorField =
    selectFields.find((f) => f.id === view.ganttColorFieldId) || selectFields[0];

  const primaryField = fields[0];
  const ownerField = useMemo(
    () => fields.find((f) => /owner|assignee|lead/i.test(f.name) && f.id !== colorField?.id),
    [fields, colorField]
  );

  const { scheduledBars, unscheduledRecords, timelineStartMs, timelineEndMs, totalDays } =
    useMemo(() => {
      const bars: ParsedBar[] = [];
      const unscheduled: RecordRow[] = [];

      for (const rec of records) {
        const rawEnd = endField ? parseIsoDayMs(rec.cells[endField.id]) : null;
        const rawStart =
          startField && startField.id !== endField?.id
            ? parseIsoDayMs(rec.cells[startField.id])
            : null;

        if (rawStart === null && rawEnd === null) {
          unscheduled.push(rec);
          continue;
        }

        let startMs: number;
        let endMs: number;
        let inferredStart = false;

        if (rawStart !== null && rawEnd !== null) {
          startMs = Math.min(rawStart, rawEnd);
          endMs = Math.max(rawStart, rawEnd);
        } else if (rawEnd !== null) {
          endMs = rawEnd;
          startMs = rawEnd - 6 * DAY_MS;
          inferredStart = true;
        } else {
          startMs = rawStart!;
          endMs = rawStart! + 6 * DAY_MS;
        }

        const colorVal = colorField ? cellToString(rec.cells[colorField.id]) : '';
        const tone: SelectTone =
          colorField?.options?.find((o) => o.label === colorVal)?.tone || 'blue';
        const ownerLabel = ownerField ? cellToString(rec.cells[ownerField.id]) : '';

        bars.push({
          record: rec,
          title: cellToString(rec.cells[primaryField?.id || '']) || 'Untitled',
          startMs,
          endMs,
          startIso: msToIso(startMs),
          endIso: msToIso(endMs),
          durationDays: Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1),
          inferredStart,
          tone,
          statusLabel: colorVal,
          ownerLabel,
          dependsOn: rec.dependsOn || [],
        });
      }

      const now = new Date();
      const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

      let minMs = todayMs - 7 * DAY_MS;
      let maxMs = todayMs + 28 * DAY_MS;
      if (bars.length > 0) {
        minMs = Math.min(...bars.map((b) => b.startMs), todayMs) - 7 * DAY_MS;
        maxMs = Math.max(...bars.map((b) => b.endMs), todayMs) + 14 * DAY_MS;
      }

      const spanDays = Math.max(28, Math.round((maxMs - minMs) / DAY_MS) + 1);
      return {
        scheduledBars: bars,
        unscheduledRecords: unscheduled,
        timelineStartMs: minMs,
        timelineEndMs: minMs + (spanDays - 1) * DAY_MS,
        totalDays: spanDays,
      };
    }, [records, startField, endField, colorField, ownerField, primaryField]);

  const barIndexMap = useMemo(() => {
    const map = new Map<string, { bar: ParsedBar; rowIndex: number }>();
    scheduledBars.forEach((bar, idx) => {
      map.set(bar.record.id, { bar, rowIndex: idx });
    });
    return map;
  }, [scheduledBars]);

  const cpmResult = useMemo(
    () =>
      computeCpmSchedule(
        scheduledBars.map((b) => b.record),
        fields,
        startField?.id,
        endField?.id
      ),
    [scheduledBars, fields, startField?.id, endField?.id]
  );

  // Compute dependency edges and detect schedule conflicts
  const dependencyEdges = useMemo(() => {
    const edges: Array<{
      id: string;
      fromId: string;
      toId: string;
      fromRow: number;
      toRow: number;
      fromStartMs: number;
      fromEndMs: number;
      toStartMs: number;
      toEndMs: number;
      isConflict: boolean;
    }> = [];

    for (const bar of scheduledBars) {
      const toEntry = barIndexMap.get(bar.record.id);
      if (!toEntry) continue;
      for (const predId of bar.dependsOn) {
        const fromEntry = barIndexMap.get(predId);
        if (!fromEntry) continue;
        const isConflict = bar.startMs < fromEntry.bar.endMs;
        edges.push({
          id: `${predId}->${bar.record.id}`,
          fromId: predId,
          toId: bar.record.id,
          fromRow: fromEntry.rowIndex,
          toRow: toEntry.rowIndex,
          fromStartMs: fromEntry.bar.startMs,
          fromEndMs: fromEntry.bar.endMs,
          toStartMs: bar.startMs,
          toEndMs: bar.endMs,
          isConflict,
        });
      }
    }
    return edges;
  }, [scheduledBars, barIndexMap]);

  const conflictRecordIds = useMemo(() => {
    const set = new Set<string>();
    for (const e of dependencyEdges) {
      if (e.isConflict) set.add(e.toId);
    }
    return set;
  }, [dependencyEdges]);

  // Global mouse move/up handlers for drag & resize
  useEffect(() => {
    if (!dragState) return;

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragState.initialClientX;
      const deltaDays = Math.round(dx / dayWidth);
      const moved = dragState.moved || Math.abs(dx) > 4;
      setDragState((cur) => (cur ? { ...cur, deltaDays, moved } : null));
    };

    const handleMouseUp = async () => {
      const current = dragState;
      setDragState(null);

      if (!current.moved || current.deltaDays === 0) {
        const clickedBar = scheduledBars.find((b) => b.record.id === current.recordId);
        if (clickedBar && !linkingFromId) {
          onExpandRecord(clickedBar.record);
        }
        return;
      }

      let nextStartMs = current.origStartMs;
      let nextEndMs = current.origEndMs;

      if (current.mode === 'move') {
        nextStartMs = current.origStartMs + current.deltaDays * DAY_MS;
        nextEndMs = current.origEndMs + current.deltaDays * DAY_MS;
      } else if (current.mode === 'resize-start') {
        nextStartMs = Math.min(
          current.origEndMs,
          current.origStartMs + current.deltaDays * DAY_MS
        );
      } else if (current.mode === 'resize-end') {
        nextEndMs = Math.max(
          current.origStartMs,
          current.origEndMs + current.deltaDays * DAY_MS
        );
      }

      const updates: Record<string, CellValue> = {};
      if (startField && endField && startField.id !== endField.id) {
        updates[startField.id] = msToIso(nextStartMs);
        updates[endField.id] = msToIso(nextEndMs);
      } else if (endField) {
        updates[endField.id] = msToIso(nextEndMs);
      } else if (startField) {
        updates[startField.id] = msToIso(nextStartMs);
      }

      if (Object.keys(updates).length > 0) {
        await onUpdateRecordDates(current.recordId, updates);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    dragState,
    dayWidth,
    scheduledBars,
    startField,
    endField,
    linkingFromId,
    onExpandRecord,
    onUpdateRecordDates,
  ]);

  // Day columns & Month spans for header
  const { daysList, monthSpans } = useMemo(() => {
    const days: Array<{
      ms: number;
      iso: string;
      dayNum: number;
      isWeekend: boolean;
      isMonthStart: boolean;
      isMonday: boolean;
    }> = [];

    const months: Array<{ label: string; startIdx: number; span: number }> = [];
    let currentMonthKey = '';

    for (let i = 0; i < totalDays; i++) {
      const ms = timelineStartMs + i * DAY_MS;
      const d = new Date(ms);
      const dayOfWeek = d.getUTCDay();
      const dayNum = d.getUTCDate();
      const mKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;

      if (mKey !== currentMonthKey) {
        currentMonthKey = mKey;
        months.push({
          label: d.toLocaleDateString('en-US', {
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          }),
          startIdx: i,
          span: 1,
        });
      } else {
        months[months.length - 1].span += 1;
      }

      days.push({
        ms,
        iso: msToIso(ms),
        dayNum,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        isMonthStart: dayNum === 1,
        isMonday: dayOfWeek === 1,
      });
    }

    return { daysList: days, monthSpans: months };
  }, [timelineStartMs, totalDays]);

  const now = new Date();
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const todayOffsetPx =
    todayMs >= timelineStartMs && todayMs <= timelineEndMs
      ? ((todayMs - timelineStartMs) / DAY_MS) * dayWidth
      : null;

  const scrollToTodayOrFirst = () => {
    const el = timelineScrollRef.current;
    if (!el) return;
    if (todayOffsetPx !== null) {
      el.scrollTo({ left: Math.max(0, todayOffsetPx - el.clientWidth / 3), behavior: 'smooth' });
    } else if (scheduledBars.length > 0) {
      const firstPx = ((scheduledBars[0].startMs - timelineStartMs) / DAY_MS) * dayWidth;
      el.scrollTo({ left: Math.max(0, firstPx - 60), behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el || scheduledBars.length === 0) return;
    const minBarMs = Math.min(...scheduledBars.map((b) => b.startMs));
    const offset = ((minBarMs - timelineStartMs) / DAY_MS) * dayWidth;
    el.scrollLeft = Math.max(0, offset - 48);
  }, [view.id, zoom]);

  const syncVerticalScroll = (source: 'left' | 'right') => {
    if (syncingScrollRef.current) return;
    syncingScrollRef.current = true;
    const leftEl = leftListScrollRef.current;
    const rightEl = timelineScrollRef.current;
    if (leftEl && rightEl) {
      if (source === 'left') {
        rightEl.scrollTop = leftEl.scrollTop;
      } else {
        leftEl.scrollTop = rightEl.scrollTop;
      }
    }
    requestAnimationFrame(() => {
      syncingScrollRef.current = false;
    });
  };

  const handleTogglePredecessor = async (successorId: string, predecessorId: string) => {
    const target = allRecords.find((r) => r.id === successorId);
    if (!target) return;
    const cur = target.dependsOn || [];
    if (cur.includes(predecessorId)) {
      await onUpdateDependencies(
        successorId,
        cur.filter((id) => id !== predecessorId)
      );
      return;
    }
    if (wouldCreateCycle(successorId, predecessorId, allRecords)) {
      return;
    }
    await onUpdateDependencies(successorId, [...cur, predecessorId]);
  };

  const handleCompleteLinkClick = async (successorId: string) => {
    if (!linkingFromId) return;
    const predId = linkingFromId;
    setLinkingFromId(null);
    if (predId === successorId || wouldCreateCycle(successorId, predId, allRecords)) {
      return;
    }
    const target = allRecords.find((r) => r.id === successorId);
    const cur = target?.dependsOn || [];
    if (!cur.includes(predId)) {
      await onUpdateDependencies(successorId, [...cur, predId]);
    }
  };

  const handleAutoResolveConflicts = async () => {
    if (dependencyEdges.every((e) => !e.isConflict)) return;
    setResolvingConflicts(true);
    try {
      const spanMap = new Map<string, { startMs: number; endMs: number }>();
      for (const bar of scheduledBars) {
        spanMap.set(bar.record.id, { startMs: bar.startMs, endMs: bar.endMs });
      }

      const changedIds = new Set<string>();
      for (let pass = 0; pass < scheduledBars.length; pass++) {
        let changed = false;
        for (const bar of scheduledBars) {
          const curSpan = spanMap.get(bar.record.id);
          if (!curSpan) continue;
          let requiredStart = curSpan.startMs;
          for (const predId of bar.dependsOn) {
            const predSpan = spanMap.get(predId);
            if (predSpan && requiredStart < predSpan.endMs + DAY_MS) {
              requiredStart = predSpan.endMs + DAY_MS;
            }
          }
          if (requiredStart > curSpan.startMs) {
            const dur = curSpan.endMs - curSpan.startMs;
            spanMap.set(bar.record.id, {
              startMs: requiredStart,
              endMs: requiredStart + dur,
            });
            changedIds.add(bar.record.id);
            changed = true;
          }
        }
        if (!changed) break;
      }

      for (const id of changedIds) {
        const next = spanMap.get(id);
        if (!next) continue;
        const updates: Record<string, CellValue> = {};
        if (startField && endField && startField.id !== endField.id) {
          updates[startField.id] = msToIso(next.startMs);
          updates[endField.id] = msToIso(next.endMs);
        } else if (endField) {
          updates[endField.id] = msToIso(next.endMs);
        }
        if (Object.keys(updates).length > 0) {
          await onUpdateRecordDates(id, updates);
        }
      }
    } finally {
      setResolvingConflicts(false);
    }
  };

  if (dateFields.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md glass-card rounded-2xl p-6 space-y-3">
          <GitBranch className="w-7 h-7 text-blue-600 dark:text-blue-400 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            No Date fields available for Gantt timeline
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Add at least one Date column (or Start Date + Target Date) to plot task durations and
            dependency chains on the Gantt timeline.
          </p>
        </div>
      </div>
    );
  }

  const timelineWidth = totalDays * dayWidth;
  const conflictCount = conflictRecordIds.size;

  const getVisualBarBounds = (bar: ParsedBar) => {
    let startMs = bar.startMs;
    let endMs = bar.endMs;
    if (dragState && dragState.recordId === bar.record.id) {
      if (dragState.mode === 'move') {
        startMs += dragState.deltaDays * DAY_MS;
        endMs += dragState.deltaDays * DAY_MS;
      } else if (dragState.mode === 'resize-start') {
        startMs = Math.min(endMs, startMs + dragState.deltaDays * DAY_MS);
      } else if (dragState.mode === 'resize-end') {
        endMs = Math.max(startMs, endMs + dragState.deltaDays * DAY_MS);
      }
    }
    const leftPx = ((startMs - timelineStartMs) / DAY_MS) * dayWidth;
    const widthPx = Math.max(dayWidth, ((endMs - startMs) / DAY_MS + 1) * dayWidth);
    const durationDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
    return { startMs, endMs, leftPx, widthPx, durationDays };
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-white/12 dark:bg-black/15">
      {/* Gantt Controls Header */}
      <div className="px-5 py-2.5 border-b border-white/45 dark:border-white/15 bg-white/20 dark:bg-white/4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">Start:</span>
            <select
              value={startField?.id || ''}
              onChange={(e) =>
                onUpdateView({ ganttStartFieldId: e.target.value || undefined })
              }
              className="px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                Auto (7d prior)
              </option>
              {dateFields.map((df) => (
                <option
                  key={df.id}
                  value={df.id}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {df.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">End:</span>
            <select
              value={endField?.id || ''}
              onChange={(e) => onUpdateView({ ganttEndFieldId: e.target.value })}
              className="px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              {dateFields.map((df) => (
                <option
                  key={df.id}
                  value={df.id}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {df.name}
                </option>
              ))}
            </select>
          </div>

          {selectFields.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-medium">Color:</span>
              <select
                value={colorField?.id || ''}
                onChange={(e) =>
                  onUpdateView({ ganttColorFieldId: e.target.value || undefined })
                }
                className="px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {selectFields.map((sf) => (
                  <option
                    key={sf.id}
                    value={sf.id}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {sf.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {dateFields.length === 1 && (
            <button
              type="button"
              disabled={creatingStartField}
              onClick={async () => {
                setCreatingStartField(true);
                try {
                  await onCreateStartDateField();
                } finally {
                  setCreatingStartField(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-input text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-white/70 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>{creatingStartField ? 'Adding...' : 'Add Start Date Column'}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {conflictCount > 0 && (
            <button
              type="button"
              disabled={resolvingConflicts}
              onClick={handleAutoResolveConflicts}
              title="Shift dependent tasks so they start after their predecessors finish"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 dark:bg-rose-500/20 border border-rose-400/50 text-xs font-medium text-rose-800 dark:text-rose-200 hover:bg-rose-500/25 whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {resolvingConflicts
                  ? 'Aligning...'
                  : `${conflictCount} dependency ${conflictCount === 1 ? 'conflict' : 'conflicts'} · Auto-align`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCriticalPath((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showCriticalPath
                ? 'bg-rose-600/15 dark:bg-rose-500/25 border border-rose-400/50 text-rose-800 dark:text-rose-200'
                : 'glass-input text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span className="tabular-nums">
              Critical Path ({cpmResult.criticalPathIds.length} · {cpmResult.projectDurationDays}d)
            </span>
          </button>

          <button
            type="button"
            onClick={scrollToTodayOrFirst}
            className="px-2.5 py-1 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-white hover:bg-white/70 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            Focus Timeline
          </button>

          <div className="flex items-center p-0.5 rounded-lg glass-input">
            {(['day', 'week', 'month'] as GanttZoom[]).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => onUpdateView({ ganttZoom: z })}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  zoom === z
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active Dependency Linking Banner */}
      {linkingFromId && (
        <div className="px-5 py-2 bg-blue-600/15 dark:bg-blue-500/20 border-b border-blue-400/40 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-blue-900 dark:text-blue-100 font-medium">
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Click any successor task bar or row to mark it as dependent on{' '}
              <strong>
                {scheduledBars.find((b) => b.record.id === linkingFromId)?.title || 'selected task'}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLinkingFromId(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 font-medium hover:bg-white"
          >
            <X className="w-3 h-3" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {/* Main Split Gantt Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Task List Pane */}
        <div
          style={{ width: SIDEBAR_WIDTH }}
          className="shrink-0 border-r border-white/45 dark:border-white/15 bg-white/30 dark:bg-white/5 flex flex-col overflow-hidden"
        >
          {/* Sticky Header matching timeline header height */}
          <div
            style={{ height: HEADER_HEIGHT }}
            className="shrink-0 px-4 border-b border-white/45 dark:border-white/15 flex items-center justify-between bg-white/35 dark:bg-white/6 backdrop-blur-md"
          >
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Schedule Tasks ({scheduledBars.length})
            </span>
            <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {dependencyEdges.length} links
            </span>
          </div>

          <div
            ref={leftListScrollRef}
            onScroll={() => syncVerticalScroll('left')}
            className="flex-1 overflow-y-auto overflow-x-hidden"
          >
            {scheduledBars.length === 0 ? (
              <div className="p-6 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                <p>No scheduled records have dates in this view yet.</p>
              </div>
            ) : (
              scheduledBars.map((bar, barIdx) => {
                const isConflict = conflictRecordIds.has(bar.record.id);
                const cpmNode = cpmResult.tasksById[bar.record.id];
                const wbsLabel = bar.record.wbsCode?.trim() || cpmNode?.wbsCode || `1.${barIdx + 1}`;
                const wbsDepth = Math.min(2, Math.max(0, wbsLabel.split('.').filter(Boolean).length - 1));
                const isCritical = showCriticalPath && Boolean(cpmNode?.isCritical);
                const isLinkingSource = linkingFromId === bar.record.id;
                const isLinkingTarget =
                  linkingFromId !== null &&
                  linkingFromId !== bar.record.id &&
                  !wouldCreateCycle(bar.record.id, linkingFromId, allRecords);

                return (
                  <div
                    key={bar.record.id}
                    style={{ height: ROW_HEIGHT, paddingLeft: 14 + wbsDepth * 10 }}
                    onMouseEnter={() => setHoveredRecordId(bar.record.id)}
                    onMouseLeave={() => setHoveredRecordId(null)}
                    onClick={() => {
                      if (isLinkingTarget) {
                        handleCompleteLinkClick(bar.record.id);
                      }
                    }}
                    className={`relative pr-3.5 border-b border-white/35 dark:border-white/10 flex items-center justify-between gap-2 transition-colors ${
                      isLinkingTarget
                        ? 'cursor-pointer hover:bg-blue-500/15 dark:hover:bg-blue-500/20'
                        : hoveredRecordId === bar.record.id
                          ? 'bg-white/40 dark:bg-white/8'
                          : ''
                    } ${isLinkingSource ? 'bg-blue-500/15 dark:bg-blue-500/20' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {editingWbsId === bar.record.id && onUpdateWbsCode ? (
                          <input
                            type="text"
                            autoFocus
                            value={wbsDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setWbsDraft(e.target.value)}
                            onBlur={async () => {
                              const next = wbsDraft.trim();
                              setEditingWbsId(null);
                              if (next && next !== wbsLabel) {
                                await onUpdateWbsCode(bar.record.id, next);
                              }
                            }}
                            onKeyDown={async (e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setEditingWbsId(null);
                              }
                            }}
                            className="w-11 px-1 py-0.5 text-[10px] font-mono tabular-nums rounded glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500 shrink-0"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!onUpdateWbsCode) return;
                              setWbsDraft(wbsLabel);
                              setEditingWbsId(bar.record.id);
                            }}
                            title={onUpdateWbsCode ? 'Click to edit WBS code' : 'WBS code'}
                            className="text-[10px] font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-300 shrink-0"
                          >
                            {wbsLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isLinkingTarget) {
                              handleCompleteLinkClick(bar.record.id);
                            } else {
                              onExpandRecord(bar.record);
                            }
                          }}
                          className={`text-xs font-medium truncate text-left ${
                            isCritical
                              ? 'text-rose-800 dark:text-rose-200 font-semibold'
                              : 'text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-300'
                          }`}
                        >
                          {bar.title}
                        </button>
                        {isConflict && (
                          <span
                            title="Starts before predecessor completes"
                            className="text-rose-600 dark:text-rose-400 shrink-0"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                        <span>{bar.durationDays}d</span>
                        {showCriticalPath && cpmNode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                cpmNode.isCritical
                                  ? 'text-rose-700 dark:text-rose-300 font-semibold'
                                  : 'text-slate-600 dark:text-slate-300'
                              }
                            >
                              {cpmNode.isCritical ? 'Critical' : `+${cpmNode.totalFloatDays}d float`}
                            </span>
                          </>
                        )}
                        {bar.statusLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{bar.statusLabel}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="relative flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenDepMenuId((cur) =>
                            cur === bar.record.id ? null : bar.record.id
                          );
                        }}
                        title="Manage predecessor dependencies"
                        className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                          bar.dependsOn.length > 0
                            ? 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-800 dark:text-blue-200'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/12'
                        }`}
                      >
                        <GitBranch className="w-3 h-3" />
                        <span className="tabular-nums">{bar.dependsOn.length}</span>
                      </button>

                      {openDepMenuId === bar.record.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-full mt-1 z-40 w-64 rounded-xl glass-window p-2.5 shadow-xl space-y-2"
                        >
                          <div className="flex items-center justify-between border-b border-white/40 dark:border-white/15 pb-1.5">
                            <span className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                              Predecessors for {bar.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => setOpenDepMenuId(null)}
                              className="p-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="max-h-44 overflow-y-auto space-y-1">
                            {allRecords
                              .filter((other) => other.id !== bar.record.id)
                              .map((other) => {
                                const isLinked = bar.dependsOn.includes(other.id);
                                const cyclic =
                                  !isLinked &&
                                  wouldCreateCycle(bar.record.id, other.id, allRecords);
                                const otherTitle =
                                  cellToString(other.cells[primaryField?.id || '']) || 'Untitled';
                                return (
                                  <button
                                    key={other.id}
                                    type="button"
                                    disabled={cyclic}
                                    onClick={() =>
                                      handleTogglePredecessor(bar.record.id, other.id)
                                    }
                                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors ${
                                      isLinked
                                        ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-900 dark:text-blue-100 font-medium'
                                        : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10 disabled:opacity-40'
                                    }`}
                                  >
                                    <span className="truncate">{otherTitle}</span>
                                    {isLinked ? (
                                      <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-300 shrink-0" />
                                    ) : cyclic ? (
                                      <span className="text-[10px] text-slate-400 shrink-0">
                                        cycle
                                      </span>
                                    ) : null}
                                  </button>
                                );
                              })}
                          </div>

                          {bar.dependsOn.length > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdateDependencies(bar.record.id, []);
                                setOpenDepMenuId(null);
                              }}
                              className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/15"
                            >
                              <Unlink2 className="w-3 h-3" />
                              <span>Clear all dependencies</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Add milestone shortcut row */}
            <div className="p-3">
              <button
                type="button"
                onClick={() => {
                  const todayIso = msToIso(todayMs);
                  const plus5Iso = msToIso(todayMs + 5 * DAY_MS);
                  const newCells: Record<string, CellValue> = {
                    [primaryField?.id || '']: 'New Scheduled Milestone',
                  };
                  if (startField && endField && startField.id !== endField.id) {
                    newCells[startField.id] = todayIso;
                    newCells[endField.id] = plus5Iso;
                  } else if (endField) {
                    newCells[endField.id] = plus5Iso;
                  }
                  onAddRecord(newCells);
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Milestone</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Timeline Grid & SVG Dependency Layer */}
        <div
          ref={timelineScrollRef}
          onScroll={() => syncVerticalScroll('right')}
          className="flex-1 overflow-auto relative select-none"
        >
          <div style={{ width: timelineWidth, minWidth: '100%' }} className="relative">
            {/* Sticky Top Date Scale Header */}
            <div
              style={{ height: HEADER_HEIGHT }}
              className="sticky top-0 z-20 border-b border-white/45 dark:border-white/15 bg-white/55 dark:bg-slate-900/75 backdrop-blur-md flex flex-col"
            >
              {/* Month Band */}
              <div className="h-6 flex border-b border-white/40 dark:border-white/10">
                {monthSpans.map((m) => (
                  <div
                    key={`${m.label}-${m.startIdx}`}
                    style={{ width: m.span * dayWidth }}
                    className="shrink-0 px-2.5 flex items-center text-[11px] font-semibold text-slate-800 dark:text-slate-100 border-r border-white/40 dark:border-white/10 truncate"
                  >
                    {m.label}
                  </div>
                ))}
              </div>

              {/* Day / Week Ticks */}
              <div className="flex-1 flex">
                {daysList.map((d, idx) => {
                  const showLabel =
                    zoom === 'day' ||
                    (zoom === 'week' && (d.isMonday || idx === 0)) ||
                    (zoom === 'month' && d.isMonthStart);

                  return (
                    <div
                      key={d.iso}
                      style={{ width: dayWidth }}
                      className={`shrink-0 flex items-center justify-center text-[10px] font-mono tabular-nums border-r border-white/30 dark:border-white/10 ${
                        d.ms === todayMs
                          ? 'bg-blue-600/20 text-blue-800 dark:text-blue-200 font-bold'
                          : d.isWeekend && zoom === 'day'
                            ? 'bg-slate-900/[0.04] dark:bg-white/[0.03] text-slate-500 dark:text-slate-400'
                            : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {showLabel ? d.dayNum : ''}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Schedule Rows + Background Grid + SVG Dependency Arrows */}
            <div
              style={{ height: Math.max(scheduledBars.length * ROW_HEIGHT, 240) }}
              className="relative"
            >
              {/* Vertical Column Grid Lines */}
              <div className="pointer-events-none absolute inset-0 flex">
                {daysList.map((d) => (
                  <div
                    key={d.iso}
                    style={{ width: dayWidth }}
                    className={`shrink-0 h-full border-r ${
                      d.isMonthStart
                        ? 'border-white/55 dark:border-white/20'
                        : 'border-white/25 dark:border-white/8'
                    } ${
                      d.isWeekend && zoom === 'day'
                        ? 'bg-slate-900/[0.03] dark:bg-white/[0.02]'
                        : ''
                    }`}
                  />
                ))}
              </div>

              {/* Today Marker Line */}
              {todayOffsetPx !== null && (
                <div
                  style={{ left: todayOffsetPx + dayWidth / 2 }}
                  className="pointer-events-none absolute top-0 bottom-0 z-10 border-l-2 border-blue-600/75 dark:border-blue-400/75"
                />
              )}

              {/* Row Horizontal Dividers */}
              {scheduledBars.map((bar, idx) => (
                <div
                  key={`rowbg-${bar.record.id}`}
                  style={{ top: idx * ROW_HEIGHT, height: ROW_HEIGHT }}
                  className={`absolute left-0 right-0 border-b border-white/30 dark:border-white/10 transition-colors ${
                    hoveredRecordId === bar.record.id
                      ? 'bg-white/25 dark:bg-white/6'
                      : ''
                  }`}
                />
              ))}

              {/* SVG Dependency Arrows Layer */}
              <svg
                width={timelineWidth}
                height={Math.max(scheduledBars.length * ROW_HEIGHT, 240)}
                className="pointer-events-none absolute inset-0 z-10 overflow-visible"
              >
                <defs>
                  <marker
                    id="gantt-arrow-normal"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(59,130,246,0.85)" />
                  </marker>
                  <marker
                    id="gantt-arrow-conflict"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(225,29,72,0.9)" />
                  </marker>
                </defs>

                {dependencyEdges.map((edge) => {
                  const fromEntry = barIndexMap.get(edge.fromId);
                  const toEntry = barIndexMap.get(edge.toId);
                  if (!fromEntry || !toEntry) return null;

                  const fromBounds = getVisualBarBounds(fromEntry.bar);
                  const toBounds = getVisualBarBounds(toEntry.bar);

                  const x1 = fromBounds.leftPx + fromBounds.widthPx;
                  const y1 = edge.fromRow * ROW_HEIGHT + ROW_HEIGHT / 2;
                  const x2 = toBounds.leftPx - 2;
                  const y2 = edge.toRow * ROW_HEIGHT + ROW_HEIGHT / 2;

                  const highlighted =
                    hoveredRecordId === edge.fromId || hoveredRecordId === edge.toId;
                  const curveOffset = Math.max(24, Math.abs(x2 - x1) * 0.45);
                  const pathD =
                    x2 >= x1 - 8
                      ? `M ${x1} ${y1} C ${x1 + curveOffset} ${y1}, ${x2 - curveOffset} ${y2}, ${x2} ${y2}`
                      : `M ${x1} ${y1} C ${x1 + 26} ${y1}, ${x1 + 26} ${(y1 + y2) / 2}, ${(x1 + x2) / 2} ${(y1 + y2) / 2} S ${x2 - 26} ${y2}, ${x2} ${y2}`;

                  const conflict = toBounds.startMs < fromBounds.endMs;
                  const fromCpm = cpmResult.tasksById[edge.fromId];
                  const toCpm = cpmResult.tasksById[edge.toId];
                  const isCriticalEdge =
                    showCriticalPath &&
                    Boolean(fromCpm?.isCritical) &&
                    Boolean(toCpm?.isCritical);

                  return (
                    <path
                      key={edge.id}
                      d={pathD}
                      fill="none"
                      stroke={
                        conflict || isCriticalEdge
                          ? 'rgba(225, 29, 72, 0.9)'
                          : highlighted
                            ? 'rgba(37, 99, 235, 0.95)'
                            : 'rgba(59, 130, 246, 0.65)'
                      }
                      strokeWidth={highlighted || conflict || isCriticalEdge ? 2.3 : 1.6}
                      strokeDasharray={conflict ? '4 3' : undefined}
                      markerEnd={
                        conflict || isCriticalEdge
                          ? 'url(#gantt-arrow-conflict)'
                          : 'url(#gantt-arrow-normal)'
                      }
                    />
                  );
                })}
              </svg>

              {/* Draggable Task Bars */}
              {scheduledBars.map((bar, idx) => {
                const { startMs, endMs, leftPx, widthPx, durationDays } =
                  getVisualBarBounds(bar);
                const isDragging = dragState?.recordId === bar.record.id;
                const isCriticalBar =
                  showCriticalPath && Boolean(cpmResult.tasksById[bar.record.id]?.isCritical);
                const isLinkingTarget =
                  linkingFromId !== null &&
                  linkingFromId !== bar.record.id &&
                  !wouldCreateCycle(bar.record.id, linkingFromId, allRecords);

                return (
                  <div
                    key={bar.record.id}
                    style={{
                      top: idx * ROW_HEIGHT + 10,
                      left: leftPx,
                      width: widthPx,
                      height: ROW_HEIGHT - 20,
                    }}
                    onMouseEnter={() => setHoveredRecordId(bar.record.id)}
                    onMouseLeave={() => setHoveredRecordId(null)}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      if (isLinkingTarget) {
                        e.stopPropagation();
                        handleCompleteLinkClick(bar.record.id);
                        return;
                      }
                      e.stopPropagation();
                      setDragState({
                        recordId: bar.record.id,
                        mode: 'move',
                        initialClientX: e.clientX,
                        origStartMs: bar.startMs,
                        origEndMs: bar.endMs,
                        deltaDays: 0,
                        moved: false,
                      });
                    }}
                    className={`group absolute z-20 rounded-lg border backdrop-blur-sm shadow-sm flex items-center justify-between px-2.5 transition-shadow ${
                      BAR_TONE_CLASSES[bar.tone]
                    } ${
                      isLinkingTarget
                        ? 'cursor-pointer ring-2 ring-blue-500 ring-offset-1'
                        : isCriticalBar
                          ? 'cursor-grab active:cursor-grabbing ring-2 ring-rose-500/90 ring-offset-1 ring-offset-white/30'
                          : 'cursor-grab active:cursor-grabbing'
                    } ${isDragging ? 'shadow-lg ring-2 ring-white/80 z-30' : 'hover:shadow-md'}`}
                  >
                    {/* Left Resize Handle (only when Start and End fields are distinct) */}
                    {startField && endField && startField.id !== endField.id && (
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setDragState({
                            recordId: bar.record.id,
                            mode: 'resize-start',
                            initialClientX: e.clientX,
                            origStartMs: bar.startMs,
                            origEndMs: bar.endMs,
                            deltaDays: 0,
                            moved: false,
                          });
                        }}
                        title="Drag to change start date"
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize rounded-l-lg hover:bg-black/20"
                      />
                    )}

                    <div className="flex items-center gap-1.5 min-w-0 flex-1 pointer-events-none">
                      <span className="text-[11px] font-semibold truncate">
                        {bar.title}
                      </span>
                      {widthPx > 125 && (
                        <span className="text-[10px] opacity-85 tabular-nums shrink-0">
                          · {durationDays}d
                        </span>
                      )}
                    </div>

                    {/* Quick Dependency Link Handle on Hover */}
                    {!linkingFromId && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setLinkingFromId(bar.record.id);
                        }}
                        title="Link a dependent task"
                        className="opacity-0 group-hover:opacity-100 ml-1 p-0.5 rounded bg-black/20 hover:bg-black/35 text-white transition-opacity shrink-0"
                      >
                        <Link2 className="w-3 h-3" />
                      </button>
                    )}

                    {/* Right Resize Handle */}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDragState({
                          recordId: bar.record.id,
                          mode: 'resize-end',
                          initialClientX: e.clientX,
                          origStartMs: bar.startMs,
                          origEndMs: bar.endMs,
                          deltaDays: 0,
                          moved: false,
                        });
                      }}
                      title="Drag to change end date"
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize rounded-r-lg hover:bg-black/20"
                    />

                    {/* Live Drag Tooltip */}
                    {isDragging && dragState.moved && (
                      <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-mono tabular-nums whitespace-nowrap shadow-md">
                        {formatShortDate(startMs)} → {formatShortDate(endMs)} ({durationDays}d)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Unscheduled Records Strip (if any lack dates) */}
      {unscheduledRecords.length > 0 && (
        <div className="px-5 py-2.5 border-t border-white/45 dark:border-white/15 bg-white/25 dark:bg-white/5 flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="font-medium">
              {unscheduledRecords.length} unscheduled{' '}
              {unscheduledRecords.length === 1 ? 'task' : 'tasks'}:
            </span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto">
            {unscheduledRecords.slice(0, 6).map((rec) => {
              const title = cellToString(rec.cells[primaryField?.id || '']) || 'Untitled';
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    const todayIso = msToIso(todayMs);
                    const plus5Iso = msToIso(todayMs + 5 * DAY_MS);
                    const updates: Record<string, CellValue> = {};
                    if (startField && endField && startField.id !== endField.id) {
                      updates[startField.id] = todayIso;
                      updates[endField.id] = plus5Iso;
                    } else if (endField) {
                      updates[endField.id] = plus5Iso;
                    }
                    onUpdateRecordDates(rec.id, updates);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-input text-[11px] font-medium text-slate-800 dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
                >
                  <CalendarPlus className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                  <span className="max-w-[160px] truncate">{title}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
