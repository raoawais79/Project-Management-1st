import type { PiRiskItem } from '../types/projectIntelligence.ts';
import { clampNum, round2 } from './piFinance.ts';

export function scoreToPriority(score: number): PiRiskItem['priority'] {
  if (score >= 16) return 'Critical';
  if (score >= 10) return 'High';
  if (score >= 5) return 'Medium';
  return 'Low';
}

export function normalizePiRisk(item: PiRiskItem): PiRiskItem {
  const probability = clampNum(Math.round(Number(item.probability) || 1), 1, 5, 1);
  const impact = clampNum(Math.round(Number(item.impact) || 1), 1, 5, 1);
  const riskScore = probability * impact;
  return {
    ...item,
    probability,
    impact,
    riskScore,
    priority: scoreToPriority(riskScore),
    financialExposure: round2(Math.max(0, Number(item.financialExposure) || 0)),
    scheduleImpactDays: Math.max(0, Math.round(Number(item.scheduleImpactDays) || 0)),
  };
}

/**
 * Generates a 5x5 matrix indexed [probability - 1][impact - 1]
 */
export function buildRiskHeatmap(risks: PiRiskItem[]): number[][] {
  const matrix = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 0));
  for (const r of risks) {
    const p = clampNum(Math.round(r.probability), 1, 5, 1) - 1;
    const im = clampNum(Math.round(r.impact), 1, 5, 1) - 1;
    matrix[p][im] += 1;
  }
  return matrix;
}

export function summarizeRisks(risks: PiRiskItem[]): {
  critical: number;
  high: number;
  medium: number;
  low: number;
  totalExposure: number;
} {
  let critical = 0;
  let high = 0;
  let medium = 0;
  let low = 0;
  let totalExposure = 0;

  for (const raw of risks) {
    const r = normalizePiRisk(raw);
    if (r.priority === 'Critical') critical++;
    else if (r.priority === 'High') high++;
    else if (r.priority === 'Medium') medium++;
    else low++;
    totalExposure += r.financialExposure * (r.probability / 5);
  }

  return {
    critical,
    high,
    medium,
    low,
    totalExposure: round2(totalExposure),
  };
}
