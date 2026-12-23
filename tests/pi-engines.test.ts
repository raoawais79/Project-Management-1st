import assert from 'node:assert/strict';
import type {
  PiFinancialAssumptions,
  PiProjectAnalysis,
  PiRequirementItem,
  PiRiskItem,
  PiScheduleTask,
  PiWorkforceRole,
} from '../src/types/projectIntelligence.ts';
import {
  buildDeterministicOptimizations,
  computeAnalysisBundle,
  generateProjectCharterDoc,
} from '../src/utils/piBundle.ts';
import { formatSouthAsianUnit, offerUnitMultiplier } from '../src/utils/piCatalog.ts';
import {
  computeClientOfferFeasibility,
  computeConstructionImpactAnalysis,
  computeNegotiationScenarios,
  getDefaultClientOfferConfig,
  getDefaultConstructionProfile,
  getPublicHolidaysInRange,
  inferTaskExposure,
  isPakistanLocation,
} from '../src/utils/piConstructionIntel.ts';
import {
  calculateIrrPct,
  calculateNpv,
  computeFinancialMetrics,
  computeScenarioComparisons,
  computeSensitivityAnalysis,
  computeWorkforceScenarios,
  convertCurrencyAmount,
  decAdd,
  decMul,
  decSub,
  runMonteCarloSimulation,
  safeDiv,
} from '../src/utils/piFinance.ts';
import { buildRiskHeatmap, normalizePiRisk, scoreToPriority, summarizeRisks } from '../src/utils/piRisk.ts';
import { computePiSchedule } from '../src/utils/piSchedule.ts';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const sampleRequirements: PiRequirementItem[] = [
  {
    id: 'req_1',
    group: 'materials',
    name: 'Structural Steel Beams',
    specification: 'Grade A36 wide flange',
    quantity: 40,
    unit: 'ton',
    estimatedUnitPrice: 1200,
    totalCost: 48000,
    supplierOrSource: 'Regional Steel Co',
    availability: 'Regional Order',
    location: 'Austin, US',
    priceDate: '2026-12-23',
    confidence: 'high',
    provenance: 'user_entered',
  },
  {
    id: 'req_2',
    group: 'equipment',
    name: 'Crane Rental',
    specification: '50-ton mobile crane',
    quantity: 30,
    unit: 'day',
    estimatedUnitPrice: 800,
    totalCost: 24000,
    supplierOrSource: 'LiftRent',
    availability: 'Regional Order',
    location: 'Austin, US',
    priceDate: '2026-12-23',
    confidence: 'medium',
    provenance: 'estimated_market',
  },
  {
    id: 'req_3',
    group: 'licenses',
    name: 'Building Permit',
    specification: 'Municipal commercial permit',
    quantity: 1,
    unit: 'lot',
    estimatedUnitPrice: 8000,
    totalCost: 8000,
    supplierOrSource: 'City Planning',
    availability: 'TBD',
    location: 'Austin, US',
    priceDate: '2026-12-23',
    confidence: 'high',
    provenance: 'verified_external',
  },
];

const sampleRoles: PiWorkforceRole[] = [
  {
    id: 'role_1',
    jobTitle: 'Licensed Structural Engineer',
    tier: 'senior',
    qualification: 'PE License',
    experience: '8+ years',
    countRequired: 1,
    dailyHours: 8,
    dailyWage: 650,
    monthlySalary: 14300,
    expectedProductivityPct: 110,
    responsibilities: 'Structural sign-off & inspections',
    durationDays: 30,
    totalCost: 19500,
    provenance: 'user_entered',
  },
  {
    id: 'role_2',
    jobTitle: 'Site Technician',
    tier: 'mid',
    qualification: 'OSHA 30',
    experience: '4+ years',
    countRequired: 4,
    dailyHours: 8,
    dailyWage: 250,
    monthlySalary: 5500,
    expectedProductivityPct: 100,
    responsibilities: 'Steel assembly & rigging',
    durationDays: 30,
    totalCost: 30000,
    provenance: 'user_entered',
  },
];

