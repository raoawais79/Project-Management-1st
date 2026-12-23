import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  RiskAlertItem,
  RiskAlertSeverity,
  WorkspaceRiskAssessmentResponse,
} from '../types/workspace';
import {
  RISK_SEVERITY_LABELS,
  RISK_STATE_LABELS,
} from '../utils/riskEngine';
import { RISK_BADGE_CLASS, RISK_DOT_CLASS } from './RiskAlertIndicator';

interface RiskAlertDrawerProps {
  open: boolean;
  assessment: WorkspaceRiskAssessmentResponse | null;
  scanning: boolean;
  onClose: () => void;
  onRunScan: () => Promise<void>;
  onAcknowledge: (alertId: string, acknowledge: boolean, note?: string) => Promise<void>;
  onOpenForecastDashboard: (projectId?: string) => void;
}

export function RiskAlertDrawer({
  open,
  assessment,
  scanning,
  onClose,
  onRunScan,
  onAcknowledge,
  onOpenForecastDashboard,
}: RiskAlertDrawerProps) {
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<RiskAlertSeverity | 'all'>('all');
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [busyAckId, setBusyAckId] = useState<string | null>(null);

  const filteredAlerts = useMemo(() => {
    const items = assessment?.alerts || [];
    return items.filter((a) => {
      if (projectFilter !== 'all' && a.projectId !== projectFilter) return false;
      if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
      return true;
    });
  }, [assessment?.alerts, projectFilter, severityFilter]);

  if (!open) return null;

  const overallSeverity: RiskAlertSeverity = assessment?.overallSeverity || 'gray';
  const counts = assessment?.countsBySeverity || {
    green: 0,
    yellow: 0,
    orange: 0,
    red: 0,
    gray: 0,
  };

  const handleToggleAck = async (alert: RiskAlertItem) => {
    setBusyAckId(alert.id);
    try {
      await onAcknowledge(alert.id, !alert.acknowledged);
    } finally {
      setBusyAckId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/25 backdrop-blur-[2px]">
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="Predictive Risk Alert Details"
        className="w-full max-w-xl h-full glass-window border-l border-white/55 dark:border-white/15 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/45 dark:border-white/15 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full shrink-0 ${RISK_DOT_CLASS[overallSeverity]}`}
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                Predictive Risk Alert Details
              </h2>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              Overall status: <span className="font-semibold">{RISK_SEVERITY_LABELS[overallSeverity]}</span>
              {assessment?.lastScanAt
                ? ` · Last scan ${new Date(assessment.lastScanAt).toLocaleTimeString()}`
                : ' · Deterministic baseline evaluation'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Risk Alert panel"
            className="p-1.5 rounded-lg glass-input text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Quick Controls */}
        <div className="px-5 py-3 border-b border-white/40 dark:border-white/12 bg-white/20 dark:bg-white/4 space-y-3 shrink-0">
          <div className="grid grid-cols-4 gap-2 text-center">
            {(['red', 'orange', 'yellow', 'gray'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() =>
                  setSeverityFilter((cur) => (cur === sev ? 'all' : sev))
                }
                className={`rounded-xl px-2 py-2 border text-xs transition-colors ${
                  severityFilter === sev
                    ? 'ring-2 ring-blue-500 ' + RISK_BADGE_CLASS[sev]
                    : RISK_BADGE_CLASS[sev]
                }`}
              >
                <div className="text-lg font-bold tabular-nums leading-tight">
                  {counts[sev]}
                </div>
                <div className="text-[10px] font-medium capitalize">
                  {sev === 'gray' ? 'No Data' : sev}
                </div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Filter warnings by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg glass-input text-xs text-slate-900 dark:text-white font-medium max-w-[200px] truncate"
            >
              <option value="all" className="bg-white dark:bg-slate-900">
                All Projects ({assessment?.totalProjects ?? 0})
              </option>
              {assessment?.projects.map((p) => (
                <option key={p.baseId} value={p.baseId} className="bg-white dark:bg-slate-900">
                  {p.baseName}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={scanning}
                onClick={() => void onRunScan()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-white/15 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                {scanning ? 'Scanning...' : 'Scan Now'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const targetProject =
                    projectFilter !== 'all' ? projectFilter : assessment?.projects[0]?.baseId;
                  onOpenForecastDashboard(targetProject);
                  onClose();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Risk Forecast</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            Acknowledging a warning records review only — it does not resolve the underlying risk.
          </p>
        </div>

        {/* Scrollable Alert List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filteredAlerts.length === 0 ? (
            <div className="rounded-2xl glass-card p-6 text-center space-y-2">
              {overallSeverity === 'gray' ? (
                <>
                  <AlertTriangle className="w-6 h-6 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Insufficient data
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Add Charter dates, schedule target dates, Budget Plan actuals, or Quality checks to enable deterministic risk detection.
                  </p>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-6 h-6 text-emerald-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    No matching risk alerts
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    All evaluated baseline requirements appear within configured thresholds for this filter.
                  </p>
                </>
              )}
            </div>
          ) : (
            filteredAlerts.map((alert) => {
              const isExpanded = expandedAlertId === alert.id;
              return (
                <div
                  key={alert.id}
                  className={`rounded-2xl glass-card overflow-hidden border ${
                    alert.severity === 'red'
                      ? 'border-rose-500/45'
                      : alert.severity === 'orange'
                        ? 'border-orange-500/40'
                        : alert.severity === 'yellow'
                          ? 'border-yellow-500/40'
                          : 'border-white/50 dark:border-white/15'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedAlertId((cur) => (cur === alert.id ? null : alert.id))
                    }
                    className="w-full text-left px-4 py-3 flex items-start justify-between gap-3 hover:bg-white/30 dark:hover:bg-white/6 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-semibold ${RISK_BADGE_CLASS[alert.severity]}`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${RISK_DOT_CLASS[alert.severity]}`}
                          />
                          {RISK_SEVERITY_LABELS[alert.severity]}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {alert.projectName}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          · {RISK_STATE_LABELS[alert.state]}
                        </span>
                        {alert.acknowledged && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/10 dark:bg-white/15 text-slate-700 dark:text-slate-200 font-medium">
                            <Check className="w-3 h-3" />
                            Acknowledged
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-950 dark:text-white">
                        {alert.title}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        Requirement at risk: {alert.requirementAtRisk}
                      </div>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-1" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-1" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-white/35 dark:border-white/12 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white block">
                            1. Project
                          </span>
                          <span className="text-slate-700 dark:text-slate-200">{alert.projectName}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white block">
                            2. Responsible Owner
                          </span>
                          <span className="text-slate-700 dark:text-slate-200">
                            {alert.responsibleOwner || 'Not specified'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white block">
                            3. Expected Impact Period
                          </span>
                          <span className="text-slate-700 dark:text-slate-200">
                            {alert.impactPeriod || 'Not estimable from current dates'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white block">
                            4. Financial Consequences
                          </span>
                          <span className="text-slate-700 dark:text-slate-200">
                            {alert.financialConsequence || 'Insufficient budget data to estimate'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
                          What might happen
                        </div>
                        <p className="text-[11px] text-slate-700 dark:text-slate-200">
                          {alert.whatMightHappen}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
                          Why the warning appeared
                        </div>
                        <p className="text-[11px] text-slate-700 dark:text-slate-200">
                          {alert.whyAppeared}
                        </p>
                      </div>

                      {/* Why was this flagged? */}
                      <div className="rounded-xl bg-white/40 dark:bg-white/6 border border-white/45 dark:border-white/12 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-slate-950 dark:text-white">
                            Why was this flagged?
                          </span>
                          <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                            {alert.ruleId} · {alert.sourceModule}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-700 dark:text-slate-200">
                          {alert.ruleExplanation}
                        </p>
                        {alert.supportingEvidence.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-white/35 dark:border-white/10">
                            {alert.supportingEvidence.map((ev, i) => (
                              <div
                                key={`${alert.id}_ev_${i}`}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="text-slate-600 dark:text-slate-300 truncate">
                                  {ev.label}
                                </span>
                                <span className="font-mono text-slate-900 dark:text-white text-right shrink-0">
                                  {ev.value}
                                  {ev.baseline ? (
                                    <span className="text-slate-500 dark:text-slate-400">
                                      {' '}
                                      (vs {ev.baseline})
                                    </span>
                                  ) : null}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {alert.recommendedActions.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
                            Recommended preventive actions
                          </div>
                          <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700 dark:text-slate-200">
                            {alert.recommendedActions.map((act, i) => (
                              <li key={`${alert.id}_act_${i}`}>{act}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/35 dark:border-white/10">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {alert.acknowledged && alert.acknowledgedAt
                            ? `Acknowledged ${new Date(alert.acknowledgedAt).toLocaleString()} (risk remains active until data improves)`
                            : 'Active warning — acknowledgement does not resolve risk'}
                        </span>
                        <button
                          type="button"
                          disabled={busyAckId === alert.id}
                          onClick={() => void handleToggleAck(alert)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            alert.acknowledged
                              ? 'glass-input text-slate-800 dark:text-slate-100'
                              : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {busyAckId === alert.id
                              ? 'Saving...'
                              : alert.acknowledged
                                ? 'Undo Acknowledge'
                                : 'Acknowledge Warning'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
