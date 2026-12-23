import type { PiProjectAnalysis } from './projectIntelligence';

export type FieldType =
  | 'text'
  | 'number'
  | 'currency'
  | 'singleSelect'
  | 'multiSelect'
  | 'date'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'rating'
  | 'formula'
  | 'ai'
  | 'attachment';

export type SelectTone = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo';

export interface SelectOption {
  id: string;
  label: string;
  tone: SelectTone;
}

export interface FieldDef {
  id: string;
  name: string;
  type: FieldType;
  width: number;
  options?: SelectOption[];
  formula?: string;
  aiPrompt?: string;
  currencySymbol?: string;
  required?: boolean;
}

export interface RecordComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export type CellValue = string | number | boolean | string[] | null;

export interface RecordRow {
  id: string;
  cells: Record<string, CellValue>;
  createdAt: string;
  updatedAt: string;
  comments?: RecordComment[];
  dependsOn?: string[];
  wbsCode?: string;
  parentId?: string | null;
}

export type ViewType = 'grid' | 'kanban' | 'calendar' | 'gallery' | 'dashboard' | 'form' | 'gantt';

export type FilterOperator =
  | 'contains'
  | 'not_contains'
  | 'equals'
  | 'not_equals'
  | 'gt'
  | 'lt'
  | 'between'
  | 'is_empty'
  | 'is_not_empty';

export interface FilterRule {
  id: string;
  fieldId: string;
  operator: FilterOperator;
  value: string;
  valueTo?: string;
}

export interface FilterGroup {
  id: string;
  conjunction: 'and' | 'or';
  rules: FilterRule[];
  groups: FilterGroup[];
}

export type FilterFieldKind = 'text' | 'number' | 'currency' | 'date' | 'boolean' | 'select' | 'multiSelect';

export interface DynamicFilterField {
  id: string;
  label: string;
  kind: FilterFieldKind;
  options?: string[];
}

