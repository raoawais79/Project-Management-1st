import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AIModelId,
  AssistantPersona,
  ChatMessage,
  ChatSuggestedAction,
  FieldDef,
  RecordRow,
  SelectTone,
  TableDef,
  ThinkingMode,
} from '../src/types/workspace.ts';
import { appendAiLog, appendChatMessages, findTable, getDb, uid } from './store.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI features.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildThinkingConfig(
  model: AIModelId,
  thinkingMode: ThinkingMode
): { thinkingLevel: ThinkingLevel } | undefined {
  if (model === 'gemini-4-carbon') {
    return { thinkingLevel: ThinkingLevel.HIGH };
  }
  if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') {
    return {
      thinkingLevel: thinkingMode === 'high' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
    };
  }
  if (model === 'gemini-3.1-flash-lite') {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  return undefined;
}

function resolvePersonaInstruction(
  persona: AssistantPersona,
  customPrompt: string,
  brandName: string
): string {
  switch (persona) {
    case 'executive_analyst':
      return `You are the ${brandName} Executive Analyst. Synthesize project risks, financial trade-offs, and priority recommendations concisely using crisp bullet points and numbers from the active table.`;
    case 'data_steward':
      return `You are the ${brandName} Data Steward. Focus on schema hygiene, normalization, missing values, formula accuracy, and clean automation design.`;
    case 'custom':
      return (
        customPrompt.trim() ||
        `You are the ${brandName} Workspace Assistant. Help the user manage tables, formulas, views, and automations.`
      );
    case 'operations_architect':
    default:
      return `You are the ${brandName} Operations Architect. Help users structure relational tables, write formulas, unblock initiatives, and design automations grounded in their live workspace data.`;
  }
}

function normalizeGeminiError(err: unknown, model: string): string {
  const message = err instanceof Error ? err.message : String(err);
  if (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429') ||
    message.includes('quota')
  ) {
    if (model === 'gemini-4-carbon' || model === 'gemini-4-neon') {
      return `Quota or tier limit reached for paid model "${model}". Switch to "gemini-4-hydrogen" in User Preferences or attach a billing-enabled key in Settings > Secrets.`;
    }
    return 'Rate limit or quota reached on the Gemini API key. Wait a moment or check quota in Settings > Secrets.';
  }
  if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403')) {
    return 'Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets.';
  }
  return message;
}

