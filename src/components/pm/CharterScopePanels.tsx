import { Check, Download, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ProjectCharter,
  ProjectScope,
  ScopeDeliverableItem,
} from '../../types/workspace';

export function ProjectCharterPanel({
  charter,
  onSave,
}: {
  charter: ProjectCharter;
  onSave: (next: ProjectCharter) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ProjectCharter>(charter);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [newObjective, setNewObjective] = useState('');
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newCriterion, setNewCriterion] = useState('');

  useEffect(() => {
    setDraft(charter);
  }, [charter]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({ ...draft, updatedAt: new Date().toISOString() });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const md = [
      `# Project Charter: ${draft.projectTitle}`,
      `Status: ${draft.approvalStatus}`,
      `Sponsor: ${draft.sponsor} | Project Manager: ${draft.projectManager}`,
      `Schedule: ${draft.startDate} to ${draft.targetEndDate}`,
      '',
      '## Business Case',
      draft.businessCase,
      '',
      '## Objectives',
      ...draft.objectives.map((o, i) => `${i + 1}. ${o}`),
      '',
      '## High-Level Deliverables',
      ...draft.highLevelDeliverables.map((d) => `- ${d}`),
      '',
      '## Success Criteria',
      ...draft.successCriteria.map((s) => `- ${s}`),
      '',
      '## Constraints & Assumptions',
      draft.constraintsAssumptions,
    ].join('\n');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-charter.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            01. Project Charter
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Formal authorization, objectives, success metrics, and governance authority.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Charter</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : savedToast ? 'Saved' : 'Save Charter'}</span>
          </button>
        </div>
      </div>

      {/* Core Metadata */}
      <div className="rounded-2xl glass-card p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="md:col-span-2 lg:col-span-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
            Project Title
          </label>
          <input
            type="text"
            value={draft.projectTitle}
            onChange={(e) => setDraft({ ...draft, projectTitle: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
            Charter Status
          </label>
          <select
            value={draft.approvalStatus}
            onChange={(e) =>
              setDraft({
                ...draft,
                approvalStatus: e.target.value as ProjectCharter['approvalStatus'],
              })
            }
            className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="Draft" className="bg-white dark:bg-slate-900">Draft</option>
            <option value="In Review" className="bg-white dark:bg-slate-900">In Review</option>
            <option value="Approved" className="bg-white dark:bg-slate-900">Approved</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
            Executive Sponsor
          </label>
          <input
            type="text"
            value={draft.sponsor}
            onChange={(e) => setDraft({ ...draft, sponsor: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
            Project Manager
          </label>
          <input
            type="text"
            value={draft.projectManager}
            onChange={(e) => setDraft({ ...draft, projectManager: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={draft.startDate}
              onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Target Finish
            </label>
            <input
              type="date"
              value={draft.targetEndDate}
              onChange={(e) => setDraft({ ...draft, targetEndDate: e.target.value })}
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Business Case & Constraints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl glass-card p-5 space-y-2">
          <label className="block text-xs font-semibold text-slate-900 dark:text-white">
            Business Case & Purpose
          </label>
          <textarea
            rows={4}
            value={draft.businessCase}
            onChange={(e) => setDraft({ ...draft, businessCase: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
          />
        </div>

        <div className="rounded-2xl glass-card p-5 space-y-2">
          <label className="block text-xs font-semibold text-slate-900 dark:text-white">
            Key Constraints & Assumptions
          </label>
          <textarea
            rows={4}
            value={draft.constraintsAssumptions}
            onChange={(e) =>
              setDraft({ ...draft, constraintsAssumptions: e.target.value })
            }
            className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
          />
        </div>
      </div>

      {/* Objectives, Deliverables, Success Criteria */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Objectives */}
        <div className="rounded-2xl glass-card p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Measurable Objectives ({draft.objectives.length})
            </h3>
            <div className="space-y-1.5">
              {draft.objectives.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 text-xs text-slate-800 dark:text-slate-100 py-1.5 border-b border-white/35 dark:border-white/10"
                >
                  <span className="leading-snug">{item}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        objectives: draft.objectives.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-0.5 text-slate-500 hover:text-rose-600 shrink-0"
                    aria-label="Remove objective"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newObjective}
              onChange={(e) => setNewObjective(e.target.value)}
              placeholder="Add objective..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newObjective.trim()) return;
                setDraft({
                  ...draft,
                  objectives: [...draft.objectives, newObjective.trim()],
                });
                setNewObjective('');
              }}
              className="p-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              aria-label="Add objective"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* High-Level Deliverables */}
        <div className="rounded-2xl glass-card p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              High-Level Deliverables ({draft.highLevelDeliverables.length})
            </h3>
            <div className="space-y-1.5">
              {draft.highLevelDeliverables.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 text-xs text-slate-800 dark:text-slate-100 py-1.5 border-b border-white/35 dark:border-white/10"
                >
                  <span className="leading-snug">{item}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        highLevelDeliverables: draft.highLevelDeliverables.filter(
                          (_, i) => i !== idx
                        ),
                      })
                    }
                    className="p-0.5 text-slate-500 hover:text-rose-600 shrink-0"
                    aria-label="Remove deliverable"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newDeliverable}
              onChange={(e) => setNewDeliverable(e.target.value)}
              placeholder="Add deliverable..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newDeliverable.trim()) return;
                setDraft({
                  ...draft,
                  highLevelDeliverables: [
                    ...draft.highLevelDeliverables,
                    newDeliverable.trim(),
                  ],
                });
                setNewDeliverable('');
              }}
              className="p-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              aria-label="Add deliverable"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Success Criteria */}
        <div className="rounded-2xl glass-card p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Approval & Success Criteria ({draft.successCriteria.length})
            </h3>
            <div className="space-y-1.5">
              {draft.successCriteria.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 text-xs text-slate-800 dark:text-slate-100 py-1.5 border-b border-white/35 dark:border-white/10"
                >
                  <span className="leading-snug">{item}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        successCriteria: draft.successCriteria.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-0.5 text-slate-500 hover:text-rose-600 shrink-0"
                    aria-label="Remove criterion"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newCriterion}
              onChange={(e) => setNewCriterion(e.target.value)}
              placeholder="Add success criterion..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newCriterion.trim()) return;
                setDraft({
                  ...draft,
                  successCriteria: [...draft.successCriteria, newCriterion.trim()],
                });
                setNewCriterion('');
              }}
              className="p-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              aria-label="Add success criterion"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProjectScopePanel({
  scope,
  onSave,
}: {
  scope: ProjectScope;
  onSave: (next: ProjectScope) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ProjectScope>(scope);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [newInItem, setNewInItem] = useState('');
  const [newOutItem, setNewOutItem] = useState('');
  const [newDeliv, setNewDeliv] = useState({
    wbsCode: '',
    name: '',
    status: 'In Scope' as 'In Scope' | 'Out of Scope',
    acceptanceCriteria: '',
    owner: '',
  });

  useEffect(() => {
    setDraft(scope);
  }, [scope]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const inCount = draft.deliverables.filter((d) => d.status === 'In Scope').length;
  const verifiedCount = draft.deliverables.filter(
    (d) => d.status === 'In Scope' && d.verified
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            02. Project Scope & Acceptance Baseline
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            {inCount} in-scope deliverables · {verifiedCount} verified against acceptance criteria
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {savedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? 'Saving...' : savedToast ? 'Saved' : 'Save Scope'}</span>
        </button>
      </div>

      {/* Scope Statement */}
      <div className="rounded-2xl glass-card p-5 space-y-2">
        <label className="block text-xs font-semibold text-slate-900 dark:text-white">
          Project Scope Statement
        </label>
        <textarea
          rows={3}
          value={draft.scopeStatement}
          onChange={(e) => setDraft({ ...draft, scopeStatement: e.target.value })}
          className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
        />
      </div>

      {/* In-Scope vs Out-of-Scope Boundaries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl glass-card p-5 space-y-3">
          <h3 className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            In-Scope Boundaries ({draft.inScopeSummary.length})
          </h3>
          <div className="space-y-1.5">
            {draft.inScopeSummary.map((item, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-2 text-xs text-slate-800 dark:text-slate-100 py-1.5 border-b border-white/35 dark:border-white/10"
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      inScopeSummary: draft.inScopeSummary.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-0.5 text-slate-500 hover:text-rose-600 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newInItem}
              onChange={(e) => setNewInItem(e.target.value)}
              placeholder="Add in-scope item..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newInItem.trim()) return;
                setDraft({
                  ...draft,
                  inScopeSummary: [...draft.inScopeSummary, newInItem.trim()],
                });
                setNewInItem('');
              }}
              className="p-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="rounded-2xl glass-card p-5 space-y-3">
          <h3 className="text-xs font-semibold text-rose-800 dark:text-rose-300">
            Out-of-Scope Exclusions ({draft.outOfScopeSummary.length})
          </h3>
          <div className="space-y-1.5">
            {draft.outOfScopeSummary.map((item, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-2 text-xs text-slate-800 dark:text-slate-100 py-1.5 border-b border-white/35 dark:border-white/10"
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      outOfScopeSummary: draft.outOfScopeSummary.filter(
                        (_, i) => i !== idx
                      ),
                    })
                  }
                  className="p-0.5 text-slate-500 hover:text-rose-600 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newOutItem}
              onChange={(e) => setNewOutItem(e.target.value)}
              placeholder="Add out-of-scope exclusion..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newOutItem.trim()) return;
                setDraft({
                  ...draft,
                  outOfScopeSummary: [...draft.outOfScopeSummary, newOutItem.trim()],
                });
                setNewOutItem('');
              }}
              className="p-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Deliverable Acceptance Matrix */}
      <div className="rounded-2xl glass-card p-5 space-y-4">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          Scope Deliverables & Acceptance Criteria
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/45 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-3">WBS</th>
                <th className="py-2 pr-3">Deliverable</th>
                <th className="py-2 pr-3">Boundary</th>
                <th className="py-2 pr-3">Acceptance Criteria</th>
                <th className="py-2 pr-3">Owner</th>
                <th className="py-2 pr-3 text-center">Verified</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {draft.deliverables.map((d) => (
                <tr
                  key={d.id}
                  className="border-b border-white/30 dark:border-white/10 hover:bg-white/25 dark:hover:bg-white/5"
                >
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {d.wbsCode}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                    {d.name}
                  </td>
                  <td className="py-2.5 pr-3">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          deliverables: draft.deliverables.map((item) =>
                            item.id === d.id
                              ? {
                                  ...item,
                                  status:
                                    item.status === 'In Scope'
                                      ? 'Out of Scope'
                                      : 'In Scope',
                                }
                              : item
                          ),
                        })
                      }
                      className={`text-xs font-medium underline-offset-2 hover:underline ${
                        d.status === 'In Scope'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {d.status}
                    </button>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200 max-w-xs">
                    {d.acceptanceCriteria}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {d.owner}
                  </td>
                  <td className="py-2.5 pr-3 text-center">
                    <input
                      type="checkbox"
                      checked={d.verified}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          deliverables: draft.deliverables.map((item) =>
                            item.id === d.id
                              ? { ...item, verified: e.target.checked }
                              : item
                          ),
                        })
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          deliverables: draft.deliverables.filter((item) => item.id !== d.id),
                        })
                      }
                      className="p-1 text-slate-500 hover:text-rose-600"
                      aria-label="Delete deliverable"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Add Deliverable Row */}
        <div className="pt-2 border-t border-white/35 dark:border-white/10 grid grid-cols-1 md:grid-cols-6 gap-2">
          <input
            type="text"
            placeholder="WBS (e.g. 2.4)"
            value={newDeliv.wbsCode}
            onChange={(e) => setNewDeliv({ ...newDeliv, wbsCode: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="Deliverable name..."
            value={newDeliv.name}
            onChange={(e) => setNewDeliv({ ...newDeliv, name: e.target.value })}
            className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="Acceptance criteria..."
            value={newDeliv.acceptanceCriteria}
            onChange={(e) =>
              setNewDeliv({ ...newDeliv, acceptanceCriteria: e.target.value })
            }
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="text"
            placeholder="Owner..."
            value={newDeliv.owner}
            onChange={(e) => setNewDeliv({ ...newDeliv, owner: e.target.value })}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => {
              if (!newDeliv.name.trim()) return;
              const added: ScopeDeliverableItem = {
                id: `scp_${Date.now()}`,
                wbsCode: newDeliv.wbsCode.trim() || `${draft.deliverables.length + 1}.0`,
                name: newDeliv.name.trim(),
                status: newDeliv.status,
                acceptanceCriteria:
                  newDeliv.acceptanceCriteria.trim() || 'Stakeholder sign-off verified.',
                owner: newDeliv.owner.trim() || 'Unassigned',
                verified: false,
              };
              setDraft({ ...draft, deliverables: [...draft.deliverables, added] });
              setNewDeliv({
                wbsCode: '',
                name: '',
                status: 'In Scope',
                acceptanceCriteria: '',
                owner: '',
              });
            }}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Item</span>
          </button>
        </div>
      </div>
    </div>
  );
}
