import {
  AlertTriangle,
  Award,
  DollarSign,
  FileText,
  GanttChart,
  Route,
  ShieldAlert,
  Target,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  BaseDef,
  CellValue,
  ProjectSuiteData,
  RiskAlertThresholds,
  WorkspaceRiskAssessmentResponse,
} from '../types/workspace';
import { projectSuiteToDatasets } from '../utils/exportAdapters';
import { useRegisterExportDatasets } from './ExportProvider';
import { BudgetPlanPanel, QualityToolsPanel } from './pm/BudgetQualityPanels';
import { ProjectCharterPanel, ProjectScopePanel } from './pm/CharterScopePanels';
import { RiskForecastPanel } from './pm/RiskForecastPanel';
import { RiskRegisterPanel, StakeholderMatrixPanel } from './pm/RiskStakeholderPanels';
import { CriticalPathPanel, WbsSchedulePanel } from './pm/WbsCpmPanels';

export type PmModuleId =
  | 'charter'
  | 'scope'
  | 'wbs'
  | 'cpm'
  | 'budget'
  | 'quality'
  | 'risks'
  | 'stakeholders'
  | 'forecast';

interface ProjectSuiteViewProps {
  base: BaseDef;
  suite: ProjectSuiteData;
  currencySymbol: string;
  onSaveSuite: (patch: Partial<ProjectSuiteData>) => Promise<void>;
  onUpdateWbsCode: (tableId: string, recordId: string, wbsCode: string) => Promise<void>;
  onUpdateRecordDates: (
    tableId: string,
    recordId: string,
    updates: Record<string, CellValue>
  ) => Promise<void>;
  onAddTask: (
    tableId: string,
    cells: Record<string, CellValue>,
    wbsCode: string
  ) => Promise<void>;
  onOpenInGantt: (tableId: string) => void;
  requestedModule?: PmModuleId | null;
  onClearRequestedModule?: () => void;
  riskAssessment: WorkspaceRiskAssessmentResponse | null;
  riskScanning: boolean;
  onRunRiskScan: () => Promise<void>;
  onAcknowledgeRisk: (alertId: string, acknowledge: boolean) => Promise<void>;
  onSaveRiskThresholds: (patch: Partial<RiskAlertThresholds>) => Promise<void>;
}

const PM_MODULES: Array<{ id: PmModuleId; label: string; icon: typeof FileText }> = [
  { id: 'charter', label: '01. Project Charter', icon: FileText },
  { id: 'scope', label: '02. Project Scope', icon: Target },
  { id: 'wbs', label: '03. Gantt & WBS', icon: GanttChart },
  { id: 'cpm', label: '04. Critical Path', icon: Route },
  { id: 'budget', label: '05. Budget Plan', icon: DollarSign },
  { id: 'quality', label: '06. Quality Tools', icon: Award },
  { id: 'risks', label: '07. Risk Register', icon: AlertTriangle },
  { id: 'stakeholders', label: '08. Stakeholder Matrix', icon: Users },
  { id: 'forecast', label: '09. Risk Forecast', icon: ShieldAlert },
];

