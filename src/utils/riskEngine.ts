import type {
  BaseDef,
  ProjectRiskAssessment,
  ProjectSuiteData,
  RecordRow,
  RiskAlertAcknowledgement,
  RiskAlertCategory,
  RiskAlertItem,
  RiskAlertSeverity,
  RiskAlertState,
  RiskAlertThresholds,
  RiskCategoryStatus,
  RiskDataCoverageItem,
  TableDef,
  WorkspaceDatabase,
  WorkspaceRiskAssessmentResponse,
} from '../types/workspace.ts';
import { computeCpmSchedule, parseDateToUtcMs, utcMsToIso } from './cpm.ts';
import { cellToString } from './viewEngine.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_RISK_THRESHOLDS: RiskAlertThresholds = {
  budgetWarningPct: 85,
  budgetCriticalPct: 100,
  deadlineBufferDays: 7,
  criticalOverdueCount: 2,
  trendDropPercent: 3,
  workloadWarningCount: 3,
  riskScoreOrange: 10,
  riskScoreRed: 15,
  criticalDefectRedCount: 1,
  majorDefectOrangeCount: 3,
};

export const RISK_SEVERITY_RANK: Record<RiskAlertSeverity, number> = {
  green: 0,
  gray: 1,
  yellow: 2,
  orange: 3,
  red: 4,
};

export const RISK_SEVERITY_LABELS: Record<RiskAlertSeverity, string> = {
  green: 'Stable',
  yellow: 'Early Risk',
  orange: 'Emerging Risk',
  red: 'Critical Risk',
  gray: 'Insufficient Data',
};

export const RISK_STATE_LABELS: Record<RiskAlertState, string> = {
  current_failure: 'Current Failure',
  emerging_risk: 'Emerging Risk',
  possible_future_failure: 'Possible Future Failure',
  stable: 'Stable',
  insufficient_data: 'Insufficient Data',
};

export const RISK_CATEGORY_META: Array<{ category: RiskAlertCategory; label: string }> = [
  { category: 'deadline', label: 'Deadline Failures' },
  { category: 'budget', label: 'Budget Risks' },
  { category: 'compliance', label: 'Requirement Compliance' },
  { category: 'resource', label: 'Resource Shortages' },
  { category: 'milestone', label: 'Milestone Delays' },
  { category: 'quality', label: 'Quality Problems' },
  { category: 'performance', label: 'Performance Trends' },
  { category: 'dependency', label: 'Critical Dependencies' },
  { category: 'scope', label: 'Scope Problems' },
  { category: 'register', label: 'Risk Register Escalations' },
];

export function severityRank(severity: RiskAlertSeverity): number {
  return RISK_SEVERITY_RANK[severity] ?? 0;
}

export function maxSeverity(severities: RiskAlertSeverity[]): RiskAlertSeverity {
  if (severities.length === 0) return 'gray';
  let best: RiskAlertSeverity = severities[0];
  for (let i = 1; i < severities.length; i++) {
    if (severityRank(severities[i]) > severityRank(best)) {
      best = severities[i];
    }
  }
  return best;
}

export function normalizeThresholds(
  input?: Partial<RiskAlertThresholds>
): RiskAlertThresholds {
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  return {
    budgetWarningPct: clamp(input?.budgetWarningPct, DEFAULT_RISK_THRESHOLDS.budgetWarningPct, 50, 99),
    budgetCriticalPct: clamp(input?.budgetCriticalPct, DEFAULT_RISK_THRESHOLDS.budgetCriticalPct, 80, 150),
    deadlineBufferDays: clamp(input?.deadlineBufferDays, DEFAULT_RISK_THRESHOLDS.deadlineBufferDays, 1, 60),
    criticalOverdueCount: clamp(input?.criticalOverdueCount, DEFAULT_RISK_THRESHOLDS.criticalOverdueCount, 1, 20),
    trendDropPercent: clamp(input?.trendDropPercent, DEFAULT_RISK_THRESHOLDS.trendDropPercent, 0.5, 50),
    workloadWarningCount: clamp(input?.workloadWarningCount, DEFAULT_RISK_THRESHOLDS.workloadWarningCount, 2, 20),
    riskScoreOrange: clamp(input?.riskScoreOrange, DEFAULT_RISK_THRESHOLDS.riskScoreOrange, 4, 24),
    riskScoreRed: clamp(input?.riskScoreRed, DEFAULT_RISK_THRESHOLDS.riskScoreRed, 6, 25),
    criticalDefectRedCount: clamp(input?.criticalDefectRedCount, DEFAULT_RISK_THRESHOLDS.criticalDefectRedCount, 1, 20),
    majorDefectOrangeCount: clamp(input?.majorDefectOrangeCount, DEFAULT_RISK_THRESHOLDS.majorDefectOrangeCount, 1, 50),
  };
}

function fmtMoney(amount: number, symbol: string): string {
  const rounded = Math.round(amount);
  return `${symbol}${rounded.toLocaleString('en-US')}`;
}

function isCompletedStatus(statusText: string): boolean {
  return /\b(done|complete|completed|launched|closed|won|shipped|resolved|approved)\b/i.test(
    statusText
  );
}

function isBlockedStatus(statusText: string): boolean {
  return /\b(blocked|at risk|delayed|on hold|paused|stalled|failed|lost)\b/i.test(
    statusText
  );
}

function pickScheduleTable(base: BaseDef): TableDef | undefined {
  return (
    base.tables.find((t) =>
      t.fields.some((f) => f.type === 'date' && /target|end|due|close/i.test(f.name))
    ) ||
    base.tables.find((t) => t.fields.some((f) => f.type === 'date')) ||
    base.tables[0]
  );
}

function createEmptyCounts(): Record<RiskAlertSeverity, number> {
  return { green: 0, yellow: 0, orange: 0, red: 0, gray: 0 };
}

function makeAlert(
  partial: Omit<
    RiskAlertItem,
    'detectedAt' | 'acknowledged' | 'acknowledgedAt' | 'acknowledgedBy' | 'acknowledgeNote'
  >,
  detectedAt: string,
  ackMap: Map<string, RiskAlertAcknowledgement>
): RiskAlertItem {
  const ack = ackMap.get(partial.id);
  return {
    ...partial,
    detectedAt,
    acknowledged: Boolean(ack),
    acknowledgedAt: ack?.acknowledgedAt,
    acknowledgedBy: ack?.ownerId,
    acknowledgeNote: ack?.note,
  };
}

/**
 * Deterministic 9-step predictive risk assessment for a single project (Base + Project Suite).
 * Reuses computeCpmSchedule directly and never invents numerical probabilities.
 */
