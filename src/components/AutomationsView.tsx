import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AutomationActionStep,
  AutomationActionType,
  AutomationRule,
  AutomationRunLog,
  AutomationScheduleType,
  AutomationTriggerType,
  BaseDef,
  FilterGroup,
} from '../types/workspace';
import type { PiSummaryStats } from '../types/projectIntelligence';
import { api } from '../utils/api';
import { automationsToDatasets } from '../utils/exportAdapters';
import {
  createFilterGroup,
  fieldDefsToDynamicFields,
} from '../utils/filterEngine';
import { useRegisterExportDatasets } from './ExportProvider';
import { PiModuleView } from './pi/PiModuleView';
import { SmartFilterBuilder } from './SmartFilterBuilder';

interface AutomationsViewProps {
  bases: BaseDef[];
  automations: AutomationRule[];
  logs: AutomationRunLog[];
  onSaveAutomation: (rule: Partial<AutomationRule>) => Promise<void>;
  onDeleteAutomation: (id: string) => Promise<void>;
  onRunAutomation: (id: string) => Promise<void>;
  onRefreshWorkspace?: () => Promise<void>;
  defaultOwnerName?: string;
  onOpenBase?: (baseId: string) => void;
}

interface MonitorPayload {
  counts: {
    total: number;
    active: number;
    paused: number;
    scheduled: number;
    failed: number;
    running: number;
    awaitingApproval: number;
  };
  runningIds: string[];
  schedulerMode: string;
  automations: AutomationRule[];
  logs: AutomationRunLog[];
}

function buildInitialConditionGroup(rule?: AutomationRule): FilterGroup {
  if (rule?.conditionGroup) return rule.conditionGroup;
  const g = createFilterGroup('and');
  if (rule?.conditionFieldId) {
    g.rules.push({
      id: `leg_${rule.id}`,
      fieldId: rule.conditionFieldId,
      operator: rule.conditionOperator || 'equals',
      value: rule.conditionValue || '',
    });
  }
  return g;
}

function buildInitialSteps(rule?: AutomationRule): AutomationActionStep[] {
  if (rule?.steps && rule.steps.length > 0) return rule.steps;
  return [
    {
      id: `step_${Date.now().toString(36)}`,
      actionType: rule?.actionType || 'update_record',
      targetFieldId: rule?.targetFieldId || '',
      targetValue: rule?.targetValue || '',
      targetTableId: rule?.targetTableId || '',
      aiPromptTemplate:
        rule?.aiPromptTemplate || 'Review "{{Name}}" and write a concise operational next step.',
      webhookUrl: rule?.webhookUrl || '',
    },
  ];
}