const sampleTasks: PiScheduleTask[] = [
  {
    id: 't1',
    wbsCode: '1.1',
    phase: 'Initiation',
    name: 'Permits & Site Survey',
    startDate: '2027-01-01',
    endDate: '2027-01-10',
    durationDays: 10,
    dependsOn: [],
    requiredWorkforce: '1 Engineer',
    requiredMaterials: 'Survey gear',
    assignedRole: 'Licensed Structural Engineer',
    owner: 'Alex',
    estimatedCost: 8000,
    status: 'Planned',
  },
  {
    id: 't2',
    wbsCode: '1.2',
    phase: 'Execution',
    name: 'Steel Frame Erection',
    startDate: '2027-01-11',
    endDate: '2027-02-09',
    durationDays: 30,
    dependsOn: ['t1'],
    requiredWorkforce: '4 Technicians',
    requiredMaterials: 'Structural Steel',
    assignedRole: 'Site Technician',
    owner: 'Sam',
    estimatedCost: 48000,
    status: 'Planned',
  },
  {
    id: 't3',
    wbsCode: '1.3',
    phase: 'Execution',
    name: 'Parallel Documentation',
    startDate: '2027-01-11',
    endDate: '2027-01-20',
    durationDays: 10,
    dependsOn: ['t1'],
    requiredWorkforce: '1 Engineer',
    requiredMaterials: 'CAD specs',
    assignedRole: 'Licensed Structural Engineer',
    owner: 'Alex',
    estimatedCost: 3000,
    status: 'Planned',
  },
  {
    id: 't4',
    wbsCode: '1.4',
    phase: 'Closeout',
    name: 'Final Inspection & Handover',
    isMilestone: true,
    startDate: '2027-02-10',
    endDate: '2027-02-14',
    durationDays: 5,
    dependsOn: ['t2', 't3'],
    requiredWorkforce: '1 Engineer',
    requiredMaterials: 'Checklist',
    assignedRole: 'Licensed Structural Engineer',
    owner: 'Alex',
    estimatedCost: 2000,
    status: 'Planned',
  },
];

const sampleAssumptions: PiFinancialAssumptions = {
  currency: 'USD',
  exchangeRateToUsd: 1,
  exchangeRateSource: 'Base USD',
  exchangeRateDate: '2026-12-23',
  exchangeRateProvenance: 'verified_external',
  isCommercial: true,
  expectedRevenue: 320000,
  annualBenefitOrSavings: 0,
  projectHorizonYears: 3,
  expectedUnits: 10,
  unitPrice: 32000,
  variableCostPerUnit: 12000,
  overheadPercent: 5,
  adminPercent: 5,
  transportationAllowance: 4000,
  taxPercent: 8,
  insurancePercent: 2,
  financingPercent: 2,
  contingencyPercent: 10,
  unexpectedExpensePercent: 5,
  discountRatePercent: 8,
  inflationRatePercent: 3,
  initialInvestmentOverride: null,
  cashFlowSpreadWeights: [0.3, 0.35, 0.35],
};

const sampleRisks: PiRiskItem[] = [
  {
    id: 'r1',
    code: 'RSK-01',
    category: 'Supply Chain',
    title: 'Steel price spike',
    description: 'Regional steel costs increase before lock-in.',
    probability: 4,
    impact: 5,
    riskScore: 0,
    priority: 'Low',
    financialExposure: 15000,
    scheduleImpactDays: 10,
    responsiblePerson: 'Procurement Lead',
    preventiveMeasures: 'Lock forward contract',
    recoveryPlan: 'Re-baseline budget and engage secondary mill',
    provenance: 'user_entered',
    playbook: {
      whatCouldHappen: 'Steel spot price spikes 15%',
      whyCouldItHappen: 'Mill supply constraints',
      whenCouldItHappen: 'Pre-procurement',
      howItAffectsProject: 'Higher material spend',
      estimatedCostImpact: '$15,000',
      howToPrevent: 'Lock forward pricing early',
      responseIfOccurs: 'Switch to secondary vendor',
      whoShouldHandle: 'Procurement Lead',
      recoveryTimeDays: 10,
      estimatedRecoveryCost: 15000,
    },
  },
  {
    id: 'r2',
    code: 'RSK-02',
    category: 'Weather',
    title: 'Heavy rain crane stoppage',
    description: 'High winds or rainfall halt crane lifts.',
    probability: 2,
    impact: 3,
    riskScore: 0,
    priority: 'Low',
    financialExposure: 5000,
    scheduleImpactDays: 4,
    responsiblePerson: 'Site Manager',
    preventiveMeasures: 'Pre-position tarps and reschedule lifts',
    recoveryPlan: 'Weekend makeup shift',
    provenance: 'user_entered',
    playbook: {
      whatCouldHappen: 'Outdoor lifts suspended',
      whyCouldItHappen: 'Severe weather front',
      whenCouldItHappen: 'Execution phase',
      howItAffectsProject: '4-day schedule slip',
      estimatedCostImpact: '$5,000',
      howToPrevent: 'Monitor 14-day Open-Meteo forecast',
      responseIfOccurs: 'Secure boom and pause lifts',
      whoShouldHandle: 'Site Manager',
      recoveryTimeDays: 4,
      estimatedRecoveryCost: 5000,
    },
  },
];

// 1. Decimal helpers & currency conversion
test('decimal helpers eliminate float drift and guard division by zero', () => {
  assert.equal(decAdd(0.1, 0.2), 0.3);
  assert.equal(decSub(1.0, 0.9), 0.1);
  assert.equal(decMul(19.99, 3), 59.97);
  assert.equal(safeDiv(100, 0), null);
  assert.equal(safeDiv(100, 4), 25);
  assert.equal(convertCurrencyAmount(100, 1, 0.92), 92);
  assert.equal(convertCurrencyAmount(92, 0.92, 1), 100);
});

