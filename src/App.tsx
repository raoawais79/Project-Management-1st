import { AlertCircle, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AIChatDrawer } from './components/AIChatDrawer';
import { AIStudioView } from './components/AIStudioView';
import { AutomationsView } from './components/AutomationsView';
import { CalendarView } from './components/CalendarView';
import { useRegisterExportDatasets } from './components/ExportProvider';
import { useFirebaseAuth } from './components/FirebaseAuthProvider';
import { FormView, StandaloneFormPage } from './components/FormView';
import { GalleryView } from './components/GalleryView';
import { GanttView } from './components/GanttView';
import { GridView } from './components/GridView';
import { InsightsView } from './components/InsightsView';
import { KanbanView } from './components/KanbanView';
import { PreferencesView } from './components/PreferencesView';
import { type PmModuleId, ProjectSuiteView } from './components/ProjectSuiteView';
import { RecordDrawer } from './components/RecordDrawer';
import { RecordTemplateModal } from './components/RecordTemplateModal';
import { ReportBuilderView } from './components/ReportBuilderView';
import { RiskAlertDrawer } from './components/RiskAlertDrawer';
import { type AppSection, TopBar } from './components/TopBar';
import { ViewsSidebar } from './components/ViewsSidebar';
import { ViewToolbar } from './components/ViewToolbar';
import {
  AddFieldModal,
  AiSchemaModal,
  NewBaseModal,
} from './components/WorkspaceModals';
import type {
  AIModelId,
  AutomationRule,
  BaseDef,
  CellValue,
  ChatMessage,
  FieldDef,
  ProjectSuiteData,
  RecordRow,
  RecordTemplate,
  RiskAlertThresholds,
  TableDef,
  ThinkingMode,
  UserPreferences,
  ViewType,
  WorkspaceDatabase,
  WorkspaceRiskAssessmentResponse,
  WorkspaceView,
} from './types/workspace';
import { api, setApiUserId } from './utils/api';
import { parseCsvText } from './utils/csv';
import {
  buildInsightsSummaryDataset,
  chatThreadToDataset,
  tableToExportDataset,
} from './utils/exportAdapters';
import {
  deleteAutomationFromFirestore,
  deleteRecordFromFirestore,
  ensureUserProfiles,
  loadWorkspaceFromFirestore,
  saveAutomationToFirestore,
  saveBaseToFirestore,
  savePreferencesToFirestore,
  saveProjectSuiteToFirestore,
  saveRecordToFirestore,
  saveTableToFirestore,
  syncFullWorkspaceToFirestore,
} from './utils/firestoreSync';
import { applyViewPipeline } from './utils/viewEngine';

