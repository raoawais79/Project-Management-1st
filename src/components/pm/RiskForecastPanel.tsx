import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Save,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ExportDataset } from '../../types/export';
import type {
  ProjectRiskAssessment,
  RiskAlertThresholds,
  RiskScanHistoryEntry,
} from '../../types/workspace';
import {
  RISK_SEVERITY_LABELS,
  RISK_STATE_LABELS,
} from '../../utils/riskEngine';
import { useRegisterExportDatasets } from '../ExportProvider';
import { RISK_BADGE_CLASS, RISK_DOT_CLASS } from '../RiskAlertIndicator';

interface RiskForecastPanelProps {
  projectAssessment: ProjectRiskAssessment | null;
  thresholds: RiskAlertThresholds;
  scanHistory: RiskScanHistoryEntry[];
  scanning: boolean;
  onRunScan: () => Promise<void>;
  onAcknowledge: (alertId: string, acknowledge: boolean) => Promise<void>;
  onSaveThresholds: (patch: Partial<RiskAlertThresholds>) => Promise<void>;
}

export function RiskForecastPanel({
  projectAssessment,
  thresholds,
  scanHistory,
  scanning,
  onRunScan,
  onAcknowledge,
  onSaveThresholds,
}: RiskForecastPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showThresholds, setShowThresholds] = useState(false);
  const [draftThresholds, setDraftThresholds] = useState<RiskAlertThresholds>(thresholds);
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDraftThresholds(thresholds);
  }, [thresholds]);

  // Register deterministic risk alerts with existing Global Export system (zero changes to export engine!)
  const exportDatasets = useMemo<ExportDataset[]>(() => {
    if (!projectAssessment) return [];
    const rows = projectAssessment.alerts.map((a) => ({
      id: a.id,
      values: {
        severity: RISK_SEVERITY_LABELS[a.severity],
        category: a.category,
        state: RISK_STATE_LABELS[a.state],
        title: a.title,
        requirement: a.requirementAtRisk,
        why: a.whyAppeared,
        rule: a.ruleId,
        impact: a.impactPeriod || 'Not estimable',
        finance: a.financialConsequence || 'Insufficient budget data',
        owner: a.responsibleOwner || 'Unassigned',
        ack: a.acknowledged ? 'Yes' : 'No',
      },
    }));
    return [
      {
        id: `risk_forecast_${projectAssessment.baseId}`,
        name: `Risk Forecast — ${projectAssessment.baseName}`,
        description: `Deterministic early-warning alerts for ${projectAssessment.baseName} (${RISK_SEVERITY_LABELS[projectAssessment.overallSeverity]})`,
        sourcePage: 'Project Suite · Risk Forecast',
        columns: [
          { key: 'severity', label: 'Severity', type: 'text' },
          { key: 'category', label: 'Category', type: 'text' },
          { key: 'state', label: 'State', type: 'text' },
          { key: 'title', label: 'Warning', type: 'text' },
          { key: 'requirement', label: 'Requirement at Risk', type: 'text' },
          { key: 'why', label: 'Why Flagged', type: 'text' },
          { key: 'rule', label: 'Rule ID', type: 'text' },
          { key: 'impact', label: 'Impact Period', type: 'text' },
          { key: 'finance', label: 'Financial Consequence', type: 'text' },
          { key: 'owner', label: 'Owner', type: 'text' },
          { key: 'ack', label: 'Acknowledged', type: 'text' },
        ],
        allRows: rows,
        filteredRows: rows,
        currentPageRows: rows,
      },
    ];
  }, [projectAssessment]);
  useRegisterExportDatasets('risk-forecast', exportDatasets);

  if (!projectAssessment) {
    return (
      <div className="rounded-2xl glass-card p-8 text-center text-xs text-slate-600 dark:text-slate-300">
        Risk assessment is loading...
      </div>
    );
  }

  const handleSaveThresholds = async () => {
    setSavingThresholds(true);
    try {
      await onSaveThresholds(draftThresholds);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSavingThresholds(false);
    }
  };

  const overall = projectAssessment.overallSeverity;
  const acknowledgedCount = projectAssessment.alerts.filter((a) => a.acknowledged).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-3 h-3 rounded-full shrink-0 ${RISK_DOT_CLASS[overall]}`}
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
              09. Risk Forecast & Early Warning
            </h2>
            <span
              className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${RISK_BADGE_CLASS[overall]}`}
            >
              {RISK_SEVERITY_LABELS[overall]}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            Deterministic analysis against Charter, Scope, CPM schedule, Budget, Quality, and Risk Register baselines.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowThresholds((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-white/15"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Thresholds</span>
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => void onRunScan()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning...' : 'Run Risk Scan'}</span>
          </button>
        </div>
      </div>

      {/* Configurable Criteria / Thresholds Editor */}
      {showThresholds && (
        <div className="rounded-2xl glass-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-950 dark:text-white">
                Configurable Risk Severity Thresholds
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Saving updates all TopBar indicators and re-runs deterministic scanning immediately.
              </p>
            </div>
            <button
              type="button"
              disabled={savingThresholds}
              onClick={() => void handleSaveThresholds()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {savingThresholds ? 'Saving...' : savedToast ? 'Saved' : 'Apply Thresholds'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            {[
              { key: 'budgetWarningPct', label: 'Budget Warn (%)', min: 50, max: 99 },
              { key: 'budgetCriticalPct', label: 'Budget Red (%)', min: 80, max: 150 },
              { key: 'deadlineBufferDays', label: 'Due Soon (days)', min: 1, max: 60 },
              { key: 'criticalOverdueCount', label: 'Overdue → Red', min: 1, max: 20 },
              { key: 'trendDropPercent', label: 'Trend Drop (%)', min: 0.5, max: 50 },
              { key: 'workloadWarningCount', label: 'Tasks/Owner', min: 2, max: 20 },
              { key: 'riskScoreOrange', label: 'Register Orange', min: 4, max: 24 },
              { key: 'riskScoreRed', label: 'Register Red', min: 6, max: 25 },
              { key: 'criticalDefectRedCount', label: 'Crit Defects → Red', min: 1, max: 20 },
              { key: 'majorDefectOrangeCount', label: 'Major Defects → Org', min: 1, max: 50 },
            ].map((item) => (
              <label key={item.key} className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  {item.label}
                </span>
                <input
                  type="number"
                  min={item.min}
                  max={item.max}
                  step={item.key === 'trendDropPercent' ? '0.5' : '1'}
                  value={draftThresholds[item.key as keyof RiskAlertThresholds]}
                  onChange={(e) =>
                    setDraftThresholds((prev) => ({
                      ...prev,
                      [item.key]: Number(e.target.value),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white font-mono tabular-nums"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl glass-card p-4 space-y-1">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">Critical (Red)</div>
          <div className="text-2xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
            {projectAssessment.countsBySeverity.red}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">Confirmed failure / critical risk</div>
        </div>
        <div className="rounded-2xl glass-card p-4 space-y-1">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">Emerging (Orange)</div>
          <div className="text-2xl font-bold text-orange-700 dark:text-orange-300 tabular-nums">
            {projectAssessment.countsBySeverity.orange}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">Significant emerging risk</div>
        </div>
        <div className="rounded-2xl glass-card p-4 space-y-1">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">Early (Yellow)</div>
          <div className="text-2xl font-bold text-yellow-700 dark:text-yellow-300 tabular-nums">
            {projectAssessment.countsBySeverity.yellow}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">Possible future risk</div>
        </div>
        <div className="rounded-2xl glass-card p-4 space-y-1">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">Acknowledged</div>
          <div className="text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {acknowledgedCount}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">Reviewed (not auto-resolved)</div>
        </div>
      </div>

      {/* Category Status Grid */}
      <div className="rounded-2xl glass-card p-5 space-y-3">
        <h3 className="text-xs font-semibold text-slate-950 dark:text-white">
          Coverage Across All Risk Dimensions
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {projectAssessment.categoryStatuses.map((cat) => (
            <div
              key={cat.category}
              className="rounded-xl p-3 bg-white/35 dark:bg-white/5 border border-white/45 dark:border-white/12 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${RISK_DOT_CLASS[cat.severity]}`}
                  aria-hidden="true"
                />
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  {RISK_SEVERITY_LABELS[cat.severity]}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-950 dark:text-white leading-tight">
                {cat.label}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                {cat.summary}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Active Warnings with Full Evidence & "Why was this flagged?" */}
      <div className="rounded-2xl glass-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-950 dark:text-white">
            Active Early Warnings ({projectAssessment.alerts.length})
          </h3>
          <span className="text-[11px] text-slate-600 dark:text-slate-300">
            Click any warning for root evidence, impact, and actions
          </span>
        </div>

        {projectAssessment.alerts.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-600 dark:text-slate-300 flex flex-col items-center gap-2">
            {overall === 'gray' ? (
              <>
                <AlertTriangle className="w-5 h-5 text-slate-500" />
                <span>Insufficient data to verify project health. Review Data Coverage below.</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>All monitored baselines appear within configured risk thresholds.</span>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {projectAssessment.alerts.map((alert) => {
              const isOpen = expandedId === alert.id;
              return (
                <div
                  key={alert.id}
                  className="rounded-xl bg-white/35 dark:bg-white/5 border border-white/45 dark:border-white/12 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId((cur) => (cur === alert.id ? null : alert.id))}
                    className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-white/8"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-semibold ${RISK_BADGE_CLASS[alert.severity]}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${RISK_DOT_CLASS[alert.severity]}`} />
                          {RISK_SEVERITY_LABELS[alert.severity]}
                        </span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">
                          {alert.sourceModule}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          · {RISK_STATE_LABELS[alert.state]}
                        </span>
                        {alert.acknowledged && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/10 dark:bg-white/15 font-medium">
                            <Check className="w-3 h-3" /> Acknowledged
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-950 dark:text-white">
                        {alert.title}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-2 border-t border-white/35 dark:border-white/10 space-y-3 text-xs">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">Requirement at risk</div>
                          <div className="text-slate-700 dark:text-slate-200">{alert.requirementAtRisk}</div>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">Responsible owner</div>
                          <div className="text-slate-700 dark:text-slate-200">{alert.responsibleOwner || 'Unassigned'}</div>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">Expected impact period</div>
                          <div className="text-slate-700 dark:text-slate-200">{alert.impactPeriod || 'Not estimable from current dates'}</div>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">Possible financial consequences</div>
                          <div className="text-slate-700 dark:text-slate-200">{alert.financialConsequence || 'Insufficient budget data'}</div>
                        </div>
                      </div>

                      <div className="text-[11px] space-y-1">
                        <div className="font-semibold text-slate-900 dark:text-white">What might happen</div>
                        <p className="text-slate-700 dark:text-slate-200">{alert.whatMightHappen}</p>
                      </div>

                      <div className="rounded-lg bg-white/45 dark:bg-white/6 border border-white/45 dark:border-white/12 p-3 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-950 dark:text-white">Why was this flagged?</span>
                          <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">{alert.ruleId}</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200">{alert.ruleExplanation}</p>
                        <p className="text-slate-700 dark:text-slate-200">{alert.whyAppeared}</p>
                        {alert.supportingEvidence.length > 0 && (
                          <div className="pt-1 border-t border-white/35 dark:border-white/10 space-y-1">
                            {alert.supportingEvidence.map((ev, i) => (
                              <div key={`${alert.id}_pf_ev_${i}`} className="flex justify-between gap-3">
                                <span className="text-slate-600 dark:text-slate-300">{ev.label}</span>
                                <span className="font-mono text-slate-900 dark:text-white">
                                  {ev.value}
                                  {ev.baseline ? ` (vs ${ev.baseline})` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <ul className="list-disc pl-4 text-[11px] text-slate-700 dark:text-slate-200 flex-1 min-w-[220px]">
                          {alert.recommendedActions.map((act, i) => (
                            <li key={`${alert.id}_pf_act_${i}`}>{act}</li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          onClick={() => void onAcknowledge(alert.id, !alert.acknowledged)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[11px] font-semibold shrink-0"
                        >
                          {alert.acknowledged ? 'Undo Acknowledge' : 'Acknowledge Warning'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Data Coverage & Missing Data Requirements + Scan History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl glass-card p-5 space-y-3">
          <h3 className="text-xs font-semibold text-slate-950 dark:text-white">
            Baseline Data Coverage & Requirements
          </h3>
          <div className="space-y-2">
            {projectAssessment.dataCoverage.map((item) => (
              <div
                key={item.area}
                className="flex items-start justify-between gap-2 text-[11px] pb-2 border-b last:border-b-0 border-white/30 dark:border-white/10"
              >
                <div className="flex items-start gap-2">
                  {item.present ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{item.area}</div>
                    <div className="text-slate-600 dark:text-slate-300">{item.detail}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl glass-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-950 dark:text-white flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Recent Risk Scan History
            </h3>
            <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {scanHistory.length} recorded
            </span>
          </div>
          {scanHistory.length === 0 ? (
            <div className="py-6 text-xs text-slate-600 dark:text-slate-300 text-center">
              No risk scans recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {scanHistory.slice(0, 10).map((entry) => (
                <div
                  key={entry.id}
                  className="p-2.5 rounded-xl bg-white/35 dark:bg-white/5 border border-white/40 dark:border-white/10 text-[11px] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white capitalize">
                      <span className={`w-2 h-2 rounded-full ${RISK_DOT_CLASS[entry.overallSeverity]}`} />
                      {entry.triggerSource.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">{entry.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
