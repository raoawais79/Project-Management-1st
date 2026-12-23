export type PiProjectCategory =
  | 'Construction'
  | 'Infrastructure'
  | 'Real Estate'
  | 'Software Development'
  | 'Information Technology'
  | 'Manufacturing'
  | 'Renewable Energy'
  | 'Engineering'
  | 'Commercial Projects'
  | 'Business Development'
  | 'Research and Development'
  | 'Customized Projects';

export type PiProposalStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'archived';

export type PiDataProvenance =
  | 'verified_external'
  | 'historical_data'
  | 'estimated_market'
  | 'ai_prediction'
  | 'user_entered';

export type PiRequirementGroup =
  | 'materials'
  | 'equipment'
  | 'machinery'
  | 'technology'
  | 'software'
  | 'hardware'
  | 'employees'
  | 'professional_services'
  | 'contractors'
  | 'labor'
  | 'transportation'
  | 'utilities'
  | 'licenses'
  | 'permissions'
  | 'insurance'
  | 'operational'
  | 'maintenance'
  | 'contingency';

export type PiConfidence = 'high' | 'medium' | 'low';

export interface PiCustomField {
  id: string;
  label: string;
  value: string;
  unit?: string;
  required?: boolean;
  source?: 'category_default' | 'ai_suggested' | 'user_custom';
  rationale?: string;
}

export interface PiBasicInfo {
  projectName: string;
  category: PiProjectCategory;
  projectType: string;
  description: string;
  location: string;
  country: string;
  provinceState: string;
  city: string;
  owner: string;
  client: string;
  startDate: string;
  expectedCompletionDate: string;
  currency: string;
  projectSize: string;
  projectCapacity: string;
  scope: string;
  objectives: string;
  isCommercial: boolean;
  dynamicFields: PiCustomField[];
  missingInfoQuestions: string[];
  constructionProfile?: PiConstructionProfile;
}

export type PiRamadanMode =
  | 'maintain'
  | 'reduced_hours'
  | 'shift_adjusted'
  | 'evening_shift'
  | 'reschedule';

export interface PiCustomHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  type: 'non_working' | 'partial' | 'working';
  hoursAvailable?: number;
  notes?: string;
}

export interface PiConstructionProfile {
  landArea: string;
  floors: number | null;
  dailyWorkingHours: number;
  weeklyWorkingDays: number[]; // 0=Sun..6=Sat
  siteConditions: string;
  clientRequirements: string;
  projectSpecifications: string;
  ramadanConfig: {
    enabled: boolean;
    mode: PiRamadanMode;
    ramadanDailyHours: number;
    observingSharePct: number; // 0..100 explicit user input
    taskEfficiencyPct: number; // editable assumption
    eveningShiftPremiumPct: number;
    customStartDate?: string;
    customEndDate?: string;
  };
  holidayConfig: {
    countryCode: string; // 'PK' | 'GENERIC'
    includeProvincialHolidays: boolean;
    province: string;
    customHolidays: PiCustomHoliday[];
    disabledHolidayDates: string[]; // dates turned into working days
    overtimeAllowed: boolean;
  };
  weatherAssumptions: {
    heatThresholdC: number;
    heatOutdoorReductionPct: number; // user-editable assumption
    heavyRainThresholdMm: number;
    rainOutdoorLossPct: number; // user-editable assumption
    windThresholdKmh: number;
    mitigationCostPerDisruptedDay: number;
    dailyOverheadOnDelay: number;
    dailyEquipmentStandbyCost: number;
  };
}

export type PiOfferInputUnit = 'rupees' | 'thousands' | 'lakhs' | 'crores';

export interface PiClientOfferConfig {
  offeredPrice: number | null; // null = not entered (never silently zero)
  inputUnit: PiOfferInputUnit;
  isApprovedContract: boolean; // false = indicative unaccepted offer
  taxMode: 'exclusive' | 'inclusive';
  targetProfitMarginPct: number;
  minAcceptableMarginPct: number;
  includeWeatherRamadanHolidayCosts: boolean;
  includeRiskExposure: boolean;
  requiredProfitOverride: number | null;
  negotiationNote: string;
}

