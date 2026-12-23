import type {
  RiskAlertSeverity,
  RiskScanHistoryEntry,
  WorkspaceRiskAssessmentResponse,
} from '../src/types/workspace.ts';
import {
  evaluateWorkspaceRisks,
  severityRank,
} from '../src/utils/riskEngine.ts';
import {
  appendAutomationLog,
  appendRiskScanHistory,
  getDb,
} from './store.ts';

// Deduplication state: tracks last notified severity per alert ID to avoid duplicate spam
const lastNotifiedSeverity = new Map<string, RiskAlertSeverity>();
let riskScanTimer: NodeJS.Timeout | null = null;
let scanInFlight = false;

export async function runRiskScan(
  triggerSource: RiskScanHistoryEntry['triggerSource'],
  ownerId = 'local-workspace'
): Promise<{
  assessment: WorkspaceRiskAssessmentResponse;
  scanEntry: RiskScanHistoryEntry | null;
}> {
  const db = await getDb();
  const assessment = evaluateWorkspaceRisks(db, ownerId, Date.now());

  if (scanInFlight && triggerSource === 'scheduled') {
    return { assessment, scanEntry: null };
  }

  scanInFlight = true;
  try {
    const activeIds = new Set<string>();
    const newlyEscalated: Array<{ title: string; projectName: string; severity: RiskAlertSeverity }> = [];

    for (const alert of assessment.alerts) {
      activeIds.add(alert.id);
      const prev = lastNotifiedSeverity.get(alert.id);
      const isActionableHigh = alert.severity === 'red' || alert.severity === 'orange';

      if (isActionableHigh && (!prev || severityRank(alert.severity) > severityRank(prev))) {
        newlyEscalated.push({
          title: alert.title,
          projectName: alert.projectName,
          severity: alert.severity,
        });
      }
      lastNotifiedSeverity.set(alert.id, alert.severity);
    }

    // Clear resolved alerts from dedup cache so future recurrences notify cleanly
    for (const existingId of Array.from(lastNotifiedSeverity.keys())) {
      if (!activeIds.has(existingId)) {
        lastNotifiedSeverity.delete(existingId);
      }
    }

    // Only emit an existing automation monitoring log when a new/escalated Orange or Red risk appears
    if (newlyEscalated.length > 0 && triggerSource !== 'startup') {
      const top = newlyEscalated[0];
      await appendAutomationLog({
        automationId: 'system_predictive_risk_monitor',
        automationName: 'Predictive Risk Monitor',
        status: 'success',
        triggerSource: triggerSource === 'scheduled' ? 'schedule' : triggerSource === 'manual' ? 'manual' : 'event',
        matchedCount: newlyEscalated.length,
        summary:
          newlyEscalated.length === 1
            ? `[${top.severity.toUpperCase()}] ${top.projectName}: ${top.title}`
            : `${newlyEscalated.length} new/escalated risk alert(s) detected (top: [${top.severity.toUpperCase()}] ${top.projectName})`,
        durationMs: 0,
      });
    }

    const summary =
      assessment.totalActionableAlerts === 0
        ? `Scanned ${assessment.totalProjects} project(s): overall ${assessment.overallSeverity.toUpperCase()}.`
        : `Scanned ${assessment.totalProjects} project(s): ${assessment.countsBySeverity.red} red, ${assessment.countsBySeverity.orange} orange, ${assessment.countsBySeverity.yellow} yellow (${newlyEscalated.length} new/escalated).`;

    const scanEntry = await appendRiskScanHistory({
      triggerSource,
      overallSeverity: assessment.overallSeverity,
      totalActionableAlerts: assessment.totalActionableAlerts,
      redCount: assessment.countsBySeverity.red,
      orangeCount: assessment.countsBySeverity.orange,
      yellowCount: assessment.countsBySeverity.yellow,
      grayCount: assessment.countsBySeverity.gray,
      newOrEscalatedCount: newlyEscalated.length,
      summary,
    });

    // Return refreshed scanHistory inside assessment
    const updatedDb = await getDb();
    return {
      assessment: {
        ...assessment,
        scanHistory: (updatedDb.riskScanHistory || []).slice(0, 30),
        lastScanAt: scanEntry.timestamp,
      },
      scanEntry,
    };
  } finally {
    scanInFlight = false;
  }
}

export function startRiskScanScheduler(intervalMs = 5 * 60_000): void {
  if (riskScanTimer) return;
  // Seed deduplication map + record initial baseline scan quietly
  void runRiskScan('startup').catch((err) => {
    console.error('[RiskMonitor] Initial scan failed:', err);
  });
  riskScanTimer = setInterval(() => {
    void runRiskScan('scheduled').catch((err) => {
      console.error('[RiskMonitor] Scheduled scan failed:', err);
    });
  }, intervalMs);
  if (typeof riskScanTimer.unref === 'function') {
    riskScanTimer.unref();
  }
}

export function stopRiskScanScheduler(): void {
  if (riskScanTimer) {
    clearInterval(riskScanTimer);
    riskScanTimer = null;
  }
}
