import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  AutomationRule,
  BaseDef,
  FieldDef,
  ProjectSuiteData,
  RecordComment,
  RecordRow,
  RecordTemplate,
  SelectTone,
  TableDef,
  UserPreferences,
  WorkspaceDatabase,
  WorkspaceView,
} from '../types/workspace';
import type { PiProjectAnalysis } from '../types/projectIntelligence';

// Constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MAX_LEN = {
  id: 128,
  displayName: 120,
  photoURL: 500,
  email: 254,
  workspaceBrandName: 80,
  ownerName: 120,
  currencySymbol: 6,
  customSystemPrompt: 2000,
  baseName: 120,
  baseDescription: 600,
  tableName: 120,
  tableDescription: 600,
  wbsCode: 64,
  autoName: 120,
  autoDescription: 500,
  conditionValue: 500,
  targetValue: 1000,
  aiPromptTemplate: 1500,
  webhookUrl: 500,
  lastRunAt: 64,
  fieldsList: 60,
  viewsList: 40,
  templatesList: 40,
  dependsOnList: 50,
  commentsList: 100,
  budgetList: 100,
  risksList: 100,
  stakeholdersList: 100,
  piProjectName: 160,
  piCategory: 80,
  piMarketNotes: 4000,
  piRequirements: 80,
  piWorkforce: 50,
  piSchedule: 80,
  piRisks: 60,
  piOptimizations: 40,
  piVersions: 40,
  piAuditLog: 120,
  piCitations: 40,
} as const;

const VALID_ACCENTS: SelectTone[] = ['slate', 'blue', 'emerald', 'amber', 'rose', 'indigo'];