export function evaluateProjectRisk(params: {
  base: BaseDef;
  suite?: ProjectSuiteData;
  currencySymbol: string;
  nowMs?: number;
  thresholds?: RiskAlertThresholds;
  acknowledgements?: RiskAlertAcknowledgement[];
}): ProjectRiskAssessment {
  const {
    base,
    suite,
    currencySymbol,
    nowMs = Date.now(),
    thresholds = DEFAULT_RISK_THRESHOLDS,
    acknowledgements = [],
  } = params;

  const detectedAt = new Date(nowMs).toISOString();
  const todayUtcMs = Date.UTC(
    new Date(nowMs).getUTCFullYear(),
    new Date(nowMs).getUTCMonth(),
    new Date(nowMs).getUTCDate()
  );
  const ackMap = new Map<string, RiskAlertAcknowledgement>();
  for (const ack of acknowledgements) {
    ackMap.set(ack.alertId, ack);
  }

  const alerts: RiskAlertItem[] = [];
  const dataCoverage: RiskDataCoverageItem[] = [];
  const missingDataRequirements: string[] = [];

  // STEP 1 & 2: Read authorized project baselines & schedule records
  const scheduleTable = pickScheduleTable(base);
  const fields = scheduleTable?.fields || [];
  const records = scheduleTable?.records || [];

  const titleField = fields[0];
  const statusField = fields.find(
    (f) => f.type === 'singleSelect' && /status|stage|state|phase/i.test(f.name)
  ) || fields.find((f) => f.type === 'singleSelect');
  const ownerField = fields.find((f) => /owner|assignee|lead|manager/i.test(f.name));
  const targetDateField =
    fields.find((f) => f.type === 'date' && /target|end|due|close/i.test(f.name)) ||
    fields.find((f) => f.type === 'date');
  const startDateField = fields.find(
    (f) => f.type === 'date' && f.id !== targetDateField?.id && /start|begin|kickoff/i.test(f.name)
  );
  const budgetField = fields.find(
    (f) => f.type === 'currency' || /budget|cost|value|amount/i.test(f.name)
  );
  const signoffField = fields.find(
    (f) => f.type === 'checkbox' && /approve|sign|ready|complete/i.test(f.name)
  );

  const charter = suite?.charter;
  const charterEndMs = charter?.targetEndDate ? parseDateToUtcMs(charter.targetEndDate) : null;
  const charterStartMs = charter?.startDate ? parseDateToUtcMs(charter.startDate) : null;
  const charterOwner = charter?.projectManager || charter?.sponsor || undefined;

  const datedRecords = targetDateField
    ? records.filter((r) => parseDateToUtcMs(r.cells[targetDateField.id]) !== null)
    : [];

  dataCoverage.push({
    area: 'Project Charter Baseline',
    present: Boolean(charter && charter.startDate && charter.targetEndDate),
    detail: charter
      ? `${charter.approvalStatus} · ${charter.startDate || 'No start'} to ${charter.targetEndDate || 'No target end'}`
      : 'No Project Charter defined.',
  });
  if (!charter || !charter.targetEndDate) {
    missingDataRequirements.push('Charter target end date missing (needed for deadline forecasting).');
  }

  dataCoverage.push({
    area: 'Dated Schedule Tasks',
    present: datedRecords.length > 0,
    detail: `${datedRecords.length} of ${records.length} rows in "${scheduleTable?.name || 'Table'}" carry target dates.`,
  });
  if (datedRecords.length === 0) {
    missingDataRequirements.push('No target dates on schedule tasks (needed for deadline & milestone slip detection).');
  }

  const budgetItems = suite?.budgetItems || [];
  const hasBudgetBaseline = budgetItems.length > 0;
  dataCoverage.push({
    area: 'Budget Plan Actuals vs Planned',
    present: hasBudgetBaseline,
    detail: hasBudgetBaseline
      ? `${budgetItems.length} line item(s) tracked with ${suite?.contingencyPercent ?? 0}% contingency.`
      : 'No Budget Plan line items recorded.',
  });
  if (!hasBudgetBaseline) {
    missingDataRequirements.push('Planned vs actual budget line items missing (needed for cost overrun forecasting).');
  }

  const qualityChecks = suite?.quality?.checklist || [];
  const qualityDefects = suite?.quality?.defects || [];
  const controlPoints = suite?.quality?.controlPoints || [];
  dataCoverage.push({
    area: 'Quality Checklist & Defects',
    present: qualityChecks.length > 0 || qualityDefects.length > 0,
    detail: `${qualityChecks.length} checklist criteria · ${qualityDefects.length} defect categories.`,
  });
  if (qualityChecks.length === 0 && qualityDefects.length === 0) {
    missingDataRequirements.push('Quality checklist or defect counts missing (needed for compliance & quality alerts).');
  }

  dataCoverage.push({
    area: 'Historical Performance Series',
    present: controlPoints.length >= 3,
    detail: `${controlPoints.length} control point sample(s) available (minimum 3 needed for trend detection).`,
  });
  if (controlPoints.length < 3) {
    missingDataRequirements.push('Fewer than 3 historical control-point samples (trend deterioration analysis requires >= 3).');
  }

  const scopeDeliverables = suite?.scope?.deliverables || [];
  dataCoverage.push({
    area: 'Scope Deliverables Baseline',
    present: scopeDeliverables.length > 0,
    detail: `${scopeDeliverables.length} scope deliverable(s) tracked.`,
  });
  if (scopeDeliverables.length === 0) {
    missingDataRequirements.push('No scope deliverables recorded (needed for scope verification risk).');
  }

  const totalBaselinesPresent = dataCoverage.filter((d) => d.present).length;

  // Reuse existing CPM engine (no duplicate scheduling logic)
  const cpm =
    scheduleTable && records.length > 0
      ? computeCpmSchedule(records, fields, startDateField?.id, targetDateField?.id)
      : null;

  // Compute task schedule status buckets
  const overdueTasks: Array<{ rec: RecordRow; title: string; dueIso: string; daysLate: number; owner: string; budget: number; status: string }> = [];
  const dueSoonTasks: Array<{ rec: RecordRow; title: string; dueIso: string; daysLeft: number; owner: string; budget: number; status: string }> = [];
  const blockedTasks: Array<{ rec: RecordRow; title: string; status: string; owner: string; budget: number }> = [];
  const ownerLoad = new Map<string, { count: number; items: string[] }>();
  let unassignedActiveCount = 0;
  let tableBudgetTotal = 0;

  for (const rec of records) {
    const title = cellToString(rec.cells[titleField?.id || '']) || 'Untitled Task';
    const status = statusField ? cellToString(rec.cells[statusField.id]) : '';
    const owner = ownerField ? cellToString(rec.cells[ownerField.id]).trim() : '';
    const done = isCompletedStatus(status) || (signoffField ? Boolean(rec.cells[signoffField.id]) : false);
    const recBudget = budgetField ? Number(rec.cells[budgetField.id] || 0) : 0;
    if (Number.isFinite(recBudget) && recBudget > 0) tableBudgetTotal += recBudget;

    if (!done) {
      if (isBlockedStatus(status)) {
        blockedTasks.push({ rec, title, status, owner, budget: Number.isFinite(recBudget) ? recBudget : 0 });
      }
      if (owner) {
        const entry = ownerLoad.get(owner) || { count: 0, items: [] };
        entry.count += 1;
        entry.items.push(title);
        ownerLoad.set(owner, entry);
      } else {
        unassignedActiveCount += 1;
      }

      if (targetDateField) {
        const dueMs = parseDateToUtcMs(rec.cells[targetDateField.id]);
        if (dueMs !== null) {
          const deltaDays = Math.round((dueMs - todayUtcMs) / DAY_MS);
          if (deltaDays < 0) {
            overdueTasks.push({
              rec,
              title,
              dueIso: utcMsToIso(dueMs),
              daysLate: Math.abs(deltaDays),
              owner,
              budget: Number.isFinite(recBudget) ? recBudget : 0,
              status,
            });
          } else if (deltaDays <= thresholds.deadlineBufferDays) {
            dueSoonTasks.push({
              rec,
              title,
              dueIso: utcMsToIso(dueMs),
              daysLeft: deltaDays,
              owner,
              budget: Number.isFinite(recBudget) ? recBudget : 0,
              status,
            });
          }
        }
      }
    }
  }

  // Budget baseline sums
  let budgetPlanned = 0;
  let budgetActual = 0;
  for (const item of budgetItems) {
    budgetPlanned += Number(item.plannedAmount || 0);
    budgetActual += Number(item.actualAmount || 0);
  }
  const contingencyPct = Number(suite?.contingencyPercent || 0);
  const budgetContingency = budgetPlanned * (contingencyPct / 100);
  const budgetUtilizationPct =
    budgetPlanned > 0 ? Math.round((budgetActual / budgetPlanned) * 1000) / 10 : null;

  const qualityChecksFail = qualityChecks.filter((c) => c.status === 'Fail').length;
  const qualityChecksPending = qualityChecks.filter((c) => c.status === 'Pending').length;
  const openRegisterRisksHigh = (suite?.risks || []).filter(
    (r) => r.status !== 'Closed' && r.probability * r.impact >= thresholds.riskScoreOrange
  ).length;

  // --- CATEGORY 1: DEADLINE FAILURES ---
  if (charterEndMs !== null && charter && todayUtcMs > charterEndMs) {
    const activeCount = records.filter((r) => {
      const s = statusField ? cellToString(r.cells[statusField.id]) : '';
      return !isCompletedStatus(s) && !(signoffField && Boolean(r.cells[signoffField.id]));
    }).length;
    if (activeCount > 0 || qualityChecksPending > 0 || qualityChecksFail > 0) {
      const daysPast = Math.round((todayUtcMs - charterEndMs) / DAY_MS);
      const exposedBudget = budgetPlanned > 0 ? Math.max(0, budgetPlanned - budgetActual) : tableBudgetTotal;
      alerts.push(
        makeAlert(
          {
            id: `${base.id}:deadline:charter_overdue`,
            projectId: base.id,
            projectName: base.name,
            category: 'deadline',
            severity: 'red',
            state: 'current_failure',
            requirementAtRisk: `Project Charter Target End Date (${charter.targetEndDate})`,
            title: `Project deadline passed by ${daysPast} day(s) with open work`,
            whatMightHappen:
              'Launch commitments, stakeholder deliverables, or downstream contractual milestones remain exposed past the approved target end date.',
            whyAppeared: `Today (${utcMsToIso(todayUtcMs)}) is ${daysPast} day(s) past the Charter target end date (${charter.targetEndDate}) while ${activeCount} task(s), ${qualityChecksPending} pending check(s), and ${qualityChecksFail} failed check(s) remain open.`,
            ruleId: 'DEADLINE_CHARTER_PAST_DUE',
            ruleExplanation: `Triggers RED (Current Failure) when current UTC date > Charter targetEndDate AND (incomplete tasks > 0 OR open quality checks > 0).`,
            supportingEvidence: [
              { label: 'Charter Target End Date', value: charter.targetEndDate, baseline: 'Approved deadline' },
              { label: 'Days Past Target', value: `${daysPast} days` },
              { label: 'Incomplete Tasks', value: String(activeCount), baseline: '0 required at close' },
              { label: 'Open Quality Checks', value: `${qualityChecksFail} Fail / ${qualityChecksPending} Pending` },
            ],
            impactPeriod: `Immediate (${charter.targetEndDate} → present, +${daysPast}d slip)`,
            financialConsequence:
              exposedBudget > 0
                ? `Up to ${fmtMoney(exposedBudget, currencySymbol)} in remaining planned work or launch budget exposed to delay overhead.`
                : null,
            recommendedActions: [
              'Convene an executive recovery review to either descope non-critical deliverables or formally re-baseline the Charter target date.',
              'Assign daily tracking owners to all overdue critical-path items and failed quality criteria.',
              'Publish updated stakeholder launch expectations immediately.',
            ],
            responsibleOwner: charterOwner,
            sourceModule: 'Project Charter',
          },
          detectedAt,
          ackMap
        )
      );
    }
  } else if (overdueTasks.length > 0) {
    const isCritical = overdueTasks.length >= thresholds.criticalOverdueCount;
    const exposedVal = overdueTasks.reduce((sum, t) => sum + t.budget, 0);
    const maxLate = Math.max(...overdueTasks.map((t) => t.daysLate));
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:deadline:overdue_tasks`,
          projectId: base.id,
          projectName: base.name,
          category: 'deadline',
          severity: isCritical ? 'red' : 'orange',
          state: 'current_failure',
          requirementAtRisk: `${scheduleTable?.name || 'Schedule'} target completion dates`,
          title: `${overdueTasks.length} incomplete task(s) are past their target date`,
          whatMightHappen:
            'Overdue deliverables can cascade into dependent workstreams and push out the overall project target completion date.',
          whyAppeared: `Detected ${overdueTasks.length} incomplete record(s) with target dates before ${utcMsToIso(todayUtcMs)} (worst delay: ${maxLate} day(s)).`,
          ruleId: 'DEADLINE_TASK_OVERDUE',
          ruleExplanation: `Triggers ORANGE when 1 to ${thresholds.criticalOverdueCount - 1} incomplete task(s) are overdue; escalates to RED when >= ${thresholds.criticalOverdueCount} task(s) are overdue (configurable threshold).`,
          supportingEvidence: overdueTasks.slice(0, 5).map((t) => ({
            label: t.title,
            value: `Due ${t.dueIso} (${t.daysLate}d late)`,
            baseline: t.status || 'Incomplete',
          })),
          impactPeriod: `Immediate (+${maxLate}d max task delay)`,
          financialConsequence:
            exposedVal > 0
              ? `${fmtMoney(exposedVal, currencySymbol)} in budgeted deliverables is currently overdue.`
              : null,
          recommendedActions: [
            'Prioritize recovery plans for the most delayed task(s) first.',
            'Confirm whether downstream dependencies need rescheduling or parallel execution.',
            'Update task statuses or re-baseline realistic target dates once approved.',
          ],
          responsibleOwner: overdueTasks[0]?.owner || charterOwner,
          sourceModule: 'Gantt & WBS',
        },
        detectedAt,
        ackMap
      )
    );
  } else if (dueSoonTasks.length > 0) {
    const nearest = Math.min(...dueSoonTasks.map((t) => t.daysLeft));
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:deadline:due_soon`,
          projectId: base.id,
          projectName: base.name,
          category: 'deadline',
          severity: 'yellow',
          state: 'possible_future_failure',
          requirementAtRisk: `Upcoming ${scheduleTable?.name || 'Schedule'} deadlines`,
          title: `${dueSoonTasks.length} incomplete task(s) due within ${thresholds.deadlineBufferDays} day(s)`,
          whatMightHappen:
            'If pending reviews or blockers are not cleared promptly, these items may miss their target dates.',
          whyAppeared: `${dueSoonTasks.length} incomplete record(s) fall within the configured ${thresholds.deadlineBufferDays}-day early-warning window (nearest due in ${nearest} day(s)).`,
          ruleId: 'DEADLINE_DUE_SOON_BUFFER',
          ruleExplanation: `Triggers YELLOW (Possible Future Failure) when incomplete task targetDate is between 0 and ${thresholds.deadlineBufferDays} days ahead.`,
          supportingEvidence: dueSoonTasks.slice(0, 5).map((t) => ({
            label: t.title,
            value: `Due ${t.dueIso} (in ${t.daysLeft}d)`,
            baseline: t.status || 'Incomplete',
          })),
          impactPeriod: `Next ${thresholds.deadlineBufferDays} days`,
          financialConsequence: null,
          recommendedActions: [
            'Verify readiness and sign-off prerequisites for each upcoming deliverable.',
            'Clear open blockers before the target date arrives.',
          ],
          responsibleOwner: dueSoonTasks[0]?.owner || charterOwner,
          sourceModule: 'Gantt & WBS',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // --- CATEGORY 2: MILESTONE DELAYS (CPM Forecast vs Charter Baseline + Blocked Tasks) ---
  if (cpm && charterEndMs !== null && cpm.projectEndMs > charterEndMs) {
    const slipDays = Math.round((cpm.projectEndMs - charterEndMs) / DAY_MS);
    const sev: RiskAlertSeverity = slipDays >= 7 ? 'red' : 'orange';
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:milestone:cpm_slip`,
          projectId: base.id,
          projectName: base.name,
          category: 'milestone',
          severity: sev,
          state: 'possible_future_failure',
          requirementAtRisk: `Milestone finish vs Charter target (${charter?.targetEndDate})`,
          title: `CPM schedule forecasts finishing ${slipDays} day(s) after Charter target`,
          whatMightHappen:
            'Even if individual teams hit current durations, the dependency chain extends beyond the approved project end date.',
          whyAppeared: `Existing Critical Path Method (CPM) forward pass computes a finish date of ${utcMsToIso(cpm.projectEndMs)}, which is ${slipDays} day(s) past Charter targetEndDate (${charter?.targetEndDate}).`,
          ruleId: 'MILESTONE_CPM_PAST_CHARTER',
          ruleExplanation: `Triggers ORANGE when CPM projectEndMs > Charter targetEndDate by 1–6 days; RED when slip >= 7 days. Computed deterministically via computeCpmSchedule.`,
          supportingEvidence: [
            { label: 'CPM Forecast Finish', value: utcMsToIso(cpm.projectEndMs), baseline: charter?.targetEndDate },
            { label: 'Forecast Slip', value: `${slipDays} days` },
            { label: 'Critical Path Length', value: `${cpm.criticalPathIds.length} task(s) / ${cpm.projectDurationDays} days` },
          ],
          impactPeriod: `${charter?.targetEndDate} → ${utcMsToIso(cpm.projectEndMs)} (+${slipDays}d)`,
          financialConsequence: null,
          recommendedActions: [
            'Fast-track or crash tasks on the critical path to recover the projected slip.',
            'Review task dependencies in Gantt & WBS to identify safe parallelization opportunities.',
          ],
          responsibleOwner: charterOwner,
          sourceModule: 'Critical Path',
        },
        detectedAt,
        ackMap
      )
    );
  }
  if (blockedTasks.length > 0) {
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:milestone:blocked_tasks`,
          projectId: base.id,
          projectName: base.name,
          category: 'milestone',
          severity: blockedTasks.length >= 2 ? 'orange' : 'yellow',
          state: 'emerging_risk',
          requirementAtRisk: 'Uninterrupted milestone execution',
          title: `${blockedTasks.length} milestone/task(s) marked blocked or at risk`,
          whatMightHappen:
            'Stalled tasks consume schedule float and can halt downstream handoffs.',
          whyAppeared: `${blockedTasks.length} active record(s) carry a Blocked / At Risk / On Hold / Delayed status.`,
          ruleId: 'MILESTONE_STATUS_BLOCKED',
          ruleExplanation: `Triggers YELLOW for 1 blocked/at-risk active task; ORANGE for >= 2.`,
          supportingEvidence: blockedTasks.slice(0, 5).map((t) => ({
            label: t.title,
            value: t.status,
            baseline: 'In Progress / Done',
          })),
          impactPeriod: 'Current execution sprint',
          financialConsequence:
            blockedTasks.reduce((s, t) => s + t.budget, 0) > 0
              ? `${fmtMoney(blockedTasks.reduce((s, t) => s + t.budget, 0), currencySymbol)} tied to blocked workstream(s).`
              : null,
          recommendedActions: [
            'Escalate blocker removal to the named owner or sponsor.',
            'Record root cause and recovery date in the workspace notes.',
          ],
          responsibleOwner: blockedTasks[0]?.owner || charterOwner,
          sourceModule: 'Gantt & WBS',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // --- CATEGORY 3: BUDGET RISKS ---
  if (hasBudgetBaseline && budgetPlanned > 0 && budgetUtilizationPct !== null) {
    const overLineItems = budgetItems.filter(
      (i) => i.plannedAmount > 0 && i.actualAmount > i.plannedAmount
    );
    const totalBudgetWithContingency = budgetPlanned + budgetContingency;
    const elapsedPct =
      charterStartMs !== null && charterEndMs !== null && charterEndMs > charterStartMs
        ? Math.min(100, Math.max(0, Math.round(((todayUtcMs - charterStartMs) / (charterEndMs - charterStartMs)) * 100)))
        : null;

    if (budgetActual > totalBudgetWithContingency || budgetUtilizationPct > thresholds.budgetCriticalPct) {
      const overrun = budgetActual - budgetPlanned;
      alerts.push(
        makeAlert(
          {
            id: `${base.id}:budget:overrun`,
            projectId: base.id,
            projectName: base.name,
            category: 'budget',
            severity: 'red',
            state: 'current_failure',
            requirementAtRisk: `Approved Budget Baseline (${fmtMoney(budgetPlanned, currencySymbol)})`,
            title: `Budget exceeded baseline at ${budgetUtilizationPct}% utilization`,
            whatMightHappen:
              'Unfunded spend may require emergency reserve draws, scope reduction, or delayed vendor payments.',
            whyAppeared: `Actual spend (${fmtMoney(budgetActual, currencySymbol)}) exceeds planned budget (${fmtMoney(budgetPlanned, currencySymbol)}) by ${fmtMoney(overrun, currencySymbol)}.`,
            ruleId: 'BUDGET_BASELINE_EXCEEDED',
            ruleExplanation: `Triggers RED (Current Failure) when (actual / planned * 100) > ${thresholds.budgetCriticalPct}%.`,
            supportingEvidence: [
              { label: 'Actual Spend', value: fmtMoney(budgetActual, currencySymbol), baseline: fmtMoney(budgetPlanned, currencySymbol) },
              { label: 'Utilization', value: `${budgetUtilizationPct}%`, baseline: `<= ${thresholds.budgetCriticalPct}%` },
              { label: 'Contingency Reserve', value: `${fmtMoney(budgetContingency, currencySymbol)} (${contingencyPct}%)` },
              ...overLineItems.slice(0, 3).map((i) => ({
                label: `Over-budget: ${i.description}`,
                value: fmtMoney(i.actualAmount, currencySymbol),
                baseline: fmtMoney(i.plannedAmount, currencySymbol),
              })),
            ],
            impactPeriod: 'Current budget period',
            financialConsequence: `Direct overrun of ${fmtMoney(overrun, currencySymbol)}${
              budgetActual > totalBudgetWithContingency
                ? ` (exceeds contingency reserve by ${fmtMoney(budgetActual - totalBudgetWithContingency, currencySymbol)}).`
                : ' (within contingency reserve).'
            }`,
            recommendedActions: [
              'Freeze discretionary spend in over-budget categories until variance is approved.',
              'Submit a formal change request if contingency funds must be reallocated.',
              'Audit vendor quotes and POs on over-budget line items.',
            ],
            responsibleOwner: overLineItems[0]?.owner || charterOwner,
            sourceModule: 'Budget Plan',
          },
          detectedAt,
          ackMap
        )
      );
    } else if (
      budgetUtilizationPct >= thresholds.budgetWarningPct ||
      overLineItems.length > 0 ||
      (elapsedPct !== null && elapsedPct >= 20 && budgetUtilizationPct > elapsedPct + 15)
    ) {
      const burnLead = elapsedPct !== null ? Math.round(budgetUtilizationPct - elapsedPct) : null;
      const sev: RiskAlertSeverity =
        overLineItems.length >= 2 || (burnLead !== null && burnLead >= 25) ? 'orange' : 'yellow';
      alerts.push(
        makeAlert(
          {
            id: `${base.id}:budget:burn_warning`,
            projectId: base.id,
            projectName: base.name,
            category: 'budget',
            severity: sev,
            state: 'emerging_risk',
            requirementAtRisk: `Budget ceiling (${fmtMoney(budgetPlanned, currencySymbol)}) & line-item limits`,
            title:
              overLineItems.length > 0
                ? `${overLineItems.length} budget line item(s) over plan (${budgetUtilizationPct}% total used)`
                : `Budget utilization reached ${budgetUtilizationPct}% of plan`,
            whatMightHappen:
              'Continued spend at the current pace may exhaust the approved budget before remaining deliverables close.',
            whyAppeared:
              overLineItems.length > 0
                ? `${overLineItems.length} line item(s) have actual spend above planned allocation; overall utilization is ${budgetUtilizationPct}%.`
                : `Overall utilization (${budgetUtilizationPct}%) crossed the ${thresholds.budgetWarningPct}% early warning threshold${
                    elapsedPct !== null ? ` (schedule elapsed: ${elapsedPct}%)` : ''
                  }.`,
            ruleId: 'BUDGET_EARLY_BURN_OR_LINE_OVERRUN',
            ruleExplanation: `Triggers YELLOW when total utilization >= ${thresholds.budgetWarningPct}% or 1 line item exceeds plan; ORANGE when >= 2 line items exceed plan or burn outpaces elapsed schedule by >= 25 percentage points.`,
            supportingEvidence: [
              { label: 'Total Actual / Planned', value: `${fmtMoney(budgetActual, currencySymbol)} / ${fmtMoney(budgetPlanned, currencySymbol)}` },
              { label: 'Utilization Rate', value: `${budgetUtilizationPct}%`, baseline: `< ${thresholds.budgetWarningPct}%` },
              ...(elapsedPct !== null
                ? [{ label: 'Schedule Elapsed', value: `${elapsedPct}%` }]
                : []),
              ...overLineItems.slice(0, 3).map((i) => ({
                label: `Line overrun: ${i.description}`,
                value: fmtMoney(i.actualAmount, currencySymbol),
                baseline: fmtMoney(i.plannedAmount, currencySymbol),
              })),
            ],
            impactPeriod: charter?.targetEndDate ? `Through ${charter.targetEndDate}` : null,
            financialConsequence: `Remaining planned budget: ${fmtMoney(Math.max(0, budgetPlanned - budgetActual), currencySymbol)} (plus ${fmtMoney(budgetContingency, currencySymbol)} contingency reserve).`,
            recommendedActions: [
              'Review remaining commitments on line items exceeding planned amounts.',
              'Forecast cost-to-complete before approving additional spend.',
            ],
            responsibleOwner: overLineItems[0]?.owner || charterOwner,
            sourceModule: 'Budget Plan',
          },
          detectedAt,
          ackMap
        )
      );
    }
  }

  // --- CATEGORY 4: REQUIREMENT COMPLIANCE RISKS ---
  if (qualityChecksFail > 0) {
    const failedItems = qualityChecks.filter((c) => c.status === 'Fail');
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:compliance:failed_criteria`,
          projectId: base.id,
          projectName: base.name,
          category: 'compliance',
          severity: 'red',
          state: 'current_failure',
          requirementAtRisk: 'Quality & compliance acceptance criteria',
          title: `${qualityChecksFail} acceptance criterion(a) currently failing`,
          whatMightHappen:
            'Release readiness, security/compliance sign-off, or customer launch approval can be blocked until failed criteria pass.',
          whyAppeared: `Quality checklist contains ${qualityChecksFail} item(s) marked "Fail".`,
          ruleId: 'COMPLIANCE_CHECKLIST_FAIL',
          ruleExplanation: `Triggers RED (Current Failure) when any quality/compliance checklist item has status = "Fail".`,
          supportingEvidence: failedItems.slice(0, 5).map((c) => ({
            label: `${c.category}: ${c.criterion}`,
            value: c.actualResult || 'Fail',
            baseline: c.targetMetric || 'Pass',
          })),
          impactPeriod: 'Current release gate',
          financialConsequence: null,
          recommendedActions: [
            'Assign immediate remediation owners and target resolution dates for each failed criterion.',
            'Hold launch sign-off until re-verification passes.',
          ],
          responsibleOwner: charterOwner,
          sourceModule: 'Quality Tools',
        },
        detectedAt,
        ackMap
      )
    );
  } else if (qualityChecksPending > 0 && charterEndMs !== null && charterEndMs - todayUtcMs <= thresholds.deadlineBufferDays * DAY_MS) {
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:compliance:pending_near_deadline`,
          projectId: base.id,
          projectName: base.name,
          category: 'compliance',
          severity: 'yellow',
          state: 'possible_future_failure',
          requirementAtRisk: 'Pre-launch acceptance verification',
          title: `${qualityChecksPending} compliance check(s) still pending near deadline`,
          whatMightHappen:
            'Late verification leaves little buffer to remediate any failed checks before launch.',
          whyAppeared: `${qualityChecksPending} quality checklist item(s) remain "Pending" within ${thresholds.deadlineBufferDays} day(s) of (or past) Charter target (${charter?.targetEndDate}).`,
          ruleId: 'COMPLIANCE_PENDING_NEAR_DUE',
          ruleExplanation: `Triggers YELLOW when pending checklist count > 0 and Charter targetEndDate <= ${thresholds.deadlineBufferDays} days away.`,
          supportingEvidence: qualityChecks
            .filter((c) => c.status === 'Pending')
            .slice(0, 4)
            .map((c) => ({
              label: c.criterion,
              value: c.actualResult || 'Pending',
              baseline: c.targetMetric,
            })),
          impactPeriod: `Before ${charter?.targetEndDate}`,
          financialConsequence: null,
          recommendedActions: ['Schedule verification reviews immediately to surface any hidden defects early.'],
          responsibleOwner: charterOwner,
          sourceModule: 'Quality Tools',
        },
        detectedAt,
        ackMap
      )
    );
  }

  if (charter && charter.approvalStatus !== 'Approved' && records.length > 0) {
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:compliance:charter_unapproved`,
          projectId: base.id,
          projectName: base.name,
          category: 'compliance',
          severity: 'yellow',
          state: 'emerging_risk',
          requirementAtRisk: 'Approved Project Charter governance',
          title: `Project Charter is "${charter.approvalStatus}" while execution is active`,
          whatMightHappen:
            'Unapproved baselines increase the chance of scope disputes, unaligned deadlines, or budget disagreements.',
          whyAppeared: `Charter approvalStatus is "${charter.approvalStatus}" with ${records.length} active workspace task(s).`,
          ruleId: 'COMPLIANCE_CHARTER_UNAPPROVED',
          ruleExplanation: `Triggers YELLOW when Project Charter approvalStatus != "Approved" and table records > 0.`,
          supportingEvidence: [
            { label: 'Charter Status', value: charter.approvalStatus, baseline: 'Approved' },
            { label: 'Active Table Records', value: String(records.length) },
          ],
          impactPeriod: 'Current phase',
          financialConsequence: null,
          recommendedActions: ['Obtain sponsor sign-off on scope, timeline, and budget baseline in Project Charter.'],
          responsibleOwner: charter.sponsor || charterOwner,
          sourceModule: 'Project Charter',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // --- CATEGORY 5: QUALITY PROBLEMS (Defect Severity Counts) ---
  const criticalDefects = qualityDefects.filter((d) => d.severity === 'Critical' && d.count > 0);
  const criticalDefectCount = criticalDefects.reduce((s, d) => s + d.count, 0);
  const majorDefects = qualityDefects.filter((d) => d.severity === 'Major' && d.count > 0);
  const majorDefectCount = majorDefects.reduce((s, d) => s + d.count, 0);

  if (criticalDefectCount >= thresholds.criticalDefectRedCount) {
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:quality:critical_defects`,
          projectId: base.id,
          projectName: base.name,
          category: 'quality',
          severity: 'red',
          state: 'current_failure',
          requirementAtRisk: 'Zero critical defects at launch',
          title: `${criticalDefectCount} critical defect(s) recorded across ${criticalDefects.length} category(s)`,
          whatMightHappen:
            'Critical defects threaten product reliability, security posture, or customer safety if released unresolved.',
          whyAppeared: `Quality Tools defect log reports ${criticalDefectCount} Critical defect(s) (threshold: >= ${thresholds.criticalDefectRedCount}).`,
          ruleId: 'QUALITY_CRITICAL_DEFECTS',
          ruleExplanation: `Triggers RED when total count of Critical defects >= ${thresholds.criticalDefectRedCount}.`,
          supportingEvidence: criticalDefects.map((d) => ({
            label: d.category,
            value: `${d.count} Critical`,
            baseline: '0 allowed',
          })),
          impactPeriod: 'Immediate / pre-launch',
          financialConsequence: null,
          recommendedActions: [
            'Open P0 fix tracks for each root cause listed in Quality Tools.',
            'Re-run regression verification before approving release.',
          ],
          responsibleOwner: charterOwner,
          sourceModule: 'Quality Tools',
        },
        detectedAt,
        ackMap
      )
    );
  } else if (majorDefectCount >= thresholds.majorDefectOrangeCount) {
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:quality:major_defects`,
          projectId: base.id,
          projectName: base.name,
          category: 'quality',
          severity: 'orange',
          state: 'emerging_risk',
          requirementAtRisk: 'Product quality baseline',
          title: `${majorDefectCount} major defect(s) active across ${majorDefects.length} category(s)`,
          whatMightHappen:
            'Elevated major defect counts degrade user experience and consume engineering capacity near launch.',
          whyAppeared: `Quality Tools defect log reports ${majorDefectCount} Major defect(s) (threshold: >= ${thresholds.majorDefectOrangeCount}).`,
          ruleId: 'QUALITY_MAJOR_DEFECTS',
          ruleExplanation: `Triggers ORANGE when total count of Major defects >= ${thresholds.majorDefectOrangeCount}.`,
          supportingEvidence: majorDefects.map((d) => ({
            label: d.category,
            value: `${d.count} Major`,
            baseline: `< ${thresholds.majorDefectOrangeCount}`,
          })),
          impactPeriod: 'Pre-launch stabilization',
          financialConsequence: null,
          recommendedActions: ['Prioritize top Pareto defect categories to achieve the largest quality recovery per sprint.'],
          responsibleOwner: charterOwner,
          sourceModule: 'Quality Tools',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // --- CATEGORY 6: PERFORMANCE DETERIORATION (Deterministic Control-Point Trend Analysis) ---
  if (controlPoints.length >= 3) {
    const vals = controlPoints.map((cp) => Number(cp.value)).filter((v) => Number.isFinite(v));
    if (vals.length >= 3) {
      const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
      const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
      const stdDev = Math.sqrt(variance);
      const mid = Math.floor(vals.length / 2);
      const firstHalfMean = vals.slice(0, mid).reduce((s, v) => s + v, 0) / Math.max(mid, 1);
      const secondHalfMean = vals.slice(mid).reduce((s, v) => s + v, 0) / Math.max(vals.length - mid, 1);
      const lastVal = vals[vals.length - 1];
      const prevVal = vals[vals.length - 2];
      const pctChangeHalves = firstHalfMean !== 0 ? ((secondHalfMean - firstHalfMean) / Math.abs(firstHalfMean)) * 100 : 0;
      const lastDropFromPrev = prevVal !== 0 ? ((lastVal - prevVal) / Math.abs(prevVal)) * 100 : 0;
      const zScore = stdDev > 0 ? (lastVal - mean) / stdDev : 0;
      const unit = suite?.quality?.controlUnit || '';
      const metricName = suite?.quality?.controlMetricName || 'Quality Metric';

      if (pctChangeHalves <= -thresholds.trendDropPercent || zScore <= -1.8 || lastDropFromPrev <= -thresholds.trendDropPercent * 1.5) {
        const sev: RiskAlertSeverity = zScore <= -2.2 || pctChangeHalves <= -thresholds.trendDropPercent * 2 ? 'orange' : 'yellow';
        alerts.push(
          makeAlert(
            {
              id: `${base.id}:performance:control_drop`,
              projectId: base.id,
              projectName: base.name,
              category: 'performance',
              severity: sev,
              state: 'emerging_risk',
              requirementAtRisk: `${metricName} stability trend`,
              title: `Downward performance shift detected in ${metricName}`,
              whatMightHappen:
                'Sustained deterioration in this control metric indicates declining execution stability or emerging quality issues.',
              whyAppeared: `Recent samples moved from ${firstHalfMean.toFixed(1)}${unit} (first half avg) to ${secondHalfMean.toFixed(1)}${unit} (recent half avg, ${pctChangeHalves.toFixed(1)}%). Latest reading: ${lastVal}${unit} (z-score: ${zScore.toFixed(2)}).`,
              ruleId: 'PERF_CONTROL_TREND_DROP',
              ruleExplanation: `Triggers YELLOW when recent-half mean drops >= ${thresholds.trendDropPercent}% vs first-half, latest drops >= ${(thresholds.trendDropPercent * 1.5).toFixed(1)}% vs prior sample, or z-score <= -1.8. Escalates to ORANGE at z-score <= -2.2 or drop >= ${(thresholds.trendDropPercent * 2).toFixed(1)}%.`,
              supportingEvidence: [
                { label: 'First-Half Average', value: `${firstHalfMean.toFixed(2)}${unit}` },
                { label: 'Recent-Half Average', value: `${secondHalfMean.toFixed(2)}${unit}`, baseline: `${pctChangeHalves.toFixed(1)}% change` },
                { label: 'Latest Reading', value: `${lastVal}${unit}`, baseline: `Series mean ${mean.toFixed(2)}${unit}` },
                { label: 'Sample Count / Z-score', value: `${vals.length} samples / z=${zScore.toFixed(2)}` },
              ],
              impactPeriod: `Recent control sample (${controlPoints[controlPoints.length - 1]?.sampleLabel})`,
              financialConsequence: null,
              recommendedActions: [
                `Inspect root causes behind the drop in ${metricName} during the latest sample period.`,
                'Increase sampling frequency until readings return above the series mean.',
              ],
              responsibleOwner: charterOwner,
              sourceModule: 'Quality Tools',
            },
            detectedAt,
            ackMap
          )
        );
      }
    }
  }

  // --- CATEGORY 7: CRITICAL DEPENDENCIES (CPM Cycles, Critical Overdue, Bottlenecks) ---
  if (cpm) {
    if (cpm.hasCycle) {
      alerts.push(
        makeAlert(
          {
            id: `${base.id}:dependency:cycle`,
            projectId: base.id,
            projectName: base.name,
            category: 'dependency',
            severity: 'red',
            state: 'current_failure',
            requirementAtRisk: 'Valid acyclic project dependency network',
            title: 'Circular task dependency detected in schedule graph',
            whatMightHappen:
              'Teams cannot complete either task in a cycle first, and CPM float/finish calculations become unreliable.',
            whyAppeared: `Existing computeCpmSchedule topological sort detected a cycle across "${scheduleTable?.name}".`,
            ruleId: 'DEPENDENCY_CYCLE_DETECTED',
            ruleExplanation: `Triggers RED when computeCpmSchedule returns hasCycle = true.`,
            supportingEvidence: [
              { label: 'Schedule Table', value: scheduleTable?.name || 'Table' },
              { label: 'Cycle Detected', value: 'Yes', baseline: 'No cycles allowed' },
            ],
            impactPeriod: 'Immediate',
            financialConsequence: null,
            recommendedActions: ['Inspect predecessor links in Gantt & WBS or Critical Path panel and break the circular link.'],
            responsibleOwner: charterOwner,
            sourceModule: 'Critical Path',
          },
          detectedAt,
          ackMap
        )
      );
    }

    const overdueIds = new Set(overdueTasks.map((t) => t.rec.id));
    const criticalOverdue = cpm.tasks.filter((t) => t.isCritical && overdueIds.has(t.record.id));
    const bottlenecks = cpm.tasks.filter((t) => t.successors.length >= 2 && !isCompletedStatus(statusField ? cellToString(t.record.cells[statusField.id]) : ''));

    if (criticalOverdue.length > 0) {
      alerts.push(
        makeAlert(
          {
            id: `${base.id}:dependency:critical_overdue`,
            projectId: base.id,
            projectName: base.name,
            category: 'dependency',
            severity: 'red',
            state: 'current_failure',
            requirementAtRisk: 'Zero-float critical path schedule',
            title: `${criticalOverdue.length} critical-path task(s) are overdue`,
            whatMightHappen:
              'Every day lost on a zero-float critical-path task pushes out the final project finish date day-for-day.',
            whyAppeared: `CPM identifies ${criticalOverdue.length} overdue task(s) with totalFloatDays = 0.`,
            ruleId: 'DEPENDENCY_CRITICAL_PATH_OVERDUE',
            ruleExplanation: `Triggers RED when any incomplete task with CPM totalFloatDays <= 0 is past its target date.`,
            supportingEvidence: criticalOverdue.slice(0, 5).map((t) => ({
              label: `${t.wbsCode} ${t.title}`,
              value: `Due ${t.endIso} (Float: ${t.totalFloatDays}d)`,
              baseline: `${t.successors.length} downstream task(s)`,
            })),
            impactPeriod: 'Day-for-day project end impact',
            financialConsequence: null,
            recommendedActions: [
              'Reallocate team capacity to clear overdue critical-path items before non-critical work.',
              'Alert owners of dependent downstream tasks immediately.',
            ],
            responsibleOwner: charterOwner,
            sourceModule: 'Critical Path',
          },
          detectedAt,
          ackMap
        )
      );
    } else if (bottlenecks.length > 0) {
      alerts.push(
        makeAlert(
          {
            id: `${base.id}:dependency:bottleneck`,
            projectId: base.id,
            projectName: base.name,
            category: 'dependency',
            severity: 'yellow',
            state: 'possible_future_failure',
            requirementAtRisk: 'Smooth downstream handoffs',
            title: `${bottlenecks.length} active bottleneck task(s) gate multiple downstream items`,
            whatMightHappen:
              'Any slip on a high fan-out predecessor stalls multiple dependent workstreams simultaneously.',
            whyAppeared: `CPM graph shows ${bottlenecks.length} incomplete task(s) with >= 2 direct successor dependencies.`,
            ruleId: 'DEPENDENCY_HIGH_FAN_OUT',
            ruleExplanation: `Triggers YELLOW when an incomplete task has >= 2 downstream successor tasks in computeCpmSchedule.`,
            supportingEvidence: bottlenecks.slice(0, 4).map((t) => ({
              label: `${t.wbsCode} ${t.title}`,
              value: `Blocks ${t.successors.length} task(s)`,
              baseline: t.isCritical ? 'Critical path (0d float)' : `Float: ${t.totalFloatDays}d`,
            })),
            impactPeriod: `Through ${utcMsToIso(cpm.projectEndMs)}`,
            financialConsequence: null,
            recommendedActions: ['Track bottleneck tasks during standups and define interim handoff artifacts where possible.'],
            responsibleOwner: charterOwner,
            sourceModule: 'Critical Path',
          },
          detectedAt,
          ackMap
        )
      );
    }
  }

  // --- CATEGORY 8: RESOURCE SHORTAGES (Owner Overload / Unassigned Active Tasks) ---
  const overloadedOwners = Array.from(ownerLoad.entries()).filter(
    ([, data]) => data.count >= thresholds.workloadWarningCount
  );
  if (overloadedOwners.length > 0 || unassignedActiveCount > 0) {
    const sev: RiskAlertSeverity =
      overloadedOwners.some(([, d]) => d.count >= thresholds.workloadWarningCount + 2) || unassignedActiveCount >= 2
        ? 'orange'
        : 'yellow';
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:resource:allocation`,
          projectId: base.id,
          projectName: base.name,
          category: 'resource',
          severity: sev,
          state: 'emerging_risk',
          requirementAtRisk: 'Balanced resource capacity & ownership',
          title:
            overloadedOwners.length > 0
              ? `${overloadedOwners.length} owner(s) overloaded (>= ${thresholds.workloadWarningCount} active items)`
              : `${unassignedActiveCount} active task(s) have no assigned owner`,
          whatMightHappen:
            'Concentrated workloads or unowned items increase burnout risk, review queues, and missed handoffs.',
          whyAppeared: `${overloadedOwners.length} owner(s) hold >= ${thresholds.workloadWarningCount} concurrent incomplete items and ${unassignedActiveCount} incomplete item(s) lack an owner.`,
          ruleId: 'RESOURCE_WORKLOAD_OR_UNASSIGNED',
          ruleExplanation: `Triggers YELLOW when an owner has >= ${thresholds.workloadWarningCount} active tasks or 1 task is unassigned; ORANGE when an owner has >= ${thresholds.workloadWarningCount + 2} active tasks or >= 2 tasks are unassigned.`,
          supportingEvidence: [
            ...overloadedOwners.map(([name, d]) => ({
              label: `Owner: ${name}`,
              value: `${d.count} active tasks`,
              baseline: `Threshold <= ${thresholds.workloadWarningCount - 1}`,
            })),
            ...(unassignedActiveCount > 0
              ? [{ label: 'Unassigned Active Tasks', value: String(unassignedActiveCount), baseline: '0 required' }]
              : []),
          ],
          impactPeriod: 'Current execution window',
          financialConsequence: null,
          recommendedActions: [
            'Rebalance concurrent active assignments across available team members.',
            'Assign clear accountability for every unowned active task.',
          ],
          responsibleOwner: overloadedOwners[0]?.[0] || charterOwner,
          sourceModule: 'Gantt & WBS',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // --- CATEGORY 9: SCOPE-RELATED PROBLEMS ---
  const inScope = scopeDeliverables.filter((d) => d.status === 'In Scope');
  const unverifiedInScope = inScope.filter((d) => !d.verified);
  const missingCriteria = inScope.filter((d) => !d.acceptanceCriteria?.trim());
  if (inScope.length > 0 && (missingCriteria.length > 0 || (unverifiedInScope.length > 0 && charterEndMs !== null && todayUtcMs > charterEndMs - thresholds.deadlineBufferDays * DAY_MS))) {
    const isPastDue = charterEndMs !== null && todayUtcMs > charterEndMs;
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:scope:verification_or_criteria`,
          projectId: base.id,
          projectName: base.name,
          category: 'scope',
          severity: isPastDue && unverifiedInScope.length > 0 ? 'orange' : 'yellow',
          state: isPastDue ? 'current_failure' : 'possible_future_failure',
          requirementAtRisk: 'Verified in-scope deliverables & acceptance criteria',
          title:
            unverifiedInScope.length > 0 && charterEndMs !== null && todayUtcMs > charterEndMs - thresholds.deadlineBufferDays * DAY_MS
              ? `${unverifiedInScope.length} of ${inScope.length} in-scope deliverable(s) still unverified`
              : `${missingCriteria.length} in-scope deliverable(s) lack acceptance criteria`,
          whatMightHappen:
            'Ambiguous acceptance criteria or late verification frequently triggers rework and scope disputes during release sign-off.',
          whyAppeared: `${unverifiedInScope.length}/${inScope.length} in-scope deliverables are unverified and ${missingCriteria.length} lack documented acceptance criteria.`,
          ruleId: 'SCOPE_UNVERIFIED_OR_MISSING_CRITERIA',
          ruleExplanation: `Triggers YELLOW when in-scope deliverables lack acceptance criteria or remain unverified within ${thresholds.deadlineBufferDays} days of Charter target; ORANGE if past Charter target.`,
          supportingEvidence: [
            { label: 'In-Scope Unverified', value: `${unverifiedInScope.length} of ${inScope.length}` },
            { label: 'Missing Acceptance Criteria', value: String(missingCriteria.length), baseline: '0 required' },
            ...unverifiedInScope.slice(0, 3).map((d) => ({
              label: `${d.wbsCode} ${d.name}`,
              value: d.owner || 'No owner',
              baseline: 'Verified required',
            })),
          ],
          impactPeriod: charter?.targetEndDate ? `By ${charter.targetEndDate}` : null,
          financialConsequence: null,
          recommendedActions: [
            'Document measurable acceptance criteria for every in-scope deliverable.',
            'Complete sign-off verification or defer non-essential items to a post-launch phase.',
          ],
          responsibleOwner: unverifiedInScope[0]?.owner || charterOwner,
          sourceModule: 'Project Scope',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // --- CATEGORY 10: RISK REGISTER ESCALATIONS (User-scored P × I) ---
  const highRisks = (suite?.risks || [])
    .filter((r) => r.status !== 'Closed' && r.probability * r.impact >= thresholds.riskScoreOrange)
    .sort((a, b) => b.probability * b.impact - a.probability * a.impact);
  if (highRisks.length > 0) {
    const topScore = highRisks[0].probability * highRisks[0].impact;
    const isRed = topScore >= thresholds.riskScoreRed;
    alerts.push(
      makeAlert(
        {
          id: `${base.id}:register:high_scored_risks`,
          projectId: base.id,
          projectName: base.name,
          category: 'register',
          severity: isRed ? 'red' : 'orange',
          state: 'emerging_risk',
          requirementAtRisk: `Active Risk Register (${highRisks.length} high/critical item(s))`,
          title: `${highRisks.length} open register risk(s) exceed score threshold (max ${topScore}/25)`,
          whatMightHappen:
            'High-scoring unresolved register risks can materialize into schedule, budget, compliance, or vendor failures.',
          whyAppeared: `User-entered Risk Register scoring (Probability × Impact) flags ${highRisks.length} non-closed risk(s) >= ${thresholds.riskScoreOrange}/25. Note: P×I values are team-entered assessments, not statistically fitted forecast probabilities.`,
          ruleId: 'REGISTER_SCORE_THRESHOLD',
          ruleExplanation: `Triggers ORANGE when open/mitigating risk (P × I) >= ${thresholds.riskScoreOrange}; RED when >= ${thresholds.riskScoreRed}.`,
          supportingEvidence: highRisks.slice(0, 5).map((r) => ({
            label: `${r.code}: ${r.title}`,
            value: `Score ${r.probability * r.impact}/25 (${r.status})`,
            baseline: `Owner: ${r.owner || 'Unassigned'}`,
          })),
          impactPeriod: 'Ongoing until mitigated/closed',
          financialConsequence: null,
          recommendedActions: highRisks
            .slice(0, 3)
            .map((r) => `${r.code}: ${r.mitigationPlan || 'Define mitigation plan and trigger owner.'}`),
          responsibleOwner: highRisks[0]?.owner || charterOwner,
          sourceModule: 'Risk Register',
        },
        detectedAt,
        ackMap
      )
    );
  }

  // Sort alerts highest severity first
  alerts.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  // Build per-category status overview across all 10 categories
  const categoryStatuses: RiskCategoryStatus[] = RISK_CATEGORY_META.map(({ category, label }) => {
    const catAlerts = alerts.filter((a) => a.category === category);
    if (catAlerts.length > 0) {
      const top = maxSeverity(catAlerts.map((a) => a.severity));
      return {
        category,
        label,
        severity: top,
        alertCount: catAlerts.length,
        summary: catAlerts[0].title,
      };
    }

    // Explicitly show gray ("Insufficient data") when the underlying baseline is missing
    const isMissingData =
      (category === 'budget' && !hasBudgetBaseline) ||
      (category === 'performance' && controlPoints.length < 3) ||
      (category === 'quality' && qualityDefects.length === 0) ||
      (category === 'compliance' && qualityChecks.length === 0 && !charter) ||
      (category === 'scope' && scopeDeliverables.length === 0) ||
      (category === 'deadline' && datedRecords.length === 0 && !charterEndMs) ||
      (category === 'register' && (!suite?.risks || suite.risks.length === 0));

    return {
      category,
      label,
      severity: isMissingData ? 'gray' : 'green',
      alertCount: 0,
      summary: isMissingData
        ? 'Insufficient data — add baseline records to evaluate.'
        : 'Within configured baseline thresholds.',
    };
  });

  const countsBySeverity = createEmptyCounts();
  for (const a of alerts) {
    countsBySeverity[a.severity] += 1;
  }

  let overallSeverity: RiskAlertSeverity;
  let state: RiskAlertState;
  if (totalBaselinesPresent === 0) {
    overallSeverity = 'gray';
    state = 'insufficient_data';
  } else if (alerts.length > 0) {
    overallSeverity = maxSeverity(alerts.map((a) => a.severity));
    state = alerts[0].state;
  } else if (totalBaselinesPresent < 3) {
    overallSeverity = 'gray';
    state = 'insufficient_data';
  } else {
    overallSeverity = 'green';
    state = 'stable';
  }

  const unacknowledgedActionableCount = alerts.filter(
    (a) =>
      !a.acknowledged &&
      (a.severity === 'red' || a.severity === 'orange' || a.severity === 'yellow')
  ).length;

  return {
    baseId: base.id,
    baseName: base.name,
    overallSeverity,
    state,
    evaluatedAt: detectedAt,
    countsBySeverity,
    unacknowledgedActionableCount,
    alerts,
    categoryStatuses,
    dataCoverage,
    missingDataRequirements,
    metrics: {
      scheduleTasksTotal: records.length,
      scheduleTasksOverdue: overdueTasks.length,
      scheduleTasksDueSoon: dueSoonTasks.length,
      criticalPathCount: cpm ? cpm.criticalPathIds.length : 0,
      budgetPlanned,
      budgetActual,
      budgetContingency,
      budgetUtilizationPct,
      qualityChecksFail,
      qualityChecksPending,
      qualityControlPointsCount: controlPoints.length,
      openRegisterRisksHigh,
    },
  };
}

export function evaluateWorkspaceRisks(
  db: WorkspaceDatabase,
  ownerId: string,
  nowMs = Date.now(),
  onlyBaseId?: string
): WorkspaceRiskAssessmentResponse {
  const thresholds = normalizeThresholds(db.riskThresholds);
  const userAcks = (db.riskAcknowledgements || []).filter((a) => a.ownerId === ownerId);
  const targetBases = onlyBaseId
    ? db.bases.filter((b) => b.id === onlyBaseId)
    : db.bases;

  const projects = targetBases.map((base) =>
    evaluateProjectRisk({
      base,
      suite: db.pmSuites?.[base.id],
      currencySymbol: db.preferences.currencySymbol || '$',
      nowMs,
      thresholds,
      acknowledgements: userAcks,
    })
  );

  const allAlerts = projects
    .flatMap((p) => p.alerts)
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  const countsBySeverity = createEmptyCounts();
  for (const a of allAlerts) {
    countsBySeverity[a.severity] += 1;
  }

  const overallSeverity =
    projects.length === 0
      ? 'gray'
      : maxSeverity(projects.map((p) => p.overallSeverity));

  const totalActionableAlerts = allAlerts.filter(
    (a) => a.severity === 'red' || a.severity === 'orange' || a.severity === 'yellow'
  ).length;
  const unacknowledgedActionableCount = allAlerts.filter(
    (a) =>
      !a.acknowledged &&
      (a.severity === 'red' || a.severity === 'orange' || a.severity === 'yellow')
  ).length;

  const scanHistory = (db.riskScanHistory || []).slice(0, 30);

  return {
    evaluatedAt: new Date(nowMs).toISOString(),
    overallSeverity,
    totalProjects: projects.length,
    totalActionableAlerts,
    unacknowledgedActionableCount,
    countsBySeverity,
    thresholds,
    projects,
    alerts: allAlerts,
    scanHistory,
    lastScanAt: scanHistory[0]?.timestamp || null,
  };
}
