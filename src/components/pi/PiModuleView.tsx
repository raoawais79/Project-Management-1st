import {
  AlertTriangle,
  BarChart3,
  Brain,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Cloud,
  FileText,
  Globe,
  LayoutDashboard,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingDown,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PiComputedBundle,
  PiProjectAnalysis,
  PiSummaryStats,
} from '../../types/projectIntelligence';
import { api } from '../../utils/api';
import {
  deletePiAnalysisFromFirestore,
  loadPiAnalysesFromFirestore,
  savePiAnalysisToFirestore,
} from '../../utils/firestoreSync';
import { computeAnalysisBundle } from '../../utils/piBundle';
import { formatPiCurrency } from '../../utils/piCatalog';
import { useRegisterExportDatasets } from '../ExportProvider';
import { useFirebaseAuth } from '../FirebaseAuthProvider';
import { PiCharterApprovalTab } from './PiCharterApprovalTab';
import { PiCreateWizard } from './PiCreateWizard';
import { PiDashboardTab } from './PiDashboardTab';
import { PiEditProjectModal } from './PiEditProjectModal';
import { PiFinancialsTab } from './PiFinancialsTab';
import { PiLocationWeatherTab } from './PiLocationWeatherTab';
import { PiOptimizationsTab } from './PiOptimizationsTab';
import { PiRequirementsMarketTab } from './PiRequirementsMarketTab';
import { PiRisksTab } from './PiRisksTab';
import { PiScenariosTab } from './PiScenariosTab';
import { PiScheduleTab } from './PiScheduleTab';
import { PiWorkforceTab } from './PiWorkforceTab';

type PiTabId =
  | 'dashboard'
  | 'requirements'
  | 'financials'
  | 'workforce'
  | 'schedule'
  | 'location'
  | 'risks'
  | 'scenarios'
  | 'optimizations'
  | 'charter';

interface PiModuleViewProps {
  defaultOwner: string;
  openWizardSignal?: number;
  onStatsChange?: (stats: PiSummaryStats) => void;
  onRefreshWorkspace?: () => Promise<void>;
  onOpenTransferredBase?: (baseId: string) => void;
}

const TABS: Array<{ id: PiTabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'requirements', label: 'Requirements & Market', icon: Globe },
  { id: 'financials', label: 'Financials', icon: Calculator },
  { id: 'workforce', label: 'Workforce (3)', icon: Users },
  { id: 'schedule', label: 'Schedule & CPM', icon: CalendarClock },
  { id: 'location', label: 'Weather & Location', icon: MapPin },
  { id: 'risks', label: 'Risks & Prevention', icon: ShieldAlert },
  { id: 'scenarios', label: 'Scenarios & MC', icon: BarChart3 },
  { id: 'optimizations', label: 'Optimizations', icon: TrendingDown },
  { id: 'charter', label: 'Charter & Approval', icon: FileText },
];