function clampStr(val: unknown, max: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > max ? s.slice(0, max) : s;
}

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, MAX_LEN.id);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function sanitizeEmail(raw: string | null | undefined, fallback = 'user@example.com'): string {
  const trimmed = clampStr(raw?.trim() || '', MAX_LEN.email);
  return EMAIL_PATTERN.test(trimmed) ? trimmed : fallback;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object' && !(val instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return val;
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function buildPrivateProfilePayload(
  uid: string,
  email: string,
  prefs: UserPreferences,
  includeCreatedAt: boolean
) {
  const base: Record<string, unknown> = {
    uid,
    email: sanitizeEmail(prefs.ownerEmail || email, email),
    workspaceBrandName: clampStr(prefs.workspaceBrandName.trim() || 'Folio Harbor', MAX_LEN.workspaceBrandName),
    ownerName: clampStr(prefs.ownerName.trim() || 'Workspace Owner', MAX_LEN.ownerName),
    theme: ['light', 'dark', 'system'].includes(prefs.theme) ? prefs.theme : 'light',
    accentColor: ['cobalt', 'emerald', 'indigo', 'slate'].includes(prefs.accentColor)
      ? prefs.accentColor
      : 'cobalt',
    defaultDensity: ['compact', 'standard', 'tall'].includes(prefs.defaultDensity)
      ? prefs.defaultDensity
      : 'standard',
    currencySymbol: clampStr(prefs.currencySymbol || '$', MAX_LEN.currencySymbol, '$'),
    dateFormat: ['YYYY-MM-DD', 'MMM D, YYYY', 'DD/MM/YYYY'].includes(prefs.dateFormat)
      ? prefs.dateFormat
      : 'YYYY-MM-DD',
    defaultModel: [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-4-carbon',
      'gemini-4-neon',
    ].includes(prefs.defaultModel)
      ? prefs.defaultModel
      : 'gemini-4-hydrogen',
    thinkingMode: ['high', 'low'].includes(prefs.thinkingMode) ? prefs.thinkingMode : 'high',
    assistantPersona: ['operations_architect', 'executive_analyst', 'data_steward', 'custom'].includes(
      prefs.assistantPersona
    )
      ? prefs.assistantPersona
      : 'operations_architect',
    customSystemPrompt: clampStr(prefs.customSystemPrompt || '', MAX_LEN.customSystemPrompt),
    autoRunAiFields: Boolean(prefs.autoRunAiFields),
    confirmBulkAiWrites: Boolean(prefs.confirmBulkAiWrites),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

export async function ensureUserProfiles(
  user: User,
  fallbackPreferences: UserPreferences
): Promise<UserPreferences | null> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      const displayName = clampStr(
        user.displayName?.trim() || fallbackPreferences.ownerName || 'Workspace Owner',
        MAX_LEN.displayName
      );
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        payload.photoURL = clampStr(user.photoURL, MAX_LEN.photoURL);
      }
      await setDoc(userRef, payload);
    }

    const privRef = doc(db, 'users', uid, 'private', 'profile');
    const privSnap = await getDoc(privRef);
    if (privSnap.exists()) {
      const data = privSnap.data();
      return {
        ...fallbackPreferences,
        workspaceBrandName: String(data.workspaceBrandName || fallbackPreferences.workspaceBrandName),
        ownerName: String(data.ownerName || fallbackPreferences.ownerName),
        ownerEmail: String(data.email || user.email || fallbackPreferences.ownerEmail),
        avatarUrl: user.photoURL || fallbackPreferences.avatarUrl,
        theme: (data.theme as UserPreferences['theme']) || fallbackPreferences.theme,
        accentColor: (data.accentColor as UserPreferences['accentColor']) || fallbackPreferences.accentColor,
        defaultDensity: (data.defaultDensity as UserPreferences['defaultDensity']) || fallbackPreferences.defaultDensity,
        currencySymbol: String(data.currencySymbol || fallbackPreferences.currencySymbol),
        dateFormat: (data.dateFormat as UserPreferences['dateFormat']) || fallbackPreferences.dateFormat,
        defaultModel: (data.defaultModel as UserPreferences['defaultModel']) || fallbackPreferences.defaultModel,
        thinkingMode: (data.thinkingMode as UserPreferences['thinkingMode']) || fallbackPreferences.thinkingMode,
        assistantPersona: (data.assistantPersona as UserPreferences['assistantPersona']) || fallbackPreferences.assistantPersona,
        customSystemPrompt: String(data.customSystemPrompt ?? fallbackPreferences.customSystemPrompt),
        autoRunAiFields: Boolean(data.autoRunAiFields),
        confirmBulkAiWrites: Boolean(data.confirmBulkAiWrites),
      };
    }

    const seedPrefs: UserPreferences = {
      ...fallbackPreferences,
      ownerName: user.displayName || fallbackPreferences.ownerName,
      ownerEmail: user.email || fallbackPreferences.ownerEmail,
      avatarUrl: user.photoURL || fallbackPreferences.avatarUrl,
    };
    const email = sanitizeEmail(user.email || seedPrefs.ownerEmail);
    await setDoc(privRef, buildPrivateProfilePayload(uid, email, seedPrefs, true));
    return seedPrefs;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} / ${privatePath}`);
  }
}

export async function savePreferencesToFirestore(
  user: User,
  prefs: UserPreferences
): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  try {
    const email = sanitizeEmail(prefs.ownerEmail || user.email);
    const ref = doc(db, 'users', user.uid, 'private', 'profile');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, buildPrivateProfilePayload(user.uid, email, prefs, false));
    } else {
      await setDoc(ref, buildPrivateProfilePayload(user.uid, email, prefs, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function serializeBase(uid: string, base: BaseDef, includeCreatedAt: boolean) {
  const baseId = sanitizeId(base.id, 'base');
  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: clampStr(base.name.trim() || 'Untitled Base', MAX_LEN.baseName),
    description: clampStr(base.description || '', MAX_LEN.baseDescription),
    accent: VALID_ACCENTS.includes(base.accent) ? base.accent : 'blue',
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return { baseId, payload };
}

function serializeTable(uid: string, baseId: string, table: TableDef, includeCreatedAt: boolean) {
  const tableId = sanitizeId(table.id, 'tbl');
  const payload: Record<string, unknown> = {
    ownerId: uid,
    baseId,
    name: clampStr(table.name.trim() || 'Untitled Table', MAX_LEN.tableName),
    description: clampStr(table.description || '', MAX_LEN.tableDescription),
    fields: (table.fields || []).slice(0, MAX_LEN.fieldsList).map((f) => stripUndefined({ ...f })),
    views: (table.views || []).slice(0, MAX_LEN.viewsList).map((v) => stripUndefined({ ...v })),
    templates: (table.templates || []).slice(0, MAX_LEN.templatesList).map((t) => stripUndefined({ ...t })),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return { tableId, payload };
}

function serializeRecord(
  uid: string,
  baseId: string,
  tableId: string,
  rec: RecordRow,
  includeCreatedAt: boolean
) {
  const recordId = sanitizeId(rec.id, 'rec');
  const cleanCells: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec.cells || {}).slice(0, 80)) {
    cleanCells[k] = v === undefined ? null : v;
  }
  const payload: Record<string, unknown> = {
    ownerId: uid,
    baseId,
    tableId,
    cells: cleanCells,
    dependsOn: (rec.dependsOn || []).slice(0, MAX_LEN.dependsOnList).filter((d) => typeof d === 'string'),
    comments: (rec.comments || []).slice(0, MAX_LEN.commentsList).map((c) => stripUndefined({ ...c })),
    updatedAt: serverTimestamp(),
  };
  if (typeof rec.wbsCode === 'string') {
    payload.wbsCode = clampStr(rec.wbsCode, MAX_LEN.wbsCode);
  }
  if (rec.parentId !== undefined) {
    payload.parentId = rec.parentId === null ? null : clampStr(String(rec.parentId), MAX_LEN.id);
  }
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return { recordId, payload };
}

function serializeProjectSuite(
  uid: string,
  baseId: string,
  suite: ProjectSuiteData,
  includeCreatedAt: boolean
) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    baseId,
    charter: stripUndefined({ ...suite.charter }),
    scope: stripUndefined({ ...suite.scope }),
    budgetItems: (suite.budgetItems || []).slice(0, MAX_LEN.budgetList).map((b) => stripUndefined({ ...b })),
    contingencyPercent: Math.min(100, Math.max(0, Number(suite.contingencyPercent) || 0)),
    quality: stripUndefined({ ...suite.quality }),
    risks: (suite.risks || []).slice(0, MAX_LEN.risksList).map((r) => stripUndefined({ ...r })),
    stakeholders: (suite.stakeholders || []).slice(0, MAX_LEN.stakeholdersList).map((s) => stripUndefined({ ...s })),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return payload;
}

function serializeAutomation(uid: string, rule: AutomationRule, includeCreatedAt: boolean) {
  const autoId = sanitizeId(rule.id, 'auto');
  const payload: Record<string, unknown> = stripUndefined({
    ownerId: uid,
    name: clampStr(rule.name.trim() || 'Untitled Rule', MAX_LEN.autoName),
    description: clampStr(rule.description || '', MAX_LEN.autoDescription),
    enabled: Boolean(rule.enabled),
    baseId: sanitizeId(rule.baseId, 'base'),
    tableId: sanitizeId(rule.tableId, 'tbl'),
    triggerType: ['record_created', 'record_matches', 'field_changed', 'manual'].includes(rule.triggerType)
      ? rule.triggerType
      : 'manual',
    actionType: ['update_record', 'create_record', 'ai_enrich', 'webhook'].includes(rule.actionType)
      ? rule.actionType
      : 'update_record',
    conditionFieldId: rule.conditionFieldId ? clampStr(rule.conditionFieldId, MAX_LEN.id) : undefined,
    conditionOperator: rule.conditionOperator,
    conditionValue:
      rule.conditionValue !== undefined ? clampStr(rule.conditionValue, MAX_LEN.conditionValue) : undefined,
    targetFieldId: rule.targetFieldId ? clampStr(rule.targetFieldId, MAX_LEN.id) : undefined,
    targetValue: rule.targetValue !== undefined ? clampStr(rule.targetValue, MAX_LEN.targetValue) : undefined,
    targetTableId: rule.targetTableId ? clampStr(rule.targetTableId, MAX_LEN.id) : undefined,
    aiPromptTemplate:
      rule.aiPromptTemplate !== undefined
        ? clampStr(rule.aiPromptTemplate, MAX_LEN.aiPromptTemplate)
        : undefined,
    webhookUrl: rule.webhookUrl !== undefined ? clampStr(rule.webhookUrl, MAX_LEN.webhookUrl) : undefined,
    runCount: Math.max(0, Number(rule.runCount) || 0),
    lastRunAt: rule.lastRunAt ? clampStr(rule.lastRunAt, MAX_LEN.lastRunAt) : undefined,
    updatedAt: serverTimestamp(),
  });
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return { autoId, payload };
}

export async function loadWorkspaceFromFirestore(uid: string): Promise<{
  bases: BaseDef[];
  pmSuites: Record<string, ProjectSuiteData>;
  automations: AutomationRule[];
} | null> {
  const basesPath = `users/${uid}/bases`;
  try {
    const basesSnap = await getDocs(
      query(collection(db, basesPath), where('ownerId', '==', uid), limit(25))
    );
    if (basesSnap.empty) {
      return null;
    }

    const bases: BaseDef[] = [];
    const pmSuites: Record<string, ProjectSuiteData> = {};

    for (const baseDoc of basesSnap.docs) {
      const b = baseDoc.data();
      const baseId = baseDoc.id;

      const tablesSnap = await getDocs(
        query(collection(db, 'users', uid, 'bases', baseId, 'tables'), where('ownerId', '==', uid), limit(30))
      );

      const tables: TableDef[] = [];
      for (const tblDoc of tablesSnap.docs) {
        const t = tblDoc.data();
        const tableId = tblDoc.id;

        const recordsSnap = await getDocs(
          query(
            collection(db, 'users', uid, 'bases', baseId, 'tables', tableId, 'records'),
            where('ownerId', '==', uid),
            limit(100)
          )
        );
        const records: RecordRow[] = recordsSnap.docs.map((recDoc) => {
          const r = recDoc.data();
          return {
            id: recDoc.id,
            cells: (r.cells || {}) as RecordRow['cells'],
            createdAt: toIsoString(r.createdAt),
            updatedAt: toIsoString(r.updatedAt),
            comments: (r.comments || []) as RecordComment[],
            dependsOn: (r.dependsOn || []) as string[],
            ...(typeof r.wbsCode === 'string' ? { wbsCode: r.wbsCode } : {}),
            ...(r.parentId !== undefined ? { parentId: r.parentId as string | null } : {}),
          };
        });

        tables.push({
          id: tableId,
          name: String(t.name || 'Table'),
          description: String(t.description || ''),
          fields: (t.fields || []) as FieldDef[],
          views: (t.views || []) as WorkspaceView[],
          templates: (t.templates || []) as RecordTemplate[],
          records,
        });
      }

      bases.push({
        id: baseId,
        name: String(b.name || 'Base'),
        description: String(b.description || ''),
        accent: (b.accent as SelectTone) || 'blue',
        createdAt: toIsoString(b.createdAt),
        tables,
      });

      const suiteRef = doc(db, 'users', uid, 'bases', baseId, 'pmSuite', 'main');
      const suiteSnap = await getDoc(suiteRef);
      if (suiteSnap.exists()) {
        const s = suiteSnap.data();
        pmSuites[baseId] = {
          charter: s.charter as ProjectSuiteData['charter'],
          scope: s.scope as ProjectSuiteData['scope'],
          budgetItems: (s.budgetItems || []) as ProjectSuiteData['budgetItems'],
          contingencyPercent: Number(s.contingencyPercent ?? 10),
          quality: s.quality as ProjectSuiteData['quality'],
          risks: (s.risks || []) as ProjectSuiteData['risks'],
          stakeholders: (s.stakeholders || []) as ProjectSuiteData['stakeholders'],
        };
      }
    }

    const autosSnap = await getDocs(
      query(collection(db, 'users', uid, 'automations'), where('ownerId', '==', uid), limit(50))
    );
    const automations: AutomationRule[] = autosSnap.docs.map((aDoc) => {
      const a = aDoc.data();
      return {
        id: aDoc.id,
        name: String(a.name || ''),
        description: String(a.description || ''),
        enabled: Boolean(a.enabled),
        baseId: String(a.baseId || ''),
        tableId: String(a.tableId || ''),
        triggerType: a.triggerType as AutomationRule['triggerType'],
        actionType: a.actionType as AutomationRule['actionType'],
        conditionFieldId: a.conditionFieldId as string | undefined,
        conditionOperator: a.conditionOperator as AutomationRule['conditionOperator'],
        conditionValue: a.conditionValue as string | undefined,
        targetFieldId: a.targetFieldId as string | undefined,
        targetValue: a.targetValue as string | undefined,
        targetTableId: a.targetTableId as string | undefined,
        aiPromptTemplate: a.aiPromptTemplate as string | undefined,
        webhookUrl: a.webhookUrl as string | undefined,
        runCount: Number(a.runCount || 0),
        lastRunAt: a.lastRunAt as string | undefined,
      };
    });

    return { bases, pmSuites, automations };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basesPath);
  }
}

/**
 * Explicitly triggered by user action to push the current workspace into Firestore.
 * Commits level-by-level so Master Gate parent existence checks in firestore.rules pass.
 */
export async function syncFullWorkspaceToFirestore(
  user: User,
  workspace: WorkspaceDatabase
): Promise<{ basesCount: number; tablesCount: number; recordsCount: number }> {
  const uid = user.uid;
  const bases = workspace.bases.slice(0, 10);

  // Level 0: preferences
  await savePreferencesToFirestore(user, workspace.preferences);

  // Level 1: bases (must exist before subcollections are checked by rules)
  try {
    const baseBatch = writeBatch(db);
    for (const base of bases) {
      const { baseId, payload } = serializeBase(uid, base, true);
      baseBatch.set(doc(db, 'users', uid, 'bases', baseId), payload);
    }
    if (bases.length > 0) {
      await baseBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/bases`);
  }

  // Level 2: tables, pmSuites, automations
  let tablesCount = 0;
  try {
    const level2Batch = writeBatch(db);
    for (const base of bases) {
      const baseId = sanitizeId(base.id, 'base');
      for (const table of base.tables.slice(0, 20)) {
        const { tableId, payload } = serializeTable(uid, baseId, table, true);
        level2Batch.set(doc(db, 'users', uid, 'bases', baseId, 'tables', tableId), payload);
        tablesCount += 1;
      }
      const suite = workspace.pmSuites?.[base.id];
      if (suite) {
        level2Batch.set(
          doc(db, 'users', uid, 'bases', baseId, 'pmSuite', 'main'),
          serializeProjectSuite(uid, baseId, suite, true)
        );
      }
    }
    const baseIdSet = new Set(bases.map((b) => sanitizeId(b.id, 'base')));
    for (const rule of workspace.automations.slice(0, 30)) {
      if (!baseIdSet.has(sanitizeId(rule.baseId, 'base'))) continue;
      const { autoId, payload } = serializeAutomation(uid, rule, true);
      level2Batch.set(doc(db, 'users', uid, 'automations', autoId), payload);
    }
    for (const pi of (workspace.projectIntelligenceAnalyses || []).slice(0, 20)) {
      const { analysisId, payload } = serializePiAnalysis(uid, pi, true);
      level2Batch.set(doc(db, 'users', uid, 'piAnalyses', analysisId), payload);
    }
    await level2Batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/bases/*/tables`);
  }

  // Level 3: records (chunked <= 400 per batch)
  let recordsCount = 0;
  try {
    let recBatch = writeBatch(db);
    let opsInBatch = 0;
    for (const base of bases) {
      const baseId = sanitizeId(base.id, 'base');
      for (const table of base.tables.slice(0, 20)) {
        const tableId = sanitizeId(table.id, 'tbl');
        for (const rec of table.records.slice(0, 100)) {
          const { recordId, payload } = serializeRecord(uid, baseId, tableId, rec, true);
          recBatch.set(
            doc(db, 'users', uid, 'bases', baseId, 'tables', tableId, 'records', recordId),
            payload
          );
          opsInBatch += 1;
          recordsCount += 1;
          if (opsInBatch >= 400) {
            await recBatch.commit();
            recBatch = writeBatch(db);
            opsInBatch = 0;
          }
        }
      }
    }
    if (opsInBatch > 0) {
      await recBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/bases/*/tables/*/records`);
  }

  return { basesCount: bases.length, tablesCount, recordsCount };
}

export async function saveBaseToFirestore(uid: string, base: BaseDef): Promise<void> {
  const { baseId, payload } = serializeBase(uid, base, true);
  const path = `users/${uid}/bases/${baseId}`;
  try {
    const ref = doc(db, 'users', uid, 'bases', baseId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { name, description, accent } = payload;
      await updateDoc(ref, { name, description, accent, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBaseFromFirestore(uid: string, baseId: string): Promise<void> {
  const cleanId = sanitizeId(baseId, 'base');
  const path = `users/${uid}/bases/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bases', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTableToFirestore(
  uid: string,
  baseId: string,
  table: TableDef
): Promise<void> {
  const cleanBaseId = sanitizeId(baseId, 'base');
  const { tableId, payload } = serializeTable(uid, cleanBaseId, table, true);
  const path = `users/${uid}/bases/${cleanBaseId}/tables/${tableId}`;
  try {
    const ref = doc(db, 'users', uid, 'bases', cleanBaseId, 'tables', tableId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        fields: payload.fields,
        views: payload.views,
        templates: payload.templates,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRecordToFirestore(
  uid: string,
  baseId: string,
  tableId: string,
  record: RecordRow
): Promise<void> {
  const cleanBaseId = sanitizeId(baseId, 'base');
  const cleanTableId = sanitizeId(tableId, 'tbl');
  const { recordId, payload } = serializeRecord(uid, cleanBaseId, cleanTableId, record, true);
  const path = `users/${uid}/bases/${cleanBaseId}/tables/${cleanTableId}/records/${recordId}`;
  try {
    const ref = doc(
      db,
      'users',
      uid,
      'bases',
      cleanBaseId,
      'tables',
      cleanTableId,
      'records',
      recordId
    );
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        cells: payload.cells,
        dependsOn: payload.dependsOn,
        comments: payload.comments,
        updatedAt: serverTimestamp(),
      };
      if ('wbsCode' in payload) updatePayload.wbsCode = payload.wbsCode;
      if ('parentId' in payload) updatePayload.parentId = payload.parentId;
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRecordFromFirestore(
  uid: string,
  baseId: string,
  tableId: string,
  recordId: string
): Promise<void> {
  const cleanBaseId = sanitizeId(baseId, 'base');
  const cleanTableId = sanitizeId(tableId, 'tbl');
  const cleanRecId = sanitizeId(recordId, 'rec');
  const path = `users/${uid}/bases/${cleanBaseId}/tables/${cleanTableId}/records/${cleanRecId}`;
  try {
    await deleteDoc(
      doc(db, 'users', uid, 'bases', cleanBaseId, 'tables', cleanTableId, 'records', cleanRecId)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProjectSuiteToFirestore(
  uid: string,
  baseId: string,
  suite: ProjectSuiteData
): Promise<void> {
  const cleanBaseId = sanitizeId(baseId, 'base');
  const path = `users/${uid}/bases/${cleanBaseId}/pmSuite/main`;
  try {
    const ref = doc(db, 'users', uid, 'bases', cleanBaseId, 'pmSuite', 'main');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const payload = serializeProjectSuite(uid, cleanBaseId, suite, false);
      await updateDoc(ref, {
        charter: payload.charter,
        scope: payload.scope,
        budgetItems: payload.budgetItems,
        contingencyPercent: payload.contingencyPercent,
        quality: payload.quality,
        risks: payload.risks,
        stakeholders: payload.stakeholders,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, serializeProjectSuite(uid, cleanBaseId, suite, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAutomationToFirestore(
  uid: string,
  rule: AutomationRule
): Promise<void> {
  const { autoId, payload } = serializeAutomation(uid, rule, true);
  const path = `users/${uid}/automations/${autoId}`;
  try {
    const ref = doc(db, 'users', uid, 'automations', autoId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { ownerId: _o, baseId: _b, tableId: _t, createdAt: _c, ...updatable } = payload;
      await updateDoc(ref, { ...updatable, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAutomationFromFirestore(
  uid: string,
  automationId: string
): Promise<void> {
  const cleanId = sanitizeId(automationId, 'auto');
  const path = `users/${uid}/automations/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'automations', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_PI_STATUSES = ['draft', 'pending_approval', 'approved', 'rejected', 'archived'] as const;
const VALID_PI_WORKFORCE = ['professional', 'mixed', 'budget'] as const;

function serializePiAnalysis(
  uid: string,
  analysis: PiProjectAnalysis,
  includeCreatedAt: boolean
) {
  const analysisId = sanitizeId(analysis.id, 'pi');
  const status = VALID_PI_STATUSES.includes(analysis.status as (typeof VALID_PI_STATUSES)[number])
    ? analysis.status
    : 'draft';
  const selectedWorkforceScenario = VALID_PI_WORKFORCE.includes(
    analysis.selectedWorkforceScenario as (typeof VALID_PI_WORKFORCE)[number]
  )
    ? analysis.selectedWorkforceScenario
    : 'mixed';

  // Keep version snapshots compact & bounded so each doc stays well under Firestore's 1MB limit
  const safeVersions = (analysis.versions || [])
    .slice(-MAX_LEN.piVersions)
    .map((v) => ({
      ...stripUndefinedDeep(v),
      snapshotJson: clampStr(v.snapshotJson || '{}', 16000, '{}'),
    }));

  const payload: Record<string, unknown> = stripUndefined({
    ownerId: uid,
    status,
    currentVersion: Math.min(10000, Math.max(1, Math.round(Number(analysis.currentVersion) || 1))),
    projectName: clampStr(
      (analysis.basicInfo?.projectName || 'New Project Analysis').trim() || 'New Project Analysis',
      MAX_LEN.piProjectName
    ),
    category: clampStr(
      (analysis.basicInfo?.category || 'Custom').trim() || 'Custom',
      MAX_LEN.piCategory
    ),
    basicInfo: stripUndefinedDeep(analysis.basicInfo || {}),
    requirements: (analysis.requirements || [])
      .slice(0, MAX_LEN.piRequirements)
      .map((r) => stripUndefinedDeep(r)),
    financialAssumptions: stripUndefinedDeep(analysis.financialAssumptions || {}),
    selectedWorkforceScenario,
    workforceRoles: (analysis.workforceRoles || [])
      .slice(0, MAX_LEN.piWorkforce)
      .map((w) => stripUndefinedDeep(w)),
    scheduleTasks: (analysis.scheduleTasks || [])
      .slice(0, MAX_LEN.piSchedule)
      .map((t) => stripUndefinedDeep(t)),
    locationIntel: analysis.locationIntel ? stripUndefinedDeep(analysis.locationIntel) : null,
    risks: (analysis.risks || []).slice(0, MAX_LEN.piRisks).map((r) => stripUndefinedDeep(r)),
    customScenario: stripUndefinedDeep(analysis.customScenario || {}),
    optimizations: (analysis.optimizations || [])
      .slice(0, MAX_LEN.piOptimizations)
      .map((o) => stripUndefinedDeep(o)),
    charter: analysis.charter ? stripUndefinedDeep(analysis.charter) : null,
    versions: safeVersions,
    auditLog: (analysis.auditLog || [])
      .slice(0, MAX_LEN.piAuditLog)
      .map((a) => stripUndefinedDeep(a)),
    marketCitations: (analysis.marketCitations || [])
      .slice(0, MAX_LEN.piCitations)
      .map((c) => stripUndefinedDeep(c)),
    marketNotes: clampStr(analysis.marketNotes || '', MAX_LEN.piMarketNotes),
    transferredBaseId: analysis.transferredBaseId
      ? clampStr(analysis.transferredBaseId, MAX_LEN.id)
      : null,
    transferredAt: analysis.transferredAt ? clampStr(analysis.transferredAt, 64) : null,
    transferError: analysis.transferError ? clampStr(analysis.transferError, 500) : null,
    lastMarketRefreshAt: analysis.lastMarketRefreshAt
      ? clampStr(analysis.lastMarketRefreshAt, 64)
      : null,
    approvedAt: analysis.approvedAt ? clampStr(analysis.approvedAt, 64) : null,
    approvedBy: analysis.approvedBy ? clampStr(analysis.approvedBy, MAX_LEN.id) : null,
    aiAnalysisModel: analysis.aiAnalysisModel ? clampStr(analysis.aiAnalysisModel, 80) : null,
    aiGeneratedAt: analysis.aiGeneratedAt ? clampStr(analysis.aiGeneratedAt, 64) : null,
    updatedAt: serverTimestamp(),
  });
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return { analysisId, payload };
}

export async function loadPiAnalysesFromFirestore(uid: string): Promise<PiProjectAnalysis[]> {
  const path = `users/${uid}/piAnalyses`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        status: (data.status as PiProjectAnalysis['status']) || 'draft',
        currentVersion: Number(data.currentVersion || 1),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        ...(data.approvedAt ? { approvedAt: String(data.approvedAt) } : {}),
        ...(data.approvedBy ? { approvedBy: String(data.approvedBy) } : {}),
        ...(data.transferredBaseId ? { transferredBaseId: String(data.transferredBaseId) } : {}),
        ...(data.transferredAt ? { transferredAt: String(data.transferredAt) } : {}),
        ...(data.transferError ? { transferError: String(data.transferError) } : {}),
        ...(data.aiAnalysisModel ? { aiAnalysisModel: String(data.aiAnalysisModel) } : {}),
        ...(data.aiGeneratedAt ? { aiGeneratedAt: String(data.aiGeneratedAt) } : {}),
        basicInfo: (data.basicInfo || {}) as PiProjectAnalysis['basicInfo'],
        requirements: (data.requirements || []) as PiProjectAnalysis['requirements'],
        financialAssumptions: (data.financialAssumptions || {}) as PiProjectAnalysis['financialAssumptions'],
        selectedWorkforceScenario:
          (data.selectedWorkforceScenario as PiProjectAnalysis['selectedWorkforceScenario']) || 'mixed',
        workforceRoles: (data.workforceRoles || []) as PiProjectAnalysis['workforceRoles'],
        scheduleTasks: (data.scheduleTasks || []) as PiProjectAnalysis['scheduleTasks'],
        locationIntel: (data.locationIntel as PiProjectAnalysis['locationIntel']) ?? null,
        risks: (data.risks || []) as PiProjectAnalysis['risks'],
        customScenario: (data.customScenario || {}) as PiProjectAnalysis['customScenario'],
        optimizations: (data.optimizations || []) as PiProjectAnalysis['optimizations'],
        charter: (data.charter as PiProjectAnalysis['charter']) ?? null,
        marketCitations: (data.marketCitations || []) as PiProjectAnalysis['marketCitations'],
        marketNotes: String(data.marketNotes || ''),
        lastMarketRefreshAt: data.lastMarketRefreshAt ? String(data.lastMarketRefreshAt) : null,
        versions: (data.versions || []) as PiProjectAnalysis['versions'],
        auditLog: (data.auditLog || []) as PiProjectAnalysis['auditLog'],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePiAnalysisToFirestore(
  uid: string,
  analysis: PiProjectAnalysis
): Promise<void> {
  const { analysisId, payload } = serializePiAnalysis(uid, analysis, true);
  const path = `users/${uid}/piAnalyses/${analysisId}`;
  try {
    const ref = doc(db, 'users', uid, 'piAnalyses', analysisId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { ownerId: _o, createdAt: _c, ...updatable } = payload;
      await updateDoc(ref, { ...updatable, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePiAnalysisFromFirestore(
  uid: string,
  analysisId: string
): Promise<void> {
  const cleanId = sanitizeId(analysisId, 'pi');
  const path = `users/${uid}/piAnalyses/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'piAnalyses', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