export async function handleWorkspaceChat(params: {
  baseId: string;
  tableId?: string;
  message: string;
  overrideModel?: AIModelId;
  overrideThinking?: ThinkingMode;
}): Promise<{ userMsg: ChatMessage; assistantMsg: ChatMessage }> {
  const db = await getDb();
  const prefs = db.preferences;
  const model = params.overrideModel || prefs.defaultModel;
  const thinkingMode = params.overrideThinking || prefs.thinkingMode;
  const thinkingConfig = buildThinkingConfig(model, thinkingMode);
  const threadKey = params.baseId || 'global';

  const base = db.bases.find((b) => b.id === params.baseId);
  const activeTable =
    base?.tables.find((t) => t.id === params.tableId) || base?.tables[0];

  const contextSummary = activeTable
    ? {
        baseName: base?.name,
        tableName: activeTable.name,
        fields: activeTable.fields.map((f) => ({
          id: f.id,
          name: f.name,
          type: f.type,
          options: f.options?.map((o) => o.label),
          formula: f.formula,
        })),
        sampleRecords: activeTable.records.slice(0, 15).map((r) => {
          const named: Record<string, unknown> = { id: r.id };
          for (const f of activeTable.fields) {
            named[f.name] = r.cells[f.id] ?? null;
          }
          return named;
        }),
        totalRecords: activeTable.records.length,
        views: activeTable.views.map((v) => ({ name: v.name, type: v.type })),
      }
    : { note: 'No active table selected.' };

  const history = (db.chatThreads[threadKey] || []).slice(-12).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const systemInstruction = `${resolvePersonaInstruction(
    prefs.assistantPersona,
    prefs.customSystemPrompt,
    prefs.workspaceBrandName
  )}

Active Workspace Context (JSON):
${JSON.stringify(contextSummary, null, 2)}

Response guidelines:
- Reference actual field names and record values from the context when answering.
- Keep responses clear, well-structured, and concise unless the user asks for deep analysis.
- If the user asks to add a record, suggest exact field values using the field names above.`;

  const start = Date.now();
  try {
    const ai = getClient();
    const chat = ai.chats.create({
      model,
      history,
      config: {
        systemInstruction,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });

    const response = await chat.sendMessage({ message: params.message });
    const text = (response.text ?? '').trim() || 'No response text was returned.';
    const latencyMs = Date.now() - start;

    let suggestedAction: ChatSuggestedAction | undefined;
    if (
      activeTable &&
      /\b(add|create|insert|log)\b/i.test(params.message) &&
      /\b(row|record|task|initiative|deal|item)\b/i.test(params.message)
    ) {
      const primaryField = activeTable.fields[0];
      if (primaryField) {
        suggestedAction = {
          type: 'create_record',
          label: `Quick-add row to ${activeTable.name}`,
          payload: {
            baseId: base?.id,
            tableId: activeTable.id,
            cells: {
              [primaryField.id]: params.message
                .replace(/^(add|create|insert|log)\s+(a\s+)?(new\s+)?(row|record|task|initiative|deal|item)\s*(for|to|:)?\s*/i, '')
                .slice(0, 80) || 'New AI-Suggested Item',
            },
          },
        };
      }
    }

    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      content: params.message,
      timestamp: new Date().toISOString(),
    };

    const assistantMsg: ChatMessage = {
      id: uid('msg'),
      role: 'assistant',
      content: text,
      timestamp: new Date().toISOString(),
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      suggestedAction,
    };

    await appendChatMessages(threadKey, [userMsg, assistantMsg]);
    await appendAiLog({
      kind: 'chat',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: params.message.slice(0, 140),
      responsePreview: text.slice(0, 180),
      latencyMs,
      baseId: params.baseId,
      tableId: activeTable?.id,
      status: 'success',
    });

    return { userMsg, assistantMsg };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const friendly = normalizeGeminiError(err, model);
    await appendAiLog({
      kind: 'chat',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: params.message.slice(0, 140),
      responsePreview: friendly,
      latencyMs,
      baseId: params.baseId,
      tableId: activeTable?.id,
      status: 'error',
      errorMessage: friendly,
    });
    throw new Error(friendly);
  }
}