// 2. NPV & IRR edge cases
test('NPV and IRR compute accurately and return null when no sign change exists', () => {
  const npv = calculateNpv(10, [-100, 60, 60]);
  assert.equal(npv, 4.13);
  const irr = calculateIrrPct([-100, 60, 60]);
  assert.ok(irr !== null && irr > 12 && irr < 14, `expected IRR ~13.07%, got ${irr}`);
  assert.equal(calculateIrrPct([100, 50, 50]), null);
  assert.equal(calculateIrrPct([-100, -50]), null);
});

// 3. Financial metrics (commercial & non-commercial)
test('computeFinancialMetrics handles commercial profitability and non-commercial mode', () => {
  const comm = computeFinancialMetrics({
    requirements: sampleRequirements,
    workforceRoles: sampleRoles,
    selectedScenario: 'mixed',
    assumptions: sampleAssumptions,
    baseDurationDays: 45,
  });
  assert.equal(comm.isCommercial, true);
  assert.equal(comm.expectedRevenueOrBenefit, 320000);
  assert.ok(comm.totalProjectCost > 80000);
  assert.equal(comm.cashFlows.length, 4); // Year 0 + 3 years
  assert.equal(comm.netProfit, Math.round((comm.expectedRevenueOrBenefit - comm.totalProjectCost) * 100) / 100);
  assert.ok(comm.breakEvenUnits !== null && comm.breakEvenUnits > 0);
  assert.ok(comm.breakEvenRevenue !== null && comm.breakEvenRevenue > 0);
  assert.ok(comm.roiPct !== null);
  assert.ok(comm.profitabilityIndex !== null);

  const nonComm = computeFinancialMetrics({
    requirements: sampleRequirements,
    workforceRoles: sampleRoles,
    selectedScenario: 'mixed',
    assumptions: {
      ...sampleAssumptions,
      isCommercial: false,
      expectedRevenue: 0,
      annualBenefitOrSavings: 110000,
      unitPrice: 0,
      variableCostPerUnit: 0,
    },
    baseDurationDays: 45,
  });
  assert.equal(nonComm.isCommercial, false);
  assert.equal(nonComm.expectedRevenueOrBenefit, 330000); // 110k * 3 years
  assert.ok(nonComm.netProfit > 0);
});

// 4. Workforce scenarios
test('computeWorkforceScenarios produces 3 distinct scenarios with allowances', () => {
  const scenarios = computeWorkforceScenarios({
    roles: sampleRoles,
    baseDurationDays: 45,
    baseRevenue: 320000,
    nonWorkforceCosts: 100000,
  });
  assert.equal(scenarios.length, 3);
  const [pro, mixed, budget] = scenarios;
  assert.equal(pro.key, 'professional');
  assert.equal(mixed.key, 'mixed');
  assert.equal(budget.key, 'budget');
  assert.equal(mixed.deltaProfitVsMixed, 0);
  assert.ok(pro.supervisionCost < budget.supervisionCost);
  assert.ok(pro.reworkAllowance < budget.reworkAllowance);
  assert.ok(pro.qualityScore > budget.qualityScore);
  assert.ok(pro.effectiveDurationDays < budget.effectiveDurationDays);
});

// 5. WBS/CPM Scheduling & cycle detection
test('computePiSchedule calculates critical path, float, and detects cycles', () => {
  const sched = computePiSchedule(sampleTasks, '2027-01-01');
  assert.equal(sched.hasCycle, false);
  assert.equal(sched.totalDurationDays, 40);
  const milestone = sched.tasks.find((t) => t.id === 't4')!;
  assert.equal(milestone.durationDays, 0);
  assert.deepEqual(sched.criticalPathIds.sort(), ['t1', 't2', 't4']);
  const t3 = sched.tasks.find((t) => t.id === 't3')!;
  assert.equal(t3.isCritical, false);
  assert.equal(t3.totalFloatDays, 20);

  // Cycle check
  const cyclic = computePiSchedule(
    [
      { ...sampleTasks[0], id: 'a', dependsOn: ['b'] },
      { ...sampleTasks[1], id: 'b', dependsOn: ['a'] },
    ],
    '2027-01-01'
  );
  assert.equal(cyclic.hasCycle, true);
  assert.ok(cyclic.warnings.length > 0);
});