export interface PiMarketPriceDetail {
  minPrice: number | null;
  avgPrice: number | null;
  maxPrice: number | null;
  selectedPrice: number;
  transportationCost: number;
  taxesPercent: number;
  dutiesPercent: number;
  importCharges: number;
  source: string;
  sourceUrl?: string;
  retrievalDate: string;
  currency: string;
  location: string;
  reliability: PiConfidence;
  provenance: PiDataProvenance;
}

export interface PiRequirementItem {
  id: string;
  group: PiRequirementGroup;
  name: string;
  specification: string;
  quantity: number;
  unit: string;
  estimatedUnitPrice: number;
  totalCost: number;
  supplierOrSource: string;
  availability: 'In Stock' | 'Regional Order' | 'Import Lead Time' | 'Specialist Hire' | 'TBD';
  location: string;
  priceDate: string;
  confidence: PiConfidence;
  provenance: PiDataProvenance;
  isMissingFlag?: boolean;
  missingReason?: string;
  market?: PiMarketPriceDetail;
}

export interface PiFinancialAssumptions {
  currency: string;
  exchangeRateToUsd: number;
  exchangeRateSource: string;
  exchangeRateDate: string;
  exchangeRateProvenance: PiDataProvenance;
  isCommercial: boolean;
  expectedRevenue: number; // for commercial projects
  annualBenefitOrSavings: number; // for non-commercial projects
  projectHorizonYears: number;
  expectedUnits: number;
  unitPrice: number;
  variableCostPerUnit: number;
  overheadPercent: number;
  adminPercent: number;
  transportationAllowance: number;
  taxPercent: number;
  insurancePercent: number;
  financingPercent: number;
  contingencyPercent: number;
  unexpectedExpensePercent: number;
  discountRatePercent: number;
  inflationRatePercent: number;
  initialInvestmentOverride: number | null;
  cashFlowSpreadWeights: number[]; // sums roughly to 1 across horizon years
  clientOffer?: PiClientOfferConfig;
}

export interface PiCostBreakdown {
  directMaterials: number;
  laborAndWorkforce: number;
  equipment: number;
  machinery: number;
  technologyAndSoftware: number;
  professionalServicesAndContractors: number;
  transportation: number;
  utilitiesAndOperational: number;
  licensesAndPermissions: number;
  maintenance: number;
  administrative: number;
  taxesAndDuties: number;
  insurance: number;
  financing: number;
  contingency: number;
  unexpectedExpenses: number;
  subtotalDirect: number;
  totalProjectCost: number;
}

export interface PiCashFlowPeriod {
  period: number;
  label: string;
  inflow: number;
  outflow: number;
  netCashFlow: number;
  discountedCashFlow: number;
  cumulativeCashFlow: number;
}

export interface PiFinancialMetrics {
  currency: string;
  isCommercial: boolean;
  workforceScenarioUsed: PiWorkforceScenarioKey;
  costs: PiCostBreakdown;
  initialInvestment: number;
  totalProjectCost: number;
  expectedRevenueOrBenefit: number;
  grossProfit: number;
  netProfit: number;
  grossProfitMarginPct: number | null;
  netProfitMarginPct: number | null;
  roiPct: number | null;
  breakEvenUnits: number | null;
  breakEvenRevenue: number | null;
  paybackPeriodYears: number | null;
  npv: number;
  irrPct: number | null;
  profitabilityIndex: number | null;
  cashFlows: PiCashFlowPeriod[];
  warnings: string[];
  breakdownNotes: string[];
}

export type PiWorkforceScenarioKey = 'professional' | 'mixed' | 'budget';