export async function generateTableSchemaWithAI(params: {
  baseId: string;
  description: string;
}): Promise<TableDef> {
  const db = await getDb();
  const model = db.preferences.defaultModel;
  const thinkingConfig = buildThinkingConfig(model, db.preferences.thinkingMode);
  const start = Date.now();

  try {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model,
      contents: `Design a relational Airtable-style table for this request: "${params.description}".
Generate 5 to 7 practical typed columns (always start with a descriptive primary text field, and include useful types like singleSelect, currency/number, date, checkbox, rating, or ai) plus 4 realistic starter records.`,
      config: {
        systemInstruction:
          'Return clean structured JSON matching the schema. Use clear human-readable field names and realistic data.',
        ...(thinkingConfig ? { thinkingConfig } : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tableName: { type: Type.STRING },
            description: { type: Type.STRING },
            fields: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  type: {
                    type: Type.STRING,
                    description:
                      'One of: text, number, currency, singleSelect, date, checkbox, rating, email, url, ai',
                  },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Option labels if type is singleSelect',
                  },
                  aiPrompt: {
                    type: Type.STRING,
                    description: 'Template prompt if type is ai, referencing {{Field Name}}',
                  },
                },
                required: ['name', 'type'],
              },
            },
            rows: {
              type: Type.ARRAY,
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    fieldName: { type: Type.STRING },
                    value: { type: Type.STRING },
                  },
                  required: ['fieldName', 'value'],
                },
              },
            },
          },
          required: ['tableName', 'description', 'fields', 'rows'],
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw) as {
      tableName: string;
      description: string;
      fields: Array<{
        name: string;
        type: string;
        options?: string[];
        aiPrompt?: string;
      }>;
      rows: Array<Array<{ fieldName: string; value: string }>>;
    };

    const allowedTypes = new Set([
      'text',
      'number',
      'currency',
      'singleSelect',
      'date',
      'checkbox',
      'rating',
      'email',
      'url',
      'ai',
    ]);
    const tones: SelectTone[] = ['blue', 'emerald', 'amber', 'indigo', 'rose', 'slate'];

    const fields: FieldDef[] = (parsed.fields || []).slice(0, 8).map((f, idx) => {
      const fType = allowedTypes.has(f.type) ? (f.type as FieldDef['type']) : 'text';
      return {
        id: uid('fld'),
        name: f.name || `Field ${idx + 1}`,
        type: fType,
        width: idx === 0 ? 230 : fType === 'ai' ? 240 : 150,
        currencySymbol: fType === 'currency' ? db.preferences.currencySymbol : undefined,
        aiPrompt: fType === 'ai' ? f.aiPrompt || 'Summarize next action for this item.' : undefined,
        options:
          fType === 'singleSelect'
            ? (f.options && f.options.length > 0 ? f.options : ['Planned', 'Active', 'Complete']).map(
                (label, oIdx) => ({
                  id: uid('opt'),
                  label,
                  tone: tones[oIdx % tones.length],
                })
              )
            : undefined,
      };
    });

    const now = new Date().toISOString();
    const records: RecordRow[] = (parsed.rows || []).slice(0, 8).map((rowItems) => {
      const cells: RecordRow['cells'] = {};
      for (const item of rowItems) {
        const matchField = fields.find(
          (fl) => fl.name.toLowerCase() === item.fieldName.toLowerCase()
        );
        if (!matchField) continue;
        if (matchField.type === 'number' || matchField.type === 'currency' || matchField.type === 'rating') {
          const num = Number(String(item.value).replace(/[^0-9.-]/g, ''));
          cells[matchField.id] = Number.isFinite(num) ? num : 0;
        } else if (matchField.type === 'checkbox') {
          cells[matchField.id] = /^(true|yes|1)$/i.test(String(item.value).trim());
        } else {
          cells[matchField.id] = item.value;
        }
      }
      return {
        id: uid('rec'),
        cells,
        createdAt: now,
        updatedAt: now,
      };
    });

    const tableId = uid('tbl');
    const firstSelect = fields.find((f) => f.type === 'singleSelect');
    const firstDate = fields.find((f) => f.type === 'date');

    const newTable: TableDef = {
      id: tableId,
      name: parsed.tableName || 'AI Generated Table',
      description: parsed.description || params.description,
      fields,
      records,
      views: [
        {
          id: uid('vw'),
          name: 'Master Grid',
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
                name: 'Board View',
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
                name: 'Schedule Calendar',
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
      ],
    };

    const base = db.bases.find((b) => b.id === params.baseId);
    if (!base) throw new Error('Target base not found.');
    base.tables.push(newTable);
    const { persistDb } = await import('./store.ts');
    await persistDb();

    await appendAiLog({
      kind: 'schema',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: params.description.slice(0, 140),
      responsePreview: `Created table "${newTable.name}" (${fields.length} fields, ${records.length} rows)`,
      latencyMs: Date.now() - start,
      baseId: params.baseId,
      tableId: newTable.id,
      status: 'success',
    });

    return newTable;
  } catch (err) {
    const friendly = normalizeGeminiError(err, model);
    await appendAiLog({
      kind: 'schema',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: params.description.slice(0, 140),
      responsePreview: friendly,
      latencyMs: Date.now() - start,
      baseId: params.baseId,
      status: 'error',
      errorMessage: friendly,
    });
    throw new Error(friendly);
  }
}

export function interpolateRecordTemplate(
  template: string,
  fields: FieldDef[],
  record: RecordRow
): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (_, rawName: string) => {
    const name = rawName.trim().toLowerCase();
    const field = fields.find((f) => f.name.toLowerCase() === name);
    if (!field) return '';
    const val = record.cells[field.id];
    if (Array.isArray(val)) return val.join(', ');
    if (val === null || val === undefined) return '';
    return String(val);
  });
}