// 6. Risk scoring & 5x5 heatmap
test('risk normalization, priority thresholds, heatmap sums, and exposure match', () => {
  assert.equal(scoreToPriority(20), 'Critical');
  assert.equal(scoreToPriority(12), 'High');
  assert.equal(scoreToPriority(6), 'Medium');
  assert.equal(scoreToPriority(3), 'Low');

  const normalized = sampleRisks.map(normalizePiRisk);
  assert.equal(normalized[0].riskScore, 20);
  assert.equal(normalized[0].priority, 'Critical');
  assert.equal(normalized[1].riskScore, 6);
  assert.equal(normalized[1].priority, 'Medium');

  const heatmap = buildRiskHeatmap(normalized);
  assert.equal(heatmap.length, 5);
  assert.equal(heatmap[3][4], 1); // P=4, I=5
  assert.equal(heatmap[1][2], 1); // P=2, I=3
  const sum = heatmap.flat().reduce((a, b) => a + b, 0);
  assert.equal(sum, normalized.length);

  const summary = summarizeRisks(normalized);
  assert.equal(summary.critical, 1);
  assert.equal(summary.medium, 1);
  // 15000*(4/5) + 5000*(2/5) = 12000 + 2000 = 14000
  assert.equal(summary.totalExposure, 14000);
});

// 7. Scenario comparison, sensitivity tornado, and seeded Monte Carlo determinism
test('scenarios, sensitivity, and seeded Monte Carlo are coherent and deterministic', () => {
  const custom = {
    name: 'Custom Stress',
    materialPriceDeltaPct: 12,
    laborCostDeltaPct: 8,
    delayDays: 10,
    weatherDisruptionDays: 4,
    workforceProductivityDeltaPct: -5,
    revenueDeltaPct: -5,
    inflationDeltaPct: 2,
    currencyFluctuationPct: 3,
    equipmentFailureCost: 5000,
  };
  const comps = computeScenarioComparisons({
    requirements: sampleRequirements,
    workforceRoles: sampleRoles,
    selectedScenario: 'mixed',
    assumptions: sampleAssumptions,
    baseDurationDays: 45,
    customScenario: custom,
  });
  assert.equal(comps.length, 4);
  const best = comps.find((c) => c.key === 'best')!;
  const worst = comps.find((c) => c.key === 'worst')!;
  assert.ok(best.netProfit > worst.netProfit);

  const sens = computeSensitivityAnalysis({
    requirements: sampleRequirements,
    workforceRoles: sampleRoles,
    selectedScenario: 'mixed',
    assumptions: sampleAssumptions,
    baseDurationDays: 45,
  });
  assert.equal(sens.length, 4);
  assert.ok(sens[0].swing >= sens[1].swing);

  const mc1 = runMonteCarloSimulation({
    requirements: sampleRequirements,
    workforceRoles: sampleRoles,
    selectedScenario: 'mixed',
    assumptions: sampleAssumptions,
    baseDurationDays: 45,
    iterations: 500,
    seed: 12345,
  });
  const mc2 = runMonteCarloSimulation({
    requirements: sampleRequirements,
    workforceRoles: sampleRoles,
    selectedScenario: 'mixed',
    assumptions: sampleAssumptions,
    baseDurationDays: 45,
    iterations: 500,
    seed: 12345,
  });
  assert.deepEqual(mc1, mc2);
  assert.ok(mc1.profitP10 <= mc1.profitP50 && mc1.profitP50 <= mc1.profitP90);
  assert.ok(mc1.npvP10 <= mc1.npvP50 && mc1.npvP50 <= mc1.npvP90);
  assert.ok(mc1.histogram.length > 0);
});

// 8. Full bundle & charter generation with missing info warnings
test('computeAnalysisBundle and generateProjectCharterDoc flag missing fields', () => {
  const analysis: PiProjectAnalysis = {
    id: 'pi_test',
    ownerId: 'local-workspace',
    status: 'draft',
    currentVersion: 1,
    createdAt: '2026-12-23T00:00:00Z',
    updatedAt: '2026-12-23T00:00:00Z',
    basicInfo: {
      projectName: 'Warehouse Steel Annex',
      category: 'Construction',
      projectType: 'Commercial Expansion',
      description: '40-ton steel annex structure',
      location: 'Austin, TX',
      country: 'US',
      provinceState: 'TX',
      city: 'Austin',
      owner: 'Alex',
      client: '', // intentionally empty to verify warning
      startDate: '2027-01-01',
      expectedCompletionDate: '2027-02-28',
      currency: 'USD',
      projectSize: '10,000 sq ft',
      projectCapacity: '200 pallets',
      scope: 'Design, permit, erect structural steel annex.',
      objectives: 'Expand storage capacity safely on budget.',
      isCommercial: true,
      dynamicFields: [],
      missingInfoQuestions: [],
    },
    requirements: sampleRequirements,
    financialAssumptions: sampleAssumptions,
    selectedWorkforceScenario: 'mixed',
    workforceRoles: sampleRoles,
    scheduleTasks: sampleTasks,
    locationIntel: null, // missing weather -> should warn
    risks: sampleRisks,
    customScenario: {
      name: 'Custom',
      materialPriceDeltaPct: 0,
      laborCostDeltaPct: 0,
      delayDays: 0,
      weatherDisruptionDays: 0,
      workforceProductivityDeltaPct: 0,
      revenueDeltaPct: 0,
      inflationDeltaPct: 0,
      currencyFluctuationPct: 0,
      equipmentFailureCost: 0,
    },
    optimizations: [],
    charter: null,
    versions: [],
    auditLog: [],
    marketCitations: [],
    marketNotes: '',
    lastMarketRefreshAt: null,
  };

  const bundle = computeAnalysisBundle(analysis);
  const charter = generateProjectCharterDoc(analysis, bundle);
  assert.equal(charter.projectTitle, 'Warehouse Steel Annex');
  assert.ok(charter.missingInformationWarnings.some((w) => w.includes('Client')));
  assert.ok(charter.missingInformationWarnings.some((w) => w.includes('estimated')));
  assert.ok(charter.missingInformationWarnings.some((w) => w.includes('weather')));
  assert.ok(charter.milestones.length >= 1);
  assert.equal(charter.riskRegisterSummary.length, 2);
});

