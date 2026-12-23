import type {
  PiCashFlowPeriod,
  PiCostBreakdown,
  PiFinancialAssumptions,
  PiFinancialMetrics,
  PiMonteCarloSummary,
  PiRequirementItem,
  PiScenarioParameters,
  PiScenarioResult,
  PiScheduleTask,
  PiSensitivityDriver,
  PiWorkforceRole,
  PiWorkforceScenarioKey,
  PiWorkforceScenarioResult,
} from '../types/projectIntelligence.ts';

/**
 * Scaled decimal arithmetic helpers (4 decimal places internal precision, 2 for currency output)
 * to eliminate IEEE-754 floating-point drift in financial calculations.
 */
const SCALE = 10000;

export function toScaled(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * SCALE);
}

export function fromScaled(s: number): number {
  return s / SCALE;
}

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round4(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

export function decAdd(a: number, b: number): number {
  return fromScaled(toScaled(a) + toScaled(b));
}

export function decSub(a: number, b: number): number {
  return fromScaled(toScaled(a) - toScaled(b));
}

export function decMul(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return round4(a * b);
}

export function safeDiv(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  const out = numerator / denominator;
  return Number.isFinite(out) ? out : null;
}

export function clampNum(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function convertCurrencyAmount(
  amount: number,
  fromRateToUsd: number,
  toRateToUsd: number
): number {
  const safeFrom = fromRateToUsd > 0 && Number.isFinite(fromRateToUsd) ? fromRateToUsd : 1;
  const safeTo = toRateToUsd > 0 && Number.isFinite(toRateToUsd) ? toRateToUsd : 1;
  const usd = amount / safeFrom;
  return round2(usd * safeTo);
}

/**
 * Computes workforce costs and business consequences across Professional, Mixed, and Budget scenarios.
 * Lower wages do NOT automatically produce higher profit because productivity, supervision,
 * training, rework, and schedule overhead are explicitly modeled.
 */
export function computeWorkforceScenarios(params: {
  roles: PiWorkforceRole[];
  baseDurationDays: number;
  baseRevenue: number;
  nonWorkforceCosts: number;
}): PiWorkforceScenarioResult[] {
  const { roles, baseDurationDays, baseRevenue, nonWorkforceCosts } = params;
  const safeBaseDuration = Math.max(1, baseDurationDays);

  const configs: Array<{
    key: PiWorkforceScenarioKey;
    label: string;
    description: string;
    wageMult: number;
    prodMult: number;
    supervisionPct: number;
    trainingPct: number;
    reworkPct: number;
    safetyPct: number;
    qualityScore: number;
    safetyScore: number;
    legalNote?: string;
  }> = [
    {
      key: 'professional',
      label: 'Professional Workforce',
      description: 'Highly experienced, certified specialists delivering high first-time quality and compressed schedules.',
      wageMult: 1.32,
      prodMult: 1.24,
      supervisionPct: 4,
      trainingPct: 1.5,
      reworkPct: 2,
      safetyPct: 1.5,
      qualityScore: 94,
      safetyScore: 95,
    },
    {
      key: 'mixed',
      label: 'Mixed Workforce',
      description: 'Balanced core of senior leads supervising semi-professional and junior personnel.',
      wageMult: 1.0,
      prodMult: 1.0,
      supervisionPct: 8,
      trainingPct: 3.5,
      reworkPct: 5.5,
      safetyPct: 2.8,
      qualityScore: 84,
      safetyScore: 86,
    },
    {
      key: 'budget',
      label: 'Budget Workforce',
      description: 'Predominantly junior/general labor where legally permissible. Requires heavier supervision and QA rework buffer.',
      wageMult: 0.72,
      prodMult: 0.76,
      supervisionPct: 15,
      trainingPct: 8,
      reworkPct: 13.5,
      safetyPct: 5.2,
      qualityScore: 68,
      safetyScore: 73,
      legalNote: 'Licensed, structural, electrical, security, and regulated safety roles must still satisfy local statutory certifications.',
    },
  ];

  const computeOne = (cfg: (typeof configs)[number]): PiWorkforceScenarioResult => {
    let headcount = 0;
    let baseWageCost = 0;
    let weightedProdSum = 0;

    const scaledRoles: PiWorkforceRole[] = roles.map((r) => {
      const count = Math.max(0, Math.round(r.countRequired || 0));
      const days = Math.max(1, Math.round(r.durationDays || 1));
      const rawDailyWage = r.dailyWage > 0 ? r.dailyWage : r.monthlySalary > 0 ? r.monthlySalary / 22 : 0;
      // Preserve statutory licensed roles closer to market floor even in budget mode
      const isLicensed = /engineer|architect|safety|security|lead|manager|counsel|compliance|certified|inspector/i.test(
        `${r.jobTitle} ${r.qualification}`
      );
      const effectiveWageMult = cfg.key === 'budget' && isLicensed ? 0.88 : cfg.wageMult;
      const dailyWage = round2(rawDailyWage * effectiveWageMult);
      const productivity = clampNum((r.expectedProductivityPct || 100) * cfg.prodMult, 25, 160, 100);
      const effectiveDays = Math.max(1, Math.round(days * (100 / productivity)));
      const totalCost = round2(count * dailyWage * effectiveDays);

      headcount += count;
      baseWageCost = decAdd(baseWageCost, totalCost);
      weightedProdSum += count * productivity;

      return {
        ...r,
        dailyWage,
        monthlySalary: round2(dailyWage * 22),
        expectedProductivityPct: round2(productivity),
        durationDays: effectiveDays,
        totalCost,
      };
    });

    const avgProductivityPct = headcount > 0 ? round2(weightedProdSum / headcount) : round2(100 * cfg.prodMult);
    const effectiveDurationDays = Math.max(1, Math.round(safeBaseDuration * (100 / Math.max(30, avgProductivityPct))));
    const supervisionCost = round2(baseWageCost * (cfg.supervisionPct / 100));
    const trainingCost = round2(baseWageCost * (cfg.trainingPct / 100));
    const reworkAllowance = round2(baseWageCost * (cfg.reworkPct / 100));
    const safetyAllowance = round2(baseWageCost * (cfg.safetyPct / 100));
    const totalWorkforceCost = round2(
      decAdd(
        decAdd(baseWageCost, supervisionCost),
        decAdd(decAdd(trainingCost, reworkAllowance), safetyAllowance)
      )
    );
    const projectedNetProfit = round2(baseRevenue - (nonWorkforceCosts + totalWorkforceCost));

    return {
      key: cfg.key,
      label: cfg.label,
      description: cfg.description,
      roles: scaledRoles,
      headcount,
      baseWageCost: round2(baseWageCost),
      supervisionCost,
      trainingCost,
      reworkAllowance,
      safetyAllowance,
      totalWorkforceCost,
      effectiveDurationDays,
      avgProductivityPct,
      qualityScore: cfg.qualityScore,
      safetyScore: cfg.safetyScore,
      reworkRiskPct: cfg.reworkPct,
      projectedNetProfit,
      deltaProfitVsMixed: 0,
      ...(cfg.legalNote ? { legalNote: cfg.legalNote } : {}),
    };
  };

  const results = configs.map(computeOne);
  const mixedProfit = results.find((r) => r.key === 'mixed')?.projectedNetProfit ?? 0;
  for (const r of results) {
    r.deltaProfitVsMixed = round2(r.projectedNetProfit - mixedProfit);
  }
  return results;
}

/**
 * Deterministic Net Present Value (NPV) given cash flows starting at t=0.
 */
export function calculateNpv(discountRatePct: number, cashFlows: number[]): number {
  const r = discountRatePct / 100;
  if (r <= -0.9999) return 0;
  let npv = 0;
  for (let t = 0; t < cashFlows.length; t++) {
    const denom = Math.pow(1 + r, t);
    if (!Number.isFinite(denom) || denom === 0) continue;
    npv += cashFlows[t] / denom;
  }
  return round2(npv);
}

/**
 * Deterministic Internal Rate of Return (IRR) using safeguarded bisection.
 * Returns null if no sign change exists in cash flows (IRR undefined).
 */
export function calculateIrrPct(cashFlows: number[]): number | null {
  if (cashFlows.length < 2) return null;
  const hasNeg = cashFlows.some((c) => c < 0);
  const hasPos = cashFlows.some((c) => c > 0);
  if (!hasNeg || !hasPos) return null;

  const npvAt = (rate: number): number => {
    let sum = 0;
    for (let t = 0; t < cashFlows.length; t++) {
      sum += cashFlows[t] / Math.pow(1 + rate, t);
    }
    return sum;
  };

  let low = -0.95;
  let high = 5.0;
  let fLow = npvAt(low);
  let fHigh = npvAt(high);

  if (!Number.isFinite(fLow) || !Number.isFinite(fHigh)) return null;
  // Expand upper bound if still positive
  let expand = 0;
  while (fLow * fHigh > 0 && expand < 8) {
    high *= 2;
    fHigh = npvAt(high);
    expand++;
  }
  if (fLow * fHigh > 0) return null;

  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const fMid = npvAt(mid);
    if (!Number.isFinite(fMid)) return null;
    if (Math.abs(fMid) < 0.01 || Math.abs(high - low) < 1e-7) {
      return round2(mid * 100);
    }
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return round2(((low + high) / 2) * 100);
}

export function sumRequirementsByGroup(
  requirements: PiRequirementItem[]
): {
  directMaterials: number;
  equipment: number;
  machinery: number;
  technologyAndSoftware: number;
  professionalServicesAndContractors: number;
  reqLabor: number;
  transportation: number;
  utilitiesAndOperational: number;
  licensesAndPermissions: number;
  insurance: number;
  maintenance: number;
  contingencyItems: number;
  marketTaxesAndDuties: number;
} {
  let directMaterials = 0;
  let equipment = 0;
  let machinery = 0;
  let technologyAndSoftware = 0;
  let professionalServicesAndContractors = 0;
  let reqLabor = 0;
  let transportation = 0;
  let utilitiesAndOperational = 0;
  let licensesAndPermissions = 0;
  let insurance = 0;
  let maintenance = 0;
  let contingencyItems = 0;
  let marketTaxesAndDuties = 0;

  for (const item of requirements) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unit = Math.max(0, Number(item.estimatedUnitPrice) || 0);
    const baseTotal = round2(decMul(qty, unit));

    const marketExtra = item.market
      ? round2(
          (item.market.transportationCost || 0) +
            (item.market.importCharges || 0) +
            baseTotal * ((item.market.dutiesPercent || 0) / 100)
        )
      : 0;
    const marketTax = item.market ? round2(baseTotal * ((item.market.taxesPercent || 0) / 100)) : 0;

    if (item.market) {
      transportation = decAdd(transportation, item.market.transportationCost || 0);
      marketTaxesAndDuties = decAdd(
        marketTaxesAndDuties,
        round2((item.market.importCharges || 0) + baseTotal * ((item.market.dutiesPercent || 0) / 100) + marketTax)
      );
    }

    switch (item.group) {
      case 'materials':
        directMaterials = decAdd(directMaterials, baseTotal);
        break;
      case 'equipment':
        equipment = decAdd(equipment, baseTotal);
        break;
      case 'machinery':
        machinery = decAdd(machinery, baseTotal);
        break;
      case 'technology':
      case 'software':
      case 'hardware':
        technologyAndSoftware = decAdd(technologyAndSoftware, baseTotal);
        break;
      case 'professional_services':
      case 'contractors':
        professionalServicesAndContractors = decAdd(professionalServicesAndContractors, baseTotal);
        break;
      case 'employees':
      case 'labor':
        reqLabor = decAdd(reqLabor, baseTotal);
        break;
      case 'transportation':
        transportation = decAdd(transportation, baseTotal);
        break;
      case 'utilities':
      case 'operational':
        utilitiesAndOperational = decAdd(utilitiesAndOperational, baseTotal);
        break;
      case 'licenses':
      case 'permissions':
        licensesAndPermissions = decAdd(licensesAndPermissions, baseTotal);
        break;
      case 'insurance':
        insurance = decAdd(insurance, baseTotal);
        break;
      case 'maintenance':
        maintenance = decAdd(maintenance, baseTotal);
        break;
      case 'contingency':
        contingencyItems = decAdd(contingencyItems, baseTotal);
        break;
      default:
        directMaterials = decAdd(directMaterials, baseTotal + marketExtra - marketExtra);
    }
  }

  return {
    directMaterials: round2(directMaterials),
    equipment: round2(equipment),
    machinery: round2(machinery),
    technologyAndSoftware: round2(technologyAndSoftware),
    professionalServicesAndContractors: round2(professionalServicesAndContractors),
    reqLabor: round2(reqLabor),
    transportation: round2(transportation),
    utilitiesAndOperational: round2(utilitiesAndOperational),
    licensesAndPermissions: round2(licensesAndPermissions),
    insurance: round2(insurance),
    maintenance: round2(maintenance),
    contingencyItems: round2(contingencyItems),
    marketTaxesAndDuties: round2(marketTaxesAndDuties),
  };
}

export function computeFinancialMetrics(params: {
  requirements: PiRequirementItem[];
  workforceRoles: PiWorkforceRole[];
  selectedScenario: PiWorkforceScenarioKey;
  assumptions: PiFinancialAssumptions;
  baseDurationDays: number;
  materialPriceMult?: number;
  laborCostMult?: number;
  revenueMult?: number;
  extraCost?: number;
  inflationDeltaPct?: number;
}): PiFinancialMetrics {
  const {
    requirements,
    workforceRoles,
    selectedScenario,
    assumptions,
    baseDurationDays,
    materialPriceMult = 1,
    laborCostMult = 1,
    revenueMult = 1,
    extraCost = 0,
    inflationDeltaPct = 0,
  } = params;

  const warnings: string[] = [];
  const breakdownNotes: string[] = [];

  const grouped = sumRequirementsByGroup(requirements);
  const directMaterials = round2(grouped.directMaterials * materialPriceMult);
  const equipment = round2(grouped.equipment * materialPriceMult);
  const machinery = round2(grouped.machinery * materialPriceMult);
  const technologyAndSoftware = round2(grouped.technologyAndSoftware * materialPriceMult);
  const professionalServicesAndContractors = round2(grouped.professionalServicesAndContractors * laborCostMult);
  const transportation = round2(grouped.transportation + Math.max(0, assumptions.transportationAllowance || 0));
  const utilitiesAndOperational = grouped.utilitiesAndOperational;
  const licensesAndPermissions = grouped.licensesAndPermissions;
  const maintenance = grouped.maintenance;

  const nonWorkforceBase = round2(
    directMaterials +
      equipment +
      machinery +
      technologyAndSoftware +
      professionalServicesAndContractors +
      transportation +
      utilitiesAndOperational +
      licensesAndPermissions +
      maintenance
  );

  const revenueOrBenefitRaw = assumptions.isCommercial
    ? Math.max(0, assumptions.expectedRevenue || assumptions.expectedUnits * assumptions.unitPrice)
    : Math.max(0, assumptions.annualBenefitOrSavings * Math.max(1, assumptions.projectHorizonYears));
  const expectedRevenueOrBenefit = round2(revenueOrBenefitRaw * revenueMult);

  let laborAndWorkforce = round2(grouped.reqLabor * laborCostMult);
  if (workforceRoles.length > 0) {
    const wfResults = computeWorkforceScenarios({
      roles: workforceRoles,
      baseDurationDays,
      baseRevenue: expectedRevenueOrBenefit,
      nonWorkforceCosts: nonWorkforceBase,
    });
    const activeWf = wfResults.find((w) => w.key === selectedScenario) || wfResults[1] || wfResults[0];
    if (activeWf) {
      laborAndWorkforce = round2(activeWf.totalWorkforceCost * laborCostMult);
      breakdownNotes.push(
        `Workforce cost uses the ${activeWf.label} scenario (base wages + supervision + training + rework + safety buffer).`
      );
    }
  }

  const subtotalDirect = round2(nonWorkforceBase + laborAndWorkforce + Math.max(0, extraCost));

  const effectiveInflationPct = clampNum(
    (assumptions.inflationRatePercent || 0) + inflationDeltaPct,
    -5,
    40,
    0
  );
  const horizonYears = clampNum(Math.round(assumptions.projectHorizonYears || 3), 1, 20, 3);
  const adminPercent = clampNum(assumptions.adminPercent || 0, 0, 60, 0);
  const taxPercent = clampNum(assumptions.taxPercent || 0, 0, 60, 0);
  const insurancePercent = clampNum(assumptions.insurancePercent || 0, 0, 30, 0);
  const financingPercent = clampNum(assumptions.financingPercent || 0, 0, 40, 0);
  const contingencyPercent = clampNum(assumptions.contingencyPercent || 0, 0, 50, 0);
  const unexpectedExpensePercent = clampNum(assumptions.unexpectedExpensePercent || 0, 0, 35, 0);
  const discountRatePct = clampNum(assumptions.discountRatePercent || 0, 0, 60, 8);

  const administrative = round2(subtotalDirect * (adminPercent / 100));
  const preOverheadBase = round2(subtotalDirect + administrative);
  const taxesAndDuties = round2(grouped.marketTaxesAndDuties + preOverheadBase * (taxPercent / 100));
  const insurance = round2(grouped.insurance + subtotalDirect * (insurancePercent / 100));
  const financing = round2(preOverheadBase * (financingPercent / 100));
  const contingency = round2(grouped.contingencyItems + preOverheadBase * (contingencyPercent / 100));
  const unexpectedExpenses = round2(preOverheadBase * (unexpectedExpensePercent / 100));

  const totalProjectCost = round2(
    preOverheadBase + taxesAndDuties + insurance + financing + contingency + unexpectedExpenses
  );

  const costs: PiCostBreakdown = {
    directMaterials,
    laborAndWorkforce,
    equipment,
    machinery,
    technologyAndSoftware,
    professionalServicesAndContractors,
    transportation,
    utilitiesAndOperational,
    licensesAndPermissions,
    maintenance,
    administrative,
    taxesAndDuties,
    insurance,
    financing,
    contingency,
    unexpectedExpenses,
    subtotalDirect,
    totalProjectCost,
  };

  const initialInvestment =
    assumptions.initialInvestmentOverride !== null &&
    assumptions.initialInvestmentOverride !== undefined &&
    assumptions.initialInvestmentOverride > 0
      ? round2(assumptions.initialInvestmentOverride)
      : totalProjectCost;

  const grossProfit = round2(expectedRevenueOrBenefit - subtotalDirect);
  const netProfit = round2(expectedRevenueOrBenefit - totalProjectCost);

  const grossProfitMarginPct =
    expectedRevenueOrBenefit > 0
      ? round2((safeDiv(grossProfit, expectedRevenueOrBenefit) ?? 0) * 100)
      : null;
  const netProfitMarginPct =
    expectedRevenueOrBenefit > 0
      ? round2((safeDiv(netProfit, expectedRevenueOrBenefit) ?? 0) * 100)
      : null;

  const roiPct =
    totalProjectCost > 0
      ? round2((safeDiv(netProfit, totalProjectCost) ?? 0) * 100)
      : null;

  // Break-even calculations (prevent division by zero)
  let breakEvenUnits: number | null = null;
  let breakEvenRevenue: number | null = null;
  if (assumptions.isCommercial && assumptions.unitPrice > 0) {
    const contributionPerUnit = decSub(assumptions.unitPrice, assumptions.variableCostPerUnit || 0);
    if (contributionPerUnit > 0) {
      breakEvenUnits = round2(safeDiv(totalProjectCost, contributionPerUnit) ?? 0);
      breakEvenRevenue = round2(breakEvenUnits * assumptions.unitPrice);
    } else {
      warnings.push('Unit contribution margin is zero or negative; break-even units cannot be reached at current pricing.');
    }
  } else if (expectedRevenueOrBenefit > 0) {
    const varRatio = totalProjectCost > 0 ? clampNum(subtotalDirect / Math.max(expectedRevenueOrBenefit, totalProjectCost), 0, 0.95, 0.55) : 0.55;
    const cmRatio = 1 - varRatio;
    breakEvenRevenue = cmRatio > 0 ? round2(totalProjectCost / Math.max(0.15, cmRatio)) : null;
  }

  // Cash flow schedule over horizonYears
  const rawWeights =
    Array.isArray(assumptions.cashFlowSpreadWeights) &&
    assumptions.cashFlowSpreadWeights.length === horizonYears &&
    assumptions.cashFlowSpreadWeights.every((w) => Number.isFinite(w) && w >= 0)
      ? assumptions.cashFlowSpreadWeights
      : Array.from({ length: horizonYears }, (_, i) => (i === 0 ? 0.8 : 1.0 + i * 0.1));
  const weightSum = rawWeights.reduce((acc, v) => acc + v, 0) || 1;

  const annualOpCostInflationBase = round2(
    Math.max(0, totalProjectCost - initialInvestment)
  );
  const cashFlows: PiCashFlowPeriod[] = [];
  const rawSeries: number[] = [-initialInvestment];
  let cumulative = -initialInvestment;

  cashFlows.push({
    period: 0,
    label: 'Year 0 (Investment)',
    inflow: 0,
    outflow: initialInvestment,
    netCashFlow: round2(-initialInvestment),
    discountedCashFlow: round2(-initialInvestment),
    cumulativeCashFlow: round2(cumulative),
  });

  let paybackPeriodYears: number | null = null;
  for (let y = 1; y <= horizonYears; y++) {
    const weight = rawWeights[y - 1] / weightSum;
    const inflationFactor = Math.pow(1 + effectiveInflationPct / 100, y - 1);
    const inflow = round2(expectedRevenueOrBenefit * weight * inflationFactor);
    const outflow = round2((annualOpCostInflationBase / horizonYears) * inflationFactor);
    const netCf = round2(inflow - outflow);
    const discountFactor = Math.pow(1 + discountRatePct / 100, y);
    const discountedCf = round2(netCf / (discountFactor || 1));
    const prevCumulative = cumulative;
    cumulative = round2(cumulative + netCf);

    if (paybackPeriodYears === null && prevCumulative < 0 && cumulative >= 0 && netCf > 0) {
      paybackPeriodYears = round2(y - 1 + Math.abs(prevCumulative) / netCf);
    }

    rawSeries.push(netCf);
    cashFlows.push({
      period: y,
      label: `Year ${y}`,
      inflow,
      outflow,
      netCashFlow: netCf,
      discountedCashFlow: discountedCf,
      cumulativeCashFlow: cumulative,
    });
  }

  const npv = calculateNpv(discountRatePct, rawSeries);
  const irrPct = calculateIrrPct(rawSeries);
  const pvOfInflows = cashFlows
    .slice(1)
    .reduce((acc, cf) => acc + cf.discountedCashFlow, 0);
  const profitabilityIndex =
    initialInvestment > 0 ? round2(pvOfInflows / initialInvestment) : null;

  if (totalProjectCost === 0) {
    warnings.push('No cost items or workforce wages entered yet. Totals reflect zero cost.');
  }
  if (expectedRevenueOrBenefit === 0) {
    warnings.push(
      assumptions.isCommercial
        ? 'Expected revenue is zero. Profit margin and break-even metrics remain incomplete.'
        : 'Estimated annual cost savings or benefit is zero. Non-commercial ROI cannot be evaluated.'
    );
  }
  if (paybackPeriodYears === null && expectedRevenueOrBenefit > 0) {
    warnings.push(`Cumulative cash flow does not recover initial investment within the ${horizonYears}-year horizon.`);
  }
  if (!assumptions.isCommercial) {
    breakdownNotes.push('Non-commercial mode: Financial inflows reflect quantified cost savings/public or operational benefits.');
  }
  breakdownNotes.push(
    `Discount rate: ${discountRatePct}% | Inflation: ${effectiveInflationPct}% | Horizon: ${horizonYears} yrs | FX rate to USD: ${assumptions.exchangeRateToUsd}.`
  );

  return {
    currency: assumptions.currency || 'USD',
    isCommercial: assumptions.isCommercial,
    workforceScenarioUsed: selectedScenario,
    costs,
    initialInvestment,
    totalProjectCost,
    expectedRevenueOrBenefit,
    grossProfit,
    netProfit,
    grossProfitMarginPct,
    netProfitMarginPct,
    roiPct,
    breakEvenUnits,
    breakEvenRevenue,
    paybackPeriodYears,
    npv,
    irrPct,
    profitabilityIndex,
    cashFlows,
    warnings,
    breakdownNotes,
  };
}

export function buildDefaultScenarios(custom: PiScenarioParameters): Array<{
  key: 'best' | 'expected' | 'worst' | 'custom';
  params: PiScenarioParameters;
}> {
  return [
    {
      key: 'best',
      params: {
        name: 'Best-Case',
        materialPriceDeltaPct: -8,
        laborCostDeltaPct: -5,
        delayDays: -10,
        revenueDeltaPct: 14,
        weatherDisruptionDays: 0,
        equipmentFailureCost: 0,
        workforceProductivityDeltaPct: 12,
        currencyFluctuationPct: -2,
        inflationDeltaPct: -1,
      },
    },
    {
      key: 'expected',
      params: {
        name: 'Expected Baseline',
        materialPriceDeltaPct: 0,
        laborCostDeltaPct: 0,
        delayDays: 0,
        revenueDeltaPct: 0,
        weatherDisruptionDays: 0,
        equipmentFailureCost: 0,
        workforceProductivityDeltaPct: 0,
        currencyFluctuationPct: 0,
        inflationDeltaPct: 0,
      },
    },
    {
      key: 'worst',
      params: {
        name: 'Worst-Case',
        materialPriceDeltaPct: 18,
        laborCostDeltaPct: 14,
        delayDays: 35,
        revenueDeltaPct: -18,
        weatherDisruptionDays: 12,
        equipmentFailureCost: 15000,
        workforceProductivityDeltaPct: -15,
        currencyFluctuationPct: 8,
        inflationDeltaPct: 4,
      },
    },
    {
      key: 'custom',
      params: custom,
    },
  ];
}

export function computeScenarioComparisons(params: {
  requirements: PiRequirementItem[];
  workforceRoles: PiWorkforceRole[];
  selectedScenario: PiWorkforceScenarioKey;
  assumptions: PiFinancialAssumptions;
  baseDurationDays: number;
  customScenario: PiScenarioParameters;
}): PiScenarioResult[] {
  const {
    requirements,
    workforceRoles,
    selectedScenario,
    assumptions,
    baseDurationDays,
    customScenario,
  } = params;

  const baseFin = computeFinancialMetrics({
    requirements,
    workforceRoles,
    selectedScenario,
    assumptions,
    baseDurationDays,
  });

  const defs = buildDefaultScenarios(customScenario);
  return defs.map(({ key, params: p }) => {
    const fxFactor = 1 + (p.currencyFluctuationPct || 0) / 100;
    const matMult = Math.max(0.4, (1 + p.materialPriceDeltaPct / 100) * fxFactor);
    const prodAdjust = 1 / Math.max(0.5, 1 + p.workforceProductivityDeltaPct / 100);
    const labMult = Math.max(0.4, (1 + p.laborCostDeltaPct / 100) * prodAdjust);
    const revMult = Math.max(0.2, 1 + p.revenueDeltaPct / 100);
    const weatherOverhead = Math.max(0, p.weatherDisruptionDays) * Math.max(150, baseFin.costs.laborAndWorkforce / Math.max(1, baseDurationDays) * 0.35);
    const extraCost = round2(Math.max(0, p.equipmentFailureCost) + weatherOverhead);

    const fin = computeFinancialMetrics({
      requirements,
      workforceRoles,
      selectedScenario,
      assumptions,
      baseDurationDays,
      materialPriceMult: matMult,
      laborCostMult: labMult,
      revenueMult: revMult,
      extraCost,
      inflationDeltaPct: p.inflationDeltaPct,
    });

    const durationDays = Math.max(
      1,
      Math.round(baseDurationDays * prodAdjust + p.delayDays + p.weatherDisruptionDays)
    );
    const deltaBudgetPct =
      baseFin.totalProjectCost > 0
        ? round2(((fin.totalProjectCost - baseFin.totalProjectCost) / baseFin.totalProjectCost) * 100)
        : 0;

    return {
      key,
      params: p,
      totalBudget: fin.totalProjectCost,
      expectedRevenue: fin.expectedRevenueOrBenefit,
      netProfit: fin.netProfit,
      roiPct: fin.roiPct,
      breakEvenRevenue: fin.breakEvenRevenue,
      npv: fin.npv,
      irrPct: fin.irrPct,
      projectDurationDays: durationDays,
      deltaBudgetPct,
      deltaProfit: round2(fin.netProfit - baseFin.netProfit),
    };
  });
}

export function computeSensitivityAnalysis(params: {
  requirements: PiRequirementItem[];
  workforceRoles: PiWorkforceRole[];
  selectedScenario: PiWorkforceScenarioKey;
  assumptions: PiFinancialAssumptions;
  baseDurationDays: number;
}): PiSensitivityDriver[] {
  const { requirements, workforceRoles, selectedScenario, assumptions, baseDurationDays } = params;
  const baseFin = computeFinancialMetrics({
    requirements,
    workforceRoles,
    selectedScenario,
    assumptions,
    baseDurationDays,
  });

  const test = (overrides: { mat?: number; lab?: number; rev?: number; inf?: number }) =>
    computeFinancialMetrics({
      requirements,
      workforceRoles,
      selectedScenario,
      assumptions,
      baseDurationDays,
      materialPriceMult: overrides.mat ?? 1,
      laborCostMult: overrides.lab ?? 1,
      revenueMult: overrides.rev ?? 1,
      inflationDeltaPct: overrides.inf ?? 0,
    }).netProfit;

  const drivers: PiSensitivityDriver[] = [
    {
      driver: 'Revenue / Benefit (±20%)',
      lowLabel: '-20%',
      highLabel: '+20%',
      lowProfit: test({ rev: 0.8 }),
      baseProfit: baseFin.netProfit,
      highProfit: test({ rev: 1.2 }),
      swing: 0,
    },
    {
      driver: 'Material & Equipment Prices (±15%)',
      lowLabel: '+15% cost',
      highLabel: '-15% cost',
      lowProfit: test({ mat: 1.15 }),
      baseProfit: baseFin.netProfit,
      highProfit: test({ mat: 0.85 }),
      swing: 0,
    },
    {
      driver: 'Labor & Workforce Cost (±15%)',
      lowLabel: '+15% cost',
      highLabel: '-15% cost',
      lowProfit: test({ lab: 1.15 }),
      baseProfit: baseFin.netProfit,
      highProfit: test({ lab: 0.85 }),
      swing: 0,
    },
    {
      driver: 'FX / Currency Exposure (±10%)',
      lowLabel: '+10% FX cost',
      highLabel: '-10% FX cost',
      lowProfit: test({ mat: 1.1 }),
      baseProfit: baseFin.netProfit,
      highProfit: test({ mat: 0.9 }),
      swing: 0,
    },
  ];

  for (const d of drivers) {
    d.swing = round2(Math.abs(d.highProfit - d.lowProfit));
  }
  return drivers.sort((a, b) => b.swing - a.swing);
}

/**
 * Deterministic seeded PRNG (Mulberry32) so Monte Carlo runs are reproducible & testable.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleTriangular(u: number, min: number, mode: number, max: number): number {
  const range = max - min;
  if (range <= 0) return mode;
  const c = clampNum((mode - min) / range, 0, 1, 0.5);
  if (u < c) {
    return min + Math.sqrt(u * range * (mode - min));
  }
  return max - Math.sqrt((1 - u) * range * (max - mode));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clampNum((p / 100) * (sorted.length - 1), 0, sorted.length - 1, 0);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const weight = idx - lo;
  return round2(sorted[lo] * (1 - weight) + sorted[hi] * weight);
}

export function runMonteCarloSimulation(params: {
  requirements: PiRequirementItem[];
  workforceRoles: PiWorkforceRole[];
  selectedScenario: PiWorkforceScenarioKey;
  assumptions: PiFinancialAssumptions;
  baseDurationDays: number;
  iterations?: number;
  seed?: number;
  scheduleTasks?: PiScheduleTask[];
}): PiMonteCarloSummary {
  const iterations = clampNum(Math.round(params.iterations ?? 600), 100, 2000, 600);
  const seed = params.seed ?? 20261223;
  const rand = mulberry32(seed);

  const baseFin = computeFinancialMetrics({
    requirements: params.requirements,
    workforceRoles: params.workforceRoles,
    selectedScenario: params.selectedScenario,
    assumptions: params.assumptions,
    baseDurationDays: params.baseDurationDays,
  });

  const profits: number[] = [];
  const npvs: number[] = [];
  let positiveNpvCount = 0;
  let withinBudgetCount = 0;

  // Approximate linear scaling of base components inside the fast Monte Carlo loop
  const baseMat =
    baseFin.costs.directMaterials +
    baseFin.costs.equipment +
    baseFin.costs.machinery +
    baseFin.costs.technologyAndSoftware;
  const baseLab = baseFin.costs.laborAndWorkforce + baseFin.costs.professionalServicesAndContractors;
  const baseOther = Math.max(0, baseFin.totalProjectCost - baseMat - baseLab);
  const baseRev = baseFin.expectedRevenueOrBenefit;
  const budgetCap = baseFin.totalProjectCost * 1.1; // within +10% approved reserve
  const discountRate = (params.assumptions.discountRatePercent || 8) / 100;
  const horizonYears = clampNum(Math.round(params.assumptions.projectHorizonYears || 3), 1, 20, 3);
  const annuityPvFactor =
    discountRate > 0 ? (1 - Math.pow(1 + discountRate, -horizonYears)) / discountRate / horizonYears : 1;

  for (let i = 0; i < iterations; i++) {
    const matMult = sampleTriangular(rand(), 0.9, 1.0, 1.22);
    const labMult = sampleTriangular(rand(), 0.92, 1.0, 1.18);
    const revMult = sampleTriangular(rand(), 0.78, 1.0, 1.16);
    const cost = baseMat * matMult + baseLab * labMult + baseOther;
    const rev = baseRev * revMult;
    const profit = rev - cost;
    const approxNpv = rev * annuityPvFactor - cost;

    profits.push(profit);
    npvs.push(approxNpv);
    if (approxNpv > 0) positiveNpvCount++;
    if (cost <= budgetCap) withinBudgetCount++;
  }

  profits.sort((a, b) => a - b);
  npvs.sort((a, b) => a - b);

  // Build 10-bucket histogram
  const minP = profits[0] ?? 0;
  const maxP = profits[profits.length - 1] ?? 0;
  const bins = 10;
  const width = maxP > minP ? (maxP - minP) / bins : 1;
  const histogram = Array.from({ length: bins }, (_, idx) => {
    const bMin = round2(minP + idx * width);
    const bMax = round2(minP + (idx + 1) * width);
    return {
      label: `${Math.round(bMin / 1000)}k`,
      min: bMin,
      max: bMax,
      count: 0,
    };
  });
  for (const val of profits) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((val - minP) / width)));
    histogram[idx].count++;
  }

  return {
    iterations,
    seed,
    distributionNote:
      'Triangular probability distributions (seeded Mulberry32 PRNG) across material/equipment costs, workforce costs, and revenue/benefit realizations.',
    assumptions: [
      { parameter: 'Material & Equipment Multiplier', min: '0.90x', mode: '1.00x', max: '1.22x' },
      { parameter: 'Workforce Cost Multiplier', min: '0.92x', mode: '1.00x', max: '1.18x' },
      { parameter: 'Revenue / Benefit Multiplier', min: '0.78x', mode: '1.00x', max: '1.16x' },
      { parameter: 'Budget Tolerance Threshold', min: '—', mode: '+10% reserve', max: '—' },
    ],
    profitP10: percentile(profits, 10),
    profitP50: percentile(profits, 50),
    profitP90: percentile(profits, 90),
    npvP10: percentile(npvs, 10),
    npvP50: percentile(npvs, 50),
    npvP90: percentile(npvs, 90),
    probabilityPositiveNpvPct: round2((positiveNpvCount / iterations) * 100),
    probabilityWithinBudgetPct: round2((withinBudgetCount / iterations) * 100),
    histogram,
  };
}
