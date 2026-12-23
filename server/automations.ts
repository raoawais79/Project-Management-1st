import net from 'node:net';
import type {
  AutomationActionStep,
  AutomationRule,
  AutomationRunLog,
  AutomationStepResult,
  CellValue,
  RecordRow,
} from '../src/types/workspace.ts';
import {
  evaluateFilterGroup,
  fieldDefToKind,
  isGroupEmpty,
} from '../src/utils/filterEngine.ts';
import { evaluateFormula } from '../src/utils/formula.ts';
import { enrichRecordFieldWithAI, interpolateRecordTemplate } from './ai.ts';
import {
  appendAutomationLog,
  findTable,
  getDb,
  persistDb,
  uid,
} from './store.ts';

const inFlightExecutions = new Map<string, AbortController>();
let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerTickRunning = false;

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  if (net.isIPv4(hostname)) {
    const parts = hostname.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }

  if (net.isIPv6(hostname)) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

export function validateSafeWebhookUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook URL must use http: or https: protocol.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Webhook URL cannot target loopback or private network addresses.');
  }
  return parsed;
}

export function validateAutomationRule(rule: Partial<AutomationRule>): void {
  if (!rule.name?.trim() || !rule.baseId || !rule.tableId) {
    throw new Error('Automation name, baseId, and tableId are required.');
  }
  if (rule.actionType === 'webhook' && rule.webhookUrl) {
    validateSafeWebhookUrl(rule.webhookUrl);
  }
  if (Array.isArray(rule.steps)) {
    if (rule.steps.length > 8) {
      throw new Error('A workflow can contain at most 8 action steps.');
    }
    for (const step of rule.steps) {
      if (step.actionType === 'webhook' && step.webhookUrl) {
        validateSafeWebhookUrl(step.webhookUrl);
      }
    }
  }
  if (rule.timeoutMs !== undefined) {
    const t = Number(rule.timeoutMs);
    if (!Number.isFinite(t) || t < 1000 || t > 120000) {
      throw new Error('Timeout must be between 1,000 ms and 120,000 ms.');
    }
  }
  if (rule.maxRetries !== undefined) {
    const r = Number(rule.maxRetries);
    if (!Number.isFinite(r) || r < 0 || r > 5) {
      throw new Error('Max retries must be between 0 and 5.');
    }
  }
}

export function computeNextRunAt(rule: AutomationRule, fromDate = new Date()): string | undefined {
  if (!rule.enabled || rule.triggerType !== 'scheduled') return undefined;
  const scheduleType = rule.scheduleType || 'daily';

  if (scheduleType === 'one_time') {
    if (!rule.scheduleRunAt) return undefined;
    const ts = Date.parse(rule.scheduleRunAt);
    if (Number.isNaN(ts)) return undefined;
    return ts > fromDate.getTime() ? new Date(ts).toISOString() : undefined;
  }

  if (scheduleType === 'custom') {
    const mins = Math.max(5, Math.min(10080, Number(rule.scheduleIntervalMinutes || 60)));
    return new Date(fromDate.getTime() + mins * 60_000).toISOString();
  }

  const [hhRaw, mmRaw] = String(rule.scheduleTime || '09:00').split(':');
  const hh = Math.max(0, Math.min(23, Number(hhRaw) || 9));
  const mm = Math.max(0, Math.min(59, Number(mmRaw) || 0));

  const next = new Date(fromDate);
  next.setSeconds(0, 0);
  next.setHours(hh, mm, 0, 0);

  if (scheduleType === 'daily') {
    if (next.getTime() <= fromDate.getTime()) {
      next.setDate(next.getDate() + 1);
    }
    return next.toISOString();
  }

  if (scheduleType === 'weekly') {
    const targetDow = Math.max(0, Math.min(6, Number(rule.scheduleDayOfWeek ?? 1)));
    const diff = (targetDow - next.getDay() + 7) % 7;
    next.setDate(next.getDate() + diff);
    if (next.getTime() <= fromDate.getTime()) {
      next.setDate(next.getDate() + 7);
    }
    return next.toISOString();
  }

  if (scheduleType === 'monthly') {
    const targetDom = Math.max(1, Math.min(28, Number(rule.scheduleDayOfMonth ?? 1)));
    next.setDate(targetDom);
    if (next.getTime() <= fromDate.getTime()) {
      next.setMonth(next.getMonth() + 1);
      next.setDate(targetDom);
    }
    return next.toISOString();
  }

  return undefined;
}

function getEffectiveSteps(rule: AutomationRule): AutomationActionStep[] {
  if (Array.isArray(rule.steps) && rule.steps.length > 0) {
    return rule.steps;
  }
  return [
    {
      id: `${rule.id}_step_1`,
      actionType: rule.actionType,
      targetFieldId: rule.targetFieldId,
      targetValue: rule.targetValue,
      targetTableId: rule.targetTableId,
      aiPromptTemplate: rule.aiPromptTemplate,
      webhookUrl: rule.webhookUrl,
      requiresApproval: rule.requiresApproval,
    },
  ];
}

