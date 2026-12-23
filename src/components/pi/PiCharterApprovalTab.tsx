import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type {
  PiComputedBundle,
  PiProjectAnalysis,
} from '../../types/projectIntelligence';
import { getApiUserId } from '../../utils/api';
import { formatPiCurrency } from '../../utils/piCatalog';

interface PiCharterApprovalTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onGenerateCharter: () => Promise<void>;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string, createVersion?: boolean) => Promise<void>;
  onSubmitProposal: (status: 'draft' | 'pending_approval') => Promise<void>;
  onApproveTransfer: () => Promise<void>;
  onOpenTransferredBase?: (baseId: string) => void;
  busyAction: string | null;
}

export function PiCharterApprovalTab({
  analysis,
  computed,
  onGenerateCharter,
  onSavePatch,
  onSubmitProposal,
  onApproveTransfer,
  onOpenTransferredBase,
  busyAction,
}: PiCharterApprovalTabProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [explicitChecked, setExplicitChecked] = useState(false);
  const [versionReason, setVersionReason] = useState('');

  const curr = computed.financials.currency;
  const ch = analysis.charter;
  const baseline = analysis.versions.find((v) => v.isBaseline) || analysis.versions[0];
  const latest = analysis.versions[analysis.versions.length - 1];

  const handleExport = async (format: 'pdf' | 'xlsx' | 'doc') => {
    const res = await fetch(`/api/pi/analyses/${analysis.id}/export-charter/${format}`, {
      headers: { 'X-User-Id': getApiUserId() },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/);
    a.download = match?.[1] || `charter.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Approval & Transfer Workflow Card */}
      <div className="p-4 rounded-2xl glass-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Proposal &amp; Approval Workflow</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Save independently as a proposal, or explicitly approve to transfer into active Folio Harbor project modules.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg text-xs font-semibold capitalize bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-500/35">
            Status: {analysis.status.replace('_', ' ')} · v{analysis.currentVersion}
          </span>
        </div>

        {analysis.transferredBaseId && (
          <div className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Approved &amp; transferred into active project workspace
                {analysis.transferredAt ? ` on ${analysis.transferredAt.slice(0, 10)}` : ''}. Duplicate transfers are blocked automatically.
              </span>
            </div>
            {onOpenTransferredBase && (
              <button
                type="button"
                onClick={() => onOpenTransferredBase(analysis.transferredBaseId!)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                Open Project Base
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void onSubmitProposal('draft')}
            className="px-3.5 py-2 rounded-lg glass-card text-xs font-semibold text-slate-800 dark:text-white hover:bg-white/60 dark:hover:bg-white/15"
          >
            Save as Draft Proposal
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void onSubmitProposal('pending_approval')}
            className="px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
          >
            Submit for Approval (Pending)
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction) || Boolean(analysis.transferredBaseId)}
            onClick={() => {
              setExplicitChecked(false);
              setConfirmOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{analysis.transferredBaseId ? 'Already Approved & Transferred' : 'Approve and Create Project'}</span>
          </button>
        </div>
      </div>

      {/* Project Charter Generator & Export */}
      <div className="p-4 rounded-2xl glass-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Project Charter Generator (23-Section Formal Document)</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Uses verified live calculations, flags missing information, and exports to PDF, Word (.doc), or multi-sheet Excel (.xlsx).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction === 'charter'}
              onClick={() => void onGenerateCharter()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {busyAction === 'charter' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              <span>{ch ? 'Regenerate Project Charter' : 'Generate Project Charter'}</span>
            </button>
            {ch && (
              <>
                <button
                  type="button"
                  onClick={() => void handleExport('pdf')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-card text-xs font-medium hover:bg-white/60 dark:hover:bg-white/15"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport('doc')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-card text-xs font-medium hover:bg-white/60 dark:hover:bg-white/15"
                >
                  <Download className="w-3.5 h-3.5" /> Word
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport('xlsx')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-card text-xs font-medium hover:bg-white/60 dark:hover:bg-white/15"
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </button>
              </>
            )}
          </div>
        </div>

        {ch ? (
          <div className="space-y-3 text-xs">
            {ch.missingInformationWarnings.length > 0 && (
              <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Missing Information Warnings Before Final Approval</span>
                </div>
                {ch.missingInformationWarnings.map((w, i) => <div key={i}>• {w}</div>)}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Project Title</span>
                <input
                  type="text"
                  value={ch.projectTitle}
                  onChange={(e) => void onSavePatch({ charter: { ...ch, projectTitle: e.target.value } })}
                  className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Project Manager</span>
                <input
                  type="text"
                  value={ch.projectManager}
                  onChange={(e) => void onSavePatch({ charter: { ...ch, projectManager: e.target.value } })}
                  className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Business Justification</span>
              <textarea
                rows={2}
                value={ch.businessJustification}
                onChange={(e) => void onSavePatch({ charter: { ...ch, businessJustification: e.target.value } })}
                className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-900 dark:text-white"
              />
            </label>
            <div className="p-3 rounded-xl bg-white/35 dark:bg-white/5 space-y-1.5 text-slate-700 dark:text-slate-300">
              <div><strong>Financial Feasibility:</strong> {ch.financialFeasibilitySummary}</div>
              <div><strong>Timeline:</strong> {ch.timelineSummary}</div>
              <div><strong>Resources:</strong> {ch.resourcesSummary}</div>
              <div><strong>Scope:</strong> {ch.scope}</div>
              <div><strong>Success Criteria:</strong> {ch.successCriteria.join(' • ')}</div>
            </div>
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-slate-500">
            Click <strong>Generate Project Charter</strong> to assemble the formal 23-section charter directly from your analysis calculations.
          </div>
        )}
      </div>

      {/* Original Baseline & Version Control */}
      <div className="p-4 rounded-2xl glass-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <History className="w-4 h-4 text-indigo-600" />
            <span>Baseline Comparison &amp; Version Control ({analysis.versions.length} versions)</span>
          </h3>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={versionReason}
              onChange={(e) => setVersionReason(e.target.value)}
              placeholder="Snapshot note (e.g., Updated steel quote)"
              className="w-56 px-2.5 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                void onSavePatch({}, versionReason.trim() || 'Manual version snapshot', true);
                setVersionReason('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 dark:bg-indigo-600 text-white text-xs font-medium"
            >
              <Save className="w-3 h-3" /> Save Version
            </button>
          </div>
        </div>

        {baseline && latest && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
            {[
              { label: 'Budget', orig: formatPiCurrency(baseline.summaryMetrics.totalBudget, curr), cur: formatPiCurrency(computed.financials.totalProjectCost, curr) },
              { label: 'Net Profit', orig: formatPiCurrency(baseline.summaryMetrics.netProfit, curr), cur: formatPiCurrency(computed.financials.netProfit, curr) },
              { label: 'Timeline', orig: `${baseline.summaryMetrics.totalDurationDays}d`, cur: `${computed.schedule.totalDurationDays}d` },
              { label: 'Risk Exposure', orig: formatPiCurrency(baseline.summaryMetrics.totalRiskExposure, curr), cur: formatPiCurrency(computed.riskSummary.totalExposure, curr) },
            ].map((cmp) => (
              <div key={cmp.label} className="p-2.5 rounded-xl bg-white/35 dark:bg-white/5 space-y-0.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">{cmp.label}</div>
                <div className="text-[11px] text-slate-500">v{baseline.version} Orig: {cmp.orig}</div>
                <div className="font-bold text-slate-950 dark:text-white">Current: {cmp.cur}</div>
              </div>
            ))}
          </div>
        )}

        <div className="max-h-48 overflow-y-auto divide-y divide-white/25 dark:divide-white/10 text-xs">
          {analysis.auditLog.slice(0, 20).map((entry) => (
            <div key={entry.id} className="py-1.5 flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/40 dark:bg-white/10 mr-2">
                  {entry.action}
                </span>
                <span className="text-slate-800 dark:text-slate-200">{entry.detail}</span>
              </div>
              <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                {entry.timestamp.slice(0, 16).replace('T', ' ')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Explicit Confirmation Modal for Approve & Create Project */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl glass-window p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-950 dark:text-white">
              Confirm Approval &amp; Transfer to Active Projects
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
              <div className="p-2.5 rounded-xl bg-white/40 dark:bg-white/5">
                <div className="text-[10px] text-slate-500">Total Budget</div>
                <div className="font-bold">{formatPiCurrency(computed.financials.totalProjectCost, curr)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-white/40 dark:bg-white/5">
                <div className="text-[10px] text-slate-500">Expected Revenue</div>
                <div className="font-bold">{formatPiCurrency(computed.financials.expectedRevenueOrBenefit, curr)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-white/40 dark:bg-white/5">
                <div className="text-[10px] text-slate-500">Net Profit</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-300">{formatPiCurrency(computed.financials.netProfit, curr)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-white/40 dark:bg-white/5">
                <div className="text-[10px] text-slate-500">Timeline</div>
                <div className="font-bold">{computed.schedule.totalDurationDays}d ({computed.schedule.tasks.length} tasks)</div>
              </div>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              This will permanently preserve baseline <strong>v{analysis.currentVersion}</strong> inside AI Project Intelligence and create a new active project base containing the WBS &amp; Gantt schedule, Charter, Scope, Budget Plan, Quality Checklist, Risk Register, and Stakeholder Matrix.
            </p>
            <label className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={explicitChecked}
                onChange={(e) => setExplicitChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>I have reviewed the budget, revenue/benefit model, timeline, workforce scenario, risks, and charter, and explicitly approve transferring this project.</span>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/30 dark:border-white/10">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!explicitChecked || busyAction === 'approve'}
                onClick={async () => {
                  await onApproveTransfer();
                  setConfirmOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {busyAction === 'approve' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm &amp; Transfer Project</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
