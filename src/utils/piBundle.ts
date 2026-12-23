import type {
  PiComputedBundle,
  PiOptimizationRecommendation,
  PiProjectAnalysis,
  PiProjectCharterDoc,
  PiRiskItem,
  PiSummaryStats,
  PiVersionSnapshot,
} from '../types/projectIntelligence.ts';
import { formatPiCurrency } from './piCatalog.ts';
import {
  computeFinancialMetrics,
  computeScenarioComparisons,
  computeSensitivityAnalysis,
  computeWorkforceScenarios,
  round2,
  runMonteCarloSimulation,
} from './piFinance.ts';
import { buildRiskHeatmap, normalizePiRisk, summarizeRisks } from './piRisk.ts';
import { computePiSchedule } from './piSchedule.ts';
import {
  computeClientOfferFeasibility,
  computeConstructionImpactAnalysis,
  computeNegotiationScenarios,
} from './piConstructionIntel.ts';

export function computeAnalysisBundle(analysis: PiProjectAnalysis): PiComputedBundle {
  const schedule = computePiSchedule(analysis.scheduleTasks, analysis.basicInfo.startDate);
  const baseDurationDays = Math.max(1, schedule.totalDurationDays || 30);

  const financials = computeFinancialMetrics({
    requirements: analysis.requirements,
    workforceRoles: analysis.workforceRoles,
    selectedScenario: analysis.selectedWorkforceScenario,
    assumptions: analysis.financialAssumptions,
    baseDurationDays,
  });

  const nonWorkforceCosts = round2(
    financials.costs.directMaterials +
      financials.costs.equipment +
      financials.costs.machinery +
      financials.costs.technologyAndSoftware +
      financials.costs.professionalServicesAndContractors +
      financials.costs.transportation +
      financials.costs.utilitiesAndOperational +
      financials.costs.licensesAndPermissions +
      financials.costs.maintenance
  );

  const workforceScenarios = computeWorkforceScenarios({
    roles: analysis.workforceRoles,
    baseDurationDays,
    baseRevenue: financials.expectedRevenueOrBenefit,
    nonWorkforceCosts,
  });

  const scenarios = computeScenarioComparisons({
    requirements: analysis.requirements,
    workforceRoles: analysis.workforceRoles,
    selectedScenario: analysis.selectedWorkforceScenario,
    assumptions: analysis.financialAssumptions,
    baseDurationDays,
    customScenario: analysis.customScenario,
  });

  const sensitivity = computeSensitivityAnalysis({
    requirements: analysis.requirements,
    workforceRoles: analysis.workforceRoles,
    selectedScenario: analysis.selectedWorkforceScenario,
    assumptions: analysis.financialAssumptions,
    baseDurationDays,
  });

  const monteCarlo = runMonteCarloSimulation({
    requirements: analysis.requirements,
    workforceRoles: analysis.workforceRoles,
    selectedScenario: analysis.selectedWorkforceScenario,
    assumptions: analysis.financialAssumptions,
    baseDurationDays,
    iterations: 600,
    seed: 20261223,
    scheduleTasks: schedule.tasks,
  });

  const normalizedRisks = analysis.risks.map(normalizePiRisk);
  const riskHeatmap = buildRiskHeatmap(normalizedRisks);
  const riskSummary = summarizeRisks(normalizedRisks);

  const constructionImpact = computeConstructionImpactAnalysis(analysis, schedule);
  const offerFeasibility = computeClientOfferFeasibility(
    analysis,
    financials,
    constructionImpact,
    riskSummary.totalExposure
  );
  const negotiationScenarios = computeNegotiationScenarios(
    analysis,
    offerFeasibility,
    constructionImpact
  );

  return {
    financials,
    workforceScenarios,
    schedule,
    scenarios,
    sensitivity,
    monteCarlo,
    riskHeatmap,
    riskSummary,
    constructionImpact,
    offerFeasibility,
    negotiationScenarios,
  };
}

/**
 * Generates deterministic cost-driver Pareto profit optimization recommendations
 * that complement AI-suggested optimizations without ever compromising safety/compliance.
 */
