import { GoogleGenAI } from '@google/genai';
import type {
  AggregationType,
  AiAnalysisPlan,
  AiAnalysisResult,
  CustomReportConfig,
  DynamicFilterField,
  FilterFieldKind,
  FilterGroup,
  FilterOperator,
  ReportPreviewResult,
  ReportType,
  WorkspaceDatabase,
} from '../src/types/workspace.ts';
import {
  createFilterGroup,
  evaluateFilterGroup,
  fieldDefToKind,
} from '../src/utils/filterEngine.ts';
import { evaluateFormula } from '../src/utils/formula.ts';
import { appendAiLog } from './store.ts';

export interface DataSourceDescriptor {
  key: string;
  label: string;
  group: string;
  rowCount: number;
  fields: DynamicFilterField[];
  rows: Array<Record<string, string | number | boolean | null>>;
}

function toScalar(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

export function listAvailableDataSources(db: WorkspaceDatabase): DataSourceDescriptor[] {
  const sources: DataSourceDescriptor[] = [];

  for (const base of db.bases) {
    for (const table of base.tables) {
      const fields: DynamicFilterField[] = table.fields.map((f) => ({
        id: f.id,
        label: f.name,
        kind: fieldDefToKind(f),
        options: f.options?.map((o) => o.label),
      }));
      const rows = table.records.map((rec) => {
        const out: Record<string, string | number | boolean | null> = { id: rec.id };
        for (const f of table.fields) {
          const raw =
            f.type === 'formula'
              ? evaluateFormula(f.formula, table.fields, rec)
              : rec.cells[f.id] ?? null;
          out[f.id] = toScalar(raw);
        }
        return out;
      });
      sources.push({
        key: `table:${base.id}:${table.id}`,
        label: `${base.name} / ${table.name}`,
        group: 'Workspace Tables',
        rowCount: rows.length,
        fields,
        rows,
      });
    }

    const suite = db.pmSuites?.[base.id];
    if (suite) {
      if (suite.budgetItems.length > 0) {
        sources.push({
          key: `pm:${base.id}:budget`,
          label: `${base.name} / Budget Plan`,
          group: 'Project Suite',
          rowCount: suite.budgetItems.length,
          fields: [
            { id: 'wbsCode', label: 'WBS Code', kind: 'text' },
            {
              id: 'category',
              label: 'Category',
              kind: 'select',
              options: ['Engineering', 'Design', 'Operations', 'Security', 'Marketing', 'Contingency'],
            },
            { id: 'description', label: 'Description', kind: 'text' },
            { id: 'plannedAmount', label: 'Planned Amount', kind: 'currency' },
            { id: 'actualAmount', label: 'Actual Amount', kind: 'currency' },
            { id: 'variance', label: 'Variance', kind: 'currency' },
            { id: 'owner', label: 'Owner', kind: 'text' },
          ],
          rows: suite.budgetItems.map((b) => ({
            id: b.id,
            wbsCode: b.wbsCode,
            category: b.category,
            description: b.description,
            plannedAmount: b.plannedAmount,
            actualAmount: b.actualAmount,
            variance: b.plannedAmount - b.actualAmount,
            owner: b.owner,
          })),
        });
      }

      if (suite.risks.length > 0) {
        sources.push({
          key: `pm:${base.id}:risks`,
          label: `${base.name} / Risk Register`,
          group: 'Project Suite',
          rowCount: suite.risks.length,
          fields: [
            { id: 'code', label: 'Code', kind: 'text' },
            { id: 'title', label: 'Risk Title', kind: 'text' },
            {
              id: 'category',
              label: 'Category',
              kind: 'select',
              options: ['Technical', 'Schedule', 'Budget', 'Security', 'Vendor', 'Compliance'],
            },
            { id: 'probability', label: 'Probability', kind: 'number' },
            { id: 'impact', label: 'Impact', kind: 'number' },
            { id: 'score', label: 'Risk Score', kind: 'number' },
            { id: 'owner', label: 'Owner', kind: 'text' },
            {
              id: 'status',
              label: 'Status',
              kind: 'select',
              options: ['Open', 'Mitigating', 'Accepted', 'Closed'],
            },
          ],
          rows: suite.risks.map((r) => ({
            id: r.id,
            code: r.code,
            title: r.title,
            category: r.category,
            probability: r.probability,
            impact: r.impact,
            score: r.probability * r.impact,
            owner: r.owner,
            status: r.status,
          })),
        });
      }

      if (suite.stakeholders.length > 0) {
        sources.push({
          key: `pm:${base.id}:stakeholders`,
          label: `${base.name} / Stakeholder Matrix`,
          group: 'Project Suite',
          rowCount: suite.stakeholders.length,
          fields: [
            { id: 'name', label: 'Name', kind: 'text' },
            { id: 'role', label: 'Role', kind: 'text' },
            { id: 'power', label: 'Power', kind: 'number' },
            { id: 'interest', label: 'Interest', kind: 'number' },
            { id: 'currentEngagement', label: 'Current Engagement', kind: 'select' },
            { id: 'desiredEngagement', label: 'Desired Engagement', kind: 'select' },
          ],
          rows: suite.stakeholders.map((s) => ({
            id: s.id,
            name: s.name,
            role: s.role,
            power: s.power,
            interest: s.interest,
            currentEngagement: s.currentEngagement,
            desiredEngagement: s.desiredEngagement,
          })),
        });
      }

      if (suite.quality.defects.length > 0) {
        sources.push({
          key: `pm:${base.id}:quality_defects`,
          label: `${base.name} / Quality Defects (Pareto)`,
          group: 'Project Suite',
          rowCount: suite.quality.defects.length,
          fields: [
            { id: 'category', label: 'Defect Category', kind: 'text' },
            { id: 'count', label: 'Count', kind: 'number' },
            { id: 'severity', label: 'Severity', kind: 'select', options: ['Minor', 'Major', 'Critical'] },
            { id: 'rootCause', label: 'Root Cause', kind: 'text' },
          ],
          rows: suite.quality.defects.map((d) => ({
            id: d.id,
            category: d.category,
            count: d.count,
            severity: d.severity,
            rootCause: d.rootCause,
          })),
        });
      }

      if (suite.scope.deliverables.length > 0) {
        sources.push({
          key: `pm:${base.id}:scope`,
          label: `${base.name} / Scope Deliverables`,
          group: 'Project Suite',
          rowCount: suite.scope.deliverables.length,
          fields: [
            { id: 'wbsCode', label: 'WBS Code', kind: 'text' },
            { id: 'name', label: 'Deliverable', kind: 'text' },
            { id: 'status', label: 'Scope Status', kind: 'select', options: ['In Scope', 'Out of Scope'] },
            { id: 'owner', label: 'Owner', kind: 'text' },
            { id: 'verified', label: 'Verified', kind: 'boolean' },
          ],
          rows: suite.scope.deliverables.map((d) => ({
            id: d.id,
            wbsCode: d.wbsCode,
            name: d.name,
            status: d.status,
            owner: d.owner,
            verified: d.verified,
          })),
        });
      }
    }
  }

  return sources;
}

export function getPublicDataSourceMeta(db: WorkspaceDatabase) {
  return listAvailableDataSources(db).map(({ rows: _rows, ...meta }) => meta);
}

function aggregateNumbers(values: number[], agg: AggregationType): number {
  if (agg === 'count') return values.length;
  if (values.length === 0) return 0;
  if (agg === 'sum') return values.reduce((a, b) => a + b, 0);
  if (agg === 'avg') return values.reduce((a, b) => a + b, 0) / values.length;
  if (agg === 'min') return Math.min(...values);
  if (agg === 'max') return Math.max(...values);
  return values.length;
}

function formatKpi(val: number, kind: 'number' | 'currency' | 'percent', sym: string): string {
  if (kind === 'currency') {
    return `${sym}${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  if (kind === 'percent') {
    return `${val.toFixed(1)}%`;
  }
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function computeCustomReport(
  db: WorkspaceDatabase,
  config: Partial<CustomReportConfig> & { dataSourceKey: string }
): ReportPreviewResult {
  const sources = listAvailableDataSources(db);
  const source = sources.find((s) => s.key === config.dataSourceKey) || sources[0];
  if (!source) {
    throw new Error('No data sources available in the workspace.');
  }

  const sym = db.preferences.currencySymbol || '$';
  const fieldMap = new Map<string, DynamicFilterField>(source.fields.map((f) => [f.id, f]));
  const totalSourceRows = source.rows.length;

  // Apply nested AND/OR filter group + optional date range
  const filteredRows = source.rows.filter((row) => {
    if (config.dateFieldId && (config.dateFrom || config.dateTo)) {
      const rawDate = String(row[config.dateFieldId] || '').slice(0, 10);
      if (!rawDate) return false;
      if (config.dateFrom && rawDate < config.dateFrom) return false;
      if (config.dateTo && rawDate > config.dateTo) return false;
    }
    return evaluateFilterGroup(
      config.filterGroup,
      (fieldId) => row[fieldId] ?? null,
      (fieldId) => fieldMap.get(fieldId)?.kind
    );
  });

  // Sort deterministically
  const sortedRows = [...filteredRows];
  if (config.sortFieldId && fieldMap.has(config.sortFieldId)) {
    const sf = fieldMap.get(config.sortFieldId)!;
    const dir = config.sortDirection === 'desc' ? -1 : 1;
    sortedRows.sort((a, b) => {
      const va = a[sf.id];
      const vb = b[sf.id];
      if (sf.kind === 'number' || sf.kind === 'currency') {
        return (Number(va || 0) - Number(vb || 0)) * dir;
      }
      return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
    });
  }

  // Selected columns
  const selectedFields =
    Array.isArray(config.columnIds) && config.columnIds.length > 0
      ? config.columnIds
          .map((id) => fieldMap.get(id))
          .filter((f): f is DynamicFilterField => Boolean(f))
      : source.fields;

  const columns = (selectedFields.length > 0 ? selectedFields : source.fields).map((f) => ({
    id: f.id,
    label: f.label,
    kind: f.kind,
  }));

  // Determine numeric metrics
  const numericFields = source.fields.filter((f) => f.kind === 'number' || f.kind === 'currency');
  const metrics =
    Array.isArray(config.metrics) && config.metrics.length > 0
      ? config.metrics
      : [
          { id: 'm_count', fieldId: '__count__', aggregation: 'count' as AggregationType, label: 'Record Count' },
          ...(numericFields[0]
            ? [
                {
                  id: 'm_primary',
                  fieldId: numericFields[0].id,
                  aggregation: 'sum' as AggregationType,
                  label: `Total ${numericFields[0].label}`,
                },
                {
                  id: 'm_avg',
                  fieldId: numericFields[0].id,
                  aggregation: 'avg' as AggregationType,
                  label: `Avg ${numericFields[0].label}`,
                },
              ]
            : []),
        ];

  const kpis: ReportPreviewResult['kpis'] = metrics.slice(0, 6).map((m) => {
    if (m.fieldId === '__count__') {
      return {
        label: m.label || 'Matching Records',
        value: sortedRows.length,
        formatted: formatKpi(sortedRows.length, 'number', sym),
        kind: 'number',
      };
    }
    const f = fieldMap.get(m.fieldId);
    const nums = sortedRows
      .map((r) => Number(r[m.fieldId]))
      .filter((n) => Number.isFinite(n));
    const value = aggregateNumbers(nums, m.aggregation);
    const kpiKind: 'number' | 'currency' = f?.kind === 'currency' ? 'currency' : 'number';
    return {
      label: m.label || `${m.aggregation.toUpperCase()} ${f?.label || m.fieldId}`,
      value,
      formatted: formatKpi(value, kpiKind, sym),
      kind: kpiKind,
    };
  });

  // Grouping
  const groupField = config.groupByFieldId ? fieldMap.get(config.groupByFieldId) : undefined;
  const groupsMap = new Map<string, Array<Record<string, string | number | boolean | null>>>();
  if (groupField) {
    for (const r of sortedRows) {
      const key = String(r[groupField.id] ?? '').trim() || 'Unspecified';
      const bucket = groupsMap.get(key) || [];
      bucket.push(r);
      groupsMap.set(key, bucket);
    }
  }

  const primaryMetricField =
    metrics.find((m) => m.fieldId !== '__count__' && fieldMap.has(m.fieldId))?.fieldId ||
    numericFields[0]?.id;

  const groups: ReportPreviewResult['groups'] = Array.from(groupsMap.entries())
    .map(([key, bucket]) => {
      const metricVals: Record<string, number> = { count: bucket.length };
      for (const m of metrics) {
        if (m.fieldId === '__count__') {
          metricVals[m.id] = bucket.length;
        } else {
          const nums = bucket.map((r) => Number(r[m.fieldId])).filter((n) => Number.isFinite(n));
          metricVals[m.id] = aggregateNumbers(nums, m.aggregation);
        }
      }
      return { key, count: bucket.length, metrics: metricVals };
    })
    .sort((a, b) => {
      const firstNonCount = metrics.find((m) => m.fieldId !== '__count__');
      const av = firstNonCount ? a.metrics[firstNonCount.id] || 0 : a.count;
      const bv = firstNonCount ? b.metrics[firstNonCount.id] || 0 : b.count;
      return config.sortDirection === 'asc' ? av - bv : bv - av;
    });

  // Trend series by date field (or grouped order if no dates)
  const dateField =
    (config.dateFieldId && fieldMap.get(config.dateFieldId)) ||
    source.fields.find((f) => f.kind === 'date');

  let trend: ReportPreviewResult['trend'] = [];
  if (dateField) {
    const byPeriod = new Map<string, { value: number; count: number }>();
    for (const r of sortedRows) {
      const iso = String(r[dateField.id] || '').slice(0, 7); // YYYY-MM
      if (!/^\d{4}-\d{2}$/.test(iso)) continue;
      const cur = byPeriod.get(iso) || { value: 0, count: 0 };
      const num = primaryMetricField ? Number(r[primaryMetricField] || 0) : 1;
      cur.value += Number.isFinite(num) ? num : 0;
      cur.count += 1;
      byPeriod.set(iso, cur);
    }
    trend = Array.from(byPeriod.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, d]) => ({ label, value: d.value, count: d.count }));
  }

  // Deterministic period-over-period comparison if >= 2 periods exist
  let comparison: ReportPreviewResult['comparison'];
  if (trend.length >= 2) {
    const prev = trend[trend.length - 2];
    const curr = trend[trend.length - 1];
    const delta = curr.value - prev.value;
    const deltaPercent = prev.value !== 0 ? (delta / Math.abs(prev.value)) * 100 : null;
    comparison = {
      currentLabel: curr.label,
      previousLabel: prev.label,
      currentValue: curr.value,
      previousValue: prev.value,
      delta,
      deltaPercent,
    };
  }

  // Output compact rows matching selected columns
  const rows = sortedRows.slice(0, 500).map((r) => {
    const projected: Record<string, string | number | boolean | null> = { id: r.id };
    for (const col of columns) {
      projected[col.id] = r[col.id] ?? null;
    }
    return projected;
  });

  return {
    title: config.name?.trim() || `${source.label} Report`,
    reportType: config.reportType || 'detailed',
    sourceLabel: source.label,
    totalSourceRows,
    matchedRows: sortedRows.length,
    columns,
    kpis,
    rows,
    groups,
    trend,
    comparison,
    generatedAt: new Date().toISOString(),
  };
}

function detectAnomaliesDeterministic(
  rows: Array<Record<string, string | number | boolean | null>>,
  metricFieldId: string | undefined,
  labelFieldId: string | undefined
): AiAnalysisResult['anomalies'] {
  if (!metricFieldId || rows.length < 3) return [];
  const entries = rows
    .map((r, idx) => ({
      label: String((labelFieldId ? r[labelFieldId] : '') || `Row ${idx + 1}`),
      value: Number(r[metricFieldId]),
    }))
    .filter((e) => Number.isFinite(e.value));

  if (entries.length < 3) return [];
  const mean = entries.reduce((acc, e) => acc + e.value, 0) / entries.length;
  const variance =
    entries.reduce((acc, e) => acc + Math.pow(e.value - mean, 2), 0) / entries.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev === 0) return [];

  return entries
    .map((e) => {
      const zScore = (e.value - mean) / stdDev;
      return {
        label: e.label,
        value: e.value,
        zScore: Number(zScore.toFixed(2)),
        reason:
          zScore > 0
            ? `${zScore.toFixed(2)}σ above average (${mean.toFixed(2)})`
            : `${Math.abs(zScore).toFixed(2)}σ below average (${mean.toFixed(2)})`,
      };
    })
    .filter((a) => Math.abs(a.zScore) >= 1.35)
    .sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore))
    .slice(0, 6);
}

export async function analyzeDataWithAI(params: {
  db: WorkspaceDatabase;
  question: string;
  preferredDataSourceKey?: string;
}): Promise<AiAnalysisResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI-powered data analysis.'
    );
  }

  const sources = listAvailableDataSources(params.db);
  if (sources.length === 0) {
    throw new Error('No data sources available to analyze.');
  }

  const scopedSources = params.preferredDataSourceKey
    ? sources.filter((s) => s.key === params.preferredDataSourceKey)
    : sources;
  const catalog = (scopedSources.length > 0 ? scopedSources : sources).map((s) => ({
    key: s.key,
    label: s.label,
    rowCount: s.rowCount,
    fields: s.fields.map((f) => ({
      id: f.id,
      label: f.label,
      kind: f.kind,
      ...(f.options ? { options: f.options.slice(0, 12) } : {}),
    })),
  }));

  const model = 'gemini-helium';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const startedAt = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  const systemInstruction = `You are a precise Business Intelligence query planner.
Given a user's natural-language question and the ACTUAL workspace data source catalog, output a structured JSON analysis plan that maps strictly to real source keys and real field IDs.
Do NOT invent data, numbers, statistics, field IDs, or conclusions—all calculations will be executed deterministically by the server after you return the plan.
Today's date is ${today}.`;

  const prompt = `User question: "${params.question}"

Available data sources:
${JSON.stringify(catalog, null, 2)}

Choose the single best dataSourceKey, appropriate field IDs for filtering/grouping/metric/date, aggregation (count|sum|avg|min|max), reportType, and suggestedChart (bar|line|table|kpi).
Only include filter rules when the user's question specifically implies filtering records.`;

  try {
    const interaction = await ai.interactions.create({
      model,
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            rationale: { type: 'string' },
            dataSourceKey: { type: 'string' },
            reportType: {
              type: 'string',
              enum: ['detailed', 'summary', 'comparison', 'trend', 'performance', 'financial', 'operational', 'custom'],
            },
            suggestedChart: {
              type: 'string',
              enum: ['bar', 'line', 'table', 'kpi'],
            },
            suggestedChartReason: { type: 'string' },
            dateFieldId: { type: 'string' },
            dateFrom: { type: 'string' },
            dateTo: { type: 'string' },
            groupByFieldId: { type: 'string' },
            metricFieldId: { type: 'string' },
            aggregation: {
              type: 'string',
              enum: ['count', 'sum', 'avg', 'min', 'max'],
            },
            comparePeriods: { type: 'boolean' },
            sortDirection: { type: 'string', enum: ['asc', 'desc'] },
            detectAnomalies: { type: 'boolean' },
            filters: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  fieldId: { type: 'string' },
                  operator: {
                    type: 'string',
                    enum: ['equals', 'not_equals', 'contains', 'not_contains', 'gt', 'lt', 'between', 'is_empty', 'is_not_empty'],
                  },
                  value: { type: 'string' },
                  valueTo: { type: 'string' },
                },
                required: ['fieldId', 'operator', 'value'],
              },
            },
          },
          required: [
            'title',
            'summary',
            'rationale',
            'dataSourceKey',
            'reportType',
            'suggestedChart',
            'suggestedChartReason',
            'aggregation',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as Partial<AiAnalysisPlan> & {
      filters?: Array<{
        fieldId: string;
        operator: FilterOperator;
        value: string;
        valueTo?: string;
      }>;
    };

    const chosenSource =
      sources.find((s) => s.key === parsed.dataSourceKey) ||
      (scopedSources.length > 0 ? scopedSources[0] : sources[0]);
    const validFieldIds = new Set(chosenSource.fields.map((f) => f.id));

    const validFilters = (parsed.filters || [])
      .filter((f) => validFieldIds.has(f.fieldId))
      .map((f, i) => ({
        id: `ai_flt_${i}`,
        fieldId: f.fieldId,
        operator: f.operator,
        value: String(f.value ?? ''),
        ...(f.valueTo ? { valueTo: String(f.valueTo) } : {}),
      }));

    const filterGroup: FilterGroup = {
      ...createFilterGroup('and'),
      rules: validFilters,
    };

    const groupByFieldId =
      parsed.groupByFieldId && validFieldIds.has(parsed.groupByFieldId)
        ? parsed.groupByFieldId
        : undefined;
    const metricFieldId =
      parsed.metricFieldId && validFieldIds.has(parsed.metricFieldId)
        ? parsed.metricFieldId
        : chosenSource.fields.find((f) => f.kind === 'currency' || f.kind === 'number')?.id;
    const dateFieldId =
      parsed.dateFieldId && validFieldIds.has(parsed.dateFieldId)
        ? parsed.dateFieldId
        : chosenSource.fields.find((f) => f.kind === 'date')?.id;

    const plan: AiAnalysisPlan = {
      title: String(parsed.title || `Analysis: ${params.question.slice(0, 60)}`),
      summary: String(parsed.summary || ''),
      rationale: String(parsed.rationale || ''),
      dataSourceKey: chosenSource.key,
      reportType: (parsed.reportType as ReportType) || 'summary',
      suggestedChart: parsed.suggestedChart || 'bar',
      suggestedChartReason: String(parsed.suggestedChartReason || ''),
      filterGroup,
      dateFieldId,
      dateFrom: parsed.dateFrom || undefined,
      dateTo: parsed.dateTo || undefined,
      groupByFieldId,
      metricFieldId,
      aggregation: parsed.aggregation || 'sum',
      comparePeriods: Boolean(parsed.comparePeriods),
      sortDirection: parsed.sortDirection || 'desc',
      detectAnomalies: Boolean(parsed.detectAnomalies),
    };

    const report = computeCustomReport(params.db, {
      name: plan.title,
      reportType: plan.reportType,
      dataSourceKey: plan.dataSourceKey,
      columnIds: chosenSource.fields.map((f) => f.id),
      dateFieldId: plan.dateFieldId,
      dateFrom: plan.dateFrom,
      dateTo: plan.dateTo,
      filterGroup: plan.filterGroup,
      groupByFieldId: plan.groupByFieldId,
      sortFieldId: plan.metricFieldId,
      sortDirection: plan.sortDirection,
      metrics: [
        { id: 'm_count', fieldId: '__count__', aggregation: 'count', label: 'Matching Records' },
        ...(plan.metricFieldId
          ? [
              {
                id: 'm_primary',
                fieldId: plan.metricFieldId,
                aggregation: plan.aggregation,
                label: `${plan.aggregation.toUpperCase()} ${
                  chosenSource.fields.find((f) => f.id === plan.metricFieldId)?.label || 'Metric'
                }`,
              },
              {
                id: 'm_avg',
                fieldId: plan.metricFieldId,
                aggregation: 'avg' as AggregationType,
                label: `AVG ${
                  chosenSource.fields.find((f) => f.id === plan.metricFieldId)?.label || 'Metric'
                }`,
              },
            ]
          : []),
      ],
      layout: 'split',
    });

    const primaryLabelField = chosenSource.fields[0]?.id;
    const anomalies = detectAnomaliesDeterministic(
      chosenSource.rows.filter((r) =>
        evaluateFilterGroup(
          plan.filterGroup,
          (id) => r[id] ?? null,
          (id) => chosenSource.fields.find((f) => f.id === id)?.kind
        )
      ),
      plan.metricFieldId,
      primaryLabelField
    );

    // Deterministic plain-language findings grounded strictly in computed numbers
    const findings: string[] = [];
    findings.push(
      `Evaluated ${report.matchedRows} matching record(s) out of ${report.totalSourceRows} total in "${report.sourceLabel}".`
    );
    if (report.kpis[1]) {
      findings.push(`${report.kpis[1].label}: ${report.kpis[1].formatted}.`);
    }
    if (report.groups.length > 0 && groupByFieldId) {
      const top = report.groups[0];
      const grpLabel =
        chosenSource.fields.find((f) => f.id === groupByFieldId)?.label || groupByFieldId;
      findings.push(
        `Top ${grpLabel} segment is "${top.key}" with ${top.count} record(s).`
      );
    }
    if (report.comparison) {
      const dirWord = report.comparison.delta >= 0 ? 'increase' : 'decrease';
      const pctStr =
        report.comparison.deltaPercent !== null
          ? ` (${Math.abs(report.comparison.deltaPercent).toFixed(1)}% ${dirWord})`
          : '';
      findings.push(
        `Comparing ${report.comparison.currentLabel} vs. ${report.comparison.previousLabel}: ${report.comparison.currentValue.toLocaleString()} vs. ${report.comparison.previousValue.toLocaleString()}${pctStr}.`
      );
    }
    if (anomalies.length > 0) {
      findings.push(
        `Detected ${anomalies.length} statistical outlier(s); highest deviation is "${anomalies[0].label}" (${anomalies[0].reason}).`
      );
    }

    await appendAiLog({
      kind: 'enrich',
      model,
      thinkingLevel: 'LOW',
      promptPreview: `BI Analysis: ${params.question.slice(0, 120)}`,
      responsePreview: `${report.matchedRows} rows analyzed deterministically (${plan.suggestedChart})`,
      latencyMs: Date.now() - startedAt,
      status: 'success',
    });

    return {
      question: params.question,
      model,
      plan,
      report,
      anomalies,
      findings,
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI data analysis failed.';
    await appendAiLog({
      kind: 'enrich',
      model,
      thinkingLevel: 'LOW',
      promptPreview: `BI Analysis: ${params.question.slice(0, 120)}`,
      responsePreview: '',
      latencyMs: Date.now() - startedAt,
      status: 'error',
      errorMessage: message,
    });
    throw new Error(message);
  }
}

export function isValidFieldKind(val: unknown): val is FilterFieldKind {
  return ['text', 'number', 'currency', 'date', 'boolean', 'select', 'multiSelect'].includes(
    String(val)
  );
}