export interface PiWorkforceRole {
  id: string;
  jobTitle: string;
  tier: 'senior' | 'mid' | 'junior' | 'general';
  qualification: string;
  experience: string;
  countRequired: number;
  dailyHours: number;
  dailyWage: number;
  monthlySalary: number;
  expectedProductivityPct: number; // 10..150
  responsibilities: string;
  durationDays: number;
  totalCost: number;
  provenance: PiDataProvenance;
}

export interface PiWorkforceScenarioResult {
  key: PiWorkforceScenarioKey;
  label: string;
  description: string;
  roles: PiWorkforceRole[];
  headcount: number;
  baseWageCost: number;
  supervisionCost: number;
  trainingCost: number;
  reworkAllowance: number;
  safetyAllowance: number;
  totalWorkforceCost: number;
  effectiveDurationDays: number;
  avgProductivityPct: number;
  qualityScore: number; // 0..100
  safetyScore: number; // 0..100
  reworkRiskPct: number;
  projectedNetProfit: number;
  deltaProfitVsMixed: number;
  legalNote?: string;
}

export interface PiScheduleTask {
  id: string;
  wbsCode: string;
  phase: string;
  name: string;
  isMilestone?: boolean;
  startDate: string;
  endDate: string;
  durationDays: number;
  dependsOn: string[];
  requiredWorkforce: string;
  requiredMaterials: string;
  assignedRole: string;
  owner: string;
  estimatedCost: number;
  status: 'Planned' | 'Ready' | 'In Progress' | 'Complete';
  exposure?: 'outdoor' | 'mixed' | 'indoor';
  // Computed CPM fields
  earlyStartDay?: number;
  earlyFinishDay?: number;
  lateStartDay?: number;
  lateFinishDay?: number;
  totalFloatDays?: number;
  isCritical?: boolean;
}

export interface PiResourceConflict {
  resource: string;
  taskAId: string;
  taskAName: string;
  taskBId: string;
  taskBName: string;
  overlapDays: number;
  startDate: string;
  endDate: string;
}

export interface PiScheduleResult {
  tasks: PiScheduleTask[];
  criticalPathIds: string[];
  projectStartDate: string;
  projectEndDate: string;
  totalDurationDays: number;
  hasCycle: boolean;
  bottlenecks: string[];
  resourceConflicts: PiResourceConflict[];
  warnings: string[];
}

export interface PiWeatherSnapshot {
  source: string;
  retrievedAt: string;
  latitude: number;
  longitude: number;
  resolvedLocation: string;
  shortTermForecastAvailable: boolean;
  historicalClimateAvailable: boolean;
  shortTermSummary: {
    days: number;
    avgTempC: number | null;
    maxTempC: number | null;
    minTempC: number | null;
    totalPrecipMm: number | null;
    maxWindKmh: number | null;
    avgHumidityPct: number | null;
    extremeHeatDays: number;
    heavyRainDays: number;
    highWindDays: number;
    daily: Array<{
      date: string;
      tempMaxC: number | null;
      tempMinC: number | null;
      precipMm: number | null;
      windMaxKmh: number | null;
    }>;
  } | null;
  historicalBaseline: {
    periodLabel: string;
    annualAvgTempC: number | null;
    annualRainfallMm: number | null;
    wettestMonth: string | null;
    hottestMonth: string | null;
    coldestMonth: string | null;
    extremeHeatMonths: string[];
    floodRiskLevel: 'Low' | 'Moderate' | 'High' | 'Unknown';
    monthly: Array<{
      month: string;
      avgTempC: number | null;
      precipMm: number | null;
      maxWindKmh: number | null;
    }>;
  } | null;
  note: string;
}

export interface PiLocationIntelligence {
  locationQuery: string;
  weather: PiWeatherSnapshot | null;
  regionalConditions: Array<{
    factor: string;
    status: 'Favorable' | 'Caution' | 'High Risk' | 'Info';
    impact: string;
    guidance: string;
    provenance: PiDataProvenance;
  }>;
  categoryAdaptations: Array<{
    topic: string;
    assessment: string;
    mitigation: string;
    provenance: PiDataProvenance;
  }>;
  holidaysAndEvents: string[];
  regulations: string[];
  supplyChainNotes: string;
  sources: Array<{ title?: string; url: string }>;
  lastRefreshedAt: string | null;
}