// Helper factory for Pakistan construction tests
function makePakistanAnalysis(overrides: Partial<PiProjectAnalysis> = {}): PiProjectAnalysis {
  return {
    id: 'pi_pk',
    ownerId: 'local-workspace',
    status: 'draft',
    currentVersion: 1,
    createdAt: '2026-12-23T00:00:00Z',
    updatedAt: '2026-12-23T00:00:00Z',
    basicInfo: {
      projectName: 'Lahore Commercial Plaza',
      category: 'Construction',
      projectType: 'Commercial Building',
      description: '5-storey RCC plaza',
      location: 'Lahore, Pakistan',
      country: 'Pakistan',
      provinceState: 'Punjab',
      city: 'Lahore',
      owner: 'Awais',
      client: 'ABC Builders',
      startDate: '2027-01-01',
      expectedCompletionDate: '2027-12-31',
      currency: 'PKR',
      projectSize: '1 Kanal',
      projectCapacity: '',
      scope: 'Grey structure and interior finishing',
      objectives: 'Complete safely within budget',
      isCommercial: true,
      dynamicFields: [],
      missingInfoQuestions: [],
    },
    requirements: [
      {
        id: 'r_mat',
        group: 'materials',
        name: 'Cement & Steel',
        specification: 'Grade 60 + OPC',
        quantity: 1,
        unit: 'lot',
        estimatedUnitPrice: 4500000,
        totalCost: 4500000,
        supplierOrSource: 'Local',
        availability: 'In Stock',
        location: 'Lahore',
        priceDate: '2026-12-23',
        confidence: 'high',
        provenance: 'user_entered',
      },
    ],
    financialAssumptions: {
      ...sampleAssumptions,
      currency: 'PKR',
      expectedRevenue: 0,
      expectedUnits: 0,
      unitPrice: 0,
      variableCostPerUnit: 0,
      adminPercent: 0,
      taxPercent: 0,
      insurancePercent: 0,
      financingPercent: 0,
      contingencyPercent: 0,
      unexpectedExpensePercent: 0,
      transportationAllowance: 0,
    },
    selectedWorkforceScenario: 'mixed',
    workforceRoles: [],
    scheduleTasks: [
      {
        id: 't_out',
        wbsCode: '1.1',
        phase: 'Structure',
        name: 'Excavation & Concrete Slab',
        startDate: '2027-05-01',
        endDate: '2027-07-31',
        durationDays: 92,
        dependsOn: [],
        requiredWorkforce: 'Crew',
        requiredMaterials: 'Concrete',
        assignedRole: 'Engineer',
        owner: 'Awais',
        estimatedCost: 2000000,
        status: 'Planned',
      },
      {
        id: 't_in',
        wbsCode: '1.2',
        phase: 'Finishing',
        name: 'Interior Electrical & Tiling',
        startDate: '2027-05-01',
        endDate: '2027-07-31',
        durationDays: 92,
        dependsOn: [],
        requiredWorkforce: 'Crew',
        requiredMaterials: 'Tiles',
        assignedRole: 'Technician',
        owner: 'Awais',
        estimatedCost: 1000000,
        status: 'Planned',
      },
    ],
    locationIntel: {
      locationQuery: 'Lahore, Pakistan',
      weather: {
        source: 'Open-Meteo',
        retrievedAt: '2026-12-23T00:00:00Z',
        latitude: 31.52,
        longitude: 74.36,
        resolvedLocation: 'Lahore, Pakistan',
        shortTermForecastAvailable: false,
        historicalClimateAvailable: true,
        shortTermSummary: null,
        historicalBaseline: {
          periodLabel: '2025',
          annualAvgTempC: 24.5,
          annualRainfallMm: 620,
          wettestMonth: 'Jul',
          hottestMonth: 'Jun',
          coldestMonth: 'Jan',
          extremeHeatMonths: ['May', 'Jun', 'Jul'],
          floodRiskLevel: 'Moderate',
          monthly: [
            { month: 'Jan', avgTempC: 12, precipMm: 18, maxWindKmh: 18 },
            { month: 'Feb', avgTempC: 16, precipMm: 25, maxWindKmh: 20 },
            { month: 'Mar', avgTempC: 22, precipMm: 32, maxWindKmh: 22 },
            { month: 'Apr', avgTempC: 28, precipMm: 20, maxWindKmh: 24 },
            { month: 'May', avgTempC: 34, precipMm: 15, maxWindKmh: 28 },
            { month: 'Jun', avgTempC: 36, precipMm: 75, maxWindKmh: 30 },
            { month: 'Jul', avgTempC: 32, precipMm: 210, maxWindKmh: 28 },
            { month: 'Aug', avgTempC: 31, precipMm: 160, maxWindKmh: 24 },
            { month: 'Sep', avgTempC: 29, precipMm: 50, maxWindKmh: 20 },
            { month: 'Oct', avgTempC: 25, precipMm: 8, maxWindKmh: 16 },
            { month: 'Nov', avgTempC: 19, precipMm: 4, maxWindKmh: 15 },
            { month: 'Dec', avgTempC: 14, precipMm: 8, maxWindKmh: 15 },
          ],
        },
        note: 'Historical baseline only',
      },
      regionalConditions: [],
      categoryAdaptations: [],
      holidaysAndEvents: [],
      regulations: [],
      supplyChainNotes: '',
      sources: [],
      lastRefreshedAt: '2026-12-23T00:00:00Z',
    },
    risks: [],
    customScenario: {
      name: 'Custom',
      materialPriceDeltaPct: 0,
      laborCostDeltaPct: 0,
      delayDays: 0,
      weatherDisruptionDays: 0,
      workforceProductivityDeltaPct: 0,
      revenueDeltaPct: 0,
      inflationDeltaPct: 0,
      currencyFluctuationPct: 0,
      equipmentFailureCost: 0,
    },
    optimizations: [],
    charter: null,
    versions: [],
    auditLog: [],
    marketCitations: [],
    marketNotes: '',
    lastMarketRefreshAt: null,
    ...overrides,
  };
}