export interface SavedFilterPreset {
  id: string;
  ownerId: string;
  name: string;
  scopeKey: string; // e.g., table ID, "pm:risks", "report:source", etc.
  filterGroup: FilterGroup;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ReportType =
  | 'detailed'
  | 'summary'
  | 'comparison'
  | 'trend'
  | 'performance'
  | 'financial'
  | 'operational'
  | 'custom';

export type AggregationType = 'count' | 'sum' | 'avg' | 'min' | 'max';

export interface ReportMetricSpec {
  id: string;
  fieldId: string; // '__count__' or field id
  aggregation: AggregationType;
  label?: string;
}

export interface CustomReportConfig {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  reportType: ReportType;
  dataSourceKey: string; // e.g. "table:baseId:tableId" | "pm:baseId:budget" | ...
  columnIds: string[];
  dateFieldId?: string;
  dateFrom?: string;
  dateTo?: string;
  filterGroup: FilterGroup;
  groupByFieldId?: string;
  sortFieldId?: string;
  sortDirection?: 'asc' | 'desc';
  metrics: ReportMetricSpec[];
  layout: 'table' | 'cards' | 'split';
  createdAt: string;
  updatedAt: string;
}

export interface ReportPreviewResult {
  title: string;
  reportType: ReportType;
  sourceLabel: string;
  totalSourceRows: number;
  matchedRows: number;
  columns: Array<{ id: string; label: string; kind: FilterFieldKind }>;
  kpis: Array<{ label: string; value: number; formatted: string; kind: 'number' | 'currency' | 'percent' }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  groups: Array<{
    key: string;
    count: number;
    metrics: Record<string, number>;
  }>;
  trend: Array<{ label: string; value: number; count: number }>;
  comparison?: {
    currentLabel: string;
    previousLabel: string;
    currentValue: number;
    previousValue: number;
    delta: number;
    deltaPercent: number | null;
  };
  generatedAt: string;
}

export type DashboardWidgetId =
  | 'kpi_total'
  | 'kpi_primary'
  | 'kpi_secondary'
  | 'kpi_leading'
  | 'chart_breakdown'
  | 'chart_trend'
  | 'table_records';

export interface DashboardConfig {
  id: string;
  ownerId: string;
  name: string;
  scopeKey: string; // e.g. tableId or viewId
  isDefault?: boolean;
  widgetOrder: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  groupByFieldId?: string;
  metricFieldId?: string;
  dateFieldId?: string;
  dateFrom?: string;
  dateTo?: string;
  categoryFilter?: string;
  savedFilterId?: string;
  updatedAt: string;
}

export interface AiAnalysisPlan {
  title: string;
  summary: string;
  rationale: string;
  dataSourceKey: string;
  reportType: ReportType;
  suggestedChart: 'bar' | 'line' | 'table' | 'kpi';
  suggestedChartReason: string;
  filterGroup: FilterGroup;
  dateFieldId?: string;
  dateFrom?: string;
  dateTo?: string;
  groupByFieldId?: string;
  metricFieldId?: string;
  aggregation: AggregationType;
  comparePeriods?: boolean;
  sortDirection?: 'asc' | 'desc';
  detectAnomalies?: boolean;
  topInsightsPrompt?: string;
}

export interface AiAnalysisResult {
  question: string;
  model: string;
  plan: AiAnalysisPlan;
  report: ReportPreviewResult;
  anomalies: Array<{ label: string; value: number; zScore: number; reason: string }>;
  findings: string[];
  generatedAt: string;
}

export interface SortRule {
  id: string;
  fieldId: string;
  direction: 'asc' | 'desc';
}

export type RowDensity = 'compact' | 'standard' | 'tall';

export interface WorkspaceView {
  id: string;
  name: string;
  type: ViewType;
  tableId: string;
  filters: FilterRule[];
  filterConjunction: 'and' | 'or';
  filterGroup?: FilterGroup;
  activeSavedFilterId?: string;
  sorts: SortRule[];
  groupByFieldId: string | null;
  hiddenFieldIds: string[];
  rowDensity: RowDensity;
  kanbanFieldId?: string;
  calendarFieldId?: string;
  coverFieldId?: string;
  dashboardGroupFieldId?: string;
  dashboardMetricFieldId?: string;
  dashboardDateFieldId?: string;
  formTitle?: string;
  formDescription?: string;
  formSubmitLabel?: string;
  ganttStartFieldId?: string;
  ganttEndFieldId?: string;
  ganttColorFieldId?: string;
  ganttZoom?: 'day' | 'week' | 'month';
}

export interface RecordTemplate {
  id: string;
  name: string;
  description?: string;
  cells: Record<string, CellValue>;
  createdAt: string;
  updatedAt: string;
}

export interface TableDef {
  id: string;
  name: string;
  description: string;
  fields: FieldDef[];
  records: RecordRow[];
  views: WorkspaceView[];
  templates?: RecordTemplate[];
}

export interface BaseDef {
  id: string;
  name: string;
  description: string;
  accent: SelectTone;
  tables: TableDef[];
  createdAt: string;
}

export type AutomationTriggerType =
  | 'record_created'
  | 'record_matches'
  | 'field_changed'
  | 'scheduled'
  | 'manual';

export type AutomationScheduleType =
  | 'one_time'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'custom';

export type AutomationActionType =
  | 'update_record'
  | 'create_record'
  | 'ai_enrich'
  | 'webhook';

export interface AutomationActionStep {
  id: string;
  actionType: AutomationActionType;
  targetFieldId?: string;
  targetValue?: string;
  targetTableId?: string;
  aiPromptTemplate?: string;
  webhookUrl?: string;
  requiresApproval?: boolean;
}

export interface AutomationRule {
  id: string;
  ownerId?: string;
  name: string;
  description: string;
  enabled: boolean;
  baseId: string;
  tableId: string;
  triggerType: AutomationTriggerType;
  scheduleType?: AutomationScheduleType;
  scheduleTime?: string; // e.g. "09:00"
  scheduleDayOfWeek?: number; // 0..6 (Sun..Sat)
  scheduleDayOfMonth?: number; // 1..28
  scheduleIntervalMinutes?: number; // for 'custom'
  scheduleRunAt?: string; // ISO datetime for 'one_time'
  conditionFieldId?: string;
  conditionOperator?: FilterOperator;
  conditionValue?: string;
  conditionGroup?: FilterGroup;
  actionType: AutomationActionType;
  targetFieldId?: string;
  targetValue?: string;
  targetTableId?: string;
  aiPromptTemplate?: string;
  webhookUrl?: string;
  steps?: AutomationActionStep[];
  requiresApproval?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  nextRunAt?: string;
  pausedAt?: string;
  lastRunAt?: string;
  lastStatus?: 'success' | 'skipped' | 'error' | 'cancelled' | 'awaiting_approval';
  lastError?: string;
  runCount: number;
}

export interface AutomationStepResult {
  stepId: string;
  actionType: AutomationActionType;
  status: 'success' | 'skipped' | 'error' | 'awaiting_approval';
  summary: string;
}

export interface AutomationRunLog {
  id: string;
  automationId: string;
  automationName: string;
  timestamp: string;
  status: 'success' | 'skipped' | 'error' | 'cancelled' | 'awaiting_approval';
  triggerSource?: 'manual' | 'event' | 'schedule' | 'retry' | 'approved';
  attempt?: number;
  maxAttempts?: number;
  matchedCount: number;
  summary: string;
  errorDetail?: string;
  durationMs: number;
  stepResults?: AutomationStepResult[];
  pendingRecordIds?: string[];
  approvalResolvedAt?: string;
}

export type AIModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-carbon'
  | 'gemini-4-neon';

export type ThinkingMode = 'high' | 'low';

export type AssistantPersona =
  | 'operations_architect'
  | 'executive_analyst'
  | 'data_steward'
  | 'custom';

export interface UserPreferences {
  workspaceBrandName: string;
  ownerName: string;
  ownerEmail: string;
  avatarUrl: string;
  theme: 'light' | 'dark' | 'system';
  accentColor: 'cobalt' | 'emerald' | 'indigo' | 'slate';
  defaultDensity: RowDensity;
  currencySymbol: string;
  dateFormat: 'YYYY-MM-DD' | 'MMM D, YYYY' | 'DD/MM/YYYY';
  defaultModel: AIModelId;
  thinkingMode: ThinkingMode;
  assistantPersona: AssistantPersona;
  customSystemPrompt: string;
  autoRunAiFields: boolean;
  confirmBulkAiWrites: boolean;
}

export interface AIInteractionLog {
  id: string;
  timestamp: string;
  kind: 'chat' | 'schema' | 'enrich' | 'formula' | 'automation';
  model: string;
  thinkingLevel: string;
  promptPreview: string;
  responsePreview: string;
  latencyMs: number;
  baseId?: string;
  tableId?: string;
  status: 'success' | 'error';
  errorMessage?: string;
}

export interface ChatSuggestedAction {
  type: 'create_record' | 'apply_formula' | 'create_automation';
  label: string;
  payload: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  thinkingLevel?: string;
  suggestedAction?: ChatSuggestedAction;
}

export interface ProjectCharter {
  projectTitle: string;
  sponsor: string;
  projectManager: string;
  startDate: string;
  targetEndDate: string;
  approvalStatus: 'Draft' | 'In Review' | 'Approved';
  businessCase: string;
  objectives: string[];
  highLevelDeliverables: string[];
  successCriteria: string[];
  constraintsAssumptions: string;
  updatedAt: string;
}

export interface ScopeDeliverableItem {
  id: string;
  wbsCode: string;
  name: string;
  status: 'In Scope' | 'Out of Scope';
  acceptanceCriteria: string;
  owner: string;
  verified: boolean;
}

export interface ProjectScope {
  scopeStatement: string;
  inScopeSummary: string[];
  outOfScopeSummary: string[];
  deliverables: ScopeDeliverableItem[];
}

export interface BudgetLineItem {
  id: string;
  wbsCode: string;
  category: 'Engineering' | 'Design' | 'Operations' | 'Security' | 'Marketing' | 'Contingency';
  description: string;
  plannedAmount: number;
  actualAmount: number;
  owner: string;
}

export interface QualityDefectItem {
  id: string;
  category: string;
  count: number;
  severity: 'Minor' | 'Major' | 'Critical';
  rootCause: string;
}

export interface ControlPointItem {
  id: string;
  sampleLabel: string;
  value: number;
  unit: string;
}

export interface QualityCheckItem {
  id: string;
  criterion: string;
  category: string;
  targetMetric: string;
  actualResult: string;
  status: 'Pass' | 'Fail' | 'Pending';
}

export interface QualitySuiteData {
  controlMetricName: string;
  controlUnit: string;
  defects: QualityDefectItem[];
  controlPoints: ControlPointItem[];
  checklist: QualityCheckItem[];
}

export interface RiskRegisterItem {
  id: string;
  code: string;
  title: string;
  category: 'Technical' | 'Schedule' | 'Budget' | 'Security' | 'Vendor' | 'Compliance';
  probability: number; // 1..5
  impact: number; // 1..5
  mitigationPlan: string;
  contingencyTrigger: string;
  owner: string;
  status: 'Open' | 'Mitigating' | 'Accepted' | 'Closed';
}

export interface StakeholderMatrixItem {
  id: string;
  name: string;
  role: string;
  email: string;
  power: number; // 1..5
  interest: number; // 1..5
  currentEngagement: 'Unaware' | 'Resistant' | 'Neutral' | 'Supportive' | 'Leading';
  desiredEngagement: 'Supportive' | 'Leading';
  communicationPlan: string;
}

export interface ProjectSuiteData {
  charter: ProjectCharter;
  scope: ProjectScope;
  budgetItems: BudgetLineItem[];
  contingencyPercent: number;
  quality: QualitySuiteData;
  risks: RiskRegisterItem[];
  stakeholders: StakeholderMatrixItem[];
}

export type RiskAlertSeverity = 'green' | 'yellow' | 'orange' | 'red' | 'gray';

export type RiskAlertCategory =
  | 'deadline'
  | 'budget'
  | 'compliance'
  | 'resource'
  | 'milestone'
  | 'quality'
  | 'performance'
  | 'dependency'
  | 'scope'
  | 'register';

export type RiskAlertState =
  | 'current_failure'
  | 'emerging_risk'
  | 'possible_future_failure'
  | 'stable'
  | 'insufficient_data';

export interface RiskAlertThresholds {
  budgetWarningPct: number; // default 85 (% of planned budget)
  budgetCriticalPct: number; // default 100 (% of planned budget)
  deadlineBufferDays: number; // default 7 (days before due date)
  criticalOverdueCount: number; // default 2 (overdue incomplete tasks -> red)
  trendDropPercent: number; // default 3 (% drop between baseline and recent window)
  workloadWarningCount: number; // default 3 (active tasks per owner)
  riskScoreOrange: number; // default 10 (register P x I)
  riskScoreRed: number; // default 15 (register P x I)
  criticalDefectRedCount: number; // default 1 (open critical defect count -> red)
  majorDefectOrangeCount: number; // default 3 (open major defect count -> orange)
}

export interface RiskAlertEvidenceItem {
  label: string;
  value: string;
  baseline?: string;
}

export interface RiskAlertItem {
  id: string;
  projectId: string;
  projectName: string;
  category: RiskAlertCategory;
  severity: RiskAlertSeverity;
  state: RiskAlertState;
  requirementAtRisk: string;
  title: string;
  whatMightHappen: string;
  whyAppeared: string;
  ruleId: string;
  ruleExplanation: string;
  supportingEvidence: RiskAlertEvidenceItem[];
  impactPeriod: string | null;
  financialConsequence: string | null;
  recommendedActions: string[];
  responsibleOwner?: string;
  sourceModule: string;
  detectedAt: string;
  acknowledged: boolean;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  acknowledgeNote?: string;
}

export interface RiskCategoryStatus {
  category: RiskAlertCategory;
  label: string;
  severity: RiskAlertSeverity;
  alertCount: number;
  summary: string;
}

export interface RiskDataCoverageItem {
  area: string;
  present: boolean;
  detail: string;
}

export interface ProjectRiskAssessment {
  baseId: string;
  baseName: string;
  overallSeverity: RiskAlertSeverity;
  state: RiskAlertState;
  evaluatedAt: string;
  countsBySeverity: Record<RiskAlertSeverity, number>;
  unacknowledgedActionableCount: number;
  alerts: RiskAlertItem[];
  categoryStatuses: RiskCategoryStatus[];
  dataCoverage: RiskDataCoverageItem[];
  missingDataRequirements: string[];
  metrics: {
    scheduleTasksTotal: number;
    scheduleTasksOverdue: number;
    scheduleTasksDueSoon: number;
    criticalPathCount: number;
    budgetPlanned: number;
    budgetActual: number;
    budgetContingency: number;
    budgetUtilizationPct: number | null;
    qualityChecksFail: number;
    qualityChecksPending: number;
    qualityControlPointsCount: number;
    openRegisterRisksHigh: number;
  };
}

export interface RiskAlertAcknowledgement {
  alertId: string;
  ownerId: string;
  acknowledgedAt: string;
  severityAtAck: RiskAlertSeverity;
  note?: string;
}

export interface RiskScanHistoryEntry {
  id: string;
  timestamp: string;
  triggerSource: 'startup' | 'scheduled' | 'data_change' | 'manual' | 'threshold_update';
  overallSeverity: RiskAlertSeverity;
  totalActionableAlerts: number;
  redCount: number;
  orangeCount: number;
  yellowCount: number;
  grayCount: number;
  newOrEscalatedCount: number;
  summary: string;
}

export interface WorkspaceRiskAssessmentResponse {
  evaluatedAt: string;
  overallSeverity: RiskAlertSeverity;
  totalProjects: number;
  totalActionableAlerts: number;
  unacknowledgedActionableCount: number;
  countsBySeverity: Record<RiskAlertSeverity, number>;
  thresholds: RiskAlertThresholds;
  projects: ProjectRiskAssessment[];
  alerts: RiskAlertItem[];
  scanHistory: RiskScanHistoryEntry[];
  lastScanAt: string | null;
}

export interface WorkspaceDatabase {
  bases: BaseDef[];
  automations: AutomationRule[];
  automationLogs: AutomationRunLog[];
  preferences: UserPreferences;
  aiLogs: AIInteractionLog[];
  chatThreads: Record<string, ChatMessage[]>;
  pmSuites?: Record<string, ProjectSuiteData>;
  savedFilters?: SavedFilterPreset[];
  savedReports?: CustomReportConfig[];
  dashboardConfigs?: DashboardConfig[];
  riskAcknowledgements?: RiskAlertAcknowledgement[];
  riskThresholds?: RiskAlertThresholds;
  riskScanHistory?: RiskScanHistoryEntry[];
  projectIntelligenceAnalyses?: PiProjectAnalysis[];
}