export type PiRiskCategory =
  | 'Financial'
  | 'Technical'
  | 'Operational'
  | 'Environmental'
  | 'Weather'
  | 'Workforce'
  | 'Legal'
  | 'Regulatory'
  | 'Supply Chain'
  | 'Market'
  | 'Safety'
  | 'Security';

export interface PiPreventionPlaybook {
  whatCouldHappen: string;
  whyCouldItHappen: string;
  whenCouldItHappen: string;
  howItAffectsProject: string;
  estimatedCostImpact: string;
  howToPrevent: string;
  responseIfOccurs: string;
  whoShouldHandle: string;
  recoveryTimeDays: number;
  estimatedRecoveryCost: number;
}

export interface PiRiskItem {
  id: string;
  code: string;
  category: PiRiskCategory;
  title: string;
  description: string;
  probability: number; // 1..5
  impact: number; // 1..5
  riskScore: number; // P * I
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  financialExposure: number;
  scheduleImpactDays: number;
  responsiblePerson: string;
  preventiveMeasures: string;
  recoveryPlan: string;
  provenance: PiDataProvenance;
  playbook: PiPreventionPlaybook;
}

export interface PiScenarioParameters {
  name: string;
  materialPriceDeltaPct: number;
  laborCostDeltaPct: number;
  delayDays: number;
  revenueDeltaPct: number;
  weatherDisruptionDays: number;
  equipmentFailureCost: number;
  workforceProductivityDeltaPct: number;
  currencyFluctuationPct: number;
  inflationDeltaPct: number;
}

export interface PiScenarioResult {
  key: 'best' | 'expected' | 'worst' | 'custom';
  params: PiScenarioParameters;
  totalBudget: number;
  expectedRevenue: number;
  netProfit: number;
  roiPct: number | null;
  breakEvenRevenue: number | null;
  npv: number;
  irrPct: number | null;
  projectDurationDays: number;
  deltaBudgetPct: number;
  deltaProfit: number;
}

export interface PiSensitivityDriver {
  driver: string;
  lowLabel: string;
  highLabel: string;
  lowProfit: number;
  baseProfit: number;
  highProfit: number;
  swing: number;
}

export interface PiMonteCarloSummary {
  iterations: number;
  seed: number;
  distributionNote: string;
  assumptions: Array<{ parameter: string; min: string; mode: string; max: string }>;
  profitP10: number;
  profitP50: number;
  profitP90: number;
  npvP10: number;
  npvP50: number;
  npvP90: number;
  probabilityPositiveNpvPct: number;
  probabilityWithinBudgetPct: number;
  histogram: Array<{ label: string; count: number; min: number; max: number }>;
}

export interface PiOptimizationRecommendation {
  id: string;
  rank: number;
  title: string;
  category:
    | 'Cost Driver'
    | 'Alternative Material'
    | 'Supplier Strategy'
    | 'Technology'
    | 'Workforce'
    | 'Schedule'
    | 'Expense Removal';
  proposedChange: string;
  reason: string;
  estimatedSavings: number;
  financialImpact: string;
  qualityImpact: 'Neutral' | 'Improved' | 'Requires Verification';
  timeImpactDays: number;
  associatedRisks: string;
  practicality: 'High' | 'Medium' | 'Low';
  complianceSafe: boolean;
  provenance: PiDataProvenance;
}

export interface PiProjectCharterDoc {
  generatedAt: string;
  projectTitle: string;
  background: string;
  businessJustification: string;
  objectives: string[];
  scope: string;
  deliverables: string[];
  requirementsSummary: string[];
  stakeholders: Array<{ name: string; role: string; interest: string }>;
  projectManager: string;
  estimatedBudget: number;
  expectedRevenue: number;
  financialFeasibilitySummary: string;
  timelineSummary: string;
  milestones: Array<{ name: string; date: string; phase: string }>;
  resourcesSummary: string;
  riskRegisterSummary: Array<{ code: string; title: string; priority: string; mitigation: string }>;
  mitigationPlan: string;
  qualityRequirements: string[];
  assumptions: string[];
  constraints: string[];
  dependencies: string[];
  successCriteria: string[];
  approvalRequirements: string[];
  missingInformationWarnings: string[];
}

