import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  DollarSign,
  Package,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Users,
  X,
  Building2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  PiCustomHoliday,
  PiOfferInputUnit,
  PiProjectAnalysis,
  PiProjectCategory,
  PiRamadanMode,
  PiRequirementGroup,
  PiRequirementItem,
  PiWorkforceRole,
} from '../../types/projectIntelligence';
import { computeAnalysisBundle } from '../../utils/piBundle';
import {
  formatPiCurrency,
  formatSouthAsianUnit,
  offerUnitMultiplier,
  PI_CATEGORIES,
  PI_CURRENCIES,
  PI_REQUIREMENT_GROUPS,
} from '../../utils/piCatalog';
import {
  getDefaultClientOfferConfig,
  getDefaultConstructionProfile,
} from '../../utils/piConstructionIntel';

interface PiEditProjectModalProps {
  analysis: PiProjectAnalysis;
  onClose: () => void;
  onSave: (
    patch: Partial<PiProjectAnalysis>,
    reason: string,
    createVersion: boolean
  ) => Promise<void>;
}

type EditTab = 'general' | 'schedule' | 'materials' | 'workforce' | 'budget';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function buildInitialDraft(analysis: PiProjectAnalysis): PiProjectAnalysis {
  const cloned = deepClone(analysis);
  cloned.basicInfo.constructionProfile = getDefaultConstructionProfile(cloned);
  cloned.financialAssumptions.clientOffer = getDefaultClientOfferConfig(cloned);
  return cloned;
}