export function buildDeterministicOptimizations(
  analysis: PiProjectAnalysis,
  bundle: PiComputedBundle
): PiOptimizationRecommendation[] {
  // Keep user/AI-generated optimizations and refresh deterministic (opt_det_*) items
  // so repeated updates never accumulate duplicate IDs or double-count savings.
  const baseOptimizations: PiOptimizationRecommendation[] = [];
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  for (const o of analysis.optimizations) {
    if (o.id.startsWith('opt_det_')) continue;
    const normTitle = o.title.trim().toLowerCase();
    if (seenIds.has(o.id) || seenTitles.has(normTitle)) continue;
    seenIds.add(o.id);
    seenTitles.add(normTitle);
    baseOptimizations.push(o);
  }
  const extra: PiOptimizationRecommendation[] = [];

  const costEntries = [
    { label: 'Direct Materials', value: bundle.financials.costs.directMaterials },
    { label: 'Labor & Workforce', value: bundle.financials.costs.laborAndWorkforce },
    { label: 'Equipment', value: bundle.financials.costs.equipment },
    { label: 'Machinery', value: bundle.financials.costs.machinery },
    { label: 'Technology & Software', value: bundle.financials.costs.technologyAndSoftware },
    { label: 'Contractors & Prof. Services', value: bundle.financials.costs.professionalServicesAndContractors },
  ].sort((a, b) => b.value - a.value);

  const topDriver = costEntries[0];
  const topTitle = topDriver ? `Negotiate volume pricing on ${topDriver.label}` : '';
  if (topDriver && topDriver.value > 0 && !seenTitles.has(topTitle.toLowerCase())) {
    const savings = round2(topDriver.value * 0.06);
    const id = `opt_det_top_${topDriver.label.replace(/\W+/g, '_').toLowerCase()}`;
    if (!seenIds.has(id)) {
      seenIds.add(id);
      seenTitles.add(topTitle.toLowerCase());
      extra.push({
        id,
        rank: 1,
        title: topTitle,
        category: 'Supplier Strategy',
        proposedChange: `Solicit 3 competitive bids and lock fixed-rate milestone terms for ${topDriver.label}.`,
        reason: `${topDriver.label} is the single highest cost driver (${formatPiCurrency(topDriver.value, bundle.financials.currency)}).`,
        estimatedSavings: savings,
        financialImpact: `Reduces total cost by ~${bundle.financials.totalProjectCost > 0 ? round2((savings / bundle.financials.totalProjectCost) * 100) : 0}% without altering scope.`,
        qualityImpact: 'Neutral',
        timeImpactDays: 0,
        associatedRisks: 'Bid evaluation requires 5–7 business days up front.',
        practicality: 'High',
        complianceSafe: true,
        provenance: 'historical_data',
      });
    }
  }

  const bestWf = [...bundle.workforceScenarios].sort((a, b) => b.projectedNetProfit - a.projectedNetProfit)[0];
  const currentWf = bundle.workforceScenarios.find((w) => w.key === analysis.selectedWorkforceScenario);
  if (bestWf && currentWf && bestWf.key !== currentWf.key && bestWf.projectedNetProfit > currentWf.projectedNetProfit + 500) {
    const id = `opt_det_wf_${bestWf.key}`;
    const title = `Switch workforce model to ${bestWf.label}`;
    if (!seenIds.has(id) && !seenTitles.has(title.toLowerCase())) {
      seenIds.add(id);
      seenTitles.add(title.toLowerCase());
      const gain = round2(bestWf.projectedNetProfit - currentWf.projectedNetProfit);
      extra.push({
        id,
        rank: 2,
        title,
        category: 'Workforce',
        proposedChange: `Rebalance staffing mix toward ${bestWf.label} while keeping certified leads on regulated tasks.`,
        reason: `Modeled net profit is ${formatPiCurrency(gain, bundle.financials.currency)} higher after accounting for productivity, supervision, rework, and safety buffers.`,
        estimatedSavings: gain,
        financialImpact: `Improves projected net profit to ${formatPiCurrency(bestWf.projectedNetProfit, bundle.financials.currency)}.`,
        qualityImpact: bestWf.qualityScore >= currentWf.qualityScore ? 'Improved' : 'Requires Verification',
        timeImpactDays: bestWf.effectiveDurationDays - currentWf.effectiveDurationDays,
        associatedRisks: bestWf.key === 'budget' ? 'Requires stronger QA inspections and supervision oversight.' : 'Slightly higher upfront payroll rate.',
        practicality: 'High',
        complianceSafe: true,
        provenance: 'historical_data',
      });
    }
  }

  if (bundle.schedule.resourceConflicts.length > 0) {
    const id = 'opt_det_conflicts';
    const title = 'Resolve overlapping resource schedule conflicts';
    if (!seenIds.has(id) && !seenTitles.has(title.toLowerCase())) {
      seenIds.add(id);
      seenTitles.add(title.toLowerCase());
      extra.push({
        id,
        rank: 3,
        title,
        category: 'Schedule',
        proposedChange: `Stagger or reassign ${bundle.schedule.resourceConflicts.length} overlapping task pair(s) sharing the same role/owner.`,
        reason: 'Eliminating double-booking reduces overtime premiums, idle waiting, and rework delays.',
        estimatedSavings: round2(Math.max(500, bundle.financials.costs.laborAndWorkforce * 0.03)),
        financialImpact: 'Prevents overtime spikes and unplanned critical path slippage.',
        qualityImpact: 'Improved',
        timeImpactDays: -3,
        associatedRisks: 'May shift non-critical task start dates within available float.',
        practicality: 'High',
        complianceSafe: true,
        provenance: 'historical_data',
      });
    }
  }

  const combined = [...baseOptimizations, ...extra];
  return combined
    .sort((a, b) => b.estimatedSavings - a.estimatedSavings)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export function generateProjectCharterDoc(
  analysis: PiProjectAnalysis,
  bundle: PiComputedBundle
): PiProjectCharterDoc {
  const b = analysis.basicInfo;
  const f = bundle.financials;
  const curr = f.currency;
  const missingWarnings: string[] = [];

  if (!b.client.trim()) missingWarnings.push('Client / Sponsor organization name is missing.');
  if (!b.city.trim() || !b.country.trim()) missingWarnings.push('Specific city/country location is incomplete.');
  if (analysis.requirements.length === 0) missingWarnings.push('No detailed material/resource requirements entered.');
  if (analysis.requirements.some((r) => r.provenance === 'estimated_market' || r.provenance === 'ai_prediction')) {
    missingWarnings.push('Some line items use estimated or AI-predicted pricing; verify vendor quotes before contract commitment.');
  }
  if (!analysis.locationIntel?.weather) missingWarnings.push('Live weather & environmental intelligence has not been refreshed yet.');
  if (f.expectedRevenueOrBenefit <= 0) {
    missingWarnings.push(
      f.isCommercial
        ? 'Expected revenue is zero — commercial profitability cannot be finalized.'
        : 'Quantified annual benefits/cost savings are zero.'
    );
  }
  if (b.missingInfoQuestions.length > 0) {
    missingWarnings.push(...b.missingInfoQuestions.slice(0, 5));
  }

  const objectives = b.objectives
    .split(/\n+/)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);

  const deliverables = bundle.schedule.tasks
    .filter((t) => !t.isMilestone)
    .slice(0, 12)
    .map((t) => `${t.wbsCode} ${t.name} (${t.startDate} → ${t.endDate})`);

  const milestones = bundle.schedule.tasks
    .filter((t) => t.isMilestone || t.isCritical)
    .slice(0, 10)
    .map((t) => ({
      name: `${t.wbsCode} ${t.name}`,
      date: t.endDate,
      phase: t.phase,
    }));

  const activeWf = bundle.workforceScenarios.find((w) => w.key === analysis.selectedWorkforceScenario);
  const topRisks = [...analysis.risks]
    .map(normalizePiRisk)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 10);

  const dependencies = bundle.schedule.tasks
    .filter((t) => t.dependsOn.length > 0)
    .slice(0, 10)
    .map((t) => `${t.wbsCode} ${t.name} depends on ${t.dependsOn.length} predecessor task(s)`);

  const roiStr = f.roiPct !== null ? `${f.roiPct}%` : 'N/A';
  const npvStr = formatPiCurrency(f.npv, curr);
  const irrStr = f.irrPct !== null ? `${f.irrPct}%` : 'N/A';
  const paybackStr = f.paybackPeriodYears !== null ? `${f.paybackPeriodYears} yrs` : 'Not recovered within horizon';

  return {
    generatedAt: new Date().toISOString(),
    projectTitle: b.projectName || 'Untitled Project Proposal',
    background: b.description || `${b.category} (${b.projectType || 'General'}) project located in ${[b.city, b.provinceState, b.country].filter(Boolean).join(', ') || 'TBD location'}.`,
    businessJustification: f.isCommercial
      ? `Commercial ${b.category} investment targeting ${formatPiCurrency(f.expectedRevenueOrBenefit, curr)} in projected revenue against ${formatPiCurrency(f.totalProjectCost, curr)} total cost (Net Profit: ${formatPiCurrency(f.netProfit, curr)}, ROI: ${roiStr}).`
      : `Non-commercial ${b.category} initiative generating ${formatPiCurrency(f.expectedRevenueOrBenefit, curr)} in quantified cost savings / benefits over ${analysis.financialAssumptions.projectHorizonYears} years.`,
    objectives: objectives.length > 0 ? objectives : ['Deliver project within approved scope, baseline budget, and critical path schedule.', 'Meet all regional regulatory, safety, and quality compliance standards.'],
    scope: b.scope || `Covers planning, procurement, execution, QA/commissioning, and handover for ${b.projectName}. Size: ${b.projectSize || 'TBD'}. Capacity: ${b.projectCapacity || 'TBD'}.`,
    deliverables: deliverables.length > 0 ? deliverables : ['Deliverables pending schedule generation.'],
    requirementsSummary: analysis.requirements.slice(0, 15).map(
      (r) => `${r.name} (${r.quantity} ${r.unit}) — ${formatPiCurrency(r.totalCost, curr)} [${r.provenance.replace('_', ' ')}]`
    ),
    stakeholders: [
      { name: b.owner || 'Project Owner', role: 'Project Owner / Sponsor', interest: 'ROI, Governance & Strategic Alignment' },
      { name: b.client || 'Client Representative', role: 'Client / Key Beneficiary', interest: 'Scope, Quality & On-Time Handover' },
      { name: 'Project Manager', role: 'Execution Lead', interest: 'Schedule, Budget & Risk Controls' },
      { name: 'HSE / Compliance Lead', role: 'Safety & Regulatory Oversight', interest: 'Permits, Codes & Zero Incidents' },
    ],
    projectManager: b.owner || 'Assigned Project Manager',
    estimatedBudget: f.totalProjectCost,
    expectedRevenue: f.expectedRevenueOrBenefit,
    financialFeasibilitySummary: `Total Cost: ${formatPiCurrency(f.totalProjectCost, curr)} | ${f.isCommercial ? 'Revenue' : 'Total Benefits'}: ${formatPiCurrency(f.expectedRevenueOrBenefit, curr)} | Net Profit/Value: ${formatPiCurrency(f.netProfit, curr)} | ROI: ${roiStr} | NPV: ${npvStr} | IRR: ${irrStr} | Payback: ${paybackStr} | Break-Even Revenue: ${formatPiCurrency(f.breakEvenRevenue, curr)}.`,
    timelineSummary: `${bundle.schedule.projectStartDate} to ${bundle.schedule.projectEndDate} (${bundle.schedule.totalDurationDays} calendar days across ${bundle.schedule.tasks.length} WBS tasks, ${bundle.schedule.criticalPathIds.length} critical path tasks).`,
    milestones,
    resourcesSummary: activeWf
      ? `${activeWf.label}: ${activeWf.headcount} personnel, effective duration ${activeWf.effectiveDurationDays} days, total loaded workforce cost ${formatPiCurrency(activeWf.totalWorkforceCost, curr)} (Quality ${activeWf.qualityScore}/100, Safety ${activeWf.safetyScore}/100).`
      : 'Workforce staffing plan not yet configured.',
    riskRegisterSummary: topRisks.map((r) => ({
      code: r.code,
      title: r.title,
      priority: `${r.priority} (P${r.probability}×I${r.impact}=${r.riskScore})`,
      mitigation: r.preventiveMeasures,
    })),
    mitigationPlan:
      topRisks.length > 0
        ? topRisks.slice(0, 4).map((r) => `${r.code}: ${r.preventiveMeasures} Recovery: ${r.recoveryPlan}`).join(' | ')
        : 'Standard contingency reserve and periodic risk register reviews.',
    qualityRequirements: [
      `All materials and services must match approved technical specifications for ${b.category}.`,
      'Independent inspection sign-off required prior to milestone acceptance and handover.',
      'Full compliance with regional building, safety, environmental, or data-security standards.',
    ],
    assumptions: [
      `Base currency: ${curr} (FX to USD: ${analysis.financialAssumptions.exchangeRateToUsd}, source: ${analysis.financialAssumptions.exchangeRateSource}).`,
      `Contingency reserve set to ${analysis.financialAssumptions.contingencyPercent}% plus ${analysis.financialAssumptions.unexpectedExpensePercent}% unexpected buffer.`,
      `Discount rate ${analysis.financialAssumptions.discountRatePercent}% and inflation ${analysis.financialAssumptions.inflationRatePercent}% applied deterministically.`,
    ],
    constraints: [
      `Target completion window: ${b.startDate || 'TBD'} to ${b.expectedCompletionDate || 'TBD'}.`,
      `Site / operational location: ${[b.city, b.provinceState, b.country].filter(Boolean).join(', ') || 'TBD'}.`,
      'Safety, statutory licensing, and required quality standards are non-negotiable.',
    ],
    dependencies: dependencies.length > 0 ? dependencies : ['Sequential phase dependencies enforced by CPM schedule engine.'],
    successCriteria: [
      `Project delivered within ±5% of approved baseline budget (${formatPiCurrency(f.totalProjectCost, curr)}).`,
      'All critical path milestones achieved with zero unresolved critical safety or compliance defects.',
      `Financial target met: ${f.isCommercial ? `ROI ≥ ${Math.max(0, round2((f.roiPct ?? 0) * 0.85))}%` : 'Quantified benefit realization verified at handover'}.`,
    ],
    approvalRequirements: [
      'Explicit executive confirmation of baseline budget, scope, and workforce scenario.',
      'Verification of all estimated market prices with binding supplier quotes before procurement.',
      'Transfer into active Folio Harbor project workspace only upon formal approval.',
    ],
    missingInformationWarnings: missingWarnings,
  };
}

