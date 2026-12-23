import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AIInteractionLog,
  AutomationRule,
  AutomationRunLog,
  BaseDef,
  ChatMessage,
  CustomReportConfig,
  DashboardConfig,
  FieldDef,
  ProjectSuiteData,
  RecordRow,
  RecordTemplate,
  RiskAlertAcknowledgement,
  RiskAlertSeverity,
  RiskAlertThresholds,
  RiskScanHistoryEntry,
  SavedFilterPreset,
  TableDef,
  UserPreferences,
  WorkspaceDatabase,
  WorkspaceView,
} from '../src/types/workspace.ts';
import { DEFAULT_RISK_THRESHOLDS, normalizeThresholds } from '../src/utils/riskEngine.ts';
import { buildDefaultProjectSuite } from './pmDefaults.ts';
import { INITIAL_WORKSPACE_DB } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'workspace-db.json');

let memoryDb: WorkspaceDatabase | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function getDb(): Promise<WorkspaceDatabase> {
  if (memoryDb) {
    return memoryDb;
  }

  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as WorkspaceDatabase;
    memoryDb = {
      ...clone(INITIAL_WORKSPACE_DB),
      ...parsed,
      preferences: {
        ...clone(INITIAL_WORKSPACE_DB.preferences),
        ...(parsed.preferences || {}),
      },
      chatThreads: parsed.chatThreads || {},
      aiLogs: parsed.aiLogs || [],
      automationLogs: parsed.automationLogs || [],
      automations: parsed.automations || [],
      savedFilters: parsed.savedFilters || [],
      savedReports: parsed.savedReports || [],
      dashboardConfigs: parsed.dashboardConfigs || [],
      riskAcknowledgements: parsed.riskAcknowledgements || [],
      riskThresholds: normalizeThresholds(parsed.riskThresholds || DEFAULT_RISK_THRESHOLDS),
      riskScanHistory: parsed.riskScanHistory || [],
      projectIntelligenceAnalyses: parsed.projectIntelligenceAnalyses || [],
      pmSuites: { ...(parsed.pmSuites || {}) },
      bases: (parsed.bases?.length ? parsed.bases : clone(INITIAL_WORKSPACE_DB.bases)).map(
        (b) => ({
          ...b,
          tables: b.tables.map((t) => ({
            ...t,
            templates: t.templates || [],
          })),
        })
      ),
    };

    let mutated = false;
    for (const base of memoryDb.bases) {
      if (!memoryDb.pmSuites![base.id]) {
        memoryDb.pmSuites![base.id] = buildDefaultProjectSuite(
          base.id,
          base.name,
          memoryDb.preferences.ownerName,
          memoryDb.preferences.ownerEmail
        );
        mutated = true;
      }
      if (base.id === 'base_product_launch') {
        const initTbl = base.tables.find((t) => t.id === 'tbl_initiatives');
        if (initTbl) {
          const seedInit = INITIAL_WORKSPACE_DB.bases[0]?.tables[0];
          if (seedInit) {
            if (!initTbl.fields.some((f) => f.id === 'fld_start_date')) {
              const targetIdx = initTbl.fields.findIndex((f) => f.id === 'fld_target_date');
              const startField = seedInit.fields.find((f) => f.id === 'fld_start_date');
              if (startField) {
                initTbl.fields.splice(targetIdx >= 0 ? targetIdx : initTbl.fields.length, 0, clone(startField));
                mutated = true;
              }
            }
            if (!initTbl.views.some((v) => v.type === 'gantt')) {
              const seedGantt = seedInit.views.find((v) => v.type === 'gantt');
              if (seedGantt) {
                initTbl.views.push(clone(seedGantt));
                mutated = true;
              }
            }
            for (const rec of initTbl.records) {
              const seedRec = seedInit.records.find((sr) => sr.id === rec.id);
              if (seedRec) {
                if (!rec.wbsCode && seedRec.wbsCode) {
                  rec.wbsCode = seedRec.wbsCode;
                  mutated = true;
                }
                if (!rec.dependsOn && seedRec.dependsOn) {
                  rec.dependsOn = [...seedRec.dependsOn];
                  mutated = true;
                }
                if (!rec.cells.fld_start_date && seedRec.cells.fld_start_date) {
                  rec.cells.fld_start_date = seedRec.cells.fld_start_date;
                  mutated = true;
                }
              }
            }
          }
        }
      }
    }
    if (mutated) {
      await persistDb();
    }

    return memoryDb;
  } catch {
    memoryDb = clone(INITIAL_WORKSPACE_DB);
    await persistDb();
    return memoryDb;
  }
}