export function PiEditProjectModal({ analysis, onClose, onSave }: PiEditProjectModalProps) {
  const [tab, setTab] = useState<EditTab>('general');
  const [draft, setDraft] = useState<PiProjectAnalysis>(() => buildInitialDraft(analysis));
  const [reason, setReason] = useState('Updated project specifications & assumptions');
  const [confirmMaterial, setConfirmMaterial] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newHolidayType, setNewHolidayType] = useState<'non_working' | 'partial'>('non_working');

  const profile = draft.basicInfo.constructionProfile!;
  const offerCfg = draft.financialAssumptions.clientOffer!;
  const curr = draft.financialAssumptions.currency;

  const beforeBundle = useMemo(() => computeAnalysisBundle(analysis), [analysis]);
  const afterBundle = useMemo(() => computeAnalysisBundle(draft), [draft]);

  // Compute changed fields diff
  const changes = useMemo(() => {
    const list: string[] = [];
    const origBasic = analysis.basicInfo;
    const nextBasic = draft.basicInfo;
    if (origBasic.projectName !== nextBasic.projectName) list.push('Project Name');
    if (origBasic.description !== nextBasic.description) list.push('Description');
    if (origBasic.category !== nextBasic.category) list.push('Category');
    if (origBasic.projectType !== nextBasic.projectType) list.push('Project Type');
    if (origBasic.city !== nextBasic.city || origBasic.country !== nextBasic.country || origBasic.location !== nextBasic.location) {
      list.push('Project Location');
    }
    if (origBasic.startDate !== nextBasic.startDate) list.push('Start Date');
    if (origBasic.expectedCompletionDate !== nextBasic.expectedCompletionDate) list.push('Expected Completion Date');
    if (origBasic.scope !== nextBasic.scope) list.push('Scope of Work');
    if (origBasic.objectives !== nextBasic.objectives) list.push('Objectives');
    if (origBasic.client !== nextBasic.client) list.push('Client');

    const origProf = getDefaultConstructionProfile(analysis);
    if (origProf.landArea !== profile.landArea) list.push('Land / Construction Area');
    if (origProf.floors !== profile.floors) list.push('Number of Floors');
    if (origProf.dailyWorkingHours !== profile.dailyWorkingHours) list.push('Daily Working Hours');
    if (JSON.stringify(origProf.weeklyWorkingDays) !== JSON.stringify(profile.weeklyWorkingDays)) {
      list.push('Weekly Working Days');
    }
    if (JSON.stringify(origProf.ramadanConfig) !== JSON.stringify(profile.ramadanConfig)) {
      list.push('Ramadan Schedule Assumptions');
    }
    if (JSON.stringify(origProf.holidayConfig) !== JSON.stringify(profile.holidayConfig)) {
      list.push('Holiday Calendar Settings');
    }
    if (JSON.stringify(origProf.weatherAssumptions) !== JSON.stringify(profile.weatherAssumptions)) {
      list.push('Weather & Delay Cost Assumptions');
    }
    if (origProf.siteConditions !== profile.siteConditions) list.push('Site Conditions');
    if (origProf.clientRequirements !== profile.clientRequirements) list.push('Client Requirements');
    if (origProf.projectSpecifications !== profile.projectSpecifications) list.push('Project Specifications');

    if (JSON.stringify(analysis.requirements) !== JSON.stringify(draft.requirements)) {
      list.push(`Requirements / BoQ (${draft.requirements.length} items)`);
    }
    if (JSON.stringify(analysis.workforceRoles) !== JSON.stringify(draft.workforceRoles)) {
      list.push(`Workforce Roles (${draft.workforceRoles.length} roles)`);
    }

    const origOffer = getDefaultClientOfferConfig(analysis);
    if (origOffer.offeredPrice !== offerCfg.offeredPrice) list.push('Client Offered Price');
    if (origOffer.isApprovedContract !== offerCfg.isApprovedContract) list.push('Contract Approval State');
    if (origOffer.targetProfitMarginPct !== offerCfg.targetProfitMarginPct) list.push('Target Profit Margin %');
    if (origOffer.taxMode !== offerCfg.taxMode) list.push('Tax Mode');
    if (
      analysis.financialAssumptions.currency !== draft.financialAssumptions.currency ||
      analysis.financialAssumptions.contingencyPercent !== draft.financialAssumptions.contingencyPercent ||
      analysis.financialAssumptions.taxPercent !== draft.financialAssumptions.taxPercent ||
      analysis.financialAssumptions.adminPercent !== draft.financialAssumptions.adminPercent
    ) {
      list.push('Financial & Overhead Parameters');
    }
    return list;
  }, [analysis, draft, offerCfg, profile]);

  const costDelta = afterBundle.offerFeasibility.totalExpectedDeliveryCost - beforeBundle.offerFeasibility.totalExpectedDeliveryCost;
  const costDeltaPct =
    beforeBundle.offerFeasibility.totalExpectedDeliveryCost > 0
      ? (costDelta / beforeBundle.offerFeasibility.totalExpectedDeliveryCost) * 100
      : 0;
  const durBefore = beforeBundle.constructionImpact.baselineDurationDays + beforeBundle.constructionImpact.combinedDelayDays;
  const durAfter = afterBundle.constructionImpact.baselineDurationDays + afterBundle.constructionImpact.combinedDelayDays;
  const durDelta = durAfter - durBefore;
  const isMaterialChange =
    Math.abs(costDeltaPct) > 5 ||
    Math.abs(durDelta) > 3 ||
    beforeBundle.offerFeasibility.status !== afterBundle.offerFeasibility.status;

  const updateBasic = (patch: Partial<PiProjectAnalysis['basicInfo']>) => {
    setDraft((prev) => ({ ...prev, basicInfo: { ...prev.basicInfo, ...patch } }));
  };

  const updateProfile = (patch: Partial<typeof profile>) => {
    setDraft((prev) => ({
      ...prev,
      basicInfo: {
        ...prev.basicInfo,
        constructionProfile: {
          ...prev.basicInfo.constructionProfile!,
          ...patch,
        },
      },
    }));
  };

  const updateFin = (patch: Partial<PiProjectAnalysis['financialAssumptions']>) => {
    setDraft((prev) => ({
      ...prev,
      financialAssumptions: { ...prev.financialAssumptions, ...patch },
    }));
  };

  const updateOffer = (patch: Partial<typeof offerCfg>) => {
    setDraft((prev) => ({
      ...prev,
      financialAssumptions: {
        ...prev.financialAssumptions,
        clientOffer: {
          ...prev.financialAssumptions.clientOffer!,
          ...patch,
        },
      },
    }));
  };

  const toggleWorkDay = (dow: number) => {
    const set = new Set(profile.weeklyWorkingDays);
    if (set.has(dow)) {
      if (set.size > 1) set.delete(dow);
    } else {
      set.add(dow);
    }
    updateProfile({ weeklyWorkingDays: Array.from(set).sort((a, b) => a - b) });
  };

  const addCustomHoliday = () => {
    if (!newHolidayDate || !newHolidayName.trim()) return;
    const entry: PiCustomHoliday = {
      date: newHolidayDate,
      name: newHolidayName.trim(),
      type: newHolidayType,
      hoursAvailable: newHolidayType === 'partial' ? Math.round(profile.dailyWorkingHours / 2) : 0,
    };
    updateProfile({
      holidayConfig: {
        ...profile.holidayConfig,
        customHolidays: [...profile.holidayConfig.customHolidays, entry],
      },
    });
    setNewHolidayDate('');
    setNewHolidayName('');
  };

  const removeCustomHoliday = (idx: number) => {
    updateProfile({
      holidayConfig: {
        ...profile.holidayConfig,
        customHolidays: profile.holidayConfig.customHolidays.filter((_, i) => i !== idx),
      },
    });
  };

  const updateReq = (idx: number, patch: Partial<PiRequirementItem>) => {
    setDraft((prev) => {
      const next = prev.requirements.map((r, i) => {
        if (i !== idx) return r;
        const merged = { ...r, ...patch };
        merged.totalCost = Math.round((merged.quantity * merged.estimatedUnitPrice + Number.EPSILON) * 100) / 100;
        return merged;
      });
      return { ...prev, requirements: next };
    });
  };

  const addReq = () => {
    const item: PiRequirementItem = {
      id: `req_${Date.now()}`,
      group: 'materials',
      name: 'New Material / Equipment',
      specification: '',
      quantity: 1,
      unit: 'unit',
      estimatedUnitPrice: 0,
      totalCost: 0,
      supplierOrSource: 'User Entry',
      availability: 'TBD',
      location: draft.basicInfo.city || draft.basicInfo.location || '',
      priceDate: new Date().toISOString().slice(0, 10),
      confidence: 'medium',
      provenance: 'user_entered',
    };
    setDraft((prev) => ({ ...prev, requirements: [...prev.requirements, item] }));
  };

  const removeReq = (idx: number) => {
    setDraft((prev) => ({ ...prev, requirements: prev.requirements.filter((_, i) => i !== idx) }));
  };

  const updateRole = (idx: number, patch: Partial<PiWorkforceRole>) => {
    setDraft((prev) => {
      const next = prev.workforceRoles.map((r, i) => {
        if (i !== idx) return r;
        const merged = { ...r, ...patch };
        merged.totalCost = Math.round(merged.countRequired * merged.dailyWage * merged.durationDays);
        return merged;
      });
      return { ...prev, workforceRoles: next };
    });
  };

  const addRole = () => {
    const role: PiWorkforceRole = {
      id: `wf_${Date.now()}`,
      jobTitle: 'Site Technician',
      tier: 'mid',
      qualification: '',
      experience: '',
      countRequired: 1,
      dailyHours: profile.dailyWorkingHours,
      dailyWage: 0,
      monthlySalary: 0,
      expectedProductivityPct: 100,
      responsibilities: '',
      durationDays: 30,
      totalCost: 0,
      provenance: 'user_entered',
    };
    setDraft((prev) => ({ ...prev, workforceRoles: [...prev.workforceRoles, role] }));
  };

  const removeRole = (idx: number) => {
    setDraft((prev) => ({ ...prev, workforceRoles: prev.workforceRoles.filter((_, i) => i !== idx) }));
  };

  const validate = (): string | null => {
    if (!draft.basicInfo.projectName.trim()) return 'Project name is required.';
    if (
      draft.basicInfo.startDate &&
      draft.basicInfo.expectedCompletionDate &&
      draft.basicInfo.expectedCompletionDate < draft.basicInfo.startDate
    ) {
      return 'Expected completion date cannot be earlier than the project start date.';
    }
    if (profile.dailyWorkingHours < 1 || profile.dailyWorkingHours > 16) {
      return 'Daily working hours must be between 1 and 16.';
    }
    if (offerCfg.offeredPrice !== null && offerCfg.offeredPrice < 0) {
      return 'Client Offered Price cannot be negative.';
    }
    if (offerCfg.targetProfitMarginPct < 0 || offerCfg.targetProfitMarginPct > 85) {
      return 'Target profit margin must be between 0% and 85%.';
    }
    return null;
  };

  const handleSaveClick = async (forceConfirm = false) => {
    const err = validate();
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    if (isMaterialChange && !forceConfirm) {
      setConfirmMaterial(true);
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          basicInfo: draft.basicInfo,
          financialAssumptions: draft.financialAssumptions,
          requirements: draft.requirements,
          workforceRoles: draft.workforceRoles,
        },
        reason.trim() || 'Edited project configuration',
        isMaterialChange || changes.length >= 3
      );
      onClose();
    } catch (e) {
      setValidationError(e instanceof Error ? e.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const unitMult = offerUnitMultiplier(offerCfg.inputUnit);
  const displayOfferInput =
    offerCfg.offeredPrice === null ? '' : String(Number((offerCfg.offeredPrice / unitMult).toFixed(4)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl glass-card bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>Edit Project — {analysis.basicInfo.projectName}</span>
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              All changes recalculate Dashboard, Weather &amp; Holidays, Financials, Scenarios, Optimizations, and Charter automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/10"
            aria-label="Close Edit Project"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-navigation */}
        <div className="px-5 py-2.5 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap gap-1.5">
          {[
            { id: 'general' as EditTab, label: 'General & Specs', icon: Building2 },
            { id: 'schedule' as EditTab, label: 'Schedule & Calendar', icon: CalendarClock },
            { id: 'materials' as EditTab, label: `Materials & BoQ (${draft.requirements.length})`, icon: Package },
            { id: 'workforce' as EditTab, label: `Workforce (${draft.workforceRoles.length})`, icon: Users },
            { id: 'budget' as EditTab, label: 'Budget & Client Offer', icon: DollarSign },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {validationError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {tab === 'general' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <label className="block space-y-1 md:col-span-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Project Name *</span>
                <input
                  type="text"
                  value={draft.basicInfo.projectName}
                  onChange={(e) => updateBasic({ projectName: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Category</span>
                <select
                  value={draft.basicInfo.category}
                  onChange={(e) => updateBasic({ category: e.target.value as PiProjectCategory })}
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                >
                  {PI_CATEGORIES.map((c) => (
                    <option key={c} value={c} className="text-slate-900">{c}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Construction / Project Type</span>
                <input
                  type="text"
                  value={draft.basicInfo.projectType}
                  onChange={(e) => updateBasic({ projectType: e.target.value })}
                  placeholder="e.g., Commercial Plaza, Residential Villa"
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">City</span>
                <input
                  type="text"
                  value={draft.basicInfo.city}
                  onChange={(e) => updateBasic({ city: e.target.value, location: [e.target.value, draft.basicInfo.country].filter(Boolean).join(', ') })}
                  placeholder="e.g., Lahore"
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Province / State</span>
                <input
                  type="text"
                  value={draft.basicInfo.provinceState}
                  onChange={(e) => updateBasic({ provinceState: e.target.value })}
                  placeholder="e.g., Punjab"
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Country</span>
                <input
                  type="text"
                  value={draft.basicInfo.country}
                  onChange={(e) => updateBasic({ country: e.target.value, location: [draft.basicInfo.city, e.target.value].filter(Boolean).join(', ') })}
                  placeholder="e.g., Pakistan"
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Land / Construction Area</span>
                <input
                  type="text"
                  value={profile.landArea}
                  onChange={(e) => {
                    updateProfile({ landArea: e.target.value });
                    updateBasic({ projectSize: e.target.value });
                  }}
                  placeholder="e.g., 1 Kanal / 4,500 sq ft"
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Number of Floors (blank = unknown)</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={profile.floors ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    updateProfile({ floors: raw === '' ? null : Math.max(0, Number(raw)) });
                  }}
                  placeholder="Not specified"
                  className="w-full px-3 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Client Name</span>
                <input
                  type="text"
                  value={draft.basicInfo.client}
                  onChange={(e) => updateBasic({ client: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1 md:col-span-2 lg:col-span-3">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Project Description</span>
                <textarea
                  rows={2}
                  value={draft.basicInfo.description}
                  onChange={(e) => updateBasic({ description: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1 md:col-span-2 lg:col-span-3">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Scope of Work</span>
                <textarea
                  rows={2}
                  value={draft.basicInfo.scope}
                  onChange={(e) => updateBasic({ scope: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Site Conditions</span>
                <textarea
                  rows={2}
                  value={profile.siteConditions}
                  onChange={(e) => updateProfile({ siteConditions: e.target.value })}
                  placeholder="Soil, access road, drainage, utilities..."
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Client Requirements</span>
                <textarea
                  rows={2}
                  value={profile.clientRequirements}
                  onChange={(e) => updateProfile({ clientRequirements: e.target.value })}
                  placeholder="Quality grade, approvals, handover standards..."
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Technical Specifications</span>
                <textarea
                  rows={2}
                  value={profile.projectSpecifications}
                  onChange={(e) => updateProfile({ projectSpecifications: e.target.value })}
                  placeholder="Concrete PSI, steel grade, MEP specs..."
                  className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                />
              </label>
            </div>
          )}

          {tab === 'schedule' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Start Date</span>
                  <input
                    type="date"
                    value={draft.basicInfo.startDate}
                    onChange={(e) => updateBasic({ startDate: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Expected Completion Date</span>
                  <input
                    type="date"
                    value={draft.basicInfo.expectedCompletionDate}
                    onChange={(e) => updateBasic({ expectedCompletionDate: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Daily Working Hours</span>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    step={0.5}
                    value={profile.dailyWorkingHours}
                    onChange={(e) => updateProfile({ dailyWorkingHours: Number(e.target.value) || 8 })}
                    className="w-full px-3 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                  />
                </label>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-white/5 space-y-2">
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                  Weekly Working Days (rest days are deduplicated against holidays automatically)
                </div>
                <div className="flex flex-wrap gap-2">
                  {DAY_LABELS.map((lbl, idx) => {
                    const active = profile.weeklyWorkingDays.includes(idx);
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => toggleWorkDay(idx)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-white/15'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Ramadan Schedule Assumptions (User-Configurable)
                  </div>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={profile.ramadanConfig.enabled}
                      onChange={(e) =>
                        updateProfile({
                          ramadanConfig: { ...profile.ramadanConfig, enabled: e.target.checked },
                        })
                      }
                    />
                    <span>Enable Ramadan adjustment</span>
                  </label>
                </div>
                {profile.ramadanConfig.enabled && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Work Mode</span>
                      <select
                        value={profile.ramadanConfig.mode}
                        onChange={(e) =>
                          updateProfile({
                            ramadanConfig: {
                              ...profile.ramadanConfig,
                              mode: e.target.value as PiRamadanMode,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                      >
                        <option value="maintain" className="text-slate-900">Maintain Normal Hours</option>
                        <option value="reduced_hours" className="text-slate-900">Reduced Daily Hours</option>
                        <option value="shift_adjusted" className="text-slate-900">Shift Adjusted</option>
                        <option value="evening_shift" className="text-slate-900">Evening / Night Shift</option>
                        <option value="reschedule" className="text-slate-900">Reschedule Critical Work</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Ramadan Daily Hours</span>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        step={0.5}
                        value={profile.ramadanConfig.ramadanDailyHours}
                        onChange={(e) =>
                          updateProfile({
                            ramadanConfig: {
                              ...profile.ramadanConfig,
                              ramadanDailyHours: Number(e.target.value) || 6,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Observing Workforce %</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={profile.ramadanConfig.observingSharePct}
                        onChange={(e) =>
                          updateProfile({
                            ramadanConfig: {
                              ...profile.ramadanConfig,
                              observingSharePct: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Efficiency Assumption %</span>
                      <input
                        type="number"
                        min={30}
                        max={130}
                        value={profile.ramadanConfig.taskEfficiencyPct}
                        onChange={(e) =>
                          updateProfile({
                            ramadanConfig: {
                              ...profile.ramadanConfig,
                              taskEfficiencyPct: Number(e.target.value) || 100,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-white/5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Public &amp; Custom Holiday Calendar
                  </div>
                  <div className="flex items-center gap-3">
                    <select
                      value={profile.holidayConfig.countryCode}
                      onChange={(e) =>
                        updateProfile({
                          holidayConfig: { ...profile.holidayConfig, countryCode: e.target.value },
                        })
                      }
                      className="px-2.5 py-1 rounded-lg glass-input text-slate-950 dark:text-white"
                    >
                      <option value="PK" className="text-slate-900">Pakistan (2025–2029 Federal + Lunar)</option>
                      <option value="GENERIC" className="text-slate-900">Custom Holidays Only</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={profile.holidayConfig.includeProvincialHolidays}
                        onChange={(e) =>
                          updateProfile({
                            holidayConfig: {
                              ...profile.holidayConfig,
                              includeProvincialHolidays: e.target.checked,
                            },
                          })
                        }
                      />
                      <span>Include provincial</span>
                    </label>
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <input
                    type="date"
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                  <input
                    type="text"
                    value={newHolidayName}
                    onChange={(e) => setNewHolidayName(e.target.value)}
                    placeholder="Custom shutdown / holiday name"
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                  />
                  <select
                    value={newHolidayType}
                    onChange={(e) => setNewHolidayType(e.target.value as 'non_working' | 'partial')}
                    className="px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                  >
                    <option value="non_working" className="text-slate-900">Non-Working</option>
                    <option value="partial" className="text-slate-900">Half Day</option>
                  </select>
                  <button
                    type="button"
                    onClick={addCustomHoliday}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-blue-600 text-white font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
                {profile.holidayConfig.customHolidays.length > 0 && (
                  <div className="space-y-1">
                    {profile.holidayConfig.customHolidays.map((ch, i) => (
                      <div key={`${ch.date}_${i}`} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/70 dark:bg-white/10">
                        <span><strong>{ch.date}</strong> — {ch.name} ({ch.type.replace('_', ' ')})</span>
                        <button type="button" onClick={() => removeCustomHoliday(i)} className="text-rose-600 hover:underline">
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'materials' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-slate-600 dark:text-slate-300">
                  Edit material, equipment, and contractor quantities or unit prices ({curr}). Total recalculates live.
                </p>
                <button
                  type="button"
                  onClick={addReq}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100/80 dark:bg-white/5 text-left text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="p-2">Group</th>
                      <th className="p-2">Item Name</th>
                      <th className="p-2">Spec</th>
                      <th className="p-2 text-right">Qty</th>
                      <th className="p-2">Unit</th>
                      <th className="p-2 text-right">Unit Price</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                    {draft.requirements.map((r, i) => (
                      <tr key={r.id}>
                        <td className="p-1.5">
                          <select
                            value={r.group}
                            onChange={(e) => updateReq(i, { group: e.target.value as PiRequirementGroup })}
                            className="w-28 px-1.5 py-1 rounded glass-input text-slate-950 dark:text-white"
                          >
                            {PI_REQUIREMENT_GROUPS.map((g) => (
                              <option key={g.key} value={g.key} className="text-slate-900">{g.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={r.name}
                            onChange={(e) => updateReq(i, { name: e.target.value })}
                            className="w-full min-w-[140px] px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={r.specification}
                            onChange={(e) => updateReq(i, { specification: e.target.value })}
                            className="w-full min-w-[110px] px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={r.quantity}
                            onChange={(e) => updateReq(i, { quantity: Number(e.target.value) || 0 })}
                            className="w-20 px-2 py-1 rounded glass-input text-right tabular-nums text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={r.unit}
                            onChange={(e) => updateReq(i, { unit: e.target.value })}
                            className="w-16 px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={r.estimatedUnitPrice}
                            onChange={(e) => updateReq(i, { estimatedUnitPrice: Number(e.target.value) || 0 })}
                            className="w-24 px-2 py-1 rounded glass-input text-right tabular-nums text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-2 text-right font-semibold tabular-nums whitespace-nowrap">
                          {formatPiCurrency(r.totalCost, curr)}
                        </td>
                        <td className="p-1.5">
                          <button type="button" onClick={() => removeReq(i)} className="text-slate-400 hover:text-rose-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'workforce' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-slate-600 dark:text-slate-300">
                  Adjust headcount, daily wages, and role duration ({curr}). Changes propagate to Workforce Scenarios and Cost totals.
                </p>
                <button
                  type="button"
                  onClick={addRole}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Role
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100/80 dark:bg-white/5 text-left text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="p-2">Job Title</th>
                      <th className="p-2">Tier</th>
                      <th className="p-2 text-right">Count</th>
                      <th className="p-2 text-right">Daily Wage</th>
                      <th className="p-2 text-right">Days</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                    {draft.workforceRoles.map((w, i) => (
                      <tr key={w.id}>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={w.jobTitle}
                            onChange={(e) => updateRole(i, { jobTitle: e.target.value })}
                            className="w-full min-w-[150px] px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            value={w.tier}
                            onChange={(e) => updateRole(i, { tier: e.target.value as PiWorkforceRole['tier'] })}
                            className="px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                          >
                            <option value="senior" className="text-slate-900">Senior</option>
                            <option value="mid" className="text-slate-900">Mid</option>
                            <option value="junior" className="text-slate-900">Junior</option>
                            <option value="general" className="text-slate-900">General</option>
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            value={w.countRequired}
                            onChange={(e) => updateRole(i, { countRequired: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-16 px-2 py-1 rounded glass-input text-right tabular-nums text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={w.dailyWage}
                            onChange={(e) => updateRole(i, { dailyWage: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-24 px-2 py-1 rounded glass-input text-right tabular-nums text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            value={w.durationDays}
                            onChange={(e) => updateRole(i, { durationDays: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-16 px-2 py-1 rounded glass-input text-right tabular-nums text-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="p-2 text-right font-semibold tabular-nums whitespace-nowrap">
                          {formatPiCurrency(w.totalCost, curr)}
                        </td>
                        <td className="p-1.5">
                          <button type="button" onClick={() => removeRole(i)} className="text-slate-400 hover:text-rose-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'budget' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-500/30 space-y-3">
                <div className="font-semibold text-slate-950 dark:text-white">
                  Client Maximum Offered Price &amp; Contract Status
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">Currency</span>
                    <select
                      value={draft.financialAssumptions.currency}
                      onChange={(e) => {
                        updateFin({ currency: e.target.value });
                        updateBasic({ currency: e.target.value });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                    >
                      {PI_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code} className="text-slate-900">{c.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">Input Unit</span>
                    <select
                      value={offerCfg.inputUnit}
                      onChange={(e) => updateOffer({ inputUnit: e.target.value as PiOfferInputUnit })}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                    >
                      <option value="rupees" className="text-slate-900">Full Amount ({curr})</option>
                      <option value="thousands" className="text-slate-900">Thousands (×1,000)</option>
                      <option value="lakhs" className="text-slate-900">Lakhs (×100,000)</option>
                      <option value="crores" className="text-slate-900">Crores (×10,000,000)</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">
                      Offered Price (blank = Not Entered)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={displayOfferInput}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        updateOffer({
                          offeredPrice: raw === '' ? null : Math.max(0, Number(raw) * unitMult),
                        });
                      }}
                      placeholder="Not entered"
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">Tax Mode</span>
                    <select
                      value={offerCfg.taxMode}
                      onChange={(e) => updateOffer({ taxMode: e.target.value as 'exclusive' | 'inclusive' })}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
                    >
                      <option value="exclusive" className="text-slate-900">Tax Exclusive</option>
                      <option value="inclusive" className="text-slate-900">Tax Inclusive</option>
                    </select>
                  </label>
                </div>
                {offerCfg.offeredPrice !== null && (
                  <div className="text-[11px] text-blue-800 dark:text-blue-200 tabular-nums">
                    Stored offer: <strong>{formatPiCurrency(offerCfg.offeredPrice, curr)}</strong> ({formatSouthAsianUnit(offerCfg.offeredPrice, curr)})
                  </div>
                )}
                <div className="flex flex-wrap gap-4 text-[11px]">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={offerCfg.isApprovedContract}
                      onChange={(e) => updateOffer({ isApprovedContract: e.target.checked })}
                    />
                    <span>Approved signed contract (unchecked = indicative offer only)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={offerCfg.includeWeatherRamadanHolidayCosts}
                      onChange={(e) => updateOffer({ includeWeatherRamadanHolidayCosts: e.target.checked })}
                    />
                    <span>Include weather / Ramadan / holiday costs</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={offerCfg.includeRiskExposure}
                      onChange={(e) => updateOffer({ includeRiskExposure: e.target.checked })}
                    />
                    <span>Include weighted risk exposure</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Target Margin (%)', val: offerCfg.targetProfitMarginPct, set: (v: number) => updateOffer({ targetProfitMarginPct: v }) },
                  { label: 'Min. Margin (%)', val: offerCfg.minAcceptableMarginPct, set: (v: number) => updateOffer({ minAcceptableMarginPct: v }) },
                  { label: 'Admin Overhead (%)', val: draft.financialAssumptions.adminPercent, set: (v: number) => updateFin({ adminPercent: v }) },
                  { label: 'Taxes (%)', val: draft.financialAssumptions.taxPercent, set: (v: number) => updateFin({ taxPercent: v }) },
                  { label: 'Contingency (%)', val: draft.financialAssumptions.contingencyPercent, set: (v: number) => updateFin({ contingencyPercent: v }) },
                  { label: `Mitigation / Disrupted Day (${curr})`, val: profile.weatherAssumptions.mitigationCostPerDisruptedDay, set: (v: number) => updateProfile({ weatherAssumptions: { ...profile.weatherAssumptions, mitigationCostPerDisruptedDay: v } }) },
                  { label: `Daily Delay Overhead (${curr})`, val: profile.weatherAssumptions.dailyOverheadOnDelay, set: (v: number) => updateProfile({ weatherAssumptions: { ...profile.weatherAssumptions, dailyOverheadOnDelay: v } }) },
                  { label: `Equipment Standby / Day (${curr})`, val: profile.weatherAssumptions.dailyEquipmentStandbyCost, set: (v: number) => updateProfile({ weatherAssumptions: { ...profile.weatherAssumptions, dailyEquipmentStandbyCost: v } }) },
                ].map((f) => (
                  <label key={f.label} className="block space-y-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">{f.label}</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={f.val}
                      onChange={(e) => f.set(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input tabular-nums text-slate-950 dark:text-white"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Before -> After Impact Preview */}
          <div className="p-3.5 rounded-xl bg-slate-100/90 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-white">
                Before → After Impact Preview {changes.length > 0 ? `(${changes.length} changed)` : '(no edits yet)'}
              </div>
              {isMaterialChange && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-semibold">
                  Material Change — Saves New Baseline Snapshot
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] tabular-nums">
              <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-800/70">
                <div className="text-slate-500">Est. Delivery Cost</div>
                <div className="flex items-center gap-1.5 font-semibold text-slate-950 dark:text-white mt-0.5">
                  <span>{formatPiCurrency(beforeBundle.offerFeasibility.totalExpectedDeliveryCost, curr)}</span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <span>{formatPiCurrency(afterBundle.offerFeasibility.totalExpectedDeliveryCost, curr)}</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-800/70">
                <div className="text-slate-500">Weather-Adjusted Duration</div>
                <div className="flex items-center gap-1.5 font-semibold text-slate-950 dark:text-white mt-0.5">
                  <span>{durBefore}d</span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <span>{durAfter}d ({durDelta >= 0 ? `+${durDelta}` : durDelta}d)</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-800/70">
                <div className="text-slate-500">Offer Feasibility Verdict</div>
                <div className="font-semibold text-slate-950 dark:text-white mt-0.5 truncate">
                  {afterBundle.offerFeasibility.status}
                </div>
              </div>
            </div>
            {changes.length > 0 && (
              <div className="text-[10px] text-slate-600 dark:text-slate-300">
                <strong>Changed fields:</strong> {changes.join(', ')}
              </div>
            )}
          </div>

          {confirmMaterial && (
            <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/45 text-amber-950 dark:text-amber-100 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>Confirm Material Baseline Update</span>
              </div>
              <p className="text-[11px]">
                These edits change delivery cost by {costDeltaPct.toFixed(1)}%, duration by {durDelta} day(s), or offer feasibility status. A new immutable version snapshot (v{analysis.currentVersion + 1}) will be recorded.
              </p>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for baseline change"
                className="w-full px-2.5 py-1.5 rounded-lg glass-input text-slate-950 dark:text-white"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-900/80">
          <button
            type="button"
            onClick={() => {
              setDraft(buildInitialDraft(analysis));
              setConfirmMaterial(false);
              setValidationError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-200/60 dark:hover:bg-white/10"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Unsaved Changes</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || changes.length === 0}
              onClick={() => void handleSaveClick(confirmMaterial)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving…' : confirmMaterial ? 'Confirm & Save New Baseline' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