export interface PiVersionSnapshot {
  version: number;
  createdAt: string;
  createdBy: string;
  reason: string;
  isBaseline: boolean;
  summaryMetrics: {
    totalBudget: number;
    expectedRevenue: number;
    netProfit: number;
    roiPct: number | null;
    totalDurationDays: number;
    criticalRiskCount: number;
    highRiskCount: number;
    totalRiskExposure: number;
    exchangeRateToUsd: number;
    currency: string;
  };
  snapshotJson: string; // serialized compact copy of core assumptions/items for diffing
}

export interface PiAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
  version?: number;
}

export interface PiMarketCitation {
  title?: string;
  url: string;
}

export interface PiProjectAnalysis {
  id: string;
  ownerId: string;
  status: PiProposalStatus;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  transferredBaseId?: string;
  transferredAt?: string;
  transferError?: string;
  basicInfo: PiBasicInfo;
  requirements: PiRequirementItem[];
  financialAssumptions: PiFinancialAssumptions;
  selectedWorkforceScenario: PiWorkforceScenarioKey;
  workforceRoles: PiWorkforceRole[];
  scheduleTasks: PiScheduleTask[];
  locationIntel: PiLocationIntelligence | null;
  risks: PiRiskItem[];
  customScenario: PiScenarioParameters;
  optimizations: PiOptimizationRecommendation[];
  charter: PiProjectCharterDoc | null;
  marketCitations: PiMarketCitation[];
  marketNotes: string;
  lastMarketRefreshAt: string | null;
  aiAnalysisModel?: string;
  aiGeneratedAt?: string;
  versions: PiVersionSnapshot[];
  auditLog: PiAuditEntry[];
}

export interface PiHolidayEntry {
  date: string;
  name: string;
  category: 'national' | 'religious' | 'provincial' | 'custom';
  provisional: boolean; // lunar moon-sighting uncertainty
  active: boolean; // false if disabled by admin
  type: 'non_working' | 'partial' | 'working';
  hoursAvailable: number;
  sourceNote: string;
}

export interface PiMonthlyImpactRow {
  monthKey: string; // YYYY-MM
  label: string; // e.g., Jun 2027
  year: number;
  activeActivities: string[];
  avgTempC: number | null;
  precipMm: number | null;
  maxWindKmh: number | null;
  dataSourceLabel: string;
  weatherRiskLevel: 'Low' | 'Moderate' | 'High' | 'Unknown';
  heatRestrictionApplied: boolean;
  ramadanDaysInMonth: number;
  holidaysInMonth: string[];
  totalDaysInRange: number;
  workingDays: number;
  baselineProductiveHours: number;
  availableProductiveHours: number;
  weatherDelayHours: number;
  ramadanDelayHours: number;
  holidayDelayHours: number;
  estimatedDelayDays: number;
  additionalCost: number;
  recommendedAction: string;
}

export interface PiAnnualImpactRow {
  year: number;
  workingDays: number;
  availableProductiveHours: number;
  estimatedDelayDays: number;
  ramadanDays: number;
  holidayDays: number;
  additionalCost: number;
}

export interface PiConstructionRecommendation {
  id: string;
  problem: string;
  affectedActivities: string;
  reason: string;
  proposedAdjustment: string;
  scheduleImpactDays: number;
  financialImpact: number;
  assumptionsUsed: string;
  provenance: PiDataProvenance;
}

