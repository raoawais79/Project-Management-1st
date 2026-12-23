import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  enrichRecordFieldWithAI,
  generateFormulaWithAI,
  generateTableSchemaWithAI,
  handleWorkspaceChat,
} from './server/ai.ts';
import {
  analyzeDataWithAI,
  computeCustomReport,
  getPublicDataSourceMeta,
} from './server/analytics.ts';
import {
  cancelAutomationRun,
  computeNextRunAt,
  getInFlightAutomationIds,
  runAutomationRule,
  runDueScheduledAutomations,
  startAutomationScheduler,
  triggerAutomationsForEvent,
  validateAutomationRule,
} from './server/automations.ts';
import {
  extractStructuredDataWithAI,
  generateExportFile,
  validateAndNormalizePayload,
} from './server/exportService.ts';
import { registerProjectIntelligenceRoutes } from './server/piRoutes.ts';
import { runRiskScan, startRiskScanScheduler } from './server/riskService.ts';
import {
  acknowledgeRiskAlert,
  addBase,
  addField,
  addRecord,
  addRecordTemplate,
  addTable,
  addView,
  clearChatThread,
  deleteAutomation,
  deleteDashboardConfig,
  deleteField,
  deleteRecord,
  deleteRecordTemplate,
  deleteSavedFilter,
  deleteSavedReport,
  deleteView,
  getDb,
  listDashboardConfigs,
  listSavedFilters,
  listSavedReports,
  persistDb,
  uid,
  unacknowledgeRiskAlert,
  updateField,
  updatePreferences,
  updateProjectSuite,
  updateRecord,
  updateRecordTemplate,
  updateRiskThresholds,
  updateView,
  upsertAutomation,
  upsertDashboardConfig,
  upsertSavedFilter,
  upsertSavedReport,
} from './server/store.ts';
import type { AutomationRule } from './src/types/workspace.ts';
import { evaluateWorkspaceRisks } from './src/utils/riskEngine.ts';

