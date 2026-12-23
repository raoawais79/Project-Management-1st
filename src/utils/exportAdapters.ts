import type {
  ExportCellValue,
  ExportColumn,
  ExportDataset,
  ExportRow,
} from '../types/export';
import type {
  AIInteractionLog,
  AutomationRule,
  AutomationRunLog,
  BaseDef,
  ChatMessage,
  FieldDef,
  ProjectSuiteData,
  RecordRow,
  TableDef,
  WorkspaceView,
} from '../types/workspace';
import { compareWbsCodes, computeCpmSchedule } from './cpm';
import { getDisplayCellValue } from './viewEngine';

function fieldToExportColumn(f: FieldDef, fallbackCurrency: string): ExportColumn {
  let type: ExportColumn['type'] = 'text';
  if (f.type === 'number' || f.type === 'rating') type = 'number';
  else if (f.type === 'currency') type = 'currency';
  else if (f.type === 'date') type = 'date';
  else if (f.type === 'checkbox') type = 'boolean';
  return {
    key: f.id,
    label: f.name,
    type,
    currencySymbol: f.currencySymbol || fallbackCurrency,
  };
}

function recordToExportRow(rec: RecordRow, fields: FieldDef[]): ExportRow {
  const values: Record<string, ExportCellValue> = {};
  if (rec.wbsCode) {
    values.__wbsCode = rec.wbsCode;
  }
  for (const field of fields) {
    const val = getDisplayCellValue(rec, field, fields);
    if (Array.isArray(val)) {
      values[field.id] = val.join(', ');
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      values[field.id] = val;
    } else if (typeof val === 'boolean') {
      values[field.id] = val;
    } else if (val === null || val === undefined) {
      values[field.id] = null;
    } else {
      values[field.id] = String(val);
    }
  }
  return { id: rec.id, values };
}

export function tableToExportDataset(params: {
  baseName: string;
  table: TableDef;
  view?: WorkspaceView;
  filteredRecords: RecordRow[];
  selectedRecordIds?: Set<string>;
  currencySymbol: string;
  sourcePage?: string;
}): ExportDataset {
  const {
    baseName,
    table,
    view,
    filteredRecords,
    selectedRecordIds,
    currencySymbol,
    sourcePage = 'Workspace',
  } = params;

  const hasWbs = table.records.some((r) => Boolean(r.wbsCode));
  const columns: ExportColumn[] = [
    ...(hasWbs ? [{ key: '__wbsCode', label: 'WBS Code', type: 'text' as const }] : []),
    ...table.fields.map((f) => fieldToExportColumn(f, currencySymbol)),
  ];

  const hidden = new Set(view?.hiddenFieldIds || []);
  const defaultSelectedColumns = columns
    .filter((c) => c.key === '__wbsCode' || !hidden.has(c.key))
    .map((c) => c.key);

  const allRows = table.records.map((r) => recordToExportRow(r, table.fields));
  const filteredRows = filteredRecords.map((r) => recordToExportRow(r, table.fields));
  const selectedRows =
    selectedRecordIds && selectedRecordIds.size > 0
      ? table.records
          .filter((r) => selectedRecordIds.has(r.id))
          .map((r) => recordToExportRow(r, table.fields))
      : [];

  return {
    id: `table_${table.id}`,
    name: table.name,
    description: view ? `${view.name} (${view.type} view)` : table.description,
    sourcePage,
    columns,
    defaultSelectedColumns: defaultSelectedColumns.length > 0 ? defaultSelectedColumns : columns.map((c) => c.key),
    currentPageRows: filteredRows,
    filteredRows,
    selectedRows,
    allRows,
    metadata: {
      Base: baseName,
      Table: table.name,
      ...(view ? { View: view.name } : {}),
    },
    authorized: true,
  };
}