export function PiModuleView({
  defaultOwner,
  openWizardSignal = 0,
  onStatsChange,
  onRefreshWorkspace,
  onOpenTransferredBase,
}: PiModuleViewProps) {
  const [analyses, setAnalyses] = useState<PiProjectAnalysis[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<PiTabId>('dashboard');
  const [loading, setLoading] = useState(true);
  const [showWizard, setShowWizard] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { user, authReady } = useFirebaseAuth();
  const [cloudStatus, setCloudStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');

  const patchTimerRef = useRef<number | null>(null);
  const lastWizardSignalRef = useRef<number>(openWizardSignal);

  const mirrorPiToCloud = useCallback(
    async (analysis: PiProjectAnalysis) => {
      if (!authReady || !user?.uid) return;
      setCloudStatus('syncing');
      try {
        await savePiAnalysisToFirestore(user.uid, analysis);
        setCloudStatus('synced');
      } catch (err) {
        console.error('PI Firestore sync failed:', err);
        setCloudStatus('error');
      }
    },
    [authReady, user?.uid]
  );

  const deletePiFromCloud = useCallback(
    async (analysisId: string) => {
      if (!authReady || !user?.uid) return;
      try {
        await deletePiAnalysisFromFirestore(user.uid, analysisId);
      } catch (err) {
        console.error('PI Firestore delete failed:', err);
      }
    },
    [authReady, user?.uid]
  );

  const loadAnalyses = useCallback(
    async (preferId?: string) => {
      try {
        const res = await api.get<{ stats: PiSummaryStats; analyses: PiProjectAnalysis[] }>(
          '/api/pi/analyses'
        );
        let merged = res.analyses;

        if (authReady && user?.uid) {
          setCloudStatus('syncing');
          try {
            const cloudList = await loadPiAnalysesFromFirestore(user.uid);
            const mergedMap = new Map<string, PiProjectAnalysis>();
            for (const item of res.analyses) mergedMap.set(item.id, item);

            for (const cItem of cloudList) {
              const local = mergedMap.get(cItem.id);
              const localTs = local ? Date.parse(local.updatedAt || '') || 0 : -1;
              const cloudTs = Date.parse(cItem.updatedAt || '') || 0;
              if (!local || cloudTs > localTs) {
                mergedMap.set(cItem.id, cItem);
                // Hydrate backend so server-side exports & AI routes have the latest doc
                await api
                  .post('/api/pi/analyses/import', { analysis: cItem })
                  .catch(() => null);
              }
            }

            // Push any local-only or newer local records up to Firestore
            const cloudMap = new Map(cloudList.map((c) => [c.id, c]));
            for (const local of res.analyses) {
              const cloud = cloudMap.get(local.id);
              const localTs = Date.parse(local.updatedAt || '') || 0;
              const cloudTs = cloud ? Date.parse(cloud.updatedAt || '') || 0 : -1;
              if (!cloud || localTs > cloudTs) {
                await savePiAnalysisToFirestore(user.uid, local).catch(() => null);
              }
            }

            merged = Array.from(mergedMap.values());
            setCloudStatus('synced');
          } catch (cloudErr) {
            console.error('PI Firestore load/merge failed:', cloudErr);
            setCloudStatus('error');
          }
        } else {
          setCloudStatus('local');
        }

        setAnalyses(merged);
        setSelectedId((cur) => {
          if (preferId && merged.some((a) => a.id === preferId)) return preferId;
          if (cur && merged.some((a) => a.id === cur)) return cur;
          return merged[0]?.id || '';
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load AI Project Intelligence.');
      } finally {
        setLoading(false);
      }
    },
    [authReady, user?.uid]
  );

  const stats: PiSummaryStats = useMemo(
    () => ({
      totalAnalyses: analyses.length,
      draftProposals: analyses.filter((a) => a.status === 'draft').length,
      pendingApprovals: analyses.filter((a) => a.status === 'pending_approval').length,
      approvedProjects: analyses.filter((a) => a.status === 'approved').length,
    }),
    [analyses]
  );

  useEffect(() => {
    if (!loading) {
      onStatsChange?.(stats);
    }
  }, [loading, stats, onStatsChange]);

  useEffect(() => {
    void loadAnalyses();
  }, [loadAnalyses]);

  useEffect(() => {
    if (openWizardSignal > lastWizardSignalRef.current) {
      lastWizardSignalRef.current = openWizardSignal;
      setShowWizard(true);
    }
  }, [openWizardSignal]);

  const activeAnalysis = useMemo(
    () => analyses.find((a) => a.id === selectedId) || null,
    [analyses, selectedId]
  );

  const computed: PiComputedBundle | null = useMemo(
    () => (activeAnalysis ? computeAnalysisBundle(activeAnalysis) : null),
    [activeAnalysis]
  );

  // Register active analysis datasets with the Global Export System automatically
  const exportDatasets = useMemo(() => {
    if (!activeAnalysis || !computed) return [];
    const reqRows = activeAnalysis.requirements.map((r) => ({
      id: r.id,
      values: {
        group: r.group,
        name: r.name,
        spec: r.specification,
        qty: r.quantity,
        unit: r.unit,
        unitPrice: r.estimatedUnitPrice,
        total: r.totalCost,
        provenance: r.provenance,
        source: r.supplierOrSource,
      },
    }));
    const riskRows = activeAnalysis.risks.map((r) => ({
      id: r.id,
      values: {
        code: r.code,
        category: r.category,
        title: r.title,
        probability: r.probability,
        impact: r.impact,
        score: r.riskScore,
        priority: r.priority,
        exposure: r.financialExposure,
        mitigation: r.preventiveMeasures,
      },
    }));
    return [
      {
        id: `pi_reqs_${activeAnalysis.id}`,
        name: `${activeAnalysis.basicInfo.projectName} — Requirements & BoQ`,
        description: 'Universal project requirements with market pricing and provenance',
        sourcePage: 'AI Project Intelligence',
        columns: [
          { key: 'group', label: 'Group', type: 'text' as const },
          { key: 'name', label: 'Item', type: 'text' as const },
          { key: 'spec', label: 'Specification', type: 'text' as const },
          { key: 'qty', label: 'Qty', type: 'number' as const },
          { key: 'unit', label: 'Unit', type: 'text' as const },
          { key: 'unitPrice', label: 'Unit Price', type: 'number' as const },
          { key: 'total', label: 'Total', type: 'number' as const },
          { key: 'provenance', label: 'Provenance', type: 'text' as const },
          { key: 'source', label: 'Supplier/Source', type: 'text' as const },
        ],
        defaultSelectedColumns: ['group', 'name', 'qty', 'unit', 'unitPrice', 'total', 'provenance'],
        currentPageRows: reqRows,
        filteredRows: reqRows,
        selectedRows: [],
        allRows: reqRows,
        authorized: true,
      },
      {
        id: `pi_risks_${activeAnalysis.id}`,
        name: `${activeAnalysis.basicInfo.projectName} — Risk Register`,
        description: 'Probability x Impact risk register and mitigation plans',
        sourcePage: 'AI Project Intelligence',
        columns: [
          { key: 'code', label: 'Code', type: 'text' as const },
          { key: 'category', label: 'Category', type: 'text' as const },
          { key: 'title', label: 'Risk', type: 'text' as const },
          { key: 'probability', label: 'Probability', type: 'number' as const },
          { key: 'impact', label: 'Impact', type: 'number' as const },
          { key: 'score', label: 'Score', type: 'number' as const },
          { key: 'priority', label: 'Priority', type: 'text' as const },
          { key: 'exposure', label: 'Exposure', type: 'number' as const },
          { key: 'mitigation', label: 'Mitigation', type: 'text' as const },
        ],
        defaultSelectedColumns: ['code', 'category', 'title', 'score', 'priority', 'exposure', 'mitigation'],
        currentPageRows: riskRows,
        filteredRows: riskRows,
        selectedRows: [],
        allRows: riskRows,
        authorized: true,
      },
      {
        id: `pi_impact_monthly_${activeAnalysis.id}`,
        name: `${activeAnalysis.basicInfo.projectName} — Construction Impact (Monthly)`,
        description: 'Monthly weather, Ramadan, holiday, productive hours, and delay impact report',
        sourcePage: 'AI Project Intelligence',
        columns: [
          { key: 'label', label: 'Month', type: 'text' as const },
          { key: 'avgTempC', label: 'Avg Temp (C)', type: 'number' as const },
          { key: 'precipMm', label: 'Rain (mm)', type: 'number' as const },
          { key: 'weatherRiskLevel', label: 'Weather Risk', type: 'text' as const },
          { key: 'workingDays', label: 'Working Days', type: 'number' as const },
          { key: 'ramadanDaysInMonth', label: 'Ramadan Days', type: 'number' as const },
          { key: 'holidays', label: 'Holidays', type: 'text' as const },
          { key: 'availableProductiveHours', label: 'Avail. Hours', type: 'number' as const },
          { key: 'estimatedDelayDays', label: 'Est. Delay (d)', type: 'number' as const },
          { key: 'additionalCost', label: 'Add. Cost', type: 'number' as const },
          { key: 'recommendedAction', label: 'Recommended Action', type: 'text' as const },
        ],
        defaultSelectedColumns: [
          'label',
          'avgTempC',
          'precipMm',
          'weatherRiskLevel',
          'workingDays',
          'ramadanDaysInMonth',
          'holidays',
          'estimatedDelayDays',
          'additionalCost',
        ],
        currentPageRows: computed.constructionImpact.monthlyBreakdown.map((m) => ({
          id: m.monthKey,
          values: {
            label: m.label,
            avgTempC: m.avgTempC ?? '',
            precipMm: m.precipMm ?? '',
            weatherRiskLevel: m.weatherRiskLevel,
            workingDays: m.workingDays,
            ramadanDaysInMonth: m.ramadanDaysInMonth,
            holidays: m.holidaysInMonth.join('; '),
            availableProductiveHours: m.availableProductiveHours,
            estimatedDelayDays: m.estimatedDelayDays,
            additionalCost: m.additionalCost,
            recommendedAction: m.recommendedAction,
          },
        })),
        filteredRows: computed.constructionImpact.monthlyBreakdown.map((m) => ({
          id: m.monthKey,
          values: {
            label: m.label,
            avgTempC: m.avgTempC ?? '',
            precipMm: m.precipMm ?? '',
            weatherRiskLevel: m.weatherRiskLevel,
            workingDays: m.workingDays,
            ramadanDaysInMonth: m.ramadanDaysInMonth,
            holidays: m.holidaysInMonth.join('; '),
            availableProductiveHours: m.availableProductiveHours,
            estimatedDelayDays: m.estimatedDelayDays,
            additionalCost: m.additionalCost,
            recommendedAction: m.recommendedAction,
          },
        })),
        selectedRows: [],
        allRows: computed.constructionImpact.monthlyBreakdown.map((m) => ({
          id: m.monthKey,
          values: {
            label: m.label,
            avgTempC: m.avgTempC ?? '',
            precipMm: m.precipMm ?? '',
            weatherRiskLevel: m.weatherRiskLevel,
            workingDays: m.workingDays,
            ramadanDaysInMonth: m.ramadanDaysInMonth,
            holidays: m.holidaysInMonth.join('; '),
            availableProductiveHours: m.availableProductiveHours,
            estimatedDelayDays: m.estimatedDelayDays,
            additionalCost: m.additionalCost,
            recommendedAction: m.recommendedAction,
          },
        })),
        authorized: true,
      },
      {
        id: `pi_holidays_${activeAnalysis.id}`,
        name: `${activeAnalysis.basicInfo.projectName} — Holidays & Ramadan Calendar`,
        description: 'Deduplicated public, provisional lunar, provincial, and custom shutdown holidays',
        sourcePage: 'AI Project Intelligence',
        columns: [
          { key: 'date', label: 'Date', type: 'text' as const },
          { key: 'name', label: 'Holiday Name', type: 'text' as const },
          { key: 'category', label: 'Category', type: 'text' as const },
          { key: 'status', label: 'Confirmation', type: 'text' as const },
          { key: 'active', label: 'Active', type: 'text' as const },
          { key: 'hoursAvailable', label: 'Hours Avail.', type: 'number' as const },
          { key: 'sourceNote', label: 'Source / Note', type: 'text' as const },
        ],
        defaultSelectedColumns: ['date', 'name', 'category', 'status', 'active', 'hoursAvailable'],
        currentPageRows: computed.constructionImpact.holidays.map((h) => ({
          id: `${h.date}_${h.name}`,
          values: {
            date: h.date,
            name: h.name,
            category: h.category,
            status: h.provisional ? 'Provisional Lunar' : 'Fixed',
            active: h.active ? 'Yes' : 'Disabled',
            hoursAvailable: h.hoursAvailable,
            sourceNote: h.sourceNote,
          },
        })),
        filteredRows: computed.constructionImpact.holidays.map((h) => ({
          id: `${h.date}_${h.name}`,
          values: {
            date: h.date,
            name: h.name,
            category: h.category,
            status: h.provisional ? 'Provisional Lunar' : 'Fixed',
            active: h.active ? 'Yes' : 'Disabled',
            hoursAvailable: h.hoursAvailable,
            sourceNote: h.sourceNote,
          },
        })),
        selectedRows: [],
        allRows: computed.constructionImpact.holidays.map((h) => ({
          id: `${h.date}_${h.name}`,
          values: {
            date: h.date,
            name: h.name,
            category: h.category,
            status: h.provisional ? 'Provisional Lunar' : 'Fixed',
            active: h.active ? 'Yes' : 'Disabled',
            hoursAvailable: h.hoursAvailable,
            sourceNote: h.sourceNote,
          },
        })),
        authorized: true,
      },
      {
        id: `pi_offer_feas_${activeAnalysis.id}`,
        name: `${activeAnalysis.basicInfo.projectName} — Client Offer Feasibility`,
        description: 'Client Offer vs. Total Delivery Cost A–M feasibility summary',
        sourcePage: 'AI Project Intelligence',
        columns: [
          { key: 'ref', label: 'Ref', type: 'text' as const },
          { key: 'metric', label: 'Metric', type: 'text' as const },
          { key: 'value', label: 'Value', type: 'text' as const },
        ],
        defaultSelectedColumns: ['ref', 'metric', 'value'],
        currentPageRows: [
          { id: 'A', values: { ref: 'A', metric: 'Client Offered Price', value: computed.offerFeasibility.clientOfferedPrice ?? 'Not Entered' } },
          { id: 'B', values: { ref: 'B', metric: 'Base Estimated Cost', value: computed.offerFeasibility.baseEstimatedCost } },
          { id: 'C', values: { ref: 'C', metric: 'Weather/Ramadan/Holiday Cost', value: computed.offerFeasibility.weatherRamadanHolidayCost } },
          { id: 'D', values: { ref: 'D', metric: 'Contingency Reserve', value: computed.offerFeasibility.contingencyAmount } },
          { id: 'E', values: { ref: 'E', metric: 'Total Expected Delivery Cost', value: computed.offerFeasibility.totalExpectedDeliveryCost } },
          { id: 'F', values: { ref: 'F', metric: 'Expected Profit / Loss', value: computed.offerFeasibility.expectedProfit ?? 'Awaiting Offer' } },
          { id: 'G', values: { ref: 'G', metric: 'Profit Margin %', value: computed.offerFeasibility.profitMarginPct ?? 'N/A' } },
          { id: 'H', values: { ref: 'H', metric: 'Return on Cost %', value: computed.offerFeasibility.returnOnCostPct ?? 'N/A' } },
          { id: 'I', values: { ref: 'I', metric: 'Break-Even Price', value: computed.offerFeasibility.breakEvenPrice } },
          { id: 'J', values: { ref: 'J', metric: 'Minimum Acceptable Price', value: computed.offerFeasibility.minimumAcceptablePrice } },
          { id: 'K', values: { ref: 'K', metric: 'Offer Gap', value: computed.offerFeasibility.offerGap ?? 'N/A' } },
          { id: 'L', values: { ref: 'L', metric: 'Required Cost Reduction', value: computed.offerFeasibility.requiredCostReduction ?? 'N/A' } },
          { id: 'M', values: { ref: 'M', metric: 'Feasibility Status', value: computed.offerFeasibility.status } },
        ],
        filteredRows: [
          { id: 'A', values: { ref: 'A', metric: 'Client Offered Price', value: computed.offerFeasibility.clientOfferedPrice ?? 'Not Entered' } },
          { id: 'B', values: { ref: 'B', metric: 'Base Estimated Cost', value: computed.offerFeasibility.baseEstimatedCost } },
          { id: 'C', values: { ref: 'C', metric: 'Weather/Ramadan/Holiday Cost', value: computed.offerFeasibility.weatherRamadanHolidayCost } },
          { id: 'D', values: { ref: 'D', metric: 'Contingency Reserve', value: computed.offerFeasibility.contingencyAmount } },
          { id: 'E', values: { ref: 'E', metric: 'Total Expected Delivery Cost', value: computed.offerFeasibility.totalExpectedDeliveryCost } },
          { id: 'F', values: { ref: 'F', metric: 'Expected Profit / Loss', value: computed.offerFeasibility.expectedProfit ?? 'Awaiting Offer' } },
          { id: 'G', values: { ref: 'G', metric: 'Profit Margin %', value: computed.offerFeasibility.profitMarginPct ?? 'N/A' } },
          { id: 'H', values: { ref: 'H', metric: 'Return on Cost %', value: computed.offerFeasibility.returnOnCostPct ?? 'N/A' } },
          { id: 'I', values: { ref: 'I', metric: 'Break-Even Price', value: computed.offerFeasibility.breakEvenPrice } },
          { id: 'J', values: { ref: 'J', metric: 'Minimum Acceptable Price', value: computed.offerFeasibility.minimumAcceptablePrice } },
          { id: 'K', values: { ref: 'K', metric: 'Offer Gap', value: computed.offerFeasibility.offerGap ?? 'N/A' } },
          { id: 'L', values: { ref: 'L', metric: 'Required Cost Reduction', value: computed.offerFeasibility.requiredCostReduction ?? 'N/A' } },
          { id: 'M', values: { ref: 'M', metric: 'Feasibility Status', value: computed.offerFeasibility.status } },
        ],
        selectedRows: [],
        allRows: [
          { id: 'A', values: { ref: 'A', metric: 'Client Offered Price', value: computed.offerFeasibility.clientOfferedPrice ?? 'Not Entered' } },
          { id: 'B', values: { ref: 'B', metric: 'Base Estimated Cost', value: computed.offerFeasibility.baseEstimatedCost } },
          { id: 'C', values: { ref: 'C', metric: 'Weather/Ramadan/Holiday Cost', value: computed.offerFeasibility.weatherRamadanHolidayCost } },
          { id: 'D', values: { ref: 'D', metric: 'Contingency Reserve', value: computed.offerFeasibility.contingencyAmount } },
          { id: 'E', values: { ref: 'E', metric: 'Total Expected Delivery Cost', value: computed.offerFeasibility.totalExpectedDeliveryCost } },
          { id: 'F', values: { ref: 'F', metric: 'Expected Profit / Loss', value: computed.offerFeasibility.expectedProfit ?? 'Awaiting Offer' } },
          { id: 'G', values: { ref: 'G', metric: 'Profit Margin %', value: computed.offerFeasibility.profitMarginPct ?? 'N/A' } },
          { id: 'H', values: { ref: 'H', metric: 'Return on Cost %', value: computed.offerFeasibility.returnOnCostPct ?? 'N/A' } },
          { id: 'I', values: { ref: 'I', metric: 'Break-Even Price', value: computed.offerFeasibility.breakEvenPrice } },
          { id: 'J', values: { ref: 'J', metric: 'Minimum Acceptable Price', value: computed.offerFeasibility.minimumAcceptablePrice } },
          { id: 'K', values: { ref: 'K', metric: 'Offer Gap', value: computed.offerFeasibility.offerGap ?? 'N/A' } },
          { id: 'L', values: { ref: 'L', metric: 'Required Cost Reduction', value: computed.offerFeasibility.requiredCostReduction ?? 'N/A' } },
          { id: 'M', values: { ref: 'M', metric: 'Feasibility Status', value: computed.offerFeasibility.status } },
        ],
        authorized: true,
      },
    ];
  }, [activeAnalysis, computed]);
  useRegisterExportDatasets('ai_project_intelligence', exportDatasets);

  const applyUpdatedAnalysis = (updated: PiProjectAnalysis, syncToCloud = false) => {
    setAnalyses((prev) => {
      const exists = prev.some((a) => a.id === updated.id);
      return exists
        ? prev.map((a) => (a.id === updated.id ? updated : a))
        : [...prev, updated];
    });
    if (syncToCloud) {
      void mirrorPiToCloud(updated);
    }
  };

  const handleSavePatch = async (
    patch: Partial<PiProjectAnalysis>,
    reason?: string,
    createVersion = false
  ) => {
    if (!activeAnalysis) return;
    // Optimistically update local state so deterministic charts/KPIs feel instant
    const optimistic: PiProjectAnalysis = {
      ...activeAnalysis,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    applyUpdatedAnalysis(optimistic);

    if (patchTimerRef.current) window.clearTimeout(patchTimerRef.current);
    const delay = createVersion || reason ? 0 : 450;
    patchTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await api.patch<{ analysis: PiProjectAnalysis }>(
          `/api/pi/analyses/${activeAnalysis.id}`,
          { patch, reason, createVersion }
        );
        applyUpdatedAnalysis(res.analysis, true);
        if (createVersion) {
          setNotice(`Saved new baseline snapshot v${res.analysis.currentVersion}.`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save changes.');
      }
    }, delay);
  };

  const handleGenerateAi = async (targetId?: string) => {
    const id = targetId || activeAnalysis?.id;
    if (!id) return;
    setBusyAction('generate');
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ analysis: PiProjectAnalysis }>(
        `/api/pi/analyses/${id}/generate`
      );
      applyUpdatedAnalysis(res.analysis, true);
      setNotice('AI feasibility analysis completed. Review line items and refresh live market & weather data to ground assumptions.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshMarket = async () => {
    if (!activeAnalysis) return;
    setBusyAction('market');
    setError(null);
    try {
      const res = await api.post<{ analysis: PiProjectAnalysis }>(
        `/api/pi/analyses/${activeAnalysis.id}/refresh-market`
      );
      applyUpdatedAnalysis(res.analysis, true);
      setNotice(`Updated regional market intelligence (${res.analysis.marketCitations.length} grounded web sources).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Market refresh failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshFx = async (currency: string) => {
    if (!activeAnalysis) return;
    setBusyAction('fx');
    setError(null);
    try {
      const res = await api.post<{
        fx: { rateToUsd: number; source: string; note?: string };
        analysis: PiProjectAnalysis;
      }>(`/api/pi/analyses/${activeAnalysis.id}/refresh-fx`, { currency });
      applyUpdatedAnalysis(res.analysis, true);
      setNotice(
        res.fx.note || `Updated live FX rate: 1 USD = ${res.fx.rateToUsd} ${currency} (${res.fx.source}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'FX refresh failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshLocation = async (query?: string) => {
    if (!activeAnalysis) return;
    setBusyAction('location');
    setError(null);
    try {
      const res = await api.post<{ analysis: PiProjectAnalysis }>(
        `/api/pi/analyses/${activeAnalysis.id}/refresh-location`,
        { locationQuery: query }
      );
      applyUpdatedAnalysis(res.analysis, true);
      setNotice('Refreshed live Open-Meteo weather forecast, historical climate baseline, and regional guidance.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Location & weather refresh failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateCharter = async () => {
    if (!activeAnalysis) return;
    setBusyAction('charter');
    setError(null);
    try {
      const res = await api.post<{ analysis: PiProjectAnalysis }>(
        `/api/pi/analyses/${activeAnalysis.id}/charter`
      );
      applyUpdatedAnalysis(res.analysis, true);
      setNotice('Generated formal 23-section Project Charter ready for review and export.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Charter generation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitProposal = async (status: 'draft' | 'pending_approval') => {
    if (!activeAnalysis) return;
    setBusyAction('proposal');
    setError(null);
    try {
      const res = await api.post<{ analysis: PiProjectAnalysis }>(
        `/api/pi/analyses/${activeAnalysis.id}/submit-proposal`,
        { status }
      );
      applyUpdatedAnalysis(res.analysis, true);
      setNotice(
        status === 'pending_approval'
          ? 'Saved as Pending Approval proposal inside AI Project Intelligence.'
          : 'Saved as Draft proposal.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save proposal.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveTransfer = async () => {
    if (!activeAnalysis) return;
    setBusyAction('approve');
    setError(null);
    try {
      const res = await api.post<{
        analysis: PiProjectAnalysis;
        createdBase: { id: string; name: string } | null;
        alreadyTransferred: boolean;
      }>(`/api/pi/analyses/${activeAnalysis.id}/approve-transfer`, { confirmed: true });
      applyUpdatedAnalysis(res.analysis, true);
      await onRefreshWorkspace?.();
      setNotice(
        res.alreadyTransferred
          ? 'Project was already approved and transferred previously (duplicate prevented).'
          : `Approved and transferred to active project base "${res.createdBase?.name || ''}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval & transfer failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAnalysis = async (id: string) => {
    setError(null);
    try {
      await api.delete(`/api/pi/analyses/${id}`);
      await deletePiFromCloud(id);
      await loadAnalyses();
      setNotice('Deleted project analysis.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete analysis.');
    }
  };

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Top Module Header & Stats */}
      <div className="rounded-2xl glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Brain className="w-4 h-4" />
              </span>
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                AI Project Intelligence
              </h2>
              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/15 text-emerald-800 border border-emerald-500/35 dark:text-emerald-200">
                Active
              </span>
              {user && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                    cloudStatus === 'synced'
                      ? 'bg-blue-500/10 text-blue-700 border-blue-500/30 dark:text-blue-300'
                      : cloudStatus === 'syncing'
                        ? 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300'
                        : cloudStatus === 'error'
                          ? 'bg-rose-500/10 text-rose-700 border-rose-500/30 dark:text-rose-300'
                          : 'bg-slate-500/10 text-slate-600 border-slate-400/30 dark:text-slate-300'
                  }`}
                >
                  <Cloud className="w-3 h-3" />
                  {cloudStatus === 'synced'
                    ? 'Cloud Synced'
                    : cloudStatus === 'syncing'
                      ? 'Syncing…'
                      : cloudStatus === 'error'
                        ? 'Sync Retry Needed'
                        : 'Cloud Ready'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Universal Project Planning, Feasibility, Budgeting and Risk Analysis — operates independently until you approve project transfer.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWizard(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create New Project Analysis</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="p-3 rounded-xl bg-white/35 dark:bg-white/5">
            <div className="text-[11px] text-slate-500">Total Analyses</div>
            <div className="text-xl font-bold text-slate-950 dark:text-white">{stats.totalAnalyses}</div>
          </div>
          <div className="p-3 rounded-xl bg-white/35 dark:bg-white/5">
            <div className="text-[11px] text-slate-500">Draft Proposals</div>
            <div className="text-xl font-bold text-slate-950 dark:text-white">{stats.draftProposals}</div>
          </div>
          <div className="p-3 rounded-xl bg-white/35 dark:bg-white/5">
            <div className="text-[11px] text-slate-500">Pending Approvals</div>
            <div className="text-xl font-bold text-amber-700 dark:text-amber-300">{stats.pendingApprovals}</div>
          </div>
          <div className="p-3 rounded-xl bg-white/35 dark:bg-white/5">
            <div className="text-[11px] text-slate-500">Approved Projects</div>
            <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300">{stats.approvedProjects}</div>
          </div>
        </div>

        {/* Selector strip for saved proposals */}
        {analyses.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/30 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Active Proposal:
              </span>
              <select
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value);
                  setNotice(null);
                  setError(null);
                }}
                className="px-3 py-1.5 text-xs rounded-lg glass-input font-medium text-slate-950 dark:text-white max-w-xs"
              >
                {analyses.map((a) => (
                  <option key={a.id} value={a.id} className="text-slate-900">
                    {a.basicInfo.projectName} ({a.basicInfo.category} · v{a.currentVersion} · {a.status.replace('_', ' ')})
                  </option>
                ))}
              </select>
              {activeAnalysis && computed && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {formatPiCurrency(computed.financials.totalProjectCost, computed.financials.currency)} budget · {computed.schedule.totalDurationDays}d
                </span>
              )}
            </div>
            {activeAnalysis && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/80 dark:bg-white/10 border border-slate-300/80 dark:border-white/20 text-slate-900 dark:text-white text-xs font-semibold hover:bg-white dark:hover:bg-white/20"
                >
                  <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Edit Project</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'generate'}
                  onClick={() => void handleGenerateAi()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-60"
                >
                  {busyAction === 'generate' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{activeAnalysis.requirements.length ? 'Re-Run AI Feasibility' : 'Run AI Feasibility'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteAnalysis(activeAnalysis.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10"
                  title="Delete proposal"
                  aria-label="Delete proposal"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl border border-rose-400/50 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 rounded-2xl glass-card flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading AI Project Intelligence...</span>
        </div>
      ) : !activeAnalysis || !computed ? (
        <div className="p-12 rounded-2xl glass-card text-center space-y-3">
          <Brain className="w-9 h-9 text-indigo-600 mx-auto opacity-80" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            Start Your First Universal Project Feasibility Analysis
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
            Supports Construction, Infrastructure, Real Estate, Software, IT, Manufacturing, Renewable Energy, Engineering, Commercial, Business Development, R&amp;D, and custom projects.
          </p>
          <button
            type="button"
            onClick={() => setShowWizard(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Project Analysis</span>
          </button>
        </div>
      ) : (
        <>
          {/* Tab bar */}
          <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl glass-card">
            {TABS.map((t) => {
              const Icon = t.icon;
              const isSelected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/40 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Tab Panel */}
          {activeTab === 'dashboard' && (
            <PiDashboardTab
              analysis={activeAnalysis}
              computed={computed}
              onNavigateTab={(tab) => setActiveTab(tab as PiTabId)}
              onSavePatch={handleSavePatch}
            />
          )}
          {activeTab === 'requirements' && (
            <PiRequirementsMarketTab
              analysis={activeAnalysis}
              onSavePatch={handleSavePatch}
              onRefreshMarket={handleRefreshMarket}
              busyAction={busyAction}
            />
          )}
          {activeTab === 'financials' && (
            <PiFinancialsTab
              analysis={activeAnalysis}
              computed={computed}
              onSavePatch={handleSavePatch}
              onRefreshFx={handleRefreshFx}
              busyAction={busyAction}
            />
          )}
          {activeTab === 'workforce' && (
            <PiWorkforceTab
              analysis={activeAnalysis}
              computed={computed}
              onSavePatch={handleSavePatch}
            />
          )}
          {activeTab === 'schedule' && (
            <PiScheduleTab
              analysis={activeAnalysis}
              computed={computed}
              onSavePatch={handleSavePatch}
            />
          )}
          {activeTab === 'location' && (
            <PiLocationWeatherTab
              analysis={activeAnalysis}
              computed={computed}
              onRefreshLocation={handleRefreshLocation}
              onSavePatch={handleSavePatch}
              busyAction={busyAction}
            />
          )}
          {activeTab === 'risks' && (
            <PiRisksTab
              analysis={activeAnalysis}
              computed={computed}
              onSavePatch={handleSavePatch}
            />
          )}
          {activeTab === 'scenarios' && (
            <PiScenariosTab
              analysis={activeAnalysis}
              computed={computed}
              onSavePatch={handleSavePatch}
            />
          )}
          {activeTab === 'optimizations' && (
            <PiOptimizationsTab analysis={activeAnalysis} computed={computed} />
          )}
          {activeTab === 'charter' && (
            <PiCharterApprovalTab
              analysis={activeAnalysis}
              computed={computed}
              onGenerateCharter={handleGenerateCharter}
              onSavePatch={handleSavePatch}
              onSubmitProposal={handleSubmitProposal}
              onApproveTransfer={handleApproveTransfer}
              onOpenTransferredBase={onOpenTransferredBase}
              busyAction={busyAction}
            />
          )}
        </>
      )}

      {showWizard && (
        <PiCreateWizard
          defaultOwner={defaultOwner}
          onClose={() => setShowWizard(false)}
          onCreated={async (id, runAiAfter) => {
            setShowWizard(false);
            await loadAnalyses(id);
            setActiveTab('dashboard');
            if (runAiAfter) {
              await handleGenerateAi(id);
            }
          }}
        />
      )}
      {showEditModal && activeAnalysis && (
        <PiEditProjectModal
          analysis={activeAnalysis}
          onClose={() => setShowEditModal(false)}
          onSave={handleSavePatch}
        />
      )}
    </div>
  );
}