function recordMatchesRule(
  rec: RecordRow,
  rule: AutomationRule,
  fields: Array<{ id: string; type: string; formula?: string; options?: unknown[] }>
): boolean {
  const fieldMap = new Map(fields.map((f) => [f.id, f]));

  const getValue = (fieldId: string): CellValue => {
    const f = fieldMap.get(fieldId);
    if (f && f.type === 'formula') {
      return evaluateFormula(f.formula, fields as never, rec);
    }
    return rec.cells[fieldId] ?? null;
  };

  const getKind = (fieldId: string) => {
    const f = fieldMap.get(fieldId);
    return f ? fieldDefToKind(f as never) : undefined;
  };

  if (rule.conditionGroup && !isGroupEmpty(rule.conditionGroup)) {
    return evaluateFilterGroup(rule.conditionGroup, getValue, getKind);
  }

  if (!rule.conditionFieldId) {
    return true;
  }

  return evaluateFilterGroup(
    {
      id: 'legacy_cond',
      conjunction: 'and',
      rules: [
        {
          id: 'r1',
          fieldId: rule.conditionFieldId,
          operator: rule.conditionOperator || 'equals',
          value: rule.conditionValue || '',
        },
      ],
      groups: [],
    },
    getValue,
    getKind
  );
}

export function isAutomationRunning(automationId: string): boolean {
  return inFlightExecutions.has(automationId);
}

export function getInFlightAutomationIds(): string[] {
  return Array.from(inFlightExecutions.keys());
}