export function buildInsightsSummaryDataset(params: {
  baseName: string;
  table: TableDef;
  view: WorkspaceView;
  filteredRecords: RecordRow[];
  currencySymbol: string;
}): ExportDataset | null {
  const { baseName, table, view, filteredRecords, currencySymbol } = params;
  const groupField =
    table.fields.find((f) => f.id === view.dashboardGroupFieldId) ||
    table.fields.find((f) => f.type === 'singleSelect');
  const metricField =
    table.fields.find((f) => f.id === view.dashboardMetricFieldId) ||
    table.fields.find((f) => f.type === 'currency' || f.type === 'number' || f.type === 'rating');

  if (!groupField) return null;

  const buckets = new Map<string, { count: number; total: number }>();
  for (const rec of filteredRecords) {
    const rawGroup = getDisplayCellValue(rec, groupField, table.fields);
    const label = rawGroup ? String(rawGroup) : 'Unspecified';
    const cur = buckets.get(label) || { count: 0, total: 0 };
    cur.count += 1;
    if (metricField) {
      const m = Number(getDisplayCellValue(rec, metricField, table.fields));
      if (Number.isFinite(m)) cur.total += m;
    }
    buckets.set(label, cur);
  }

  const columns: ExportColumn[] = [
    { key: 'group', label: groupField.name, type: 'text' },
    { key: 'count', label: 'Record Count', type: 'number' },
    ...(metricField
      ? [
          {
            key: 'total',
            label: `Total ${metricField.name}`,
            type: (metricField.type === 'currency' ? 'currency' : 'number') as ExportColumn['type'],
            currencySymbol: metricField.currencySymbol || currencySymbol,
          },
          {
            key: 'avg',
            label: `Avg ${metricField.name}`,
            type: (metricField.type === 'currency' ? 'currency' : 'number') as ExportColumn['type'],
            currencySymbol: metricField.currencySymbol || currencySymbol,
          },
        ]
      : []),
  ];

  const rows: ExportRow[] = Array.from(buckets.entries()).map(([label, stats], idx) => ({
    id: `insight_${idx}_${label}`,
    values: {
      group: label,
      count: stats.count,
      ...(metricField
        ? {
            total: Number(stats.total.toFixed(2)),
            avg: stats.count > 0 ? Number((stats.total / stats.count).toFixed(2)) : 0,
          }
        : {}),
    },
  }));

  return {
    id: `insights_${table.id}`,
    name: `${table.name} Summary Report`,
    description: `Grouped by ${groupField.name}${metricField ? ` · metric: ${metricField.name}` : ''}`,
    sourcePage: 'Workspace Dashboard',
    columns,
    allRows: rows,
    currentPageRows: rows,
    filteredRows: rows,
    metadata: { Base: baseName, Table: table.name, GroupedBy: groupField.name },
    authorized: true,
  };
}