// 9. Pakistan location, Ramadan, Eid, and non-PK contrast
test('detects Pakistan calendar, year-specific 2027 Eid/Ramadan, and merges overlapping holiday names', () => {
  const pk = makePakistanAnalysis();
  assert.equal(isPakistanLocation(pk), true);
  const prof = getDefaultConstructionProfile(pk);
  assert.equal(prof.holidayConfig.countryCode, 'PK');
  assert.equal(prof.ramadanConfig.enabled, true);

  const holidays2027 = getPublicHolidaysInRange('2027-01-01', '2027-12-31', prof);
  assert.ok(holidays2027.some((h) => h.name.includes('Pakistan Day') && !h.provisional));
  assert.ok(holidays2027.some((h) => h.name.includes('Eid-ul-Fitr') && h.provisional));
  assert.ok(holidays2027.some((h) => h.name.includes('Eid-ul-Adha') && h.provisional));

  // Verify 2026 overlap (Eid-ul-Fitr Day 3 + Pakistan Day on 2026-03-23) is merged into one entry
  const holidays2026 = getPublicHolidaysInRange('2026-03-20', '2026-03-25', prof);
  const mar23 = holidays2026.filter((h) => h.date === '2026-03-23');
  assert.equal(mar23.length, 1);
  assert.ok(mar23[0].name.includes('Eid-ul-Fitr') && mar23[0].name.includes('Pakistan Day'));

  // Non-PK location defaults to generic holiday calendar & disabled Ramadan
  const us = makePakistanAnalysis({
    basicInfo: {
      ...pk.basicInfo,
      city: 'Austin',
      country: 'United States',
      provinceState: 'TX',
      location: 'Austin, TX',
      currency: 'USD',
    },
    financialAssumptions: { ...pk.financialAssumptions, currency: 'USD' },
  });
  assert.equal(isPakistanLocation(us), false);
  const usProf = getDefaultConstructionProfile(us);
  assert.equal(usProf.holidayConfig.countryCode, 'GENERIC');
  assert.equal(usProf.ramadanConfig.enabled, false);
});