export interface PiConstructionImpactReport {
  locationLabel: string;
  coordinatesLabel: string;
  projectStartDate: string;
  baselineEndDate: string;
  revisedEndDate: string;
  baselineDurationDays: number;
  weatherOnlyDelayDays: number;
  ramadanOnlyDelayDays: number;
  holidayOnlyDelayDays: number;
  combinedDelayDays: number;
  overlapDaysSaved: number; // deduplicated overlapping non-working hours/days
  totalCalendarDays: number;
  workingDays: number;
  restDays: number;
  activeHolidayDays: number;
  ramadanOverlaps: boolean;
  ramadanWindowLabel: string | null;
  ramadanWorkingDays: number;
  baselineProductiveHours: number;
  availableProductiveHours: number;
  weatherMitigationCost: number;
  ramadanPremiumCost: number;
  delayOverheadCost: number;
  equipmentStandbyCost: number;
  totalAdditionalCost: number;
  holidays: PiHolidayEntry[];
  monthlyBreakdown: PiMonthlyImpactRow[];
  annualBreakdown: PiAnnualImpactRow[];
  taskImpacts: Array<{
    taskId: string;
    name: string;
    wbsCode: string;
    exposure: 'outdoor' | 'mixed' | 'indoor';
    baselineDays: number;
    estimatedExtraDays: number;
    isCritical: boolean;
  }>;
  missingInfo: string[];
  recommendations: PiConstructionRecommendation[];
  sourceSummary: string;
}

export type PiOfferRevenueState =
  | 'not_entered'
  | 'confirmed_zero'
  | 'missing_revenue'
  | 'indicative_offer'
  | 'approved_contract';

export type PiOfferFeasibilityStatus =
  | 'FINANCIALLY ACCEPTABLE'
  | 'NEGOTIATION REQUIRED'
  | 'FINANCIALLY UNACCEPTABLE'
  | 'INSUFFICIENT INFORMATION';

export interface PiClientOfferFeasibility {
  revenueState: PiOfferRevenueState;
  status: PiOfferFeasibilityStatus;
  statusReason: string;
  currency: string;
  taxMode: 'exclusive' | 'inclusive';
  clientOfferedPrice: number | null;
  baseEstimatedCost: number;
  weatherRamadanHolidayCost: number;
  riskExposureCost: number;
  contingencyAmount: number;
  totalExpectedDeliveryCost: number;
  expectedProfit: number | null;
  profitMarginPct: number | null;
  returnOnCostPct: number | null;
  breakEvenPrice: number;
  requiredProfitTarget: number;
  minimumAcceptablePrice: number;
  offerGap: number | null;
  requiredCostReduction: number | null;
  verifiedSavingsAvailable: number;
  hypotheticalSavingsAvailable: number;
  optimizedDeliveryCost: number;
  revisedProfitAfterSavings: number | null;
  revisedMarginAfterSavingsPct: number | null;
  viableAfterOptimizations: boolean;
  missingItems: string[];
}

export interface PiNegotiationScenario {
  code: string; // A..G
  name: string;
  description: string;
  estimatedCost: number;
  offeredOrTargetPrice: number | null;
  expectedProfit: number | null;
  profitMarginPct: number | null;
  durationDays: number;
  completionDate: string;
  riskNote: string;
  feasibilityStatus: PiOfferFeasibilityStatus;
}

export interface PiComputedBundle {
  financials: PiFinancialMetrics;
  workforceScenarios: PiWorkforceScenarioResult[];
  schedule: PiScheduleResult;
  scenarios: PiScenarioResult[];
  sensitivity: PiSensitivityDriver[];
  monteCarlo: PiMonteCarloSummary;
  riskHeatmap: number[][]; // 5x5 matrix [probIdx 0..4][impactIdx 0..4] (prob 5 at top when rendered)
  riskSummary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    totalExposure: number;
  };
  constructionImpact: PiConstructionImpactReport;
  offerFeasibility: PiClientOfferFeasibility;
  negotiationScenarios: PiNegotiationScenario[];
}

export interface PiSummaryStats {
  totalAnalyses: number;
  draftProposals: number;
  pendingApprovals: number;
  approvedProjects: number;
}