export function buildVersionSnapshot(
  analysis: PiProjectAnalysis,
  bundle: PiComputedBundle,
  actor: string,
  reason: string,
  isBaseline: boolean
): PiVersionSnapshot {
  const compactSnapshot = {
    basicInfo: {
      projectName: analysis.basicInfo.projectName,
      category: analysis.basicInfo.category,
      location: analysis.basicInfo.location,
      scope: analysis.basicInfo.scope,
      startDate: analysis.basicInfo.startDate,
      expectedCompletionDate: analysis.basicInfo.expectedCompletionDate,
    },
    financialAssumptions: analysis.financialAssumptions,
    selectedWorkforceScenario: analysis.selectedWorkforceScenario,
    requirementsCount: analysis.requirements.length,
    workforceCount: analysis.workforceRoles.length,
    scheduleCount: analysis.scheduleTasks.length,
    riskCount: analysis.risks.length,
  };

  return {
    version: analysis.currentVersion,
    createdAt: new Date().toISOString(),
    createdBy: actor,
    reason,
    isBaseline,
    summaryMetrics: {
      totalBudget: bundle.financials.totalProjectCost,
      expectedRevenue: bundle.financials.expectedRevenueOrBenefit,
      netProfit: bundle.financials.netProfit,
      roiPct: bundle.financials.roiPct,
      totalDurationDays: bundle.schedule.totalDurationDays,
      criticalRiskCount: bundle.riskSummary.critical,
      highRiskCount: bundle.riskSummary.high,
      totalRiskExposure: bundle.riskSummary.totalExposure,
      exchangeRateToUsd: analysis.financialAssumptions.exchangeRateToUsd,
      currency: analysis.financialAssumptions.currency,
    },
    snapshotJson: JSON.stringify(compactSnapshot),
  };
}

export function computeSummaryStats(analyses: PiProjectAnalysis[]): PiSummaryStats {
  let draftProposals = 0;
  let pendingApprovals = 0;
  let approvedProjects = 0;
  for (const a of analyses) {
    if (a.status === 'draft') draftProposals++;
    else if (a.status === 'pending_approval') pendingApprovals++;
    else if (a.status === 'approved') approvedProjects++;
  }
  return {
    totalAnalyses: analyses.length,
    draftProposals,
    pendingApprovals,
    approvedProjects,
  };
}