export function cancelAutomationRun(automationId: string): boolean {
  const controller = inFlightExecutions.get(automationId);
  if (!controller) return false;
  controller.abort('Cancelled by user');
  return true;
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal: AbortSignal
): Promise<T> {
  if (signal.aborted) {
    throw new Error('Execution cancelled by user.');
  }
  let timer: NodeJS.Timeout | undefined;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      reject(new Error('Execution cancelled by user.'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      reject(new Error(`Execution timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    promise.then(
      (val) => {
        if (timer) clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function executeSingleStep(params: {
  step: AutomationActionStep;
  rule: AutomationRule;
  match: NonNullable<Awaited<ReturnType<typeof findTable>>>;
  matched: RecordRow[];
  signal: AbortSignal;
}): Promise<AutomationStepResult> {
  const { step, rule, match, matched, signal } = params;

  if (signal.aborted) {
    throw new Error('Execution cancelled by user.');
  }

  if (step.actionType === 'update_record') {
    if (!step.targetFieldId) throw new Error('Target field is not configured.');
    const targetField = match.table.fields.find((f) => f.id === step.targetFieldId);
    if (!targetField) throw new Error(`Target field "${step.targetFieldId}" does not exist.`);
    for (const rec of matched) {
      let nextVal: CellValue = step.targetValue ?? '';
      if (
        targetField.type === 'number' ||
        targetField.type === 'currency' ||
        targetField.type === 'rating'
      ) {
        const parsedNum = Number(nextVal);
        nextVal = Number.isFinite(parsedNum) ? parsedNum : 0;
      } else if (targetField.type === 'checkbox') {
        nextVal = /^(true|yes|1)$/i.test(String(nextVal));
      }
      rec.cells[step.targetFieldId] = nextVal;
      rec.updatedAt = new Date().toISOString();
    }
    return {
      stepId: step.id,
      actionType: step.actionType,
      status: 'success',
      summary: `Updated "${targetField.name}" on ${matched.length} record(s).`,
    };
  }

  if (step.actionType === 'create_record') {
    const targetTable =
      match.base.tables.find((t) => t.id === (step.targetTableId || rule.tableId)) || match.table;
    const primaryField = targetTable.fields[0];
    if (!primaryField) {
      throw new Error(`Target table "${targetTable.name}" has no fields.`);
    }
    let createdCount = 0;
    for (const rec of matched.slice(0, 10)) {
      const label = step.targetValue
        ? interpolateRecordTemplate(step.targetValue, match.table.fields, rec)
        : `Follow-up: ${String(rec.cells[match.table.fields[0]?.id || ''] || rec.id)}`;
      targetTable.records.push({
        id: uid('rec'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        cells: { [primaryField.id]: label },
      });
      createdCount += 1;
    }
    return {
      stepId: step.id,
      actionType: step.actionType,
      status: 'success',
      summary: `Created ${createdCount} record(s) in "${targetTable.name}".`,
    };
  }

  if (step.actionType === 'ai_enrich') {
    if (!step.targetFieldId) throw new Error('Target AI field is not configured.');
    let enriched = 0;
    for (const rec of matched.slice(0, 5)) {
      if (signal.aborted) throw new Error('Execution cancelled by user.');
      await enrichRecordFieldWithAI({
        baseId: rule.baseId,
        tableId: rule.tableId,
        recordId: rec.id,
        fieldId: step.targetFieldId,
        customPrompt: step.aiPromptTemplate,
        kind: 'automation',
      });
      enriched += 1;
    }
    return {
      stepId: step.id,
      actionType: step.actionType,
      status: 'success',
      summary: `Enriched ${enriched} matching record(s) via Gemini.`,
    };
  }

  if (step.actionType === 'webhook') {
    if (!step.webhookUrl) throw new Error('Webhook URL is missing.');
    const safeUrl = validateSafeWebhookUrl(step.webhookUrl);
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        automationId: rule.id,
        automationName: rule.name,
        tableName: match.table.name,
        matchedCount: matched.length,
        recordIds: matched.map((r) => r.id),
      }),
    });
    if (!res.ok) {
      throw new Error(`Webhook returned HTTP ${res.status}.`);
    }
    return {
      stepId: step.id,
      actionType: step.actionType,
      status: 'success',
      summary: `Dispatched webhook (HTTP ${res.status}) for ${matched.length} record(s).`,
    };
  }

  return {
    stepId: step.id,
    actionType: step.actionType,
    status: 'skipped',
    summary: `Unsupported action type "${step.actionType}".`,
  };
}

export async function runAutomationRule(
  automationId: string,
  options?: {
    specificRecordId?: string;
    specificRecordIds?: string[];
    triggerSource?: AutomationRunLog['triggerSource'];
    bypassApproval?: boolean;
  }
): Promise<AutomationRunLog> {
  const start = Date.now();
  const db = await getDb();
  const rule = db.automations.find((a) => a.id === automationId);
  if (!rule) {
    throw new Error('Automation rule not found.');
  }

  // Duplicate execution prevention
  if (inFlightExecutions.has(automationId)) {
    return appendAutomationLog({
      automationId: rule.id,
      automationName: rule.name,
      status: 'skipped',
      triggerSource: options?.triggerSource || 'manual',
      matchedCount: 0,
      summary: 'Skipped duplicate execution — workflow is already running.',
      durationMs: Date.now() - start,
    });
  }

  const match = await findTable(rule.baseId, rule.tableId);
  if (!match) {
    rule.lastStatus = 'error';
    rule.lastError = 'Target base or table no longer exists.';
    await persistDb();
    return appendAutomationLog({
      automationId: rule.id,
      automationName: rule.name,
      status: 'error',
      triggerSource: options?.triggerSource || 'manual',
      matchedCount: 0,
      summary: 'Target base or table no longer exists.',
      errorDetail: rule.lastError,
      durationMs: Date.now() - start,
    });
  }

  let candidateRecords: RecordRow[] = match.table.records;
  if (options?.specificRecordId) {
    candidateRecords = candidateRecords.filter((r) => r.id === options.specificRecordId);
  } else if (options?.specificRecordIds && options.specificRecordIds.length > 0) {
    const idSet = new Set(options.specificRecordIds);
    candidateRecords = candidateRecords.filter((r) => idSet.has(r.id));
  }

  const matched = candidateRecords.filter((rec) =>
    recordMatchesRule(rec, rule, match.table.fields)
  );

  if (matched.length === 0) {
    rule.lastRunAt = new Date().toISOString();
    rule.lastStatus = 'skipped';
    if (rule.triggerType === 'scheduled') {
      rule.nextRunAt = computeNextRunAt(rule);
    }
    await persistDb();
    return appendAutomationLog({
      automationId: rule.id,
      automationName: rule.name,
      status: 'skipped',
      triggerSource: options?.triggerSource || 'manual',
      matchedCount: 0,
      summary: 'No records matched the workflow condition(s).',
      durationMs: Date.now() - start,
    });
  }

  const steps = getEffectiveSteps(rule);
  const needsApproval =
    !options?.bypassApproval &&
    (rule.requiresApproval || steps.some((s) => s.requiresApproval));

  if (needsApproval) {
    rule.lastStatus = 'awaiting_approval';
    await persistDb();
    return appendAutomationLog({
      automationId: rule.id,
      automationName: rule.name,
      status: 'awaiting_approval',
      triggerSource: options?.triggerSource || 'manual',
      matchedCount: matched.length,
      pendingRecordIds: matched.map((r) => r.id),
      summary: `Awaiting user approval before running ${steps.length} step(s) on ${matched.length} record(s).`,
      durationMs: Date.now() - start,
    });
  }

  const controller = new AbortController();
  inFlightExecutions.set(automationId, controller);
  const timeoutMs = Math.max(1000, Math.min(120000, Number(rule.timeoutMs || 15000)));
  const maxAttempts = Math.max(1, Math.min(6, Number(rule.maxRetries ?? 1) + 1));
  const triggerSource = options?.triggerSource || 'manual';

  try {
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (controller.signal.aborted) {
        rule.lastStatus = 'cancelled';
        rule.lastRunAt = new Date().toISOString();
        await persistDb();
        return appendAutomationLog({
          automationId: rule.id,
          automationName: rule.name,
          status: 'cancelled',
          triggerSource,
          attempt,
          maxAttempts,
          matchedCount: matched.length,
          summary: 'Workflow execution was cancelled safely.',
          durationMs: Date.now() - start,
        });
      }

      try {
        const stepResults: AutomationStepResult[] = [];
        for (const step of steps) {
          const stepRes = await withTimeout(
            executeSingleStep({ step, rule, match, matched, signal: controller.signal }),
            timeoutMs,
            controller.signal
          );
          stepResults.push(stepRes);
        }

        rule.runCount = (rule.runCount || 0) + 1;
        rule.lastRunAt = new Date().toISOString();
        rule.lastStatus = 'success';
        rule.lastError = undefined;
        if (rule.triggerType === 'scheduled') {
          if (rule.scheduleType === 'one_time') {
            rule.enabled = false;
            rule.nextRunAt = undefined;
          } else {
            rule.nextRunAt = computeNextRunAt(rule);
          }
        }
        await persistDb();

        return appendAutomationLog({
          automationId: rule.id,
          automationName: rule.name,
          status: 'success',
          triggerSource,
          attempt,
          maxAttempts,
          matchedCount: matched.length,
          summary: stepResults.map((s) => s.summary).join(' '),
          stepResults,
          durationMs: Date.now() - start,
        });
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('cancelled')) {
          break;
        }
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, Math.min(2000, attempt * 350)));
        }
      }
    }

    const cancelled = controller.signal.aborted;
    const message = lastErr instanceof Error ? lastErr.message : 'Automation execution failed.';
    rule.lastRunAt = new Date().toISOString();
    rule.lastStatus = cancelled ? 'cancelled' : 'error';
    rule.lastError = cancelled ? undefined : message;
    if (rule.triggerType === 'scheduled' && rule.scheduleType !== 'one_time') {
      rule.nextRunAt = computeNextRunAt(rule);
    }
    await persistDb();

    return appendAutomationLog({
      automationId: rule.id,
      automationName: rule.name,
      status: cancelled ? 'cancelled' : 'error',
      triggerSource,
      attempt: maxAttempts,
      maxAttempts,
      matchedCount: matched.length,
      summary: cancelled ? 'Workflow execution was cancelled.' : `Failed after ${maxAttempts} attempt(s): ${message}`,
      errorDetail: cancelled ? undefined : message,
      durationMs: Date.now() - start,
    });
  } finally {
    inFlightExecutions.delete(automationId);
  }
}

export async function triggerAutomationsForEvent(
  eventType: 'record_created' | 'field_changed',
  baseId: string,
  tableId: string,
  recordId: string
): Promise<AutomationRunLog[]> {
  const db = await getDb();
  const matchingRules: AutomationRule[] = db.automations.filter(
    (rule) =>
      rule.enabled &&
      rule.baseId === baseId &&
      rule.tableId === tableId &&
      (rule.triggerType === eventType || rule.triggerType === 'record_matches')
  );

  const logs: AutomationRunLog[] = [];
  for (const rule of matchingRules) {
    const log = await runAutomationRule(rule.id, {
      specificRecordId: recordId,
      triggerSource: 'event',
    });
    logs.push(log);
  }
  return logs;
}

export async function runDueScheduledAutomations(): Promise<AutomationRunLog[]> {
  if (schedulerTickRunning) return [];
  schedulerTickRunning = true;
  const logs: AutomationRunLog[] = [];
  try {
    const db = await getDb();
    const nowMs = Date.now();
    for (const rule of db.automations) {
      if (!rule.enabled || rule.triggerType !== 'scheduled') continue;
      if (!rule.nextRunAt) {
        rule.nextRunAt = computeNextRunAt(rule);
        await persistDb();
        continue;
      }
      const nextMs = Date.parse(rule.nextRunAt);
      if (!Number.isNaN(nextMs) && nextMs <= nowMs) {
        const log = await runAutomationRule(rule.id, { triggerSource: 'schedule' });
        logs.push(log);
      }
    }
  } finally {
    schedulerTickRunning = false;
  }
  return logs;
}

export function startAutomationScheduler(intervalMs = 60_000): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void runDueScheduledAutomations().catch((err) => {
      console.error('Automation scheduler tick error:', err);
    });
  }, intervalMs);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function stopAutomationScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
