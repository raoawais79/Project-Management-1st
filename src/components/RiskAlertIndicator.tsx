import type {
  RiskAlertSeverity,
  WorkspaceRiskAssessmentResponse,
} from '../types/workspace';
import { RISK_SEVERITY_LABELS } from '../utils/riskEngine';

export const RISK_DOT_CLASS: Record<RiskAlertSeverity, string> = {
  green: 'bg-emerald-500',
  yellow: 'bg-yellow-400 risk-pulse-yellow',
  orange: 'bg-orange-500 risk-pulse-orange',
  red: 'bg-rose-600 risk-pulse-red',
  gray: 'bg-slate-400',
};

export const RISK_BADGE_CLASS: Record<RiskAlertSeverity, string> = {
  green:
    'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  yellow:
    'bg-yellow-500/15 text-yellow-900 dark:text-yellow-200 border-yellow-500/40',
  orange:
    'bg-orange-500/15 text-orange-900 dark:text-orange-200 border-orange-500/45',
  red:
    'bg-rose-500/18 text-rose-900 dark:text-rose-200 border-rose-500/50',
  gray:
    'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
};

interface RiskAlertIndicatorProps {
  assessment: WorkspaceRiskAssessmentResponse | null;
  open: boolean;
  onClick: () => void;
}

export function RiskAlertIndicator({
  assessment,
  open,
  onClick,
}: RiskAlertIndicatorProps) {
  const severity: RiskAlertSeverity = assessment?.overallSeverity || 'gray';
  const unackCount = assessment?.unacknowledgedActionableCount ?? 0;
  const totalActionable = assessment?.totalActionableAlerts ?? 0;
  const label = RISK_SEVERITY_LABELS[severity];

  const badgeText =
    severity === 'green'
      ? 'Stable'
      : severity === 'gray'
        ? 'No Data'
        : unackCount > 0
          ? `${unackCount} Risk${unackCount === 1 ? '' : 's'}`
          : totalActionable > 0
            ? `${totalActionable} Ack`
            : label;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Risk Alerts: ${label}. ${unackCount} unacknowledged, ${totalActionable} active warning(s). Click to open details.`}
      aria-expanded={open}
      title={`Predictive Risk Alert: ${label} (${unackCount} unacknowledged / ${totalActionable} active)`}
      className={`inline-flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
        open
          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
          : `${RISK_BADGE_CLASS[severity]} hover:brightness-95 dark:hover:brightness-110`
      }`}
    >
      <span
        className={`w-2.5 h-2.5 rounded-full shrink-0 ${RISK_DOT_CLASS[severity]}`}
        aria-hidden="true"
      />
      <span className="tabular-nums">{badgeText}</span>
    </button>
  );
}