export default function App() {
  const { user, authReady, authBusy, authError, signInWithGoogle, signOutUser, clearAuthError } =
    useFirebaseAuth();

  const [db, setDb] = useState<WorkspaceDatabase | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const hydratedUidRef = useRef<string | null>(null);

  const [activeSection, setActiveSection] = useState<AppSection>('workspace');
  const [activeBaseId, setActiveBaseId] = useState<string>('');
  const [activeTableId, setActiveTableId] = useState<string>('');
  const [activeViewId, setActiveViewId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(() => new Set());

  const [chatOpen, setChatOpen] = useState(false);
  const [riskDrawerOpen, setRiskDrawerOpen] = useState(false);
  const [riskAssessment, setRiskAssessment] = useState<WorkspaceRiskAssessmentResponse | null>(null);
  const [riskScanning, setRiskScanning] = useState(false);
  const [requestedPmModule, setRequestedPmModule] = useState<PmModuleId | null>(null);
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [showNewBaseModal, setShowNewBaseModal] = useState(false);
  const [showAddFieldModal, setShowAddFieldModal] = useState(false);
  const [showAiSchemaModal, setShowAiSchemaModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<RecordTemplate | null>(null);
  const [aiRunningAll, setAiRunningAll] = useState(false);

  const [urlFormTarget, setUrlFormTarget] = useState<{
    baseId: string;
    tableId: string;
    viewId: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('form');
    if (!raw) return null;
    const parts = raw.split(':');
    if (parts.length !== 3 || parts.some((p) => !p)) return null;
    return { baseId: parts[0], tableId: parts[1], viewId: parts[2] };
  });

  const [previewFormTarget, setPreviewFormTarget] = useState<{
    baseId: string;
    tableId: string;
    viewId: string;
  } | null>(null);

  const formatCloudError = useCallback((err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.operationType) {
        return `Cloud sync (${parsed.operationType}): ${parsed.error}`;
      }
    } catch {
      // plain string
    }
    return raw;
  }, []);

  const refreshRiskAssessment = useCallback(async () => {
    try {
      const data = await api.get<WorkspaceRiskAssessmentResponse>('/api/risks/assessment');
      setRiskAssessment(data);
    } catch {
      // Keep previous assessment visible if transient network hiccup
    }
  }, []);

  const refreshBootstrap = useCallback(async (): Promise<WorkspaceDatabase | null> => {
    try {
      const data = await api.get<WorkspaceDatabase>('/api/bootstrap');
      setDb(data);
      setActiveBaseId((cur) => cur || data.bases[0]?.id || '');
      void refreshRiskAssessment();
      return data;
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load workspace.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshRiskAssessment]);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

  useEffect(() => {
    setApiUserId(user?.uid);
    void refreshRiskAssessment();
  }, [user?.uid, refreshRiskAssessment]);

  // Periodically refresh risk indicator every 60s so scheduled server scans reflect live
  useEffect(() => {
    const id = window.setInterval(() => {
      void refreshRiskAssessment();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [refreshRiskAssessment]);

  useEffect(() => {
    if (authError) {
      setBannerError(authError);
    }
  }, [authError]);

  const applyCloudSnapshot = useCallback(
    (
      cloudPrefs: UserPreferences | null,
      cloudData: Awaited<ReturnType<typeof loadWorkspaceFromFirestore>>
    ) => {
      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(cloudPrefs ? { preferences: cloudPrefs } : {}),
          ...(cloudData && cloudData.bases.length > 0
            ? {
                bases: cloudData.bases,
                pmSuites: { ...(prev.pmSuites || {}), ...cloudData.pmSuites },
                automations: cloudData.automations,
              }
            : {}),
        };
      });
      if (cloudData && cloudData.bases.length > 0) {
        setActiveBaseId((cur) =>
          cloudData.bases.some((b) => b.id === cur) ? cur : cloudData.bases[0].id
        );
      }
    },
    []
  );

  // Hydrate signed-in user's profile & Firestore workspace once per UID
  useEffect(() => {
    if (!authReady || !db) return;
    if (!user) {
      hydratedUidRef.current = null;
      return;
    }
    if (hydratedUidRef.current === user.uid) return;
    hydratedUidRef.current = user.uid;

    let cancelled = false;
    (async () => {
      try {
        const cloudPrefs = await ensureUserProfiles(user, db.preferences);
        const cloudData = await loadWorkspaceFromFirestore(user.uid);
        if (!cancelled) {
          applyCloudSnapshot(cloudPrefs, cloudData);
        }
      } catch (err) {
        if (!cancelled) {
          setBannerError(formatCloudError(err));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, db, applyCloudSnapshot, formatCloudError]);

  // Apply Dark / Light theme preference to <html>
  useEffect(() => {
    if (!db) return;
    const theme = db.preferences.theme;
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const useDark = theme === 'dark' || (theme === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', useDark);
  }, [db?.preferences.theme]);

  const activeBase = useMemo(
    () => db?.bases.find((b) => b.id === activeBaseId) || db?.bases[0],
    [db, activeBaseId]
  );

  const activeTable = useMemo(
    () =>
      activeBase?.tables.find((t) => t.id === activeTableId) ||
      activeBase?.tables[0],
    [activeBase, activeTableId]
  );

  const activeView = useMemo(
    () =>
      activeTable?.views.find((v) => v.id === activeViewId) ||
      activeTable?.views[0],
    [activeTable, activeViewId]
  );

  const filteredRecords = useMemo(() => {
    if (!activeTable || !activeView) return [];
    return applyViewPipeline(activeTable.records, activeTable.fields, activeView, searchQuery);
  }, [activeTable, activeView, searchQuery]);

  // Clear row selection when switching base or table
  useEffect(() => {
    setSelectedRecordIds(new Set());
  }, [activeBase?.id, activeTable?.id]);

  // Globally register authorized datasets for the active page (omits non-exportable pages like Preferences / Form)
  const workspaceExportDatasets = useMemo(() => {
    if (!db || !activeBase || !activeTable || !activeView) return [];
    if (activeSection !== 'workspace' || activeView.type === 'form') return [];

    const datasets = [
      tableToExportDataset({
        baseName: activeBase.name,
        table: activeTable,
        view: activeView,
        filteredRecords,
        selectedRecordIds,
        currencySymbol: db.preferences.currencySymbol,
        sourcePage: 'Workspace',
      }),
    ];

    if (activeView.type === 'dashboard') {
      const summary = buildInsightsSummaryDataset({
        baseName: activeBase.name,
        table: activeTable,
        view: activeView,
        filteredRecords,
        currencySymbol: db.preferences.currencySymbol,
      });
      if (summary) datasets.push(summary);
    }

    for (const tbl of activeBase.tables) {
      if (tbl.id === activeTable.id) continue;
      datasets.push(
        tableToExportDataset({
          baseName: activeBase.name,
          table: tbl,
          filteredRecords: tbl.records,
          currencySymbol: db.preferences.currencySymbol,
          sourcePage: 'Workspace',
        })
      );
    }

    return datasets;
  }, [db, activeBase, activeTable, activeView, activeSection, filteredRecords, selectedRecordIds]);
  useRegisterExportDatasets('workspace', workspaceExportDatasets);

  const chatExportDatasets = useMemo(() => {
    if (!db || !activeBase || !chatOpen) return [];
    const ds = chatThreadToDataset(activeBase.name, db.chatThreads[activeBase.id] || []);
    return ds ? [ds] : [];
  }, [db, activeBase, chatOpen]);
  useRegisterExportDatasets('chat-thread', chatExportDatasets);

  const expandedRecord = useMemo(
    () => activeTable?.records.find((r) => r.id === expandedRecordId) || null,
    [activeTable, expandedRecordId]
  );

  const standaloneFormTarget = previewFormTarget || urlFormTarget;
  if (standaloneFormTarget) {
    return (
      <StandaloneFormPage
        baseId={standaloneFormTarget.baseId}
        tableId={standaloneFormTarget.tableId}
        viewId={standaloneFormTarget.viewId}
        onExitPreview={() => {
          setPreviewFormTarget(null);
          if (urlFormTarget) {
            setUrlFormTarget(null);
            const url = new URL(window.location.href);
            url.searchParams.delete('form');
            window.history.replaceState({}, '', url.toString());
          }
          refreshBootstrap();
        }}
      />
    );
  }

  if (loading || !db || !activeBase || !activeTable || !activeView) {
    return (
      <div className="relative h-screen w-screen overflow-hidden p-3 sm:p-5 flex flex-col bg-slate-200 dark:bg-slate-950">
        <img
          src="/src/assets/images/cover_product_launch_1795430760934.jpg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 blur-[6px] brightness-105 dark:brightness-55"
        />
        <div className="pointer-events-none absolute inset-0 bg-white/20 dark:bg-slate-950/35" />
        <div className="relative z-10 flex-1 rounded-[24px] glass-window overflow-hidden flex flex-col">
          <div className="h-14 border-b border-white/50 dark:border-white/15 px-5 flex items-center justify-between">
            <div className="h-5 w-36 bg-white/60 dark:bg-white/15 rounded animate-pulse" />
            <div className="h-5 w-64 bg-white/60 dark:bg-white/15 rounded animate-pulse" />
            <div className="h-8 w-28 bg-white/60 dark:bg-white/15 rounded animate-pulse" />
          </div>
          <div className="flex-1 flex p-3 gap-3">
            <div className="w-64 rounded-2xl glass-sidebar p-4 space-y-3">
              <div className="h-8 bg-white/55 dark:bg-white/10 rounded animate-pulse" />
              <div className="h-8 bg-white/55 dark:bg-white/10 rounded animate-pulse" />
              <div className="h-8 bg-white/55 dark:bg-white/10 rounded animate-pulse" />
            </div>
            <div className="flex-1 p-6 space-y-3">
              <div className="h-10 bg-white/55 dark:bg-white/10 rounded animate-pulse" />
              <div className="h-10 bg-white/40 dark:bg-white/10 rounded animate-pulse" />
              <div className="h-10 bg-white/40 dark:bg-white/10 rounded animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleSelectBase = (baseId: string) => {
    const nextBase = db.bases.find((b) => b.id === baseId);
    setActiveBaseId(baseId);
    setActiveTableId(nextBase?.tables[0]?.id || '');
    setActiveViewId(nextBase?.tables[0]?.views[0]?.id || '');
    setExpandedRecordId(null);
  };

  const handleSelectTable = (tableId: string) => {
    const nextTable = activeBase.tables.find((t) => t.id === tableId);
    setActiveTableId(tableId);
    setActiveViewId(nextTable?.views[0]?.id || '');
    setExpandedRecordId(null);
  };

  const mirrorToCloud = async (fn: (uid: string) => Promise<void>) => {
    if (!user || !user.emailVerified) return;
    try {
      await fn(user.uid);
    } catch (err) {
      setBannerError(formatCloudError(err));
    }
  };

  const syncTableFromDb = async (nextDb: WorkspaceDatabase | null, baseId: string, tableId: string) => {
    const tbl = nextDb?.bases.find((b) => b.id === baseId)?.tables.find((t) => t.id === tableId);
    if (!tbl) return;
    await mirrorToCloud((uid) => saveTableToFirestore(uid, baseId, tbl));
  };

  const syncRecordFromDb = async (
    nextDb: WorkspaceDatabase | null,
    baseId: string,
    tableId: string,
    recordId: string
  ) => {
    const rec = nextDb?.bases
      .find((b) => b.id === baseId)
      ?.tables.find((t) => t.id === tableId)
      ?.records.find((r) => r.id === recordId);
    if (!rec) return;
    await mirrorToCloud((uid) => saveRecordToFirestore(uid, baseId, tableId, rec));
  };

  const handlePushCloud = async () => {
    if (!user) return;
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const res = await syncFullWorkspaceToFirestore(user, db);
      setCloudNotice(
        `Synced ${res.basesCount} base${res.basesCount === 1 ? '' : 's'}, ${res.tablesCount} tables, ${res.recordsCount} records`
      );
      setTimeout(() => setCloudNotice(null), 4000);
    } catch (err) {
      setBannerError(formatCloudError(err));
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePullCloud = async () => {
    if (!user) return;
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const cloudPrefs = await ensureUserProfiles(user, db.preferences);
      const cloudData = await loadWorkspaceFromFirestore(user.uid);
      applyCloudSnapshot(cloudPrefs, cloudData);
      setCloudNotice(
        cloudData
          ? `Loaded ${cloudData.bases.length} base${cloudData.bases.length === 1 ? '' : 's'} from cloud`
          : 'No cloud bases found yet'
      );
      setTimeout(() => setCloudNotice(null), 4000);
    } catch (err) {
      setBannerError(formatCloudError(err));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCreateBase = async (name: string, description: string) => {
    const created = await api.post<BaseDef>('/api/bases', { name, description });
    const nextDb = await refreshBootstrap();
    setActiveBaseId(created.id);
    setActiveTableId(created.tables[0]?.id || '');
    setActiveViewId(created.tables[0]?.views[0]?.id || '');
    await mirrorToCloud(async (uid) => {
      await saveBaseToFirestore(uid, created);
      for (const tbl of created.tables) {
        await saveTableToFirestore(uid, created.id, tbl);
        for (const rec of tbl.records) {
          await saveRecordToFirestore(uid, created.id, tbl.id, rec);
        }
      }
      const suite = nextDb?.pmSuites?.[created.id];
      if (suite) {
        await saveProjectSuiteToFirestore(uid, created.id, suite);
      }
    });
  };

  const handleCreateTable = async (name: string) => {
    const created = await api.post<TableDef>(`/api/bases/${activeBase.id}/tables`, { name });
    const nextDb = await refreshBootstrap();
    setActiveTableId(created.id);
    setActiveViewId(created.views[0]?.id || '');
    await syncTableFromDb(nextDb, activeBase.id, created.id);
  };

  const handleGenerateTableAI = async (description: string) => {
    const created = await api.post<TableDef>('/api/ai/generate-schema', {
      baseId: activeBase.id,
      description,
    });
    const nextDb = await refreshBootstrap();
    setActiveSection('workspace');
    setActiveTableId(created.id);
    setActiveViewId(created.views[0]?.id || '');
    await mirrorToCloud(async (uid) => {
      await saveTableToFirestore(uid, activeBase.id, created);
      const tbl = nextDb?.bases
        .find((b) => b.id === activeBase.id)
        ?.tables.find((t) => t.id === created.id);
      if (tbl) {
        for (const rec of tbl.records.slice(0, 50)) {
          await saveRecordToFirestore(uid, activeBase.id, tbl.id, rec);
        }
      }
    });
  };

  const handleCreateField = async (field: Omit<FieldDef, 'id'>) => {
    await api.post(`/api/bases/${activeBase.id}/tables/${activeTable.id}/fields`, field);
    const nextDb = await refreshBootstrap();
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleDeleteField = async (fieldId: string) => {
    await api.delete(`/api/bases/${activeBase.id}/tables/${activeTable.id}/fields/${fieldId}`);
    const nextDb = await refreshBootstrap();
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleCreateView = async (type: ViewType, name: string) => {
    const firstSelect = activeTable.fields.find((f) => f.type === 'singleSelect');
    const dateFields = activeTable.fields.filter((f) => f.type === 'date');
    const firstDate = dateFields[0];
    const startDate =
      dateFields.find((f) => /start|begin/i.test(f.name)) ||
      (dateFields.length > 1 ? dateFields[0] : undefined);
    const endDate =
      dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
      dateFields[dateFields.length - 1];
    const firstMetric = activeTable.fields.find(
      (f) => f.type === 'currency' || f.type === 'number' || f.type === 'rating'
    );
    const created = await api.post<WorkspaceView>(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/views`,
      {
        name,
        type,
        filters: [],
        filterConjunction: 'and',
        sorts: [],
        groupByFieldId: null,
        hiddenFieldIds: [],
        rowDensity: db.preferences.defaultDensity,
        kanbanFieldId: firstSelect?.id,
        calendarFieldId: firstDate?.id,
        ...(type === 'dashboard'
          ? {
              dashboardGroupFieldId: firstSelect?.id,
              dashboardMetricFieldId: firstMetric?.id,
              dashboardDateFieldId: firstDate?.id,
            }
          : {}),
        ...(type === 'form'
          ? {
              formTitle: `${activeTable.name} Intake`,
              formDescription: `Submit a new entry directly into ${activeTable.name}.`,
              formSubmitLabel: 'Submit Entry',
            }
          : {}),
        ...(type === 'gantt'
          ? {
              ganttStartFieldId: startDate?.id,
              ganttEndFieldId: endDate?.id,
              ganttColorFieldId: firstSelect?.id,
              ganttZoom: 'day',
            }
          : {}),
      }
    );
    const nextDb = await refreshBootstrap();
    setActiveViewId(created.id);
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleDuplicateView = async (view: WorkspaceView) => {
    const created = await api.post<WorkspaceView>(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/views`,
      {
        ...view,
        name: `${view.name} Copy`,
      }
    );
    const nextDb = await refreshBootstrap();
    setActiveViewId(created.id);
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleDeleteView = async (viewId: string) => {
    await api.delete(`/api/bases/${activeBase.id}/tables/${activeTable.id}/views/${viewId}`);
    const nextDb = await refreshBootstrap();
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleUpdateView = async (patch: Partial<WorkspaceView>) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bases: prev.bases.map((b) =>
          b.id !== activeBase.id
            ? b
            : {
                ...b,
                tables: b.tables.map((t) =>
                  t.id !== activeTable.id
                    ? t
                    : {
                        ...t,
                        views: t.views.map((v) =>
                          v.id !== activeView.id ? v : { ...v, ...patch }
                        ),
                      }
                ),
              }
        ),
      };
    });
    await api.patch(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/views/${activeView.id}`,
      patch
    );
    await mirrorToCloud((uid) =>
      saveTableToFirestore(uid, activeBase.id, {
        ...activeTable,
        views: activeTable.views.map((v) =>
          v.id !== activeView.id ? v : { ...v, ...patch }
        ),
      })
    );
  };

  const handleAddRecord = async (
    initialCells?: Record<string, CellValue>,
    openInDrawer = false
  ) => {
    const firstField = activeTable.fields[0];
    const defaultCells: Record<string, CellValue> =
      initialCells ||
      (firstField ? { [firstField.id]: `New ${activeTable.name} Entry` } : {});

    const res = await api.post<{ record: RecordRow }>(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records`,
      { cells: defaultCells }
    );
    const nextDb = await refreshBootstrap();
    await syncRecordFromDb(nextDb, activeBase.id, activeTable.id, res.record.id);

    if (openInDrawer) {
      setExpandedRecordId(res.record.id);
    }

    if (db.preferences.autoRunAiFields) {
      const aiFields = activeTable.fields.filter((f) => f.type === 'ai');
      for (const af of aiFields) {
        try {
          await handleEnrichAiCell(res.record.id, af.id);
        } catch {
          // surfaced cleanly inside enrich handler
        }
      }
    }
  };

  const handleUseTemplate = async (template: RecordTemplate) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const resolvedCells: Record<string, CellValue> = {};
    for (const [fieldId, val] of Object.entries(template.cells)) {
      resolvedCells[fieldId] = val === '__TODAY__' ? todayIso : val;
    }
    await handleAddRecord(resolvedCells, true);
  };

  const handleSaveTemplate = async (payload: {
    id?: string;
    name: string;
    description: string;
    cells: Record<string, CellValue>;
  }) => {
    if (payload.id) {
      await api.patch(
        `/api/bases/${activeBase.id}/tables/${activeTable.id}/templates/${payload.id}`,
        { name: payload.name, description: payload.description, cells: payload.cells }
      );
    } else {
      await api.post(`/api/bases/${activeBase.id}/tables/${activeTable.id}/templates`, {
        name: payload.name,
        description: payload.description,
        cells: payload.cells,
      });
    }
    const nextDb = await refreshBootstrap();
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleDeleteTemplate = async (templateId: string) => {
    await api.delete(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/templates/${templateId}`
    );
    const nextDb = await refreshBootstrap();
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleUpdateCell = async (recordId: string, fieldId: string, value: CellValue) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bases: prev.bases.map((b) =>
          b.id !== activeBase.id
            ? b
            : {
                ...b,
                tables: b.tables.map((t) =>
                  t.id !== activeTable.id
                    ? t
                    : {
                        ...t,
                        records: t.records.map((r) =>
                          r.id !== recordId
                            ? r
                            : { ...r, cells: { ...r.cells, [fieldId]: value } }
                        ),
                      }
                ),
              }
        ),
      };
    });

    await api.patch(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records/${recordId}`,
      { cells: { [fieldId]: value } }
    );
    const nextDb = await refreshBootstrap();
    await syncRecordFromDb(nextDb, activeBase.id, activeTable.id, recordId);
  };

  const handleUpdateRecordCells = async (
    recordId: string,
    updates: Record<string, CellValue>
  ) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bases: prev.bases.map((b) =>
          b.id !== activeBase.id
            ? b
            : {
                ...b,
                tables: b.tables.map((t) =>
                  t.id !== activeTable.id
                    ? t
                    : {
                        ...t,
                        records: t.records.map((r) =>
                          r.id !== recordId
                            ? r
                            : { ...r, cells: { ...r.cells, ...updates } }
                        ),
                      }
                ),
              }
        ),
      };
    });

    await api.patch(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records/${recordId}`,
      { cells: updates }
    );
    const nextDb = await refreshBootstrap();
    await syncRecordFromDb(nextDb, activeBase.id, activeTable.id, recordId);
  };

  const handleUpdateDependencies = async (recordId: string, dependsOn: string[]) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bases: prev.bases.map((b) =>
          b.id !== activeBase.id
            ? b
            : {
                ...b,
                tables: b.tables.map((t) =>
                  t.id !== activeTable.id
                    ? t
                    : {
                        ...t,
                        records: t.records.map((r) =>
                          r.id !== recordId ? r : { ...r, dependsOn }
                        ),
                      }
                ),
              }
        ),
      };
    });

    await api.patch(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records/${recordId}`,
      { dependsOn }
    );
    const nextDb = await refreshBootstrap();
    await syncRecordFromDb(nextDb, activeBase.id, activeTable.id, recordId);
  };

  const handleCreateStartDateField = async () => {
    const created = await api.post<FieldDef>(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/fields`,
      {
        name: 'Start Date',
        type: 'date',
        width: 135,
      }
    );
    await handleUpdateView({ ganttStartFieldId: created.id });
    const nextDb = await refreshBootstrap();
    await syncTableFromDb(nextDb, activeBase.id, activeTable.id);
  };

  const handleAddComment = async (recordId: string, text: string) => {
    const target = activeTable.records.find((r) => r.id === recordId);
    if (!target) return;
    const nextComments = [
      ...(target.comments || []),
      {
        id: `cmt_${Date.now()}`,
        author: db.preferences.ownerName,
        text,
        createdAt: new Date().toISOString(),
      },
    ];
    await api.patch(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records/${recordId}`,
      { comments: nextComments }
    );
    const nextDb = await refreshBootstrap();
    await syncRecordFromDb(nextDb, activeBase.id, activeTable.id, recordId);
  };

  const handleDeleteRecord = async (recordId: string) => {
    await api.delete(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records/${recordId}`
    );
    await refreshBootstrap();
    await mirrorToCloud((uid) =>
      deleteRecordFromFirestore(uid, activeBase.id, activeTable.id, recordId)
    );
  };

  const handleImportCsv = async (file: File) => {
    const text = await file.text();
    const rows = parseCsvText(text, activeTable.fields);
    if (rows.length === 0) {
      setBannerError('No valid rows found in CSV file.');
      return;
    }
    await api.post(
      `/api/bases/${activeBase.id}/tables/${activeTable.id}/records/bulk-import`,
      { rows }
    );
    await refreshBootstrap();
  };

  const handleEnrichAiCell = async (recordId: string, fieldId: string) => {
    try {
      await api.post('/api/ai/enrich-cell', {
        baseId: activeBase.id,
        tableId: activeTable.id,
        recordId,
        fieldId,
      });
      await refreshBootstrap();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'AI enrichment failed.');
    }
  };

  const handleRunAllAiFields = async () => {
    const aiFields = activeTable.fields.filter((f) => f.type === 'ai');
    if (aiFields.length === 0) return;
    setAiRunningAll(true);
    try {
      for (const rec of filteredRecords.slice(0, 8)) {
        for (const af of aiFields) {
          await api.post('/api/ai/enrich-cell', {
            baseId: activeBase.id,
            tableId: activeTable.id,
            recordId: rec.id,
            fieldId: af.id,
          });
        }
      }
      await refreshBootstrap();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Batch AI enrichment failed.');
    } finally {
      setAiRunningAll(false);
    }
  };

  const handleSaveAutomation = async (rule: Partial<AutomationRule>) => {
    const saved = await api.post<AutomationRule>('/api/automations', rule);
    await refreshBootstrap();
    await mirrorToCloud((uid) => saveAutomationToFirestore(uid, saved));
  };

  const handleDeleteAutomation = async (id: string) => {
    await api.delete(`/api/automations/${id}`);
    await refreshBootstrap();
    await mirrorToCloud((uid) => deleteAutomationFromFirestore(uid, id));
  };

  const handleRunAutomation = async (id: string) => {
    await api.post(`/api/automations/${id}/run`);
    await refreshBootstrap();
  };

  const handleSavePreferences = async (patch: Partial<UserPreferences>) => {
    const updated = await api.patch<UserPreferences>('/api/preferences', patch);
    setDb((prev) => (prev ? { ...prev, preferences: updated } : prev));
    if (user && user.emailVerified) {
      try {
        await savePreferencesToFirestore(user, updated);
      } catch (err) {
        setBannerError(formatCloudError(err));
      }
    }
  };

  const handleSendChat = async (
    message: string,
    overrideModel?: AIModelId,
    overrideThinking?: ThinkingMode
  ) => {
    await api.post('/api/ai/chat', {
      baseId: activeBase.id,
      tableId: activeTable.id,
      message,
      overrideModel,
      overrideThinking,
    });
    await refreshBootstrap();
  };

  const handleClearChat = async () => {
    await api.delete(`/api/ai/chat/${activeBase.id}`);
    await refreshBootstrap();
  };

  const handleExecuteSuggestedAction = async (
    action: NonNullable<ChatMessage['suggestedAction']>
  ) => {
    if (action.type === 'create_record') {
      const cells = (action.payload.cells as Record<string, CellValue>) || {};
      await handleAddRecord(cells);
    }
  };

  const handleCreateFormulaField = async (
    baseId: string,
    tableId: string,
    name: string,
    formula: string
  ) => {
    await api.post(`/api/bases/${baseId}/tables/${tableId}/fields`, {
      name,
      type: 'formula',
      width: 170,
      formula,
    });
    await refreshBootstrap();
    setActiveBaseId(baseId);
    setActiveTableId(tableId);
    setActiveSection('workspace');
  };

  const handleRunRiskScan = async () => {
    setRiskScanning(true);
    try {
      const res = await api.post<{ assessment: WorkspaceRiskAssessmentResponse }>('/api/risks/scan');
      setRiskAssessment(res.assessment);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Risk scan failed.');
    } finally {
      setRiskScanning(false);
    }
  };

  const handleAcknowledgeRisk = async (alertId: string, acknowledge: boolean, note?: string) => {
    try {
      const updated = await api.post<WorkspaceRiskAssessmentResponse>('/api/risks/acknowledge', {
        alertId,
        acknowledge,
        ...(note ? { note } : {}),
      });
      setRiskAssessment(updated);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to update acknowledgement.');
    }
  };

  const handleSaveRiskThresholds = async (patch: Partial<RiskAlertThresholds>) => {
    try {
      const updated = await api.patch<WorkspaceRiskAssessmentResponse>('/api/risks/thresholds', patch);
      setRiskAssessment(updated);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save risk thresholds.');
    }
  };

  const handleSaveProjectSuite = async (patch: Partial<ProjectSuiteData>) => {
    const updated = await api.patch<ProjectSuiteData>(
      `/api/bases/${activeBase.id}/pm-suite`,
      patch
    );
    setDb((prev) =>
      prev
        ? {
            ...prev,
            pmSuites: {
              ...(prev.pmSuites || {}),
              [activeBase.id]: updated,
            },
          }
        : prev
    );
    void refreshRiskAssessment();
    await mirrorToCloud((uid) => saveProjectSuiteToFirestore(uid, activeBase.id, updated));
  };

  const handleUpdateWbsCode = async (
    tableId: string,
    recordId: string,
    wbsCode: string
  ) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bases: prev.bases.map((b) =>
          b.id !== activeBase.id
            ? b
            : {
                ...b,
                tables: b.tables.map((t) =>
                  t.id !== tableId
                    ? t
                    : {
                        ...t,
                        records: t.records.map((r) =>
                          r.id !== recordId ? r : { ...r, wbsCode }
                        ),
                      }
                ),
              }
        ),
      };
    });
    await api.patch(
      `/api/bases/${activeBase.id}/tables/${tableId}/records/${recordId}`,
      { wbsCode }
    );
    const nextDb = await refreshBootstrap();
    await syncRecordFromDb(nextDb, activeBase.id, tableId, recordId);
  };

  const handleUpdateTableRecordCells = async (
    tableId: string,
    recordId: string,
    updates: Record<string, CellValue>
  ) => {
    await api.patch(
      `/api/bases/${activeBase.id}/tables/${tableId}/records/${recordId}`,
      { cells: updates }
    );
    await refreshBootstrap();
  };

  const handleAddTableTask = async (
    tableId: string,
    cells: Record<string, CellValue>,
    wbsCode: string
  ) => {
    await api.post(`/api/bases/${activeBase.id}/tables/${tableId}/records`, {
      cells,
      wbsCode,
    });
    await refreshBootstrap();
  };

  const handleOpenInGantt = async (tableId: string) => {
    const table = activeBase.tables.find((t) => t.id === tableId);
    setActiveSection('workspace');
    setActiveTableId(tableId);
    if (!table) return;
    const existingGantt = table.views.find((v) => v.type === 'gantt');
    if (existingGantt) {
      setActiveViewId(existingGantt.id);
      return;
    }
    const firstSelect = table.fields.find((f) => f.type === 'singleSelect');
    const dateFields = table.fields.filter((f) => f.type === 'date');
    const startDate =
      dateFields.find((f) => /start|begin/i.test(f.name)) || dateFields[0];
    const endDate =
      dateFields.find((f) => /target|end|due|close/i.test(f.name)) ||
      dateFields[dateFields.length - 1];
    const created = await api.post<WorkspaceView>(
      `/api/bases/${activeBase.id}/tables/${table.id}/views`,
      {
        name: 'Gantt & WBS',
        type: 'gantt',
        filters: [],
        filterConjunction: 'and',
        sorts: [],
        groupByFieldId: null,
        hiddenFieldIds: [],
        rowDensity: db.preferences.defaultDensity,
        ganttStartFieldId: startDate?.id,
        ganttEndFieldId: endDate?.id,
        ganttColorFieldId: firstSelect?.id,
        ganttZoom: 'day',
      }
    );
    await refreshBootstrap();
    setActiveViewId(created.id);
  };

  const activeSuite: ProjectSuiteData = db.pmSuites?.[activeBase.id] || {
    charter: {
      projectTitle: activeBase.name,
      sponsor: db.preferences.ownerName,
      projectManager: db.preferences.ownerName,
      startDate: new Date().toISOString().slice(0, 10),
      targetEndDate: new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10),
      approvalStatus: 'Draft',
      businessCase: '',
      objectives: [],
      highLevelDeliverables: [],
      successCriteria: [],
      constraintsAssumptions: '',
      updatedAt: new Date().toISOString(),
    },
    scope: {
      scopeStatement: '',
      inScopeSummary: [],
      outOfScopeSummary: [],
      deliverables: [],
    },
    budgetItems: [],
    contingencyPercent: 10,
    quality: {
      controlMetricName: 'Quality Metric',
      controlUnit: 'score',
      defects: [],
      controlPoints: [],
      checklist: [],
    },
    risks: [],
    stakeholders: [],
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden p-2.5 sm:p-4 flex flex-col bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Blurred real-world studio backdrop behind floating glass frame */}
      <img
        src="/src/assets/images/cover_product_launch_1795430760934.jpg"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 blur-[6px] brightness-105 dark:brightness-55"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-white/15 dark:from-slate-950/35 dark:via-slate-950/20 dark:to-black/45"
        aria-hidden="true"
      />

      {/* Main Rounded Frosted Clear Glass Workspace Window */}
      <div className="relative z-10 flex-1 flex flex-col overflow-hidden rounded-[24px] glass-window">
        <TopBar
          preferences={db.preferences}
          bases={db.bases}
          activeBase={activeBase}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onSelectBase={handleSelectBase}
          onOpenNewBaseModal={() => setShowNewBaseModal(true)}
          onToggleChat={() => setChatOpen((o) => !o)}
          chatOpen={chatOpen}
          user={user}
          authBusy={authBusy}
          onSignIn={() => {
            void signInWithGoogle();
          }}
          onSignOut={() => {
            void signOutUser();
          }}
          riskAssessment={riskAssessment}
          riskDrawerOpen={riskDrawerOpen}
          onToggleRiskDrawer={() => setRiskDrawerOpen((o) => !o)}
        />

        {bannerError && (
          <div className="px-5 py-2 bg-rose-50/85 dark:bg-rose-950/75 backdrop-blur-md border-b border-rose-200/70 dark:border-rose-800 flex items-center justify-between gap-4 text-xs text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setBannerError(null);
                clearAuthError();
              }}
              className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 flex overflow-hidden">
        {activeSection === 'workspace' && (
          <>
            <ViewsSidebar
              base={activeBase}
              activeTable={activeTable}
              activeView={activeView}
              onSelectTable={handleSelectTable}
              onSelectView={setActiveViewId}
              onCreateTable={handleCreateTable}
              onOpenAiSchemaModal={() => setShowAiSchemaModal(true)}
              onCreateView={handleCreateView}
              onDuplicateView={handleDuplicateView}
              onDeleteView={handleDeleteView}
            />

            <div className="flex-1 flex flex-col overflow-hidden">
              <ViewToolbar
                tableName={activeTable.name}
                fields={activeTable.fields}
                templates={activeTable.templates || []}
                activeView={activeView}
                searchQuery={searchQuery}
                filteredCount={filteredRecords.length}
                totalCount={activeTable.records.length}
                onSearchChange={setSearchQuery}
                onUpdateView={handleUpdateView}
                onAddRecord={() => handleAddRecord()}
                onUseTemplate={handleUseTemplate}
                onOpenNewTemplate={() => {
                  setEditingTemplate(null);
                  setShowTemplateModal(true);
                }}
                onEditTemplate={(tpl) => {
                  setEditingTemplate(tpl);
                  setShowTemplateModal(true);
                }}
                onDeleteTemplate={handleDeleteTemplate}
                onOpenAddField={() => setShowAddFieldModal(true)}
                onImportCsv={handleImportCsv}
                onRunAllAiFields={handleRunAllAiFields}
                aiRunningAll={aiRunningAll}
                preferredExportDatasetId={`table_${activeTable.id}`}
                selectedCount={selectedRecordIds.size}
                onClearSelection={() => setSelectedRecordIds(new Set())}
              />

              {activeView.type === 'grid' && (
                <GridView
                  fields={activeTable.fields}
                  records={filteredRecords}
                  view={activeView}
                  currencySymbol={db.preferences.currencySymbol}
                  onUpdateCell={handleUpdateCell}
                  onAddRecord={handleAddRecord}
                  onDeleteRecord={handleDeleteRecord}
                  onExpandRecord={(rec) => setExpandedRecordId(rec.id)}
                  onOpenAddField={() => setShowAddFieldModal(true)}
                  onDeleteField={handleDeleteField}
                  onEnrichAiCell={handleEnrichAiCell}
                  selectedRecordIds={selectedRecordIds}
                  onToggleSelectRecord={(recordId) =>
                    setSelectedRecordIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(recordId)) next.delete(recordId);
                      else next.add(recordId);
                      return next;
                    })
                  }
                  onToggleSelectAll={(recordIds) =>
                    setSelectedRecordIds((prev) => {
                      const allSelected = recordIds.every((id) => prev.has(id));
                      const next = new Set(prev);
                      if (allSelected) {
                        recordIds.forEach((id) => next.delete(id));
                      } else {
                        recordIds.forEach((id) => next.add(id));
                      }
                      return next;
                    })
                  }
                />
              )}

              {activeView.type === 'kanban' && (
                <KanbanView
                  fields={activeTable.fields}
                  records={filteredRecords}
                  view={activeView}
                  currencySymbol={db.preferences.currencySymbol}
                  onUpdateView={handleUpdateView}
                  onUpdateCell={handleUpdateCell}
                  onAddRecord={handleAddRecord}
                  onExpandRecord={(rec) => setExpandedRecordId(rec.id)}
                />
              )}

              {activeView.type === 'calendar' && (
                <CalendarView
                  fields={activeTable.fields}
                  records={filteredRecords}
                  view={activeView}
                  onUpdateView={handleUpdateView}
                  onAddRecord={handleAddRecord}
                  onExpandRecord={(rec) => setExpandedRecordId(rec.id)}
                />
              )}

              {activeView.type === 'gallery' && (
                <GalleryView
                  fields={activeTable.fields}
                  records={filteredRecords}
                  view={activeView}
                  currencySymbol={db.preferences.currencySymbol}
                  onAddRecord={handleAddRecord}
                  onExpandRecord={(rec) => setExpandedRecordId(rec.id)}
                />
              )}

              {activeView.type === 'gantt' && (
                <GanttView
                  fields={activeTable.fields}
                  records={filteredRecords}
                  allRecords={activeTable.records}
                  view={activeView}
                  onUpdateView={handleUpdateView}
                  onUpdateRecordDates={handleUpdateRecordCells}
                  onUpdateDependencies={handleUpdateDependencies}
                  onUpdateWbsCode={(recordId, wbsCode) =>
                    handleUpdateWbsCode(activeTable.id, recordId, wbsCode)
                  }
                  onAddRecord={handleAddRecord}
                  onCreateStartDateField={handleCreateStartDateField}
                  onExpandRecord={(rec) => setExpandedRecordId(rec.id)}
                />
              )}

              {activeView.type === 'dashboard' && (
                <InsightsView
                  fields={activeTable.fields}
                  records={filteredRecords}
                  totalTableCount={activeTable.records.length}
                  view={activeView}
                  currencySymbol={db.preferences.currencySymbol}
                  ownerId={user?.uid || 'local-workspace'}
                  onUpdateView={handleUpdateView}
                  onExpandRecord={(rec) => setExpandedRecordId(rec.id)}
                />
              )}

              {activeView.type === 'form' && (
                <FormView
                  baseId={activeBase.id}
                  tableId={activeTable.id}
                  tableName={activeTable.name}
                  fields={activeTable.fields}
                  view={activeView}
                  onUpdateView={handleUpdateView}
                  onSubmitRecord={async (cells) => {
                    await handleAddRecord(cells, false);
                  }}
                  onOpenStandalonePreview={() =>
                    setPreviewFormTarget({
                      baseId: activeBase.id,
                      tableId: activeTable.id,
                      viewId: activeView.id,
                    })
                  }
                />
              )}
            </div>
          </>
        )}

        {activeSection === 'project-suite' && (
          <ProjectSuiteView
            base={activeBase}
            suite={activeSuite}
            currencySymbol={db.preferences.currencySymbol}
            onSaveSuite={handleSaveProjectSuite}
            onUpdateWbsCode={handleUpdateWbsCode}
            onUpdateRecordDates={handleUpdateTableRecordCells}
            onAddTask={handleAddTableTask}
            onOpenInGantt={handleOpenInGantt}
            requestedModule={requestedPmModule}
            onClearRequestedModule={() => setRequestedPmModule(null)}
            riskAssessment={riskAssessment}
            riskScanning={riskScanning}
            onRunRiskScan={handleRunRiskScan}
            onAcknowledgeRisk={(alertId, ack) => handleAcknowledgeRisk(alertId, ack)}
            onSaveRiskThresholds={handleSaveRiskThresholds}
          />
        )}

        {activeSection === 'reports' && <ReportBuilderView />}

        {activeSection === 'automations' && (
          <AutomationsView
            bases={db.bases}
            automations={db.automations}
            logs={db.automationLogs}
            onSaveAutomation={handleSaveAutomation}
            onDeleteAutomation={handleDeleteAutomation}
            onRunAutomation={handleRunAutomation}
            onRefreshWorkspace={async () => {
              await refreshBootstrap();
            }}
            defaultOwnerName={db.preferences.ownerName}
            onOpenBase={(baseId) => {
              setActiveBaseId(baseId);
              setActiveSection('workspace');
            }}
          />
        )}

        {activeSection === 'ai-studio' && (
          <AIStudioView
            bases={db.bases}
            activeBase={activeBase}
            preferences={db.preferences}
            logs={db.aiLogs}
            onClearLogs={async () => {
              await api.delete('/api/ai/logs');
              await refreshBootstrap();
            }}
            onOpenSchemaArchitect={() => setShowAiSchemaModal(true)}
            onOpenChat={() => setChatOpen(true)}
            onCreateFormulaField={handleCreateFormulaField}
          />
        )}

        {activeSection === 'preferences' && (
          <PreferencesView
            preferences={db.preferences}
            onSavePreferences={handleSavePreferences}
            user={user}
            authBusy={authBusy}
            cloudBusy={cloudBusy}
            cloudNotice={cloudNotice}
            onSignIn={() => {
              void signInWithGoogle();
            }}
            onSignOut={() => {
              void signOutUser();
            }}
            onPushCloud={handlePushCloud}
            onPullCloud={handlePullCloud}
          />
        )}

        <AIChatDrawer
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          activeBase={activeBase}
          activeTable={activeTable}
          preferences={db.preferences}
          messages={db.chatThreads[activeBase.id] || []}
          onSendMessage={handleSendChat}
          onClearChat={handleClearChat}
          onExecuteSuggestedAction={handleExecuteSuggestedAction}
        />

        <RiskAlertDrawer
          open={riskDrawerOpen}
          assessment={riskAssessment}
          scanning={riskScanning}
          onClose={() => setRiskDrawerOpen(false)}
          onRunScan={handleRunRiskScan}
          onAcknowledge={handleAcknowledgeRisk}
          onOpenForecastDashboard={(projectId) => {
            if (projectId) setActiveBaseId(projectId);
            setRequestedPmModule('forecast');
            setActiveSection('project-suite');
          }}
        />
      </div>
      </div>

      <RecordDrawer
        record={expandedRecord}
        fields={activeTable.fields}
        allRecords={activeTable.records}
        ownerName={db.preferences.ownerName}
        currencySymbol={db.preferences.currencySymbol}
        onClose={() => setExpandedRecordId(null)}
        onUpdateCell={handleUpdateCell}
        onUpdateDependencies={handleUpdateDependencies}
        onAddComment={handleAddComment}
        onDeleteRecord={handleDeleteRecord}
        onEnrichAiCell={handleEnrichAiCell}
      />

      <NewBaseModal
        open={showNewBaseModal}
        onClose={() => setShowNewBaseModal(false)}
        onCreate={handleCreateBase}
      />

      <AddFieldModal
        open={showAddFieldModal}
        onClose={() => setShowAddFieldModal(false)}
        onCreate={handleCreateField}
      />

      <AiSchemaModal
        open={showAiSchemaModal}
        onClose={() => setShowAiSchemaModal(false)}
        onGenerate={handleGenerateTableAI}
      />

      <RecordTemplateModal
        open={showTemplateModal}
        fields={activeTable.fields}
        records={activeTable.records}
        initialTemplate={editingTemplate}
        onClose={() => {
          setShowTemplateModal(false);
          setEditingTemplate(null);
        }}
        onSave={handleSaveTemplate}
      />
    </div>
  );
}