export function projectSuiteToDatasets(params: {
  base: BaseDef;
  suite: ProjectSuiteData;
  scheduleTable?: TableDef;
  currencySymbol: string;
}): ExportDataset[] {
  const { base, suite, scheduleTable, currencySymbol } = params;
  const datasets: ExportDataset[] = [];

  // 1. Project Charter
  datasets.push({
    id: `pm_charter_${base.id}`,
    name: 'Project Charter',
    description: suite.charter.projectTitle,
    sourcePage: 'Project Suite',
    columns: [
      { key: 'section', label: 'Section', type: 'text' },
      { key: 'value', label: 'Details', type: 'text' },
    ],
    allRows: [
      { id: 'ch_title', values: { section: 'Project Title', value: suite.charter.projectTitle } },
      { id: 'ch_sponsor', values: { section: 'Executive Sponsor', value: suite.charter.sponsor } },
      { id: 'ch_pm', values: { section: 'Project Manager', value: suite.charter.projectManager } },
      { id: 'ch_status', values: { section: 'Approval Status', value: suite.charter.approvalStatus } },
      { id: 'ch_start', values: { section: 'Start Date', value: suite.charter.startDate } },
      { id: 'ch_end', values: { section: 'Target End Date', value: suite.charter.targetEndDate } },
      { id: 'ch_case', values: { section: 'Business Case', value: suite.charter.businessCase } },
      {
        id: 'ch_obj',
        values: { section: 'Objectives', value: suite.charter.objectives.join('\n') },
      },
      {
        id: 'ch_del',
        values: {
          section: 'High-Level Deliverables',
          value: suite.charter.highLevelDeliverables.join('\n'),
        },
      },
      {
        id: 'ch_success',
        values: { section: 'Success Criteria', value: suite.charter.successCriteria.join('\n') },
      },
      {
        id: 'ch_const',
        values: {
          section: 'Constraints & Assumptions',
          value: suite.charter.constraintsAssumptions,
        },
      },
    ],
    metadata: { Base: base.name, Module: '01. Project Charter' },
    authorized: true,
  });

  // 2. Project Scope Deliverables
  datasets.push({
    id: `pm_scope_${base.id}`,
    name: 'Project Scope Deliverables',
    description: `${suite.scope.deliverables.length} deliverables`,
    sourcePage: 'Project Suite',
    columns: [
      { key: 'wbsCode', label: 'WBS Code', type: 'text' },
      { key: 'name', label: 'Deliverable', type: 'text' },
      { key: 'status', label: 'Scope Boundary', type: 'text' },
      { key: 'acceptanceCriteria', label: 'Acceptance Criteria', type: 'text' },
      { key: 'owner', label: 'Owner', type: 'text' },
      { key: 'verified', label: 'Verified', type: 'boolean' },
    ],
    allRows: suite.scope.deliverables.map((d) => ({
      id: d.id,
      values: {
        wbsCode: d.wbsCode,
        name: d.name,
        status: d.status,
        acceptanceCriteria: d.acceptanceCriteria,
        owner: d.owner,
        verified: d.verified,
      },
    })),
    metadata: { Base: base.name, Module: '02. Project Scope' },
    authorized: true,
  });

  // 3 & 4. WBS & Critical Path (CPM)
  if (scheduleTable) {
    const dateFields = scheduleTable.fields.filter((f) => f.type === 'date');
    const startField =
      dateFields.find((f) => /start|begin/i.test(f.name)) || dateFields[0];
    const endField =
      dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
      dateFields[dateFields.length - 1];
    const titleField = scheduleTable.fields[0];

    const cpm = computeCpmSchedule(
      scheduleTable.records,
      scheduleTable.fields,
      startField?.id,
      endField?.id
    );

    const sortedRecords = [...scheduleTable.records].sort((a, b) =>
      compareWbsCodes(a.wbsCode || '', b.wbsCode || '')
    );

    datasets.push({
      id: `pm_cpm_${scheduleTable.id}`,
      name: `Critical Path Schedule (${scheduleTable.name})`,
      description: `${cpm.criticalPathIds.length} critical tasks · ${cpm.projectDurationDays}d total duration`,
      sourcePage: 'Project Suite',
      columns: [
        { key: 'wbsCode', label: 'WBS Code', type: 'text' },
        { key: 'title', label: 'Task', type: 'text' },
        { key: 'start', label: 'Start Date', type: 'date' },
        { key: 'end', label: 'End Date', type: 'date' },
        { key: 'duration', label: 'Duration (d)', type: 'number' },
        { key: 'es', label: 'ES (d)', type: 'number' },
        { key: 'ef', label: 'EF (d)', type: 'number' },
        { key: 'ls', label: 'LS (d)', type: 'number' },
        { key: 'lf', label: 'LF (d)', type: 'number' },
        { key: 'float', label: 'Total Float (d)', type: 'number' },
        { key: 'critical', label: 'Critical Path', type: 'boolean' },
      ],
      allRows: sortedRecords.map((rec) => {
        const node = cpm.tasksById[rec.id];
        return {
          id: `cpm_${rec.id}`,
          values: {
            wbsCode: rec.wbsCode || '',
            title: titleField ? String(rec.cells[titleField.id] || rec.id) : rec.id,
            start: node?.startIso || (startField ? String(rec.cells[startField.id] || '') : ''),
            end: node?.endIso || (endField ? String(rec.cells[endField.id] || '') : ''),
            duration: node?.durationDays ?? 0,
            es: node?.earlyStartDay ?? 0,
            ef: node?.earlyFinishDay ?? 0,
            ls: node?.lateStartDay ?? 0,
            lf: node?.lateFinishDay ?? 0,
            float: node?.totalFloatDays ?? 0,
            critical: Boolean(node?.isCritical),
          },
        };
      }),
      metadata: {
        Base: base.name,
        Module: '04. Critical Path Method',
        ProjectDurationDays: String(cpm.projectDurationDays),
      },
      authorized: true,
    });
  }

  // 5. Budget Plan
  datasets.push({
    id: `pm_budget_${base.id}`,
    name: 'Budget Plan',
    description: `${suite.budgetItems.length} line items · ${suite.contingencyPercent}% contingency`,
    sourcePage: 'Project Suite',
    columns: [
      { key: 'wbsCode', label: 'WBS Code', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'description', label: 'Line Item', type: 'text' },
      { key: 'plannedAmount', label: 'Planned Budget', type: 'currency', currencySymbol },
      { key: 'actualAmount', label: 'Actual Spend', type: 'currency', currencySymbol },
      { key: 'variance', label: 'Variance', type: 'currency', currencySymbol },
      { key: 'owner', label: 'Owner', type: 'text' },
    ],
    allRows: suite.budgetItems.map((b) => ({
      id: b.id,
      values: {
        wbsCode: b.wbsCode,
        category: b.category,
        description: b.description,
        plannedAmount: b.plannedAmount,
        actualAmount: b.actualAmount,
        variance: b.plannedAmount - b.actualAmount,
        owner: b.owner,
      },
    })),
    metadata: {
      Base: base.name,
      Module: '05. Budget Plan',
      ContingencyReserve: `${suite.contingencyPercent}%`,
    },
    authorized: true,
  });

  // 6a. Quality: Pareto Defects
  datasets.push({
    id: `pm_quality_defects_${base.id}`,
    name: 'Quality — Pareto Defects',
    sourcePage: 'Project Suite',
    columns: [
      { key: 'category', label: 'Defect Category', type: 'text' },
      { key: 'count', label: 'Count', type: 'number' },
      { key: 'severity', label: 'Severity', type: 'text' },
      { key: 'rootCause', label: 'Root Cause', type: 'text' },
    ],
    allRows: suite.quality.defects.map((d) => ({
      id: d.id,
      values: {
        category: d.category,
        count: d.count,
        severity: d.severity,
        rootCause: d.rootCause,
      },
    })),
    metadata: { Base: base.name, Module: '06. Quality Tools (Pareto)' },
    authorized: true,
  });

  // 6b. Quality: SPC Control Points
  datasets.push({
    id: `pm_quality_spc_${base.id}`,
    name: 'Quality — SPC Control Points',
    sourcePage: 'Project Suite',
    columns: [
      { key: 'sampleLabel', label: 'Sample', type: 'text' },
      { key: 'value', label: suite.quality.controlMetricName || 'Value', type: 'number' },
      { key: 'unit', label: 'Unit', type: 'text' },
    ],
    allRows: suite.quality.controlPoints.map((p) => ({
      id: p.id,
      values: { sampleLabel: p.sampleLabel, value: p.value, unit: p.unit },
    })),
    metadata: { Base: base.name, Module: '06. Quality Tools (SPC)' },
    authorized: true,
  });

  // 6c. Quality: QA Gate Checklist
  datasets.push({
    id: `pm_quality_checklist_${base.id}`,
    name: 'Quality — QA Gate Checklist',
    sourcePage: 'Project Suite',
    columns: [
      { key: 'criterion', label: 'Criterion', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'targetMetric', label: 'Target', type: 'text' },
      { key: 'actualResult', label: 'Actual Result', type: 'text' },
      { key: 'status', label: 'Status', type: 'text' },
    ],
    allRows: suite.quality.checklist.map((q) => ({
      id: q.id,
      values: {
        criterion: q.criterion,
        category: q.category,
        targetMetric: q.targetMetric,
        actualResult: q.actualResult,
        status: q.status,
      },
    })),
    metadata: { Base: base.name, Module: '06. Quality Tools (Checklist)' },
    authorized: true,
  });

  // 7. Risk Register
  datasets.push({
    id: `pm_risks_${base.id}`,
    name: 'Risk Register',
    sourcePage: 'Project Suite',
    columns: [
      { key: 'code', label: 'Code', type: 'text' },
      { key: 'title', label: 'Risk Title', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'probability', label: 'Probability (1-5)', type: 'number' },
      { key: 'impact', label: 'Impact (1-5)', type: 'number' },
      { key: 'score', label: 'Score (P×I)', type: 'number' },
      { key: 'mitigationPlan', label: 'Mitigation Plan', type: 'text' },
      { key: 'contingencyTrigger', label: 'Contingency Trigger', type: 'text' },
      { key: 'owner', label: 'Owner', type: 'text' },
      { key: 'status', label: 'Status', type: 'text' },
    ],
    allRows: suite.risks.map((r) => ({
      id: r.id,
      values: {
        code: r.code,
        title: r.title,
        category: r.category,
        probability: r.probability,
        impact: r.impact,
        score: r.probability * r.impact,
        mitigationPlan: r.mitigationPlan,
        contingencyTrigger: r.contingencyTrigger,
        owner: r.owner,
        status: r.status,
      },
    })),
    metadata: { Base: base.name, Module: '07. Risk Register' },
    authorized: true,
  });

  // 8. Stakeholder Matrix
  datasets.push({
    id: `pm_stakeholders_${base.id}`,
    name: 'Stakeholder Matrix',
    sourcePage: 'Project Suite',
    columns: [
      { key: 'name', label: 'Stakeholder Name', type: 'text' },
      { key: 'role', label: 'Role', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'power', label: 'Power (1-5)', type: 'number' },
      { key: 'interest', label: 'Interest (1-5)', type: 'number' },
      { key: 'currentEngagement', label: 'Current Engagement', type: 'text' },
      { key: 'desiredEngagement', label: 'Desired Engagement', type: 'text' },
      { key: 'communicationPlan', label: 'Communication Plan', type: 'text' },
    ],
    allRows: suite.stakeholders.map((s) => ({
      id: s.id,
      values: {
        name: s.name,
        role: s.role,
        email: s.email,
        power: s.power,
        interest: s.interest,
        currentEngagement: s.currentEngagement,
        desiredEngagement: s.desiredEngagement,
        communicationPlan: s.communicationPlan,
      },
    })),
    metadata: { Base: base.name, Module: '08. Stakeholder Matrix' },
    authorized: true,
  });

  return datasets;
}