export async function persistDb(): Promise<void> {
  if (!memoryDb) return;
  const snapshot = JSON.stringify(memoryDb, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.tmp`;
    await fs.writeFile(tmpFile, snapshot, 'utf8');
    await fs.rename(tmpFile, DB_FILE);
  });
  return writeQueue;
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function findBase(baseId: string): Promise<BaseDef | undefined> {
  const db = await getDb();
  return db.bases.find((b) => b.id === baseId);
}

export async function findTable(
  baseId: string,
  tableId: string
): Promise<{ base: BaseDef; table: TableDef } | undefined> {
  const base = await findBase(baseId);
  if (!base) return undefined;
  const table = base.tables.find((t) => t.id === tableId);
  if (!table) return undefined;
  return { base, table };
}

export async function addBase(input: {
  name: string;
  description?: string;
  accent?: BaseDef['accent'];
}): Promise<BaseDef> {
  const db = await getDb();
  const tableId = uid('tbl');
  const titleFieldId = uid('fld');
  const statusFieldId = uid('fld');
  const dateFieldId = uid('fld');
  const newBase: BaseDef = {
    id: uid('base'),
    name: input.name.trim() || 'Untitled Base',
    description: input.description?.trim() || 'Custom project workspace',
    accent: input.accent || 'blue',
    createdAt: new Date().toISOString(),
    tables: [
      {
        id: tableId,
        name: 'Primary Table',
        description: 'Structured project records',
        fields: [
          { id: titleFieldId, name: 'Name', type: 'text', width: 240, required: true },
          {
            id: statusFieldId,
            name: 'Status',
            type: 'singleSelect',
            width: 150,
            options: [
              { id: uid('opt'), label: 'To Do', tone: 'slate' },
              { id: uid('opt'), label: 'In Progress', tone: 'blue' },
              { id: uid('opt'), label: 'Done', tone: 'emerald' },
            ],
          },
          { id: dateFieldId, name: 'Due Date', type: 'date', width: 140 },
        ],
        records: [
          {
            id: uid('rec'),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            cells: {
              [titleFieldId]: 'Initial Milestone',
              [statusFieldId]: 'To Do',
              [dateFieldId]: new Date().toISOString().slice(0, 10),
            },
          },
        ],
        views: [
          {
            id: uid('vw'),
            name: 'Main Grid',
            type: 'grid',
            tableId,
            filters: [],
            filterConjunction: 'and',
            sorts: [],
            groupByFieldId: null,
            hiddenFieldIds: [],
            rowDensity: db.preferences.defaultDensity,
          },
          {
            id: uid('vw'),
            name: 'Status Kanban',
            type: 'kanban',
            tableId,
            filters: [],
            filterConjunction: 'and',
            sorts: [],
            groupByFieldId: null,
            hiddenFieldIds: [],
            rowDensity: db.preferences.defaultDensity,
            kanbanFieldId: statusFieldId,
          },
        ],
      },
    ],
  };
  db.bases.push(newBase);
  if (!db.pmSuites) db.pmSuites = {};
  db.pmSuites[newBase.id] = buildDefaultProjectSuite(
    newBase.id,
    newBase.name,
    db.preferences.ownerName,
    db.preferences.ownerEmail
  );
  await persistDb();
  return newBase;
}

export async function addTable(
  baseId: string,
  table: Omit<TableDef, 'id' | 'views'> & { views?: WorkspaceView[] }
): Promise<TableDef | null> {
  const base = await findBase(baseId);
  if (!base) return null;
  const db = await getDb();
  const tableId = uid('tbl');
  const firstSelect = table.fields.find((f) => f.type === 'singleSelect');
  const firstDate = table.fields.find((f) => f.type === 'date');

  const views: WorkspaceView[] =
    table.views && table.views.length > 0
      ? table.views.map((v) => ({ ...v, tableId }))
      : [
          {
            id: uid('vw'),
            name: 'Grid View',
            type: 'grid',
            tableId,
            filters: [],
            filterConjunction: 'and',
            sorts: [],
            groupByFieldId: null,
            hiddenFieldIds: [],
            rowDensity: db.preferences.defaultDensity,
          },
          ...(firstSelect
            ? [
                {
                  id: uid('vw'),
                  name: 'Kanban Board',
                  type: 'kanban' as const,
                  tableId,
                  filters: [],
                  filterConjunction: 'and' as const,
                  sorts: [],
                  groupByFieldId: null,
                  hiddenFieldIds: [],
                  rowDensity: db.preferences.defaultDensity,
                  kanbanFieldId: firstSelect.id,
                },
              ]
            : []),
          ...(firstDate
            ? [
                {
                  id: uid('vw'),
                  name: 'Calendar',
                  type: 'calendar' as const,
                  tableId,
                  filters: [],
                  filterConjunction: 'and' as const,
                  sorts: [],
                  groupByFieldId: null,
                  hiddenFieldIds: [],
                  rowDensity: db.preferences.defaultDensity,
                  calendarFieldId: firstDate.id,
                },
              ]
            : []),
        ];

  const created: TableDef = {
    id: tableId,
    name: table.name,
    description: table.description,
    fields: table.fields,
    records: table.records,
    views,
  };
  base.tables.push(created);
  await persistDb();
  return created;
}

export async function addField(
  baseId: string,
  tableId: string,
  field: Omit<FieldDef, 'id'>
): Promise<FieldDef | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const newField: FieldDef = {
    ...field,
    id: uid('fld'),
    width: field.width || 160,
  };
  match.table.fields.push(newField);
  await persistDb();
  return newField;
}

export async function updateField(
  baseId: string,
  tableId: string,
  fieldId: string,
  patch: Partial<FieldDef>
): Promise<FieldDef | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const idx = match.table.fields.findIndex((f) => f.id === fieldId);
  if (idx === -1) return null;
  match.table.fields[idx] = { ...match.table.fields[idx], ...patch, id: fieldId };
  await persistDb();
  return match.table.fields[idx];
}

export async function deleteField(
  baseId: string,
  tableId: string,
  fieldId: string
): Promise<boolean> {
  const match = await findTable(baseId, tableId);
  if (!match) return false;
  if (match.table.fields.length <= 1) return false;
  match.table.fields = match.table.fields.filter((f) => f.id !== fieldId);
  for (const rec of match.table.records) {
    delete rec.cells[fieldId];
  }
  for (const vw of match.table.views) {
    vw.filters = vw.filters.filter((fl) => fl.fieldId !== fieldId);
    vw.sorts = vw.sorts.filter((sr) => sr.fieldId !== fieldId);
    vw.hiddenFieldIds = vw.hiddenFieldIds.filter((id) => id !== fieldId);
    if (vw.groupByFieldId === fieldId) vw.groupByFieldId = null;
  }
  for (const tpl of match.table.templates || []) {
    delete tpl.cells[fieldId];
  }
  await persistDb();
  return true;
}

export async function addRecordTemplate(
  baseId: string,
  tableId: string,
  input: {
    name: string;
    description?: string;
    cells: RecordTemplate['cells'];
  }
): Promise<RecordTemplate | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const now = new Date().toISOString();
  const created: RecordTemplate = {
    id: uid('tpl'),
    name: input.name.trim(),
    description: input.description?.trim() || '',
    cells: { ...(input.cells || {}) },
    createdAt: now,
    updatedAt: now,
  };
  if (!match.table.templates) {
    match.table.templates = [];
  }
  match.table.templates.push(created);
  await persistDb();
  return created;
}

export async function updateRecordTemplate(
  baseId: string,
  tableId: string,
  templateId: string,
  patch: Partial<Pick<RecordTemplate, 'name' | 'description' | 'cells'>>
): Promise<RecordTemplate | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const list = match.table.templates || [];
  const idx = list.findIndex((t) => t.id === templateId);
  if (idx === -1) return null;
  list[idx] = {
    ...list[idx],
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.cells !== undefined ? { cells: { ...patch.cells } } : {}),
    updatedAt: new Date().toISOString(),
  };
  await persistDb();
  return list[idx];
}

export async function deleteRecordTemplate(
  baseId: string,
  tableId: string,
  templateId: string
): Promise<boolean> {
  const match = await findTable(baseId, tableId);
  if (!match) return false;
  const before = (match.table.templates || []).length;
  match.table.templates = (match.table.templates || []).filter((t) => t.id !== templateId);
  if (match.table.templates.length === before) return false;
  await persistDb();
  return true;
}

export async function addRecord(
  baseId: string,
  tableId: string,
  cells: RecordRow['cells'],
  dependsOn?: string[],
  wbsCode?: string
): Promise<RecordRow | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const now = new Date().toISOString();
  const row: RecordRow = {
    id: uid('rec'),
    cells: { ...cells },
    createdAt: now,
    updatedAt: now,
    ...(wbsCode ? { wbsCode } : {}),
    ...(Array.isArray(dependsOn) && dependsOn.length > 0 ? { dependsOn: [...dependsOn] } : {}),
  };
  match.table.records.push(row);
  await persistDb();
  return row;
}

export async function updateRecord(
  baseId: string,
  tableId: string,
  recordId: string,
  patch: {
    cells?: RecordRow['cells'];
    comments?: RecordRow['comments'];
    dependsOn?: string[];
    wbsCode?: string;
    parentId?: string | null;
  }
): Promise<RecordRow | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const rec = match.table.records.find((r) => r.id === recordId);
  if (!rec) return null;
  if (patch.cells) {
    rec.cells = { ...rec.cells, ...patch.cells };
  }
  if (patch.comments) {
    rec.comments = patch.comments;
  }
  if (patch.wbsCode !== undefined) {
    rec.wbsCode = patch.wbsCode.trim();
  }
  if (patch.parentId !== undefined) {
    rec.parentId = patch.parentId;
  }
  if (patch.dependsOn !== undefined) {
    const validIds = new Set(match.table.records.map((r) => r.id));
    rec.dependsOn = Array.from(
      new Set(patch.dependsOn.filter((id) => id !== recordId && validIds.has(id)))
    );
  }
  rec.updatedAt = new Date().toISOString();
  await persistDb();
  return rec;
}

export async function deleteRecord(
  baseId: string,
  tableId: string,
  recordId: string
): Promise<boolean> {
  const match = await findTable(baseId, tableId);
  if (!match) return false;
  const before = match.table.records.length;
  match.table.records = match.table.records.filter((r) => r.id !== recordId);
  if (match.table.records.length === before) return false;
  for (const r of match.table.records) {
    if (r.dependsOn?.includes(recordId)) {
      r.dependsOn = r.dependsOn.filter((id) => id !== recordId);
    }
  }
  await persistDb();
  return true;
}

export async function addView(
  baseId: string,
  tableId: string,
  view: Omit<WorkspaceView, 'id' | 'tableId'>
): Promise<WorkspaceView | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const created: WorkspaceView = {
    ...view,
    id: uid('vw'),
    tableId,
  };
  match.table.views.push(created);
  await persistDb();
  return created;
}

export async function updateView(
  baseId: string,
  tableId: string,
  viewId: string,
  patch: Partial<WorkspaceView>
): Promise<WorkspaceView | null> {
  const match = await findTable(baseId, tableId);
  if (!match) return null;
  const idx = match.table.views.findIndex((v) => v.id === viewId);
  if (idx === -1) return null;
  match.table.views[idx] = { ...match.table.views[idx], ...patch, id: viewId, tableId };
  await persistDb();
  return match.table.views[idx];
}

export async function deleteView(
  baseId: string,
  tableId: string,
  viewId: string
): Promise<boolean> {
  const match = await findTable(baseId, tableId);
  if (!match) return false;
  if (match.table.views.length <= 1) return false;
  match.table.views = match.table.views.filter((v) => v.id !== viewId);
  await persistDb();
  return true;
}

export async function updatePreferences(
  patch: Partial<UserPreferences>
): Promise<UserPreferences> {
  const db = await getDb();
  db.preferences = { ...db.preferences, ...patch };
  await persistDb();
  return db.preferences;
}

export async function updateProjectSuite(
  baseId: string,
  patch: Partial<ProjectSuiteData>
): Promise<ProjectSuiteData | null> {
  const db = await getDb();
  const base = db.bases.find((b) => b.id === baseId);
  if (!base) return null;
  if (!db.pmSuites) db.pmSuites = {};
  const existing =
    db.pmSuites[baseId] ||
    buildDefaultProjectSuite(
      base.id,
      base.name,
      db.preferences.ownerName,
      db.preferences.ownerEmail
    );
  const next: ProjectSuiteData = {
    ...existing,
    ...patch,
    ...(patch.charter ? { charter: { ...existing.charter, ...patch.charter, updatedAt: new Date().toISOString() } } : {}),
    ...(patch.scope ? { scope: { ...existing.scope, ...patch.scope } } : {}),
    ...(patch.quality ? { quality: { ...existing.quality, ...patch.quality } } : {}),
  };
  db.pmSuites[baseId] = next;
  await persistDb();
  return next;
}

export async function appendAiLog(
  entry: Omit<AIInteractionLog, 'id' | 'timestamp'>
): Promise<AIInteractionLog> {
  const db = await getDb();
  const full: AIInteractionLog = {
    ...entry,
    id: uid('ailog'),
    timestamp: new Date().toISOString(),
  };
  db.aiLogs.unshift(full);
  if (db.aiLogs.length > 200) {
    db.aiLogs = db.aiLogs.slice(0, 200);
  }
  await persistDb();
  return full;
}

export async function appendChatMessages(
  threadKey: string,
  messages: ChatMessage[]
): Promise<ChatMessage[]> {
  const db = await getDb();
  const existing = db.chatThreads[threadKey] || [];
  db.chatThreads[threadKey] = [...existing, ...messages].slice(-80);
  await persistDb();
  return db.chatThreads[threadKey];
}

export async function clearChatThread(threadKey: string): Promise<void> {
  const db = await getDb();
  db.chatThreads[threadKey] = [];
  await persistDb();
}

export async function upsertAutomation(rule: AutomationRule): Promise<AutomationRule> {
  const db = await getDb();
  const idx = db.automations.findIndex((a) => a.id === rule.id);
  if (idx === -1) {
    db.automations.unshift(rule);
  } else {
    db.automations[idx] = rule;
  }
  await persistDb();
  return rule;
}

export async function deleteAutomation(id: string): Promise<boolean> {
  const db = await getDb();
  const before = db.automations.length;
  db.automations = db.automations.filter((a) => a.id !== id);
  if (db.automations.length === before) return false;
  await persistDb();
  return true;
}

export async function appendAutomationLog(
  log: Omit<AutomationRunLog, 'id' | 'timestamp'>
): Promise<AutomationRunLog> {
  const db = await getDb();
  const entry: AutomationRunLog = {
    ...log,
    id: uid('alog'),
    timestamp: new Date().toISOString(),
  };
  db.automationLogs.unshift(entry);
  if (db.automationLogs.length > 150) {
    db.automationLogs = db.automationLogs.slice(0, 150);
  }
  await persistDb();
  return entry;
}

export async function listSavedFilters(ownerId: string, scopeKey?: string): Promise<SavedFilterPreset[]> {
  const db = await getDb();
  const list = db.savedFilters || [];
  return list.filter(
    (item) => item.ownerId === ownerId && (!scopeKey || item.scopeKey === scopeKey)
  );
}

export async function upsertSavedFilter(
  ownerId: string,
  input: Partial<SavedFilterPreset> & { name: string; scopeKey: string; filterGroup: SavedFilterPreset['filterGroup'] }
): Promise<SavedFilterPreset> {
  const db = await getDb();
  if (!db.savedFilters) db.savedFilters = [];
  const now = new Date().toISOString();
  const id = input.id || uid('sflt');
  const existingIdx = db.savedFilters.findIndex((f) => f.id === id);

  if (existingIdx !== -1 && db.savedFilters[existingIdx].ownerId !== ownerId) {
    throw new Error('Cannot modify a saved filter owned by another user.');
  }

  if (input.isDefault) {
    for (const f of db.savedFilters) {
      if (f.ownerId === ownerId && f.scopeKey === input.scopeKey) {
        f.isDefault = false;
      }
    }
  }

  const saved: SavedFilterPreset = {
    id,
    ownerId,
    name: input.name.trim().slice(0, 100),
    scopeKey: input.scopeKey.trim().slice(0, 140),
    filterGroup: input.filterGroup,
    isDefault: Boolean(input.isDefault),
    createdAt: existingIdx !== -1 ? db.savedFilters[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx === -1) db.savedFilters.unshift(saved);
  else db.savedFilters[existingIdx] = saved;
  await persistDb();
  return saved;
}

export async function deleteSavedFilter(ownerId: string, id: string): Promise<boolean> {
  const db = await getDb();
  if (!db.savedFilters) return false;
  const target = db.savedFilters.find((f) => f.id === id);
  if (!target || target.ownerId !== ownerId) return false;
  db.savedFilters = db.savedFilters.filter((f) => f.id !== id);
  await persistDb();
  return true;
}

export async function listSavedReports(ownerId: string): Promise<CustomReportConfig[]> {
  const db = await getDb();
  return (db.savedReports || []).filter((r) => r.ownerId === ownerId);
}

export async function upsertSavedReport(
  ownerId: string,
  input: Partial<CustomReportConfig> & { name: string; dataSourceKey: string }
): Promise<CustomReportConfig> {
  const db = await getDb();
  if (!db.savedReports) db.savedReports = [];
  const now = new Date().toISOString();
  const id = input.id || uid('rpt');
  const existingIdx = db.savedReports.findIndex((r) => r.id === id);

  if (existingIdx !== -1 && db.savedReports[existingIdx].ownerId !== ownerId) {
    throw new Error('Cannot modify a report owned by another user.');
  }

  const saved: CustomReportConfig = {
    id,
    ownerId,
    name: input.name.trim().slice(0, 120),
    description: input.description?.trim().slice(0, 400) || '',
    reportType: input.reportType || 'detailed',
    dataSourceKey: input.dataSourceKey,
    columnIds: Array.isArray(input.columnIds) ? input.columnIds : [],
    dateFieldId: input.dateFieldId,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    filterGroup: input.filterGroup || { id: 'root', conjunction: 'and', rules: [], groups: [] },
    groupByFieldId: input.groupByFieldId,
    sortFieldId: input.sortFieldId,
    sortDirection: input.sortDirection || 'desc',
    metrics: Array.isArray(input.metrics) ? input.metrics : [],
    layout: input.layout || 'split',
    createdAt: existingIdx !== -1 ? db.savedReports[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx === -1) db.savedReports.unshift(saved);
  else db.savedReports[existingIdx] = saved;
  await persistDb();
  return saved;
}

export async function deleteSavedReport(ownerId: string, id: string): Promise<boolean> {
  const db = await getDb();
  if (!db.savedReports) return false;
  const target = db.savedReports.find((r) => r.id === id);
  if (!target || target.ownerId !== ownerId) return false;
  db.savedReports = db.savedReports.filter((r) => r.id !== id);
  await persistDb();
  return true;
}

export async function listDashboardConfigs(ownerId: string, scopeKey?: string): Promise<DashboardConfig[]> {
  const db = await getDb();
  return (db.dashboardConfigs || []).filter(
    (d) => d.ownerId === ownerId && (!scopeKey || d.scopeKey === scopeKey)
  );
}

export async function upsertDashboardConfig(
  ownerId: string,
  input: Partial<DashboardConfig> & { name: string; scopeKey: string }
): Promise<DashboardConfig> {
  const db = await getDb();
  if (!db.dashboardConfigs) db.dashboardConfigs = [];
  const now = new Date().toISOString();
  const id = input.id || uid('dash');
  const existingIdx = db.dashboardConfigs.findIndex((d) => d.id === id);

  if (existingIdx !== -1 && db.dashboardConfigs[existingIdx].ownerId !== ownerId) {
    throw new Error('Cannot modify a dashboard configuration owned by another user.');
  }

  if (input.isDefault) {
    for (const d of db.dashboardConfigs) {
      if (d.ownerId === ownerId && d.scopeKey === input.scopeKey) {
        d.isDefault = false;
      }
    }
  }

  const saved: DashboardConfig = {
    id,
    ownerId,
    name: input.name.trim().slice(0, 100),
    scopeKey: input.scopeKey.trim().slice(0, 140),
    isDefault: Boolean(input.isDefault),
    widgetOrder: Array.isArray(input.widgetOrder) && input.widgetOrder.length > 0
      ? input.widgetOrder
      : ['kpi_total', 'kpi_primary', 'kpi_secondary', 'kpi_leading', 'chart_breakdown', 'chart_trend', 'table_records'],
    hiddenWidgets: Array.isArray(input.hiddenWidgets) ? input.hiddenWidgets : [],
    groupByFieldId: input.groupByFieldId,
    metricFieldId: input.metricFieldId,
    dateFieldId: input.dateFieldId,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    categoryFilter: input.categoryFilter,
    savedFilterId: input.savedFilterId,
    updatedAt: now,
  };

  if (existingIdx === -1) db.dashboardConfigs.unshift(saved);
  else db.dashboardConfigs[existingIdx] = saved;
  await persistDb();
  return saved;
}

export async function deleteDashboardConfig(ownerId: string, id: string): Promise<boolean> {
  const db = await getDb();
  if (!db.dashboardConfigs) return false;
  const target = db.dashboardConfigs.find((d) => d.id === id);
  if (!target || target.ownerId !== ownerId) return false;
  db.dashboardConfigs = db.dashboardConfigs.filter((d) => d.id !== id);
  await persistDb();
  return true;
}

export async function acknowledgeRiskAlert(
  ownerId: string,
  alertId: string,
  severityAtAck: RiskAlertSeverity,
  note?: string
): Promise<RiskAlertAcknowledgement> {
  const db = await getDb();
  if (!db.riskAcknowledgements) db.riskAcknowledgements = [];
  const now = new Date().toISOString();
  const cleanNote = note?.trim().slice(0, 300) || undefined;
  const idx = db.riskAcknowledgements.findIndex(
    (a) => a.ownerId === ownerId && a.alertId === alertId
  );
  const record: RiskAlertAcknowledgement = {
    alertId,
    ownerId,
    acknowledgedAt: now,
    severityAtAck,
    ...(cleanNote ? { note: cleanNote } : {}),
  };
  if (idx === -1) db.riskAcknowledgements.unshift(record);
  else db.riskAcknowledgements[idx] = record;
  await persistDb();
  return record;
}

export async function unacknowledgeRiskAlert(
  ownerId: string,
  alertId: string
): Promise<boolean> {
  const db = await getDb();
  if (!db.riskAcknowledgements) return false;
  const before = db.riskAcknowledgements.length;
  db.riskAcknowledgements = db.riskAcknowledgements.filter(
    (a) => !(a.ownerId === ownerId && a.alertId === alertId)
  );
  if (db.riskAcknowledgements.length === before) return false;
  await persistDb();
  return true;
}

export async function updateRiskThresholds(
  patch: Partial<RiskAlertThresholds>
): Promise<RiskAlertThresholds> {
  const db = await getDb();
  db.riskThresholds = normalizeThresholds({
    ...(db.riskThresholds || DEFAULT_RISK_THRESHOLDS),
    ...patch,
  });
  await persistDb();
  return db.riskThresholds;
}

export async function appendRiskScanHistory(
  entry: Omit<RiskScanHistoryEntry, 'id' | 'timestamp'>
): Promise<RiskScanHistoryEntry> {
  const db = await getDb();
  if (!db.riskScanHistory) db.riskScanHistory = [];
  const full: RiskScanHistoryEntry = {
    ...entry,
    id: uid('rscan'),
    timestamp: new Date().toISOString(),
  };
  db.riskScanHistory.unshift(full);
  if (db.riskScanHistory.length > 50) {
    db.riskScanHistory = db.riskScanHistory.slice(0, 50);
  }
  await persistDb();
  return full;
}