// 10. Overlap deduplication & outdoor vs indoor exposure differentiation
test('construction impact differentiates outdoor vs indoor exposure and deduplicates overlaps', () => {
  const pk = makePakistanAnalysis();
  const sched = computePiSchedule(pk.scheduleTasks, '2027-01-01');
  const tOut = pk.scheduleTasks[0];
  const tIn = pk.scheduleTasks[1];
  assert.equal(inferTaskExposure(tOut), 'outdoor');
  assert.equal(inferTaskExposure(tIn), 'indoor');

  const report = computeConstructionImpactAnalysis(pk, sched);
  const impOut = report.taskImpacts.find((t) => t.taskId === 't_out')!;
  const impIn = report.taskImpacts.find((t) => t.taskId === 't_in')!;
  assert.ok(impOut.estimatedExtraDays > impIn.estimatedExtraDays, 'Outdoor heat/rain task must show greater impact than indoor task');

  // Verify full-year overlap deduplication (combined <= sum of standalone delays)
  const fullYear = computeConstructionImpactAnalysis(pk, {
    ...sched,
    projectStartDate: '2027-01-01',
    projectEndDate: '2027-12-31',
    totalDurationDays: 365,
  });
  assert.equal(fullYear.ramadanOverlaps, true);
  assert.ok(fullYear.monthlyBreakdown.length === 12);
  const sumIndividual =
    fullYear.weatherOnlyDelayDays + fullYear.ramadanOnlyDelayDays + fullYear.holidayOnlyDelayDays;
  assert.ok(fullYear.combinedDelayDays <= Math.ceil(sumIndividual));
  assert.ok(fullYear.overlapDaysSaved >= 0);
});

// 11. Client Offer Rs. 50L vs Rs. 45L exact formulas
test('client offer 50,00,000 vs cost 45,00,000 computes exact 10% margin, 11.11% RoC, NEGOTIATION REQUIRED', () => {
  const pk = makePakistanAnalysis({
    financialAssumptions: {
      ...makePakistanAnalysis().financialAssumptions,
      clientOffer: {
        ...getDefaultClientOfferConfig(makePakistanAnalysis()),
        offeredPrice: 5000000,
        targetProfitMarginPct: 15,
        isApprovedContract: false,
      },
    },
  });
  const bundle = computeAnalysisBundle(pk);
  const ofr = bundle.offerFeasibility;
  assert.equal(ofr.revenueState, 'indicative_offer');
  assert.equal(ofr.totalExpectedDeliveryCost, 4500000);
  assert.equal(ofr.expectedProfit, 500000);
  assert.equal(ofr.profitMarginPct, 10);
  assert.equal(ofr.returnOnCostPct, 11.11);
  assert.equal(ofr.breakEvenPrice, 4500000);
  assert.ok(Math.abs(ofr.minimumAcceptablePrice - 5294117.65) < 1);
  assert.equal(ofr.status, 'NEGOTIATION REQUIRED');
});

// 12. Offer < Cost -> FINANCIALLY UNACCEPTABLE; Missing Offer -> INSUFFICIENT INFORMATION (never ACCEPT)
test('offer feasibility blocks ACCEPT on missing data and flags loss-making offers as UNACCEPTABLE', () => {
  const base = makePakistanAnalysis();
  // Missing offer (null)
  const missingOfferBundle = computeAnalysisBundle(base);
  assert.equal(missingOfferBundle.offerFeasibility.revenueState, 'not_entered');
  assert.equal(missingOfferBundle.offerFeasibility.expectedProfit, null);
  assert.equal(missingOfferBundle.offerFeasibility.status, 'INSUFFICIENT INFORMATION');

  // Offer below cost
  const lowOffer = makePakistanAnalysis({
    financialAssumptions: {
      ...base.financialAssumptions,
      clientOffer: {
        ...getDefaultClientOfferConfig(base),
        offeredPrice: 4000000,
        isApprovedContract: true,
      },
    },
  });
  const lowBundle = computeAnalysisBundle(lowOffer);
  assert.equal(lowBundle.offerFeasibility.revenueState, 'approved_contract');
  assert.equal(lowBundle.offerFeasibility.expectedProfit, -500000);
  assert.equal(lowBundle.offerFeasibility.status, 'FINANCIALLY UNACCEPTABLE');

  // Zero cost cannot produce ACCEPT even if offer > 0
  const zeroCost = makePakistanAnalysis({
    requirements: [],
    financialAssumptions: {
      ...base.financialAssumptions,
      clientOffer: {
        ...getDefaultClientOfferConfig(base),
        offeredPrice: 5000000,
      },
    },
  });
  const zeroBundle = computeAnalysisBundle(zeroCost);
  assert.equal(zeroBundle.offerFeasibility.status, 'INSUFFICIENT INFORMATION');
});