export function automationsToDatasets(
  automations: AutomationRule[],
  logs: AutomationRunLog[]
): ExportDataset[] {
  return [
    {
      id: 'automations_rules',
      name: 'Automation Rules',
      sourcePage: 'Automations',
      columns: [
        { key: 'name', label: 'Rule Name', type: 'text' },
        { key: 'description', label: 'Description', type: 'text' },
        { key: 'enabled', label: 'Enabled', type: 'boolean' },
        { key: 'triggerType', label: 'Trigger', type: 'text' },
        { key: 'actionType', label: 'Action', type: 'text' },
        { key: 'runCount', label: 'Run Count', type: 'number' },
        { key: 'lastRunAt', label: 'Last Run', type: 'date' },
      ],
      allRows: automations.map((a) => ({
        id: a.id,
        values: {
          name: a.name,
          description: a.description,
          enabled: a.enabled,
          triggerType: a.triggerType,
          actionType: a.actionType,
          runCount: a.runCount,
          lastRunAt: a.lastRunAt || null,
        },
      })),
      authorized: true,
    },
    {
      id: 'automations_logs',
      name: 'Automation Run Logs',
      sourcePage: 'Automations',
      columns: [
        { key: 'timestamp', label: 'Timestamp', type: 'date' },
        { key: 'automationName', label: 'Rule Name', type: 'text' },
        { key: 'status', label: 'Status', type: 'text' },
        { key: 'matchedCount', label: 'Matched Records', type: 'number' },
        { key: 'durationMs', label: 'Duration (ms)', type: 'number' },
        { key: 'summary', label: 'Summary', type: 'text' },
      ],
      allRows: logs.map((l) => ({
        id: l.id,
        values: {
          timestamp: l.timestamp,
          automationName: l.automationName,
          status: l.status,
          matchedCount: l.matchedCount,
          durationMs: l.durationMs,
          summary: l.summary,
        },
      })),
      authorized: true,
    },
  ];
}

