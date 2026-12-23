import { CheckCircle2, HelpCircle, Loader2, Plus, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type {
  PiBasicInfo,
  PiCustomField,
  PiProjectCategory,
} from '../../types/projectIntelligence';
import { api } from '../../utils/api';
import {
  getDynamicFieldsForCategory,
  PI_CATEGORIES,
  PI_CURRENCIES,
} from '../../utils/piCatalog';

interface PiCreateWizardProps {
  defaultOwner: string;
  onClose: () => void;
  onCreated: (analysisId: string, runAiAfter: boolean) => Promise<void>;
}

export function PiCreateWizard({ defaultOwner, onClose, onCreated }: PiCreateWizardProps) {
  const today = new Date().toISOString().slice(0, 10);
  const sixMonths = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [info, setInfo] = useState<PiBasicInfo>({
    projectName: '',
    category: 'Construction',
    projectType: '',
    description: '',
    location: '',
    country: '',
    provinceState: '',
    city: '',
    owner: defaultOwner || '',
    client: '',
    startDate: today,
    expectedCompletionDate: sixMonths,
    currency: 'USD',
    projectSize: '',
    projectCapacity: '',
    scope: '',
    objectives: '',
    isCommercial: true,
    dynamicFields: getDynamicFieldsForCategory('Construction'),
    missingInfoQuestions: [],
  });

  const [customFieldLabel, setCustomFieldLabel] = useState('');
  const [customFieldUnit, setCustomFieldUnit] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCategoryChange = (cat: PiProjectCategory) => {
    setInfo((prev) => ({
      ...prev,
      category: cat,
      dynamicFields: [
        ...getDynamicFieldsForCategory(cat),
        ...prev.dynamicFields.filter((f) => f.source === 'user_custom'),
      ],
      missingInfoQuestions: [],
    }));
  };

  const updateDynamicField = (id: string, value: string) => {
    setInfo((prev) => ({
      ...prev,
      dynamicFields: prev.dynamicFields.map((f) => (f.id === id ? { ...f, value } : f)),
    }));
  };

  const addCustomField = () => {
    if (!customFieldLabel.trim()) return;
    const next: PiCustomField = {
      id: `custom_${Date.now().toString(36)}`,
      label: customFieldLabel.trim(),
      value: '',
      unit: customFieldUnit.trim(),
      source: 'user_custom',
      rationale: 'User-defined project specification.',
    };
    setInfo((prev) => ({ ...prev, dynamicFields: [...prev.dynamicFields, next] }));
    setCustomFieldLabel('');
    setCustomFieldUnit('');
  };

  const removeDynamicField = (id: string) => {
    setInfo((prev) => ({
      ...prev,
      dynamicFields: prev.dynamicFields.filter((f) => f.id !== id),
    }));
  };

  const handleDiscoverWithAI = async () => {
    if (!info.projectName.trim()) {
      setError('Enter a project name before asking AI to identify missing requirements.');
      return;
    }
    setDiscovering(true);
    setError(null);
    try {
      const res = await api.post<{
        dynamicFields: PiCustomField[];
        missingInfoQuestions: string[];
      }>('/api/pi/discover-requirements', { basicInfo: info });
      setInfo((prev) => ({
        ...prev,
        dynamicFields: res.dynamicFields,
        missingInfoQuestions: res.missingInfoQuestions,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI requirement discovery failed.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleFinish = async (runAiAfter: boolean) => {
    if (!info.projectName.trim()) {
      setError('Project name is required.');
      setStep(1);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const locationCombined = [info.city, info.provinceState, info.country]
        .filter(Boolean)
        .join(', ');
      const created = await api.post<{ analysis: { id: string } }>('/api/pi/analyses', {
        basicInfo: {
          ...info,
          location: locationCombined || info.location,
        },
      });
      await onCreated(created.analysis.id, runAiAfter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project analysis.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl glass-window overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/40 dark:border-white/15 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>New AI Project Intelligence Analysis</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Step {step} of 3 —{' '}
              {step === 1
                ? 'Basic Project Information'
                : step === 2
                  ? `Dynamic Requirements (${info.category})`
                  : 'Review & Launch Feasibility Engine'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/40 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300"
            aria-label="Close wizard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-6 py-2.5 border-b border-white/30 dark:border-white/10 flex items-center gap-3 text-xs">
          {[
            { num: 1, label: '1. Basic Information' },
            { num: 2, label: '2. Dynamic Requirements' },
            { num: 3, label: '3. Launch Analysis' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => {
                if (s.num > 1 && !info.projectName.trim()) {
                  setError('Please enter a Project Name first.');
                  return;
                }
                setError(null);
                setStep(s.num as 1 | 2 | 3);
              }}
              className={`px-3 py-1 rounded-lg font-medium transition-colors ${
                step === s.num
                  ? 'bg-blue-600 text-white shadow-xs'
                  : step > s.num
                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/35 dark:hover:bg-white/10'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl border border-rose-400/50 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Name *
                  </span>
                  <input
                    type="text"
                    value={info.projectName}
                    onChange={(e) => setInfo({ ...info, projectName: e.target.value })}
                    placeholder="e.g., 5MW Solar Microgrid Plant"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Category *
                  </span>
                  <select
                    value={info.category}
                    onChange={(e) => handleCategoryChange(e.target.value as PiProjectCategory)}
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  >
                    {PI_CATEGORIES.map((c) => (
                      <option key={c} value={c} className="text-slate-900">
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Type / Sub-type
                  </span>
                  <input
                    type="text"
                    value={info.projectType}
                    onChange={(e) => setInfo({ ...info, projectType: e.target.value })}
                    placeholder="e.g., Commercial Tower, B2B SaaS, Solar PV"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Currency
                  </span>
                  <select
                    value={info.currency}
                    onChange={(e) => setInfo({ ...info, currency: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  >
                    {PI_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code} className="text-slate-900">
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Project Description
                </span>
                <textarea
                  rows={2}
                  value={info.description}
                  onChange={(e) => setInfo({ ...info, description: e.target.value })}
                  placeholder="Briefly describe the project idea, target users/market, and expected outcome."
                  className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Country
                  </span>
                  <input
                    type="text"
                    value={info.country}
                    onChange={(e) => setInfo({ ...info, country: e.target.value })}
                    placeholder="e.g., Pakistan, USA, UAE"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Province / State
                  </span>
                  <input
                    type="text"
                    value={info.provinceState}
                    onChange={(e) => setInfo({ ...info, provinceState: e.target.value })}
                    placeholder="e.g., Punjab, Texas"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    City
                  </span>
                  <input
                    type="text"
                    value={info.city}
                    onChange={(e) => setInfo({ ...info, city: e.target.value })}
                    placeholder="e.g., Lahore, Austin"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Owner
                  </span>
                  <input
                    type="text"
                    value={info.owner}
                    onChange={(e) => setInfo({ ...info, owner: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Client
                  </span>
                  <input
                    type="text"
                    value={info.client}
                    onChange={(e) => setInfo({ ...info, client: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Start Date
                  </span>
                  <input
                    type="date"
                    value={info.startDate}
                    onChange={(e) => setInfo({ ...info, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Expected Completion
                  </span>
                  <input
                    type="date"
                    value={info.expectedCompletionDate}
                    onChange={(e) => setInfo({ ...info, expectedCompletionDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Size
                  </span>
                  <input
                    type="text"
                    value={info.projectSize}
                    onChange={(e) => setInfo({ ...info, projectSize: e.target.value })}
                    placeholder="e.g., 25,000 sq ft / 12 software modules"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Capacity
                  </span>
                  <input
                    type="text"
                    value={info.projectCapacity}
                    onChange={(e) => setInfo({ ...info, projectCapacity: e.target.value })}
                    placeholder="e.g., 5 MW / 10,000 concurrent users"
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Scope
                  </span>
                  <textarea
                    rows={2}
                    value={info.scope}
                    onChange={(e) => setInfo({ ...info, scope: e.target.value })}
                    placeholder="In-scope deliverables, phases, and handover boundaries."
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Project Objectives
                  </span>
                  <textarea
                    rows={2}
                    value={info.objectives}
                    onChange={(e) => setInfo({ ...info, objectives: e.target.value })}
                    placeholder="One objective per line."
                    className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-xl glass-card">
                <input
                  id="pi_commercial_toggle"
                  type="checkbox"
                  checked={info.isCommercial}
                  onChange={(e) => setInfo({ ...info, isCommercial: e.target.checked })}
                  className="rounded border-slate-400"
                />
                <label htmlFor="pi_commercial_toggle" className="text-xs text-slate-800 dark:text-slate-200">
                  <strong>Commercial / Revenue-Generating Project</strong> — Uncheck for internal or public non-commercial projects (calculates cost savings &amp; benefits instead of assuming revenue).
                </label>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl glass-card">
                <div className="text-xs text-slate-700 dark:text-slate-200">
                  Adapted automatically for <strong>{info.category}</strong>. Leave unknown items blank — AI will ask targeted questions instead of guessing.
                </div>
                <button
                  type="button"
                  onClick={handleDiscoverWithAI}
                  disabled={discovering}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-60"
                >
                  {discovering ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Ask AI for Additional Requirements</span>
                </button>
              </div>

              {info.missingInfoQuestions.length > 0 && (
                <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-1.5">
                  <div className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Targeted Clarifying Questions</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-amber-900/90 dark:text-amber-100 space-y-1">
                    {info.missingInfoQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {info.dynamicFields.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl glass-card space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                        {f.label}
                        {f.unit ? ` (${f.unit})` : ''}
                        {f.required ? <span className="text-rose-600 ml-0.5">*</span> : null}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {f.source === 'ai_suggested' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-800 dark:text-indigo-200">
                            AI
                          </span>
                        )}
                        {f.source === 'user_custom' && (
                          <button
                            type="button"
                            onClick={() => removeDynamicField(f.id)}
                            className="text-slate-500 hover:text-rose-600"
                            aria-label={`Remove ${f.label}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={f.value}
                      onChange={(e) => updateDynamicField(f.id, e.target.value)}
                      placeholder={f.rationale || 'Enter value or leave blank if TBD'}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                    />
                    {f.rationale && (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {f.rationale}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Add custom field */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/30 dark:border-white/10">
                <input
                  type="text"
                  value={customFieldLabel}
                  onChange={(e) => setCustomFieldLabel(e.target.value)}
                  placeholder="Add custom specification (e.g., Cold Storage Temp)"
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                />
                <input
                  type="text"
                  value={customFieldUnit}
                  onChange={(e) => setCustomFieldUnit(e.target.value)}
                  placeholder="Unit (optional)"
                  className="w-32 px-3 py-1.5 text-xs rounded-lg glass-input text-slate-950 dark:text-white"
                />
                <button
                  type="button"
                  onClick={addCustomField}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-white/15 text-white text-xs font-medium hover:opacity-90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Field</span>
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl glass-card space-y-2 text-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{info.projectName}</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-slate-700 dark:text-slate-300 pt-1">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Category</div>
                    <div className="font-medium text-slate-900 dark:text-white">{info.category}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Location</div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {[info.city, info.country].filter(Boolean).join(', ') || 'TBD'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Currency</div>
                    <div className="font-medium text-slate-900 dark:text-white">{info.currency}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Specs Filled</div>
                    <div className="font-medium text-slate-900 dark:text-white tabular-nums">
                      {info.dynamicFields.filter((f) => f.value.trim()).length} / {info.dynamicFields.length}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl border border-blue-500/40 bg-blue-500/10 space-y-1.5">
                  <div className="font-semibold text-blue-900 dark:text-blue-200">
                    Launch Full AI Feasibility Analysis
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    Generates tailored materials/BoQ, workforce roles (3 scenarios), WBS/CPM schedule, Risk Register with 10-point prevention playbooks, and profit optimizations. All financial metrics (NPV, IRR, ROI, Break-Even) are calculated deterministically.
                  </p>
                </div>
                <div className="p-4 rounded-xl glass-card space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Create Blank Draft Proposal
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Saves the project brief as an independent draft inside AI Project Intelligence so you can enter your own BoQ, labor rates, and timeline manually or trigger AI later.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/40 dark:border-white/15 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : setStep((step - 1) as 1 | 2))}
            disabled={submitting}
            className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/40 dark:hover:bg-white/10"
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </button>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && !info.projectName.trim()) {
                    setError('Please enter a Project Name before continuing.');
                    return;
                  }
                  setError(null);
                  setStep((step + 1) as 2 | 3);
                }}
                className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Continue
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFinish(false)}
                  className="px-4 py-1.5 rounded-lg glass-card text-xs font-semibold text-slate-800 dark:text-white hover:bg-white/60 dark:hover:bg-white/15 disabled:opacity-60"
                >
                  Save Draft Only
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFinish(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Create &amp; Run AI Analysis</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