export function ProjectSuiteView({
  base,
  suite,
  currencySymbol,
  onSaveSuite,
  onUpdateWbsCode,
  onUpdateRecordDates,
  onAddTask,
  onOpenInGantt,
  requestedModule,
  onClearRequestedModule,
  riskAssessment,
  riskScanning,
  onRunRiskScan,
  onAcknowledgeRisk,
  onSaveRiskThresholds,
}: ProjectSuiteViewProps) {
  const [activeModule, setActiveModule] = useState<PmModuleId>(requestedModule || 'charter');
  const [selectedTableId, setSelectedTableId] = useState<string>(
    base.tables[0]?.id || ''
  );

  useEffect(() => {
    if (requestedModule) {
      setActiveModule(requestedModule);
      onClearRequestedModule?.();
    }
  }, [requestedModule, onClearRequestedModule]);

  const scheduleTable =
    base.tables.find((t) => t.id === selectedTableId) || base.tables[0];
  const stakeholderTable = base.tables.find((t) =>
    /stakeholder|contact|team|member/i.test(t.name)
  );

  const exportDatasets = useMemo(
    () =>
      projectSuiteToDatasets({
        base,
        suite,
        scheduleTable,
        currencySymbol,
      }),
    [base, suite, scheduleTable, currencySymbol]
  );
  useRegisterExportDatasets('project-suite', exportDatasets);

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Left PM Suite Navigation */}
      <aside className="w-64 shrink-0 m-3 mr-0 rounded-2xl glass-sidebar flex flex-col justify-between p-3.5 overflow-y-auto">
        <div className="space-y-4">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white px-2">
              Project Management Suite
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 px-2 mt-0.5 truncate">
              {base.name}
            </div>
          </div>

          <nav className="space-y-1" aria-label="Project management modules">
            {PM_MODULES.map((mod) => {
              const Icon = mod.icon;
              const active = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveModule(mod.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-medium transition-colors ${
                    active
                      ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-900 dark:text-blue-100 border border-blue-400/45 dark:border-blue-400/35 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/45 dark:hover:bg-white/10 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{mod.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {base.tables.length > 1 && (
          <div className="pt-3 border-t border-white/45 dark:border-white/15 space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 px-1">
              Linked Schedule Table
            </label>
            <select
              value={scheduleTable?.id || ''}
              onChange={(e) => setSelectedTableId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            >
              {base.tables.map((t) => (
                <option key={t.id} value={t.id} className="bg-white dark:bg-slate-900">
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-6">
        <div className="max-w-6xl mx-auto">
          {activeModule === 'charter' && (
            <ProjectCharterPanel
              charter={suite.charter}
              onSave={(charter) => onSaveSuite({ charter })}
            />
          )}

          {activeModule === 'scope' && (
            <ProjectScopePanel
              scope={suite.scope}
              onSave={(scope) => onSaveSuite({ scope })}
            />
          )}

          {activeModule === 'wbs' && scheduleTable && (
            <WbsSchedulePanel
              table={scheduleTable}
              onUpdateWbsCode={onUpdateWbsCode}
              onUpdateRecordDates={onUpdateRecordDates}
              onAddTask={onAddTask}
              onOpenInGantt={onOpenInGantt}
            />
          )}

          {activeModule === 'cpm' && scheduleTable && (
            <CriticalPathPanel
              table={scheduleTable}
              onOpenInGantt={onOpenInGantt}
            />
          )}

          {activeModule === 'budget' && scheduleTable && (
            <BudgetPlanPanel
              budgetItems={suite.budgetItems}
              contingencyPercent={suite.contingencyPercent}
              currencySymbol={currencySymbol}
              table={scheduleTable}
              onSave={(budgetItems, contingencyPercent) =>
                onSaveSuite({ budgetItems, contingencyPercent })
              }
            />
          )}

          {activeModule === 'quality' && (
            <QualityToolsPanel
              quality={suite.quality}
              onSave={(quality) => onSaveSuite({ quality })}
            />
          )}

          {activeModule === 'risks' && (
            <RiskRegisterPanel
              risks={suite.risks}
              onSave={(risks) => onSaveSuite({ risks })}
            />
          )}

          {activeModule === 'stakeholders' && (
            <StakeholderMatrixPanel
              stakeholders={suite.stakeholders}
              stakeholderTable={stakeholderTable}
              onSave={(stakeholders) => onSaveSuite({ stakeholders })}
            />
          )}

          {activeModule === 'forecast' && riskAssessment && (
            <RiskForecastPanel
              projectAssessment={
                riskAssessment.projects.find((p) => p.baseId === base.id) || null
              }
              thresholds={riskAssessment.thresholds}
              scanHistory={riskAssessment.scanHistory}
              scanning={riskScanning}
              onRunScan={onRunRiskScan}
              onAcknowledge={onAcknowledgeRisk}
              onSaveThresholds={onSaveRiskThresholds}
            />
          )}
        </div>
      </main>
    </div>
  );
}