export function aiStudioToDatasets(
  allLogs: AIInteractionLog[],
  filteredLogs?: AIInteractionLog[]
): ExportDataset[] {
  const mapRow = (l: AIInteractionLog): ExportRow => ({
    id: l.id,
    values: {
      timestamp: l.timestamp,
      kind: l.kind,
      model: l.model,
      thinkingLevel: l.thinkingLevel,
      status: l.status,
      latencyMs: l.latencyMs,
      promptPreview: l.promptPreview,
      responsePreview: l.responsePreview,
    },
  });

  return [
    {
      id: 'ai_interaction_logs',
      name: 'AI Interaction History',
      sourcePage: 'AI Studio',
      columns: [
        { key: 'timestamp', label: 'Timestamp', type: 'date' },
        { key: 'kind', label: 'Kind', type: 'text' },
        { key: 'model', label: 'Model', type: 'text' },
        { key: 'thinkingLevel', label: 'Thinking Depth', type: 'text' },
        { key: 'status', label: 'Status', type: 'text' },
        { key: 'latencyMs', label: 'Latency (ms)', type: 'number' },
        { key: 'promptPreview', label: 'Prompt Preview', type: 'text' },
        { key: 'responsePreview', label: 'Response Preview', type: 'text' },
      ],
      allRows: allLogs.map(mapRow),
      filteredRows: (filteredLogs || allLogs).map(mapRow),
      currentPageRows: (filteredLogs || allLogs).map(mapRow),
      authorized: true,
    },
  ];
}

export function chatThreadToDataset(
  baseName: string,
  messages: ChatMessage[]
): ExportDataset | null {
  if (!messages || messages.length === 0) return null;
  return {
    id: `ai_chat_${baseName}`,
    name: `AI Assistant Transcript (${baseName})`,
    sourcePage: 'AI Assistant',
    columns: [
      { key: 'timestamp', label: 'Timestamp', type: 'date' },
      { key: 'role', label: 'Speaker', type: 'text' },
      { key: 'model', label: 'Model', type: 'text' },
      { key: 'content', label: 'Message', type: 'text' },
    ],
    allRows: messages.map((m) => ({
      id: m.id,
      values: {
        timestamp: m.timestamp,
        role: m.role === 'user' ? 'User' : 'Assistant',
        model: m.model || '',
        content: m.content,
      },
    })),
    authorized: true,
  };
}