// 13. Verified vs hypothetical savings separation & 7 negotiation scenarios (A-G)
test('separates verified vs hypothetical savings and builds deterministic scenarios A-G', () => {
  const base = makePakistanAnalysis({
    optimizations: [
      {
        id: 'o1',
        rank: 1,
        title: 'Bulk Cement Quote',
        category: 'Supplier Strategy',
        proposedChange: 'Direct factory order',
        reason: 'Verified supplier discount',
        estimatedSavings: 200000,
        financialImpact: 'Saves 2L',
        qualityImpact: 'Neutral',
        timeImpactDays: 0,
        associatedRisks: 'Storage space',
        practicality: 'High',
        complianceSafe: true,
        provenance: 'verified_external',
      },
      {
        id: 'o2',
        rank: 2,
        title: 'Alternative Finish Option',
        category: 'Alternative Material',
        proposedChange: 'Local porcelain tile',
        reason: 'Unverified AI estimate',
        estimatedSavings: 300000,
        financialImpact: 'Saves 3L',
        qualityImpact: 'Requires Verification',
        timeImpactDays: 0,
        associatedRisks: 'Client approval needed',
        practicality: 'Medium',
        complianceSafe: true,
        provenance: 'ai_prediction',
      },
    ],
    financialAssumptions: {
      ...makePakistanAnalysis().financialAssumptions,
      clientOffer: {
        ...getDefaultClientOfferConfig(makePakistanAnalysis()),
        offeredPrice: 4800000,
        targetProfitMarginPct: 15,
      },
    },
  });
  const bundle = computeAnalysisBundle(base);
  const ofr = bundle.offerFeasibility;
  assert.equal(ofr.verifiedSavingsAvailable, 200000);
  assert.equal(ofr.hypotheticalSavingsAvailable, 300000);
  assert.equal(ofr.optimizedDeliveryCost, 4000000);
  assert.equal(ofr.viableAfterOptimizations, true); // (48L - 40L)/48L = 16.67% >= 15%

  const neg = computeNegotiationScenarios(base, ofr, bundle.constructionImpact);
  assert.equal(neg.length, 7);
  assert.deepEqual(
    neg.map((n) => n.code),
    ['A', 'B', 'C', 'D', 'E', 'F', 'G']
  );
  assert.equal(neg[2].feasibilityStatus, 'FINANCIALLY ACCEPTABLE'); // Scenario C counter-offer
});

// 14. South Asian Lakh / Crore formatting helpers
test('formatSouthAsianUnit and offerUnitMultiplier handle PKR units accurately', () => {
  assert.equal(offerUnitMultiplier('rupees'), 1);
  assert.equal(offerUnitMultiplier('thousands'), 1_000);
  assert.equal(offerUnitMultiplier('lakhs'), 100_000);
  assert.equal(offerUnitMultiplier('crores'), 10_000_000);
  assert.equal(formatSouthAsianUnit(5_000_000, 'PKR'), '₨50.00 Lakh');
  assert.equal(formatSouthAsianUnit(12_500_000, 'PKR'), '₨1.25 Cr');
  assert.equal(formatSouthAsianUnit(null, 'PKR'), '—');
});

// 15. Deterministic optimizations deduplication across repeated updates
test('buildDeterministicOptimizations never creates duplicate opt_det_* ids on repeated runs', () => {
  const base = makePakistanAnalysis({
    workforceRoles: sampleRoles,
    scheduleTasks: [
      { ...sampleTasks[0], id: 'c1', startDate: '2027-01-01', endDate: '2027-01-20', durationDays: 20, dependsOn: [], assignedRole: 'Site Technician' },
      { ...sampleTasks[1], id: 'c2', startDate: '2027-01-05', endDate: '2027-01-25', durationDays: 20, dependsOn: [], assignedRole: 'Site Technician' },
    ],
  });
  const b1 = computeAnalysisBundle(base);
  const run1 = buildDeterministicOptimizations(base, b1);
  const updated1 = { ...base, optimizations: run1 };
  const run2 = buildDeterministicOptimizations(updated1, computeAnalysisBundle(updated1));
  const ids1 = run1.map((o) => o.id);
  const ids2 = run2.map((o) => o.id);
  assert.equal(new Set(ids1).size, ids1.length, 'First run should have unique ids');
  assert.equal(new Set(ids2).size, ids2.length, 'Second run should have unique ids');
  assert.deepEqual(ids2.sort(), ids1.sort(), 'Repeated run should refresh instead of duplicating');

  // Also ensure legacy duplicate ids are not double-counted in offer feasibility
  const duped = { ...updated1, optimizations: [...run1, ...run1] };
  const f1 = computeClientOfferFeasibility(updated1, b1.financials, b1.constructionImpact, 0);
  const f2 = computeClientOfferFeasibility(duped, b1.financials, b1.constructionImpact, 0);
  assert.equal(f2.verifiedSavingsAvailable, f1.verifiedSavingsAvailable);
  assert.equal(f2.hypotheticalSavingsAvailable, f1.hypotheticalSavingsAvailable);
});

console.log(`\nALL ${passed} PI ENGINE TESTS PASSED.`);