export async function enrichRecordFieldWithAI(params: {
  baseId: string;
  tableId: string;
  recordId: string;
  fieldId: string;
  customPrompt?: string;
  kind?: 'enrich' | 'automation';
}): Promise<string> {
  const db = await getDb();
  const match = await findTable(params.baseId, params.tableId);
  if (!match) throw new Error('Table not found.');
  const field = match.table.fields.find((f) => f.id === params.fieldId);
  const record = match.table.records.find((r) => r.id === params.recordId);
  if (!field || !record) throw new Error('Field or record not found.');

  const model = db.preferences.defaultModel;
  const thinkingConfig = buildThinkingConfig(model, db.preferences.thinkingMode);

  const template =
    params.customPrompt ||
    field.aiPrompt ||
    'Analyze this record and produce a crisp 1-sentence recommendation.';
  const renderedPrompt = interpolateRecordTemplate(template, match.table.fields, record);

  const rowSummary = match.table.fields
    .filter((f) => f.id !== field.id)
    .map((f) => `${f.name}: ${JSON.stringify(record.cells[f.id] ?? null)}`)
    .join('\n');

  const start = Date.now();
  try {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model,
      contents: `Record data:\n${rowSummary}\n\nInstruction:\n${renderedPrompt}`,
      config: {
        systemInstruction:
          'Output only the concise cell value text (under 28 words, no markdown bullets or quotes).',
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });
    const output = (response.text ?? '').trim();
    record.cells[field.id] = output;
    record.updatedAt = new Date().toISOString();

    const { persistDb } = await import('./store.ts');
    await persistDb();

    await appendAiLog({
      kind: params.kind || 'enrich',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: renderedPrompt.slice(0, 140),
      responsePreview: output.slice(0, 180),
      latencyMs: Date.now() - start,
      baseId: params.baseId,
      tableId: params.tableId,
      status: 'success',
    });

    return output;
  } catch (err) {
    const friendly = normalizeGeminiError(err, model);
    await appendAiLog({
      kind: params.kind || 'enrich',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: renderedPrompt.slice(0, 140),
      responsePreview: friendly,
      latencyMs: Date.now() - start,
      baseId: params.baseId,
      tableId: params.tableId,
      status: 'error',
      errorMessage: friendly,
    });
    throw new Error(friendly);
  }
}

export async function generateFormulaWithAI(params: {
  baseId: string;
  tableId: string;
  intent: string;
}): Promise<{ formula: string; explanation: string }> {
  const db = await getDb();
  const match = await findTable(params.baseId, params.tableId);
  if (!match) throw new Error('Table not found.');

  const model = db.preferences.defaultModel;
  const thinkingConfig = buildThinkingConfig(model, db.preferences.thinkingMode);
  const fieldList = match.table.fields.map((f) => `- {${f.name}} (${f.type})`).join('\n');
  const start = Date.now();

  try {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model,
      contents: `Available fields in table "${match.table.name}":\n${fieldList}\n\nUser formula goal: "${params.intent}"\nSupported syntax: {Field Name}, +, -, *, /, >, <, >=, <=, ==, !=, ROUND(num, decimals), IF(cond, trueVal, falseVal), CONCAT(a, b), UPPER(str), LOWER(str), LEN(str), DAYS_UNTIL(dateStr).`,
      config: {
        systemInstruction: 'Return JSON with formula and short explanation.',
        ...(thinkingConfig ? { thinkingConfig } : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            formula: { type: Type.STRING },
            explanation: { type: Type.STRING },
          },
          required: ['formula', 'explanation'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      formula: string;
      explanation: string;
    };

    await appendAiLog({
      kind: 'formula',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: params.intent.slice(0, 140),
      responsePreview: parsed.formula,
      latencyMs: Date.now() - start,
      baseId: params.baseId,
      tableId: params.tableId,
      status: 'success',
    });
    return parsed;
  } catch (err) {
    const friendly = normalizeGeminiError(err, model);
    await appendAiLog({
      kind: 'formula',
      model,
      thinkingLevel: thinkingConfig?.thinkingLevel || 'DEFAULT',
      promptPreview: params.intent.slice(0, 140),
      responsePreview: friendly,
      latencyMs: Date.now() - start,
      baseId: params.baseId,
      tableId: params.tableId,
      status: 'error',
      errorMessage: friendly,
    });
    throw new Error(friendly);
  }
}