export function AutomationsView({
  bases,
  automations,
  logs,
  onSaveAutomation,
  onDeleteAutomation,
  onRunAutomation,
  onRefreshWorkspace,
  defaultOwnerName = '',
  onOpenBase,
}: AutomationsViewProps) {
  const [viewMode, setViewMode] = useState<'builder' | 'monitor' | 'pi'>('builder');
  const [selectedId, setSelectedId] = useState<string>(automations[0]?.id || 'new');
  const [piWizardSignal, setPiWizardSignal] = useState(0);
  const [piStats, setPiStats] = useState<PiSummaryStats>({
    totalAnalyses: 0,
    draftProposals: 0,
    pendingApprovals: 0,
    approvedProjects: 0,
  });
  const [runningId, setRunningId] = useState<string | null>(null);
  const [monitor, setMonitor] = useState<MonitorPayload | null>(null);
  const [monitorLoading, setMonitorLoading] = useState(false);
  const [logStatusFilter, setLogStatusFilter] = useState<string>('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const exportDatasets = useMemo(
    () => automationsToDatasets(automations, logs),
    [automations, logs]
  );
  useRegisterExportDatasets('automations', exportDatasets);

  const editingExisting = automations.find((a) => a.id === selectedId);

  const [name, setName] = useState(editingExisting?.name || 'New Workspace Automation');
  const [description, setDescription] = useState(editingExisting?.description || '');
  const [baseId, setBaseId] = useState(editingExisting?.baseId || bases[0]?.id || '');
  const activeBase = bases.find((b) => b.id === baseId) || bases[0];
  const [tableId, setTableId] = useState(
    editingExisting?.tableId || activeBase?.tables[0]?.id || ''
  );
  const activeTable =
    activeBase?.tables.find((t) => t.id === tableId) || activeBase?.tables[0];

  const [triggerType, setTriggerType] = useState<AutomationTriggerType>(
    editingExisting?.triggerType || 'record_matches'
  );
  const [scheduleType, setScheduleType] = useState<AutomationScheduleType>(
    editingExisting?.scheduleType || 'daily'
  );
  const [scheduleTime, setScheduleTime] = useState(editingExisting?.scheduleTime || '09:00');
  const [scheduleDayOfWeek, setScheduleDayOfWeek] = useState(
    editingExisting?.scheduleDayOfWeek ?? 1
  );
  const [scheduleDayOfMonth, setScheduleDayOfMonth] = useState(
    editingExisting?.scheduleDayOfMonth ?? 1
  );
  const [scheduleIntervalMinutes, setScheduleIntervalMinutes] = useState(
    editingExisting?.scheduleIntervalMinutes ?? 60
  );
  const [scheduleRunAt, setScheduleRunAt] = useState(
    editingExisting?.scheduleRunAt?.slice(0, 16) || ''
  );

  const [conditionGroup, setConditionGroup] = useState<FilterGroup>(() =>
    buildInitialConditionGroup(editingExisting)
  );
  const [steps, setSteps] = useState<AutomationActionStep[]>(() =>
    buildInitialSteps(editingExisting)
  );
  const [requiresApproval, setRequiresApproval] = useState(
    Boolean(editingExisting?.requiresApproval)
  );
  const [timeoutMs, setTimeoutMs] = useState(editingExisting?.timeoutMs ?? 15000);
  const [maxRetries, setMaxRetries] = useState(editingExisting?.maxRetries ?? 1);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const dynamicFields = useMemo(
    () => fieldDefsToDynamicFields(activeTable?.fields || []),
    [activeTable]
  );

  const loadMonitor = useCallback(async () => {
    setMonitorLoading(true);
    try {
      const data = await api.get<MonitorPayload>('/api/automations/monitor');
      setMonitor(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load monitoring status.');
    } finally {
      setMonitorLoading(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'monitor') {
      void loadMonitor();
    }
  }, [viewMode, loadMonitor]);

  useEffect(() => {
    let active = true;
    api
      .get<{ stats: PiSummaryStats }>('/api/pi/analyses')
      .then((res) => {
        if (active && res?.stats) setPiStats(res.stats);
      })
      .catch(() => {
        // Leave stats at 0 if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const loadRuleIntoForm = (rule: AutomationRule) => {
    setSelectedId(rule.id);
    setName(rule.name);
    setDescription(rule.description);
    setBaseId(rule.baseId);
    setTableId(rule.tableId);
    setTriggerType(rule.triggerType);
    setScheduleType(rule.scheduleType || 'daily');
    setScheduleTime(rule.scheduleTime || '09:00');
    setScheduleDayOfWeek(rule.scheduleDayOfWeek ?? 1);
    setScheduleDayOfMonth(rule.scheduleDayOfMonth ?? 1);
    setScheduleIntervalMinutes(rule.scheduleIntervalMinutes ?? 60);
    setScheduleRunAt(rule.scheduleRunAt?.slice(0, 16) || '');
    setConditionGroup(buildInitialConditionGroup(rule));
    setSteps(buildInitialSteps(rule));
    setRequiresApproval(Boolean(rule.requiresApproval));
    setTimeoutMs(rule.timeoutMs ?? 15000);
    setMaxRetries(rule.maxRetries ?? 1);
    setErrorMsg(null);
    setNoticeMsg(null);
    setViewMode('builder');
  };

  const startNewRule = () => {
    const b = bases[0];
    const t = b?.tables[0];
    setSelectedId('new');
    setName('Untitled Workflow');
    setDescription('');
    setBaseId(b?.id || '');
    setTableId(t?.id || '');
    setTriggerType('record_matches');
    setScheduleType('daily');
    setScheduleTime('09:00');
    setScheduleDayOfWeek(1);
    setScheduleDayOfMonth(1);
    setScheduleIntervalMinutes(60);
    setScheduleRunAt('');
    setConditionGroup(createFilterGroup('and'));
    setSteps([
      {
        id: `step_${Date.now().toString(36)}`,
        actionType: 'update_record',
        targetFieldId: t?.fields[0]?.id || '',
        targetValue: '',
      },
    ]);
    setRequiresApproval(false);
    setTimeoutMs(15000);
    setMaxRetries(1);
    setErrorMsg(null);
    setNoticeMsg(null);
    setViewMode('builder');
  };

  const updateStep = (stepId: string, patch: Partial<AutomationActionStep>) => {
    setSteps((cur) => cur.map((s) => (s.id === stepId ? { ...s, ...patch } : s)));
  };

  const addStep = () => {
    if (steps.length >= 8) return;
    setSteps((cur) => [
      ...cur,
      {
        id: `step_${Date.now().toString(36)}_${cur.length}`,
        actionType: 'update_record',
        targetFieldId: activeTable?.fields[0]?.id || '',
        targetValue: '',
      },
    ]);
  };

  const removeStep = (stepId: string) => {
    if (steps.length <= 1) return;
    setSteps((cur) => cur.filter((s) => s.id !== stepId));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    const primaryStep = steps[0];
    const firstRule = conditionGroup.rules[0];
    try {
      await onSaveAutomation({
        ...(editingExisting ? { id: editingExisting.id, runCount: editingExisting.runCount } : {}),
        name,
        description,
        enabled: editingExisting?.enabled ?? true,
        baseId,
        tableId,
        triggerType,
        ...(triggerType === 'scheduled'
          ? {
              scheduleType,
              scheduleTime,
              scheduleDayOfWeek,
              scheduleDayOfMonth,
              scheduleIntervalMinutes,
              scheduleRunAt: scheduleRunAt ? new Date(scheduleRunAt).toISOString() : undefined,
            }
          : {}),
        conditionFieldId: firstRule?.fieldId,
        conditionOperator: firstRule?.operator || 'equals',
        conditionValue: firstRule?.value || '',
        conditionGroup,
        actionType: primaryStep.actionType,
        targetFieldId: primaryStep.targetFieldId,
        targetValue: primaryStep.targetValue,
        targetTableId: primaryStep.targetTableId,
        aiPromptTemplate: primaryStep.aiPromptTemplate,
        webhookUrl: primaryStep.webhookUrl,
        steps,
        requiresApproval,
        timeoutMs: Number(timeoutMs) || 15000,
        maxRetries: Number(maxRetries) || 0,
      });
      setNoticeMsg('Workflow saved successfully.');
      if (viewMode === 'monitor') await loadMonitor();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save automation.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async (id: string, isRetry = false) => {
    setRunningId(id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      if (isRetry) {
        await api.post(`/api/automations/${id}/run`, { triggerSource: 'retry' });
        await onRefreshWorkspace?.();
      } else {
        await onRunAutomation(id);
      }
      await loadMonitor();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to execute automation.');
    } finally {
      setRunningId(null);
    }
  };

  const handlePauseResume = async (rule: AutomationRule) => {
    setErrorMsg(null);
    try {
      await api.post(`/api/automations/${rule.id}/${rule.enabled ? 'pause' : 'resume'}`);
      await onRefreshWorkspace?.();
      await loadMonitor();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleCancelRun = async (id: string) => {
    await api.post(`/api/automations/${id}/cancel`);
    await loadMonitor();
  };

  const handleApprovePending = async (automationId: string, logId: string) => {
    setRunningId(automationId);
    try {
      await api.post(`/api/automations/${automationId}/approve`, { logId });
      await onRefreshWorkspace?.();
      await loadMonitor();
      setNoticeMsg('Approved and executed pending workflow.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to approve run.');
    } finally {
      setRunningId(null);
    }
  };

  const handleRunDueNow = async () => {
    const res = await api.post<{ triggered: number }>('/api/automations/run-due');
    setNoticeMsg(`Checked scheduled workflows (${res.triggered} triggered).`);
    await onRefreshWorkspace?.();
    await loadMonitor();
  };

  const displayedLogs = useMemo(() => {
    const source = viewMode === 'monitor' && monitor ? monitor.logs : logs;
    if (logStatusFilter === 'all') return source;
    return source.filter((l) => l.status === logStatusFilter);
  }, [viewMode, monitor, logs, logStatusFilter]);

  const statusBadge = (status: AutomationRunLog['status']) => {
    switch (status) {
      case 'success':
        return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200';
      case 'awaiting_approval':
        return 'bg-amber-500/18 text-amber-800 dark:text-amber-200';
      case 'cancelled':
        return 'bg-slate-500/20 text-slate-800 dark:text-slate-200';
      case 'skipped':
        return 'bg-white/40 text-slate-700 dark:bg-white/10 dark:text-slate-300';
      default:
        return 'bg-rose-500/15 text-rose-800 dark:text-rose-200';
    }
  };

  const pendingApprovalLogs = (monitor?.logs || logs).filter(
    (l) => l.status === 'awaiting_approval'
  );

  return (
    <div className="flex-1 flex overflow-hidden bg-transparent">
      {/* Left Rules List */}
      <aside className="w-80 shrink-0 m-3 mr-0 rounded-2xl glass-sidebar flex flex-col overflow-hidden">
        <div className="p-4 border-b border-white/40 dark:border-white/12 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Automations
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Schedules, rules & monitoring
            </p>
          </div>
          <button
            type="button"
            onClick={startNewRule}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="p-2.5 border-b border-white/35 dark:border-white/10 flex gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('builder')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium ${
              viewMode === 'builder'
                ? 'bg-blue-600/18 text-blue-800 dark:text-blue-200 border border-blue-500/40'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Builder</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monitor')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium ${
              viewMode === 'monitor'
                ? 'bg-blue-600/18 text-blue-800 dark:text-blue-200 border border-blue-500/40'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Monitor</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {/* Independent Module Card: AI Project Intelligence */}
          <div
            onClick={() => setViewMode('pi')}
            className={`p-3 rounded-xl cursor-pointer transition-colors space-y-2.5 ${
              viewMode === 'pi'
                ? 'border border-blue-500/70 bg-blue-500/18 dark:bg-blue-500/20 shadow-xs'
                : 'glass-card hover:bg-white/60 dark:hover:bg-white/14'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                <Brain className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>AI Project Intelligence</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[11px] font-medium shrink-0 bg-emerald-500/15 text-emerald-800 border border-emerald-500/35 dark:text-emerald-200">
                Active
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
              Universal Project Planning, Feasibility, Budgeting and Risk Analysis.
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums text-slate-600 dark:text-slate-300">
              <div className="px-1.5 py-1 rounded bg-white/35 dark:bg-white/5 flex justify-between">
                <span>Total</span>
                <strong className="text-slate-900 dark:text-white">{piStats.totalAnalyses}</strong>
              </div>
              <div className="px-1.5 py-1 rounded bg-white/35 dark:bg-white/5 flex justify-between">
                <span>Drafts</span>
                <strong className="text-slate-900 dark:text-white">{piStats.draftProposals}</strong>
              </div>
              <div className="px-1.5 py-1 rounded bg-white/35 dark:bg-white/5 flex justify-between">
                <span>Pending</span>
                <strong className="text-amber-700 dark:text-amber-300">{piStats.pendingApprovals}</strong>
              </div>
              <div className="px-1.5 py-1 rounded bg-white/35 dark:bg-white/5 flex justify-between">
                <span>Approved</span>
                <strong className="text-emerald-700 dark:text-emerald-300">{piStats.approvedProjects}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setViewMode('pi');
                setPiWizardSignal((n) => n + 1);
              }}
              className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 shadow-xs"
            >
              <Plus className="w-3 h-3" />
              <span>Create New Project Analysis</span>
            </button>
          </div>

          <div className="h-px bg-white/35 dark:bg-white/10 my-2" />

          {automations.length === 0 ? (
            <div className="p-4 text-xs text-slate-600 dark:text-slate-300 text-center">
              No automations yet. Click New to build your first workflow.
            </div>
          ) : (
            automations.map((rule) => {
              const selected = selectedId === rule.id && viewMode === 'builder';
              return (
                <div
                  key={rule.id}
                  onClick={() => loadRuleIntoForm(rule)}
                  className={`p-3 rounded-xl cursor-pointer transition-colors space-y-2 ${
                    selected
                      ? 'border border-blue-500/70 bg-blue-500/18 dark:bg-blue-500/20 shadow-xs'
                      : 'glass-card hover:bg-white/60 dark:hover:bg-white/14'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                      {rule.name}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handlePauseResume(rule);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                        rule.enabled
                          ? 'bg-emerald-500/15 text-emerald-800 border border-emerald-500/35 dark:text-emerald-200'
                          : 'bg-white/40 text-slate-600 border border-white/50 dark:bg-white/10 dark:text-slate-300 dark:border-white/15'
                      }`}
                    >
                      {rule.enabled ? 'Active' : 'Paused'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    <span className="capitalize">
                      {rule.triggerType === 'scheduled'
                        ? `${rule.scheduleType || 'daily'} schedule`
                        : rule.triggerType.replace('_', ' ')}
                    </span>
                    <span>
                      {rule.steps && rule.steps.length > 1
                        ? `${rule.steps.length} steps · `
                        : ''}
                      {rule.runCount} runs
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Content: Builder OR Monitoring */}
      <main className="flex-1 overflow-y-auto p-6 space-y-6">
        {noticeMsg && (
          <div className="max-w-5xl p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{noticeMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="max-w-5xl p-3 rounded-xl border border-rose-400/50 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {viewMode === 'pi' ? (
          <PiModuleView
            defaultOwner={defaultOwnerName}
            openWizardSignal={piWizardSignal}
            onStatsChange={setPiStats}
            onRefreshWorkspace={onRefreshWorkspace}
            onOpenTransferredBase={onOpenBase}
          />
        ) : viewMode === 'builder' ? (
          <form onSubmit={handleSave} className="max-w-5xl rounded-2xl glass-card p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/40 dark:border-white/12 pb-4">
              <div className="flex-1 min-w-[200px] space-y-1.5">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Workflow name"
                  className="w-full text-base font-semibold bg-transparent text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-blue-500 pb-0.5"
                />
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what this workflow automates..."
                  className="w-full text-xs bg-transparent text-slate-600 dark:text-slate-300 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {editingExisting && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handlePauseResume(editingExisting)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-white"
                    >
                      {editingExisting.enabled ? (
                        <>
                          <Pause className="w-3.5 h-3.5 text-amber-600" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={runningId === editingExisting.id}
                      onClick={() => void handleRunNow(editingExisting.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-semibold text-slate-800 dark:text-white disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{runningId === editingExisting.id ? 'Running...' : 'Run Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteAutomation(editingExisting.id);
                        startNewRule();
                      }}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/15"
                      title="Delete automation"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Workflow'}
                </button>
              </div>
            </div>

            {/* WHEN */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <Zap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>WHEN — Trigger & Schedule</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Target Base
                  </label>
                  <select
                    value={baseId}
                    onChange={(e) => {
                      const nextBase = bases.find((b) => b.id === e.target.value);
                      setBaseId(e.target.value);
                      setTableId(nextBase?.tables[0]?.id || '');
                    }}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    {bases.map((b) => (
                      <option key={b.id} value={b.id} className="bg-white dark:bg-slate-900">
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Target Table
                  </label>
                  <select
                    value={tableId}
                    onChange={(e) => setTableId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    {(activeBase?.tables || []).map((t) => (
                      <option key={t.id} value={t.id} className="bg-white dark:bg-slate-900">
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Event Type
                  </label>
                  <select
                    value={triggerType}
                    onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                  >
                    <option value="record_matches" className="bg-white dark:bg-slate-900">Data change / matches rule</option>
                    <option value="record_created" className="bg-white dark:bg-slate-900">When record is created</option>
                    <option value="field_changed" className="bg-white dark:bg-slate-900">When any field updates</option>
                    <option value="scheduled" className="bg-white dark:bg-slate-900">Time schedule</option>
                    <option value="manual" className="bg-white dark:bg-slate-900">Manual trigger only</option>
                  </select>
                </div>
              </div>

              {triggerType === 'scheduled' && (
                <div className="p-3.5 rounded-xl bg-white/35 dark:bg-white/6 border border-white/45 dark:border-white/12 grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Frequency
                    </label>
                    <select
                      value={scheduleType}
                      onChange={(e) => setScheduleType(e.target.value as AutomationScheduleType)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                    >
                      <option value="one_time" className="bg-white dark:bg-slate-900">One-time</option>
                      <option value="daily" className="bg-white dark:bg-slate-900">Daily</option>
                      <option value="weekly" className="bg-white dark:bg-slate-900">Weekly</option>
                      <option value="monthly" className="bg-white dark:bg-slate-900">Monthly</option>
                      <option value="custom" className="bg-white dark:bg-slate-900">Custom interval (minutes)</option>
                    </select>
                  </div>

                  {scheduleType === 'one_time' && (
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Run Date & Time
                      </label>
                      <input
                        type="datetime-local"
                        value={scheduleRunAt}
                        onChange={(e) => setScheduleRunAt(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {(scheduleType === 'daily' || scheduleType === 'weekly' || scheduleType === 'monthly') && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Time of Day
                      </label>
                      <input
                        type="time"
                        value={scheduleTime}
                        onChange={(e) => setScheduleTime(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {scheduleType === 'weekly' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Day of Week
                      </label>
                      <select
                        value={scheduleDayOfWeek}
                        onChange={(e) => setScheduleDayOfWeek(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      >
                        {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => (
                          <option key={d} value={i} className="bg-white dark:bg-slate-900">{d}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {scheduleType === 'monthly' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Day of Month (1–28)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={28}
                        value={scheduleDayOfMonth}
                        onChange={(e) => setScheduleDayOfMonth(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {scheduleType === 'custom' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Repeat Every (minutes, min 5)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={10080}
                        value={scheduleIntervalMinutes}
                        onChange={(e) => setScheduleIntervalMinutes(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* IF: Nested AND/OR Condition Builder */}
            <div className="space-y-3 pt-4 border-t border-white/40 dark:border-white/12">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                IF — Conditions (AND / OR Groups)
              </div>
              <SmartFilterBuilder
                fields={dynamicFields}
                value={conditionGroup}
                onChange={setConditionGroup}
                compact
              />
            </div>

            {/* THEN: Multi-step Actions */}
            <div className="space-y-3 pt-4 border-t border-white/40 dark:border-white/12">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  THEN — Action Steps ({steps.length}/8)
                </span>
                <button
                  type="button"
                  disabled={steps.length >= 8}
                  onClick={addStep}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add step
                </button>
              </div>

              <div className="space-y-3">
                {steps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="p-3.5 rounded-xl bg-white/35 dark:bg-white/6 border border-white/45 dark:border-white/12 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Step {idx + 1}
                      </span>
                      {steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeStep(step.id)}
                          className="text-[11px] text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <select
                        value={step.actionType}
                        onChange={(e) =>
                          updateStep(step.id, { actionType: e.target.value as AutomationActionType })
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      >
                        <option value="update_record" className="bg-white dark:bg-slate-900">Update record field</option>
                        <option value="ai_enrich" className="bg-white dark:bg-slate-900">Run Gemini AI analysis into field</option>
                        <option value="create_record" className="bg-white dark:bg-slate-900">Create follow-up record</option>
                        <option value="webhook" className="bg-white dark:bg-slate-900">Send HTTP POST webhook</option>
                      </select>

                      {(step.actionType === 'update_record' || step.actionType === 'ai_enrich') && (
                        <select
                          value={step.targetFieldId || ''}
                          onChange={(e) => updateStep(step.id, { targetFieldId: e.target.value })}
                          className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                        >
                          <option value="" className="bg-white dark:bg-slate-900">Select destination field...</option>
                          {(activeTable?.fields || []).map((f) => (
                            <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900">
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {step.actionType === 'update_record' && (
                      <input
                        type="text"
                        value={step.targetValue || ''}
                        onChange={(e) => updateStep(step.id, { targetValue: e.target.value })}
                        placeholder="Value to write..."
                        className="w-full px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      />
                    )}
                    {step.actionType === 'ai_enrich' && (
                      <textarea
                        rows={2}
                        value={step.aiPromptTemplate || ''}
                        onChange={(e) => updateStep(step.id, { aiPromptTemplate: e.target.value })}
                        placeholder="Use {{Field Name}} variables..."
                        className="w-full px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white font-mono"
                      />
                    )}
                    {step.actionType === 'create_record' && (
                      <input
                        type="text"
                        value={step.targetValue || ''}
                        onChange={(e) => updateStep(step.id, { targetValue: e.target.value })}
                        placeholder="Follow-up for {{Initiative}}"
                        className="w-full px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
                      />
                    )}
                    {step.actionType === 'webhook' && (
                      <input
                        type="url"
                        value={step.webhookUrl || ''}
                        onChange={(e) => updateStep(step.id, { webhookUrl: e.target.value })}
                        placeholder="https://hooks.example.com/folioharbor-event"
                        className="w-full px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white font-mono"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Reliability & Security Controls */}
            <div className="pt-4 border-t border-white/40 dark:border-white/12 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresApproval}
                  onChange={(e) => setRequiresApproval(e.target.checked)}
                  className="rounded"
                />
                <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>Require user approval before executing</span>
              </label>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">Timeout (ms):</span>
                <input
                  type="number"
                  min={1000}
                  max={120000}
                  step={1000}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(Number(e.target.value))}
                  className="w-28 px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white tabular-nums"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">Max Retries:</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={maxRetries}
                  onChange={(e) => setMaxRetries(Number(e.target.value))}
                  className="w-20 px-2 py-1 rounded-lg glass-input text-slate-900 dark:text-white tabular-nums"
                />
              </div>
            </div>
          </form>
        ) : (
          /* Monitoring Dashboard */
          <div className="max-w-5xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Automation Monitoring
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {monitor?.schedulerMode || 'Live workflow status, retries, approvals & execution logs'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRunDueNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-white"
                >
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  <span>Check Due Schedules</span>
                </button>
                <button
                  type="button"
                  disabled={monitorLoading}
                  onClick={() => void loadMonitor()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${monitorLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              {[
                { label: 'Active', val: monitor?.counts.active ?? automations.filter((a) => a.enabled).length, cls: 'text-emerald-700 dark:text-emerald-300' },
                { label: 'Paused', val: monitor?.counts.paused ?? automations.filter((a) => !a.enabled).length, cls: 'text-slate-700 dark:text-slate-200' },
                { label: 'Scheduled', val: monitor?.counts.scheduled ?? automations.filter((a) => a.triggerType === 'scheduled').length, cls: 'text-blue-700 dark:text-blue-300' },
                { label: 'Running', val: monitor?.counts.running ?? 0, cls: 'text-indigo-700 dark:text-indigo-300' },
                { label: 'Failed', val: monitor?.counts.failed ?? automations.filter((a) => a.lastStatus === 'error').length, cls: 'text-rose-700 dark:text-rose-300' },
                { label: 'Approvals', val: monitor?.counts.awaitingApproval ?? pendingApprovalLogs.length, cls: 'text-amber-700 dark:text-amber-300' },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl glass-card p-3.5">
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">{k.label}</div>
                  <div className={`text-2xl font-bold tabular-nums mt-0.5 ${k.cls}`}>{k.val}</div>
                </div>
              ))}
            </div>

            {/* Pending Approval Gate */}
            {pendingApprovalLogs.length > 0 && (
              <div className="rounded-2xl glass-card p-4 border border-amber-500/45 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Workflows Awaiting Approval ({pendingApprovalLogs.length})</span>
                </div>
                {pendingApprovalLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-500/10 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">{log.automationName}</span>{' '}
                      <span className="text-slate-700 dark:text-slate-300">— {log.summary}</span>
                    </div>
                    <button
                      type="button"
                      disabled={runningId === log.automationId}
                      onClick={() => void handleApprovePending(log.automationId, log.id)}
                      className="px-3 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-50"
                    >
                      Approve & Run
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Workflows Health Table */}
            <div className="rounded-2xl glass-card overflow-hidden">
              <div className="px-5 py-3 border-b border-white/40 dark:border-white/12 text-xs font-semibold text-slate-900 dark:text-white">
                Workflow Status & Schedules
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-white/30 dark:bg-white/6 border-b border-white/40 dark:border-white/12 text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-medium">Workflow</th>
                      <th className="px-4 py-2 font-medium">State</th>
                      <th className="px-4 py-2 font-medium">Last Run</th>
                      <th className="px-4 py-2 font-medium">Next Scheduled</th>
                      <th className="px-4 py-2 font-medium text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(monitor?.automations || automations).map((rule) => {
                      const isRunning = monitor?.runningIds.includes(rule.id) || runningId === rule.id;
                      return (
                        <tr key={rule.id} className="border-b last:border-b-0 border-white/25 dark:border-white/8">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900 dark:text-white">{rule.name}</div>
                            {rule.lastError && (
                              <div className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5 truncate max-w-xs">
                                {rule.lastError}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              isRunning
                                ? 'bg-indigo-500/20 text-indigo-800 dark:text-indigo-200'
                                : rule.enabled
                                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-white/40 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                            }`}>
                              {isRunning ? 'Running' : rule.enabled ? 'Active' : 'Paused'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {rule.lastRunAt ? new Date(rule.lastRunAt).toLocaleString() : 'Never'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {rule.nextRunAt ? new Date(rule.nextRunAt).toLocaleString() : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                            {isRunning ? (
                              <button
                                type="button"
                                onClick={() => void handleCancelRun(rule.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-medium"
                              >
                                <Square className="w-3 h-3" />
                                Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleRunNow(rule.id, rule.lastStatus === 'error')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded glass-input text-[11px] font-medium text-slate-800 dark:text-white"
                              >
                                <Play className="w-3 h-3 text-emerald-600" />
                                {rule.lastStatus === 'error' ? 'Retry' : 'Run'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handlePauseResume(rule)}
                              className="px-2 py-1 rounded glass-input text-[11px] font-medium text-slate-800 dark:text-white"
                            >
                              {rule.enabled ? 'Pause' : 'Resume'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Execution Run Logs (visible in both tabs) */}
        <div className="max-w-5xl rounded-2xl glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/40 dark:border-white/12 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Execution History ({displayedLogs.length})
            </h3>
            <select
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value)}
              className="px-2 py-1 rounded-lg glass-input text-[11px] text-slate-900 dark:text-white"
            >
              <option value="all" className="bg-white dark:bg-slate-900">All statuses</option>
              <option value="success" className="bg-white dark:bg-slate-900">Success</option>
              <option value="error" className="bg-white dark:bg-slate-900">Failed</option>
              <option value="awaiting_approval" className="bg-white dark:bg-slate-900">Awaiting Approval</option>
              <option value="cancelled" className="bg-white dark:bg-slate-900">Cancelled</option>
              <option value="skipped" className="bg-white dark:bg-slate-900">Skipped</option>
            </select>
          </div>
          {displayedLogs.length === 0 ? (
            <div className="p-6 text-xs text-slate-600 dark:text-slate-300 text-center">
              No automation executions recorded yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-white/30 dark:bg-white/6 border-b border-white/40 dark:border-white/12 text-slate-700 dark:text-slate-200">
                <tr>
                  <th className="px-4 py-2 font-medium">Automation</th>
                  <th className="px-4 py-2 font-medium">Outcome</th>
                  <th className="px-4 py-2 font-medium">Summary</th>
                  <th className="px-4 py-2 font-medium text-right">Duration</th>
                  <th className="px-4 py-2 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {displayedLogs.map((log) => (
                  <Fragment key={log.id}>
                    <tr
                      onClick={() => setExpandedLogId((cur) => (cur === log.id ? null : log.id))}
                      className="border-b last:border-b-0 border-white/30 dark:border-white/10 hover:bg-white/35 dark:hover:bg-white/6 cursor-pointer"
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                        {log.automationName}
                        {log.triggerSource && (
                          <span className="ml-1.5 text-[10px] text-slate-500 uppercase">
                            {log.triggerSource}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize ${statusBadge(log.status)}`}>
                          {log.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                        {log.summary}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {log.durationMs}ms
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                    {expandedLogId === log.id && (log.errorDetail || (log.stepResults && log.stepResults.length > 0)) && (
                      <tr className="bg-white/25 dark:bg-white/5 border-b border-white/30 dark:border-white/10">
                        <td colSpan={5} className="px-4 py-3 text-[11px] space-y-1.5">
                          {log.errorDetail && (
                            <div className="text-rose-700 dark:text-rose-300 font-mono">
                              Error: {log.errorDetail}
                            </div>
                          )}
                          {log.stepResults?.map((sr, i) => (
                            <div key={sr.stepId} className="text-slate-700 dark:text-slate-200">
                              <span className="font-semibold">Step {i + 1} ({sr.actionType}):</span> {sr.summary}
                            </div>
                          ))}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}