function resolveOwnerId(req: express.Request): string {
  const header = req.headers['x-user-id'];
  const raw = typeof header === 'string' ? header.trim() : '';
  if (raw && /^[a-zA-Z0-9_\-]{1,128}$/.test(raw)) {
    return raw;
  }
  return 'local-workspace';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/bootstrap', async (_req, res) => {
    try {
      const db = await getDb();
      res.json(db);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load workspace.' });
    }
  });

  app.post('/api/bases', async (req, res) => {
    try {
      const { name, description, accent } = req.body as {
        name?: string;
        description?: string;
        accent?: 'blue' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate';
      };
      if (!name || !name.trim()) {
        res.status(400).json({ error: 'Base name is required.' });
        return;
      }
      const created = await addBase({ name, description, accent });
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create base.' });
    }
  });

  app.delete('/api/bases/:baseId', async (req, res) => {
    const db = await getDb();
    if (db.bases.length <= 1) {
      res.status(400).json({ error: 'At least one base must remain in the workspace.' });
      return;
    }
    db.bases = db.bases.filter((b) => b.id !== req.params.baseId);
    await persistDb();
    res.json({ ok: true });
  });

  app.post('/api/bases/:baseId/tables', async (req, res) => {
    try {
      const { name, description, fields } = req.body as {
        name?: string;
        description?: string;
        fields?: Array<{ name: string; type: string }>;
      };
      if (!name || !name.trim()) {
        res.status(400).json({ error: 'Table name is required.' });
        return;
      }
      const initialFields =
        fields && fields.length > 0
          ? fields.map((f, i) => ({
              id: uid('fld'),
              name: f.name,
              type: f.type as never,
              width: i === 0 ? 220 : 150,
            }))
          : [
              { id: uid('fld'), name: 'Name', type: 'text' as const, width: 240, required: true },
              {
                id: uid('fld'),
                name: 'Status',
                type: 'singleSelect' as const,
                width: 150,
                options: [
                  { id: uid('opt'), label: 'To Do', tone: 'slate' as const },
                  { id: uid('opt'), label: 'In Progress', tone: 'blue' as const },
                  { id: uid('opt'), label: 'Done', tone: 'emerald' as const },
                ],
              },
              { id: uid('fld'), name: 'Target Date', type: 'date' as const, width: 140 },
            ];

      const table = await addTable(req.params.baseId, {
        name: name.trim(),
        description: description?.trim() || '',
        fields: initialFields,
        records: [],
      });
      if (!table) {
        res.status(404).json({ error: 'Base not found.' });
        return;
      }
      res.status(201).json(table);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create table.' });
    }
  });

  app.delete('/api/bases/:baseId/tables/:tableId', async (req, res) => {
    const db = await getDb();
    const base = db.bases.find((b) => b.id === req.params.baseId);
    if (!base) {
      res.status(404).json({ error: 'Base not found.' });
      return;
    }
    if (base.tables.length <= 1) {
      res.status(400).json({ error: 'At least one table must remain in the base.' });
      return;
    }
    base.tables = base.tables.filter((t) => t.id !== req.params.tableId);
    await persistDb();
    res.json({ ok: true });
  });

  app.post('/api/bases/:baseId/tables/:tableId/fields', async (req, res) => {
    const field = await addField(req.params.baseId, req.params.tableId, req.body);
    if (!field) {
      res.status(404).json({ error: 'Table not found.' });
      return;
    }
    res.status(201).json(field);
  });

  app.patch('/api/bases/:baseId/tables/:tableId/fields/:fieldId', async (req, res) => {
    const field = await updateField(
      req.params.baseId,
      req.params.tableId,
      req.params.fieldId,
      req.body
    );
    if (!field) {
      res.status(404).json({ error: 'Field not found.' });
      return;
    }
    res.json(field);
  });

  app.delete('/api/bases/:baseId/tables/:tableId/fields/:fieldId', async (req, res) => {
    const ok = await deleteField(req.params.baseId, req.params.tableId, req.params.fieldId);
    if (!ok) {
      res.status(400).json({ error: 'Cannot delete the last remaining field.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/bases/:baseId/tables/:tableId/records', async (req, res) => {
    const row = await addRecord(
      req.params.baseId,
      req.params.tableId,
      req.body?.cells || {},
      Array.isArray(req.body?.dependsOn) ? req.body.dependsOn : undefined,
      typeof req.body?.wbsCode === 'string' ? req.body.wbsCode : undefined
    );
    if (!row) {
      res.status(404).json({ error: 'Table not found.' });
      return;
    }
    const automationLogs = await triggerAutomationsForEvent(
      'record_created',
      req.params.baseId,
      req.params.tableId,
      row.id
    );
    void runRiskScan('data_change', resolveOwnerId(req)).catch(() => {});
    res.status(201).json({ record: row, automationLogs });
  });

  app.post('/api/bases/:baseId/tables/:tableId/records/bulk-import', async (req, res) => {
    const rows = req.body?.rows as Array<Record<string, unknown>> | undefined;
    if (!Array.isArray(rows)) {
      res.status(400).json({ error: 'rows array is required.' });
      return;
    }
    const created = [];
    for (const cells of rows.slice(0, 250)) {
      const r = await addRecord(req.params.baseId, req.params.tableId, cells as never);
      if (r) created.push(r);
    }
    if (created.length > 0) {
      void runRiskScan('data_change', resolveOwnerId(req)).catch(() => {});
    }
    res.status(201).json({ count: created.length, records: created });
  });

  app.patch('/api/bases/:baseId/tables/:tableId/records/:recordId', async (req, res) => {
    const row = await updateRecord(
      req.params.baseId,
      req.params.tableId,
      req.params.recordId,
      req.body
    );
    if (!row) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    const automationLogs = req.body?.cells
      ? await triggerAutomationsForEvent(
          'field_changed',
          req.params.baseId,
          req.params.tableId,
          row.id
        )
      : [];
    void runRiskScan('data_change', resolveOwnerId(req)).catch(() => {});
    res.json({ record: row, automationLogs });
  });

  app.delete('/api/bases/:baseId/tables/:tableId/records/:recordId', async (req, res) => {
    const ok = await deleteRecord(req.params.baseId, req.params.tableId, req.params.recordId);
    if (!ok) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    void runRiskScan('data_change', resolveOwnerId(req)).catch(() => {});
    res.json({ ok: true });
  });

  app.post('/api/bases/:baseId/tables/:tableId/views', async (req, res) => {
    const view = await addView(req.params.baseId, req.params.tableId, req.body);
    if (!view) {
      res.status(404).json({ error: 'Table not found.' });
      return;
    }
    res.status(201).json(view);
  });

  app.patch('/api/bases/:baseId/tables/:tableId/views/:viewId', async (req, res) => {
    const view = await updateView(
      req.params.baseId,
      req.params.tableId,
      req.params.viewId,
      req.body
    );
    if (!view) {
      res.status(404).json({ error: 'View not found.' });
      return;
    }
    res.json(view);
  });

  app.delete('/api/bases/:baseId/tables/:tableId/views/:viewId', async (req, res) => {
    const ok = await deleteView(req.params.baseId, req.params.tableId, req.params.viewId);
    if (!ok) {
      res.status(400).json({ error: 'Cannot delete the last remaining view.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/bases/:baseId/tables/:tableId/templates', async (req, res) => {
    const { name, description, cells } = req.body as {
      name?: string;
      description?: string;
      cells?: Record<string, unknown>;
    };
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Template name is required.' });
      return;
    }
    const created = await addRecordTemplate(req.params.baseId, req.params.tableId, {
      name,
      description,
      cells: (cells || {}) as never,
    });
    if (!created) {
      res.status(404).json({ error: 'Table not found.' });
      return;
    }
    res.status(201).json(created);
  });

  app.patch('/api/bases/:baseId/tables/:tableId/templates/:templateId', async (req, res) => {
    const updated = await updateRecordTemplate(
      req.params.baseId,
      req.params.tableId,
      req.params.templateId,
      req.body
    );
    if (!updated) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/bases/:baseId/tables/:tableId/templates/:templateId', async (req, res) => {
    const ok = await deleteRecordTemplate(
      req.params.baseId,
      req.params.tableId,
      req.params.templateId
    );
    if (!ok) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/automations', async (req, res) => {
    try {
      const payload = req.body as Partial<AutomationRule>;
      validateAutomationRule(payload);
      const ownerId = resolveOwnerId(req);
      const enabled = payload.enabled ?? true;
      const baseRule: AutomationRule = {
        id: payload.id || uid('auto'),
        ownerId: payload.ownerId || ownerId,
        name: payload.name!.trim(),
        description: payload.description?.trim() || '',
        enabled,
        baseId: payload.baseId!,
        tableId: payload.tableId!,
        triggerType: payload.triggerType || 'record_matches',
        scheduleType: payload.scheduleType,
        scheduleTime: payload.scheduleTime,
        scheduleDayOfWeek: payload.scheduleDayOfWeek,
        scheduleDayOfMonth: payload.scheduleDayOfMonth,
        scheduleIntervalMinutes: payload.scheduleIntervalMinutes,
        scheduleRunAt: payload.scheduleRunAt,
        conditionFieldId: payload.conditionFieldId,
        conditionOperator: payload.conditionOperator || 'equals',
        conditionValue: payload.conditionValue || '',
        conditionGroup: payload.conditionGroup,
        actionType: payload.actionType || 'update_record',
        targetFieldId: payload.targetFieldId,
        targetValue: payload.targetValue,
        targetTableId: payload.targetTableId,
        aiPromptTemplate: payload.aiPromptTemplate,
        webhookUrl: payload.webhookUrl,
        steps: payload.steps,
        requiresApproval: Boolean(payload.requiresApproval),
        timeoutMs: payload.timeoutMs ?? 15000,
        maxRetries: payload.maxRetries ?? 1,
        pausedAt: enabled ? undefined : payload.pausedAt || new Date().toISOString(),
        runCount: payload.runCount ?? 0,
        lastRunAt: payload.lastRunAt,
        lastStatus: payload.lastStatus,
        lastError: payload.lastError,
      };
      baseRule.nextRunAt = computeNextRunAt(baseRule);
      const saved = await upsertAutomation(baseRule);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid automation rule.' });
    }
  });

  app.get('/api/automations/monitor', async (_req, res) => {
    try {
      const db = await getDb();
      const runningIds = getInFlightAutomationIds();
      const active = db.automations.filter((a) => a.enabled);
      const paused = db.automations.filter((a) => !a.enabled);
      const scheduled = db.automations.filter((a) => a.triggerType === 'scheduled');
      const failed = db.automations.filter((a) => a.lastStatus === 'error');
      const awaitingApproval = db.automationLogs.filter((l) => l.status === 'awaiting_approval');
      res.json({
        counts: {
          total: db.automations.length,
          active: active.length,
          paused: paused.length,
          scheduled: scheduled.length,
          failed: failed.length,
          running: runningIds.length,
          awaitingApproval: awaitingApproval.length,
        },
        runningIds,
        schedulerMode: 'in-process (runs while server is awake; use external cron on POST /api/automations/run-due for 24/7 persistence)',
        automations: db.automations,
        logs: db.automationLogs.slice(0, 100),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load monitoring data.' });
    }
  });

  app.post('/api/automations/run-due', async (_req, res) => {
    try {
      const logs = await runDueScheduledAutomations();
      res.json({ triggered: logs.length, logs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Scheduler check failed.' });
    }
  });

  app.post('/api/automations/:id/pause', async (req, res) => {
    const db = await getDb();
    const rule = db.automations.find((a) => a.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    rule.enabled = false;
    rule.pausedAt = new Date().toISOString();
    rule.nextRunAt = undefined;
    await persistDb();
    res.json(rule);
  });

  app.post('/api/automations/:id/resume', async (req, res) => {
    const db = await getDb();
    const rule = db.automations.find((a) => a.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    rule.enabled = true;
    rule.pausedAt = undefined;
    rule.nextRunAt = computeNextRunAt(rule);
    await persistDb();
    res.json(rule);
  });

  app.post('/api/automations/:id/cancel', async (req, res) => {
    const cancelled = cancelAutomationRun(req.params.id);
    res.json({ ok: true, cancelled });
  });

  app.post('/api/automations/:id/approve', async (req, res) => {
    try {
      const db = await getDb();
      const logId = req.body?.logId as string | undefined;
      const pendingLog = logId
        ? db.automationLogs.find((l) => l.id === logId && l.automationId === req.params.id)
        : db.automationLogs.find(
            (l) => l.automationId === req.params.id && l.status === 'awaiting_approval'
          );
      if (pendingLog && pendingLog.status === 'awaiting_approval') {
        pendingLog.approvalResolvedAt = new Date().toISOString();
        pendingLog.status = 'skipped';
        pendingLog.summary = `${pendingLog.summary} (Approved by user — executing now.)`;
        await persistDb();
      }
      const log = await runAutomationRule(req.params.id, {
        specificRecordIds: pendingLog?.pendingRecordIds,
        triggerSource: 'approved',
        bypassApproval: true,
      });
      const updatedDb = await getDb();
      res.json({ log, db: updatedDb });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Approval execution failed.' });
    }
  });

  app.delete('/api/automations/:id', async (req, res) => {
    const ok = await deleteAutomation(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/automations/:id/run', async (req, res) => {
    try {
      const log = await runAutomationRule(req.params.id, {
        specificRecordId: req.body?.recordId,
        triggerSource: req.body?.triggerSource === 'retry' ? 'retry' : 'manual',
      });
      const db = await getDb();
      res.json({ log, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Automation run failed.' });
    }
  });

  // User-scoped Saved Filters API
  app.get('/api/saved-filters', async (req, res) => {
    const ownerId = resolveOwnerId(req);
    const scopeKey = typeof req.query.scopeKey === 'string' ? req.query.scopeKey : undefined;
    const items = await listSavedFilters(ownerId, scopeKey);
    res.json(items);
  });

  app.post('/api/saved-filters', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      const { id, name, scopeKey, filterGroup, isDefault } = req.body || {};
      if (!name?.trim() || !scopeKey?.trim() || !filterGroup) {
        res.status(400).json({ error: 'name, scopeKey, and filterGroup are required.' });
        return;
      }
      const saved = await upsertSavedFilter(ownerId, { id, name, scopeKey, filterGroup, isDefault });
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save filter.' });
    }
  });

  app.delete('/api/saved-filters/:id', async (req, res) => {
    const ownerId = resolveOwnerId(req);
    const ok = await deleteSavedFilter(ownerId, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Saved filter not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Custom Report Builder & Data Source Catalog APIs
  app.get('/api/analytics/sources', async (_req, res) => {
    const db = await getDb();
    res.json(getPublicDataSourceMeta(db));
  });

  app.get('/api/reports', async (req, res) => {
    const ownerId = resolveOwnerId(req);
    const items = await listSavedReports(ownerId);
    res.json(items);
  });

  app.post('/api/reports', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      if (!req.body?.name?.trim() || !req.body?.dataSourceKey?.trim()) {
        res.status(400).json({ error: 'Report name and dataSourceKey are required.' });
        return;
      }
      const saved = await upsertSavedReport(ownerId, req.body);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save report.' });
    }
  });

  app.delete('/api/reports/:id', async (req, res) => {
    const ownerId = resolveOwnerId(req);
    const ok = await deleteSavedReport(ownerId, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/reports/preview', async (req, res) => {
    try {
      const db = await getDb();
      if (!req.body?.dataSourceKey) {
        res.status(400).json({ error: 'dataSourceKey is required.' });
        return;
      }
      const result = computeCustomReport(db, req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to compute report preview.' });
    }
  });

  // User-scoped Personalized Dashboard Configurations API
  app.get('/api/dashboards', async (req, res) => {
    const ownerId = resolveOwnerId(req);
    const scopeKey = typeof req.query.scopeKey === 'string' ? req.query.scopeKey : undefined;
    const items = await listDashboardConfigs(ownerId, scopeKey);
    res.json(items);
  });

  app.post('/api/dashboards', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      if (!req.body?.name?.trim() || !req.body?.scopeKey?.trim()) {
        res.status(400).json({ error: 'Dashboard name and scopeKey are required.' });
        return;
      }
      const saved = await upsertDashboardConfig(ownerId, req.body);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save dashboard layout.' });
    }
  });

  app.delete('/api/dashboards/:id', async (req, res) => {
    const ownerId = resolveOwnerId(req);
    const ok = await deleteDashboardConfig(ownerId, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Dashboard layout not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // AI-Powered Data Analysis (natural language -> validated deterministic calculation plan)
  app.post('/api/ai/analyze-data', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) {
        res.status(400).json({ error: 'Please describe the analysis you want to run.' });
        return;
      }
      const db = await getDb();
      const result = await analyzeDataWithAI({
        db,
        question: question.slice(0, 1200),
        preferredDataSourceKey:
          typeof req.body?.dataSourceKey === 'string' && req.body.dataSourceKey.trim()
            ? req.body.dataSourceKey.trim()
            : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI data analysis failed.' });
    }
  });

  app.patch('/api/preferences', async (req, res) => {
    try {
      const updated = await updatePreferences(req.body);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save preferences.' });
    }
  });

  app.patch('/api/bases/:baseId/pm-suite', async (req, res) => {
    try {
      const updated = await updateProjectSuite(req.params.baseId, req.body);
      if (!updated) {
        res.status(404).json({ error: 'Base not found.' });
        return;
      }
      void runRiskScan('data_change', resolveOwnerId(req)).catch(() => {});
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update Project Suite.' });
    }
  });

  // Global Predictive Risk Alert & Early Warning API
  app.get('/api/risks/assessment', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      const baseId = typeof req.query.baseId === 'string' && req.query.baseId.trim()
        ? req.query.baseId.trim()
        : undefined;
      const db = await getDb();
      const result = evaluateWorkspaceRisks(db, ownerId, Date.now(), baseId);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to assess project risks.' });
    }
  });

  app.post('/api/risks/scan', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      const { assessment, scanEntry } = await runRiskScan('manual', ownerId);
      res.json({ assessment, scanEntry });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Risk scan failed.' });
    }
  });

  app.post('/api/risks/acknowledge', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      const alertId = String(req.body?.alertId || '').trim();
      const acknowledge = req.body?.acknowledge !== false;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      if (!alertId) {
        res.status(400).json({ error: 'alertId is required.' });
        return;
      }
      const db = await getDb();
      const current = evaluateWorkspaceRisks(db, ownerId, Date.now());
      const target = current.alerts.find((a) => a.id === alertId);
      if (acknowledge) {
        if (!target) {
          res.status(404).json({ error: 'Active risk alert not found.' });
          return;
        }
        await acknowledgeRiskAlert(ownerId, alertId, target.severity, note);
      } else {
        await unacknowledgeRiskAlert(ownerId, alertId);
      }
      const updated = evaluateWorkspaceRisks(db, ownerId, Date.now());
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update acknowledgement.' });
    }
  });

  app.patch('/api/risks/thresholds', async (req, res) => {
    try {
      const ownerId = resolveOwnerId(req);
      await updateRiskThresholds(req.body || {});
      const { assessment } = await runRiskScan('threshold_update', ownerId);
      res.json(assessment);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update risk thresholds.' });
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { baseId, tableId, message, overrideModel, overrideThinking } = req.body as {
        baseId: string;
        tableId?: string;
        message: string;
        overrideModel?: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' | 'gemini-4-carbon' | 'gemini-4-neon';
        overrideThinking?: 'high' | 'low';
      };
      if (!message?.trim()) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }
      const result = await handleWorkspaceChat({
        baseId,
        tableId,
        message: message.trim(),
        overrideModel,
        overrideThinking,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI chat failed.' });
    }
  });

  app.delete('/api/ai/chat/:baseId', async (req, res) => {
    await clearChatThread(req.params.baseId);
    res.json({ ok: true });
  });

  app.post('/api/ai/generate-schema', async (req, res) => {
    try {
      const { baseId, description } = req.body as { baseId: string; description: string };
      if (!baseId || !description?.trim()) {
        res.status(400).json({ error: 'baseId and description are required.' });
        return;
      }
      const table = await generateTableSchemaWithAI({ baseId, description: description.trim() });
      res.status(201).json(table);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Schema generation failed.' });
    }
  });

  app.post('/api/ai/enrich-cell', async (req, res) => {
    try {
      const { baseId, tableId, recordId, fieldId, customPrompt } = req.body as {
        baseId: string;
        tableId: string;
        recordId: string;
        fieldId: string;
        customPrompt?: string;
      };
      const value = await enrichRecordFieldWithAI({
        baseId,
        tableId,
        recordId,
        fieldId,
        customPrompt,
      });
      res.json({ value });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI enrichment failed.' });
    }
  });

  app.post('/api/ai/formula-helper', async (req, res) => {
    try {
      const { baseId, tableId, intent } = req.body as {
        baseId: string;
        tableId: string;
        intent: string;
      };
      if (!baseId || !tableId || !intent?.trim()) {
        res.status(400).json({ error: 'baseId, tableId, and intent are required.' });
        return;
      }
      const result = await generateFormulaWithAI({
        baseId,
        tableId,
        intent: intent.trim(),
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Formula generation failed.' });
    }
  });

  app.delete('/api/ai/logs', async (_req, res) => {
    const db = await getDb();
    db.aiLogs = [];
    await persistDb();
    res.json({ ok: true });
  });

  // Centralized global Data Extraction & Export endpoints
  app.post('/api/export', async (req, res) => {
    try {
      const payload = validateAndNormalizePayload(req.body);
      const { buffer, contentType, filename } = await generateExportFile(payload);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(buffer);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Export failed.' });
    }
  });

  app.post('/api/export/ai-extract', async (req, res) => {
    try {
      const body = req.body as {
        datasetName?: string;
        instruction?: string;
        columns?: Array<{ key: string; label: string; type?: 'text' | 'number' | 'currency' | 'date' | 'boolean' }>;
        rows?: Array<{ id: string; values: Record<string, string | number | boolean | null> }>;
      };
      if (!body.instruction?.trim()) {
        res.status(400).json({ error: 'Please provide an extraction instruction.' });
        return;
      }
      if (!Array.isArray(body.columns) || !Array.isArray(body.rows)) {
        res.status(400).json({ error: 'Valid columns and rows are required.' });
        return;
      }
      const extracted = await extractStructuredDataWithAI({
        datasetName: String(body.datasetName || 'Workspace Data').slice(0, 120),
        instruction: body.instruction.trim().slice(0, 1000),
        columns: body.columns,
        rows: body.rows,
      });
      res.json(extracted);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI extraction failed.' });
    }
  });

  // Independent AI Project Intelligence & Feasibility System routes
  registerProjectIntelligenceRoutes(app);

  // Public-scoped endpoints for shareable Intake Form links (?form=baseId:tableId:viewId)
  app.get('/api/public/form/:baseId/:tableId/:viewId', async (req, res) => {
    try {
      const db = await getDb();
      const base = db.bases.find((b) => b.id === req.params.baseId);
      const table = base?.tables.find((t) => t.id === req.params.tableId);
      const view = table?.views.find((v) => v.id === req.params.viewId);
      if (!base || !table || !view) {
        res.status(404).json({ error: 'Form not found or link expired.' });
        return;
      }
      res.json({
        brandName: db.preferences.workspaceBrandName || 'Folio Harbor',
        baseName: base.name,
        tableName: table.name,
        view,
        fields: table.fields,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load form.' });
    }
  });

  app.post('/api/public/form/:baseId/:tableId/submit', async (req, res) => {
    try {
      const db = await getDb();
      const base = db.bases.find((b) => b.id === req.params.baseId);
      const table = base?.tables.find((t) => t.id === req.params.tableId);
      if (!base || !table) {
        res.status(404).json({ error: 'Target table not found.' });
        return;
      }
      const rawCells = (req.body?.cells || {}) as Record<string, unknown>;
      const sanitizedCells: Record<string, string | number | boolean | string[] | null> = {};
      for (const field of table.fields) {
        if (field.type === 'formula' || field.type === 'ai') continue;
        if (Object.prototype.hasOwnProperty.call(rawCells, field.id)) {
          const val = rawCells[field.id];
          if (val !== undefined) {
            sanitizedCells[field.id] = val as string | number | boolean | string[] | null;
          }
        }
      }
      const row = await addRecord(base.id, table.id, sanitizedCells);
      if (!row) {
        res.status(500).json({ error: 'Failed to record submission.' });
        return;
      }
      await triggerAutomationsForEvent('record_created', base.id, table.id, row.id);
      void runRiskScan('data_change').catch(() => {});
      res.status(201).json({ ok: true, id: row.id });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Submission failed.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio Harbor server listening on http://0.0.0.0:${PORT}`);
    startAutomationScheduler(60_000);
    startRiskScanScheduler(5 * 60_000);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Folio Harbor server:', err);
  process.exit(1);
});
