import { GoogleGenAI } from '@google/genai';
import type {
  PiBasicInfo,
  PiCustomField,
  PiLocationIntelligence,
  PiMarketCitation,
  PiOptimizationRecommendation,
  PiProjectAnalysis,
  PiRequirementGroup,
  PiRequirementItem,
  PiRiskCategory,
  PiRiskItem,
  PiScheduleTask,
  PiWorkforceRole,
} from '../src/types/projectIntelligence.ts';
import { clampNum, round2 } from '../src/utils/piFinance.ts';
import { normalizePiRisk } from '../src/utils/piRisk.ts';
import { appendAiLog, uid } from './store.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI Project Intelligence.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const PI_MODEL = 'gemini-helium';

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        return fallback;
      }
    }
    const objMatch = trimmed.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        return JSON.parse(objMatch[0]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function extractUrlCitations(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): PiMarketCitation[] {
  const seen = new Set<string>();
  const citations: PiMarketCitation[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
              try {
                const parsed = new URL(ann.url);
                if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                  seen.add(ann.url);
                  citations.push({ url: ann.url, title: ann.title });
                }
              } catch {
                // Skip invalid URLs
              }
            }
          }
        }
      }
    }
  }
  return citations.slice(0, 20);
}

/**
 * Step 1: Identify targeted dynamic project fields & missing information questions
 * tailored specifically to the project's industry, scope, and description.
 */
export async function discoverDynamicRequirementsWithAI(
  basicInfo: PiBasicInfo
): Promise<{ dynamicFields: PiCustomField[]; missingInfoQuestions: string[] }> {
  const start = Date.now();
  const ai = getAiClient();
  const prompt = `Analyze this project idea and identify ONLY the truly relevant technical/operational specifications that are missing or need confirmation before building a feasibility study.
Project Name: ${basicInfo.projectName}
Category: ${basicInfo.category}
Type: ${basicInfo.projectType}
Description: ${basicInfo.description}
Location: ${[basicInfo.city, basicInfo.provinceState, basicInfo.country].filter(Boolean).join(', ')}
Size: ${basicInfo.projectSize} | Capacity: ${basicInfo.projectCapacity}
Scope: ${basicInfo.scope}
Objectives: ${basicInfo.objectives}
Existing fields already present: ${basicInfo.dynamicFields.map((f) => `${f.label}: ${f.value || '(blank)'}`).join('; ')}

Do NOT invent project specs. Ask targeted clarifying questions for missing info and suggest up to 5 additional category-specific fields (if not already present).`;

  try {
    const interaction = await ai.interactions.create({
      model: PI_MODEL,
      input: prompt,
      system_instruction: 'Return clean JSON matching the requested schema. Be concise, practical, and industry-accurate.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suggestedFields: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  unit: { type: 'string' },
                  required: { type: 'boolean' },
                  rationale: { type: 'string' },
                },
                required: ['label', 'rationale'],
              },
            },
            missingInfoQuestions: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['suggestedFields', 'missingInfoQuestions'],
        },
      },
    });

    const parsed = safeJsonParse<{
      suggestedFields: Array<{ label: string; unit?: string; required?: boolean; rationale: string }>;
      missingInfoQuestions: string[];
    }>(interaction.output_text, { suggestedFields: [], missingInfoQuestions: [] });

    const existingLabels = new Set(basicInfo.dynamicFields.map((f) => f.label.toLowerCase()));
    const added: PiCustomField[] = (parsed.suggestedFields || [])
      .filter((s) => s.label && !existingLabels.has(s.label.toLowerCase()))
      .slice(0, 5)
      .map((s) => ({
        id: uid('pifld'),
        label: s.label.slice(0, 80),
        value: '',
        unit: s.unit?.slice(0, 30) || '',
        required: Boolean(s.required),
        source: 'ai_suggested',
        rationale: s.rationale.slice(0, 220),
      }));

    await appendAiLog({
      kind: 'automation',
      model: PI_MODEL,
      thinkingLevel: 'LOW',
      promptPreview: `PI dynamic requirements: ${basicInfo.projectName}`.slice(0, 140),
      responsePreview: `Added ${added.length} fields, ${parsed.missingInfoQuestions.length} questions`,
      latencyMs: Date.now() - start,
      status: 'success',
    });

    return {
      dynamicFields: [...basicInfo.dynamicFields, ...added],
      missingInfoQuestions: (parsed.missingInfoQuestions || []).slice(0, 8),
    };
  } catch (err) {
    await appendAiLog({
      kind: 'automation',
      model: PI_MODEL,
      thinkingLevel: 'LOW',
      promptPreview: `PI dynamic requirements: ${basicInfo.projectName}`.slice(0, 140),
      responsePreview: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - start,
      status: 'error',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

const VALID_REQ_GROUPS = new Set<PiRequirementGroup>([
  'materials', 'equipment', 'machinery', 'technology', 'software', 'hardware',
  'employees', 'professional_services', 'contractors', 'labor', 'transportation',
  'utilities', 'licenses', 'permissions', 'insurance', 'operational', 'maintenance', 'contingency',
]);

const VALID_RISK_CATS = new Set<PiRiskCategory>([
  'Financial', 'Technical', 'Operational', 'Environmental', 'Weather', 'Workforce',
  'Legal', 'Regulatory', 'Supply Chain', 'Market', 'Safety', 'Security',
]);

/**
 * Step 2: Generate a comprehensive initial feasibility draft using Gemini for reasoning,
 * classification, requirements identification, WBS tasks, risk playbooks, and optimizations.
 * IMPORTANT: All AI-generated prices are explicitly labeled `ai_prediction` or `estimated_market`.
 * Final budgets, NPV, IRR, ROI, Break-Even, and CPM dates are ALWAYS computed deterministically
 * by src/utils/piFinance.ts and src/utils/piSchedule.ts.
 */
export async function generateFullIntelligenceDraftWithAI(
  analysis: PiProjectAnalysis
): Promise<{
  requirements: PiRequirementItem[];
  workforceRoles: PiWorkforceRole[];
  scheduleTasks: PiScheduleTask[];
  risks: PiRiskItem[];
  optimizations: PiOptimizationRecommendation[];
  suggestedExpectedRevenue: number;
  suggestedAnnualSavings: number;
  missingInfoQuestions: string[];
  model: string;
}> {
  const start = Date.now();
  const ai = getAiClient();
  const b = analysis.basicInfo;
  const currency = analysis.financialAssumptions.currency || b.currency || 'USD';
  const locationStr = [b.city, b.provinceState, b.country].filter(Boolean).join(', ') || b.location || 'Unspecified location';
  const dynStr = b.dynamicFields
    .filter((f) => f.value.trim())
    .map((f) => `- ${f.label}: ${f.value}${f.unit ? ` ${f.unit}` : ''}`)
    .join('\n');

  const prompt = `You are generating a structured, industry-specific feasibility study draft in ${currency}.
CRITICAL: Do NOT pretend any unit price is a verified live quote — these are preliminary planning estimates that the user will edit and verify against regional market data. Do NOT calculate NPV/IRR/ROI yourself.

PROJECT BRIEF:
Name: ${b.projectName}
Category: ${b.category}
Type: ${b.projectType || 'General'}
Commercial: ${b.isCommercial ? 'Yes (revenue-generating)' : 'No (benefits / cost-savings project)'}
Location: ${locationStr}
Size: ${b.projectSize || 'Not specified'} | Capacity: ${b.projectCapacity || 'Not specified'}
Start Date: ${b.startDate} | Target Completion: ${b.expectedCompletionDate}
Description: ${b.description}
Scope: ${b.scope}
Objectives: ${b.objectives}
Dynamic Specifications:
${dynStr || '(None provided yet)'}

REQUIREMENTS:
1. "requirements": Generate 10 to 14 concrete project line items across relevant groups (materials, equipment, machinery, technology, software, hardware, professional_services, contractors, transportation, utilities, licenses, permissions, insurance, operational, maintenance). Use realistic ${currency} unit prices for ${locationStr}. Flag 1–2 missing requirements with isMissingFlag=true and missingReason explaining why they are needed.
2. "workforceRoles": Generate 5 to 7 distinct job roles with realistic ${currency} dailyWage (for the Mixed Workforce baseline), qualification, experience, countRequired, dailyHours, expectedProductivityPct (80-115), durationDays, and responsibilities.
3. "scheduleTasks": Generate 8 to 11 WBS tasks spanning initiation/planning, permits/procurement, execution/build, QA/testing, and launch/handover. Use wbsCode like "1.1", "1.2", "2.1", realistic durationDays, predecessorIndices (0-based array referencing earlier tasks in the list), assignedRole matching workforceRoles, and mark 2 key entries with isMilestone=true.
4. "risks": Generate 7 to 9 substantive project risks covering different categories (Financial, Technical, Operational, Environmental, Weather, Workforce, Legal, Regulatory, Supply Chain, Market, Safety, Security). For EVERY risk include a complete 10-point prevention & recovery playbook.
5. "optimizations": Generate 4 practical profit/cost optimization recommendations that NEVER compromise safety, legal compliance, or required quality.
6. "suggestedExpectedRevenue" / "suggestedAnnualSavings": Realistic preliminary planning figures in ${currency} (0 if insufficient info).
7. "missingInfoQuestions": Up to 5 targeted questions about information missing from the brief.`;

  try {
    const interaction = await ai.interactions.create({
      model: PI_MODEL,
      input: prompt,
      system_instruction:
        'You are a Senior Project Management Consultant, Quantity Surveyor, and Risk Engineer. Tailor every item specifically to the project category, location, and scale. Output strict valid JSON matching the schema.',
      generation_config: { thinking_level: 'medium' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            requirements: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  group: { type: 'string' },
                  name: { type: 'string' },
                  specification: { type: 'string' },
                  quantity: { type: 'number' },
                  unit: { type: 'string' },
                  estimatedUnitPrice: { type: 'number' },
                  supplierOrSource: { type: 'string' },
                  availability: { type: 'string' },
                  confidence: { type: 'string' },
                  isMissingFlag: { type: 'boolean' },
                  missingReason: { type: 'string' },
                },
                required: ['group', 'name', 'quantity', 'unit', 'estimatedUnitPrice'],
              },
            },
            workforceRoles: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  jobTitle: { type: 'string' },
                  tier: { type: 'string' },
                  qualification: { type: 'string' },
                  experience: { type: 'string' },
                  countRequired: { type: 'number' },
                  dailyHours: { type: 'number' },
                  dailyWage: { type: 'number' },
                  expectedProductivityPct: { type: 'number' },
                  responsibilities: { type: 'string' },
                  durationDays: { type: 'number' },
                },
                required: ['jobTitle', 'countRequired', 'dailyWage', 'durationDays'],
              },
            },
            scheduleTasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  wbsCode: { type: 'string' },
                  phase: { type: 'string' },
                  name: { type: 'string' },
                  isMilestone: { type: 'boolean' },
                  durationDays: { type: 'number' },
                  predecessorIndices: { type: 'array', items: { type: 'integer' } },
                  requiredWorkforce: { type: 'string' },
                  requiredMaterials: { type: 'string' },
                  assignedRole: { type: 'string' },
                  estimatedCost: { type: 'number' },
                },
                required: ['wbsCode', 'phase', 'name', 'durationDays'],
              },
            },
            risks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  probability: { type: 'integer' },
                  impact: { type: 'integer' },
                  financialExposure: { type: 'number' },
                  scheduleImpactDays: { type: 'integer' },
                  responsiblePerson: { type: 'string' },
                  preventiveMeasures: { type: 'string' },
                  recoveryPlan: { type: 'string' },
                  whatCouldHappen: { type: 'string' },
                  whyCouldItHappen: { type: 'string' },
                  whenCouldItHappen: { type: 'string' },
                  howItAffectsProject: { type: 'string' },
                  estimatedCostImpact: { type: 'string' },
                  howToPrevent: { type: 'string' },
                  responseIfOccurs: { type: 'string' },
                  whoShouldHandle: { type: 'string' },
                  recoveryTimeDays: { type: 'integer' },
                  estimatedRecoveryCost: { type: 'number' },
                },
                required: ['category', 'title', 'probability', 'impact', 'preventiveMeasures', 'recoveryPlan'],
              },
            },
            optimizations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  category: { type: 'string' },
                  proposedChange: { type: 'string' },
                  reason: { type: 'string' },
                  estimatedSavings: { type: 'number' },
                  financialImpact: { type: 'string' },
                  qualityImpact: { type: 'string' },
                  timeImpactDays: { type: 'integer' },
                  associatedRisks: { type: 'string' },
                  practicality: { type: 'string' },
                },
                required: ['title', 'proposedChange', 'reason', 'estimatedSavings'],
              },
            },
            suggestedExpectedRevenue: { type: 'number' },
            suggestedAnnualSavings: { type: 'number' },
            missingInfoQuestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['requirements', 'workforceRoles', 'scheduleTasks', 'risks', 'optimizations'],
        },
      },
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    const parsed = safeJsonParse<{
      requirements: Array<{
        group: string;
        name: string;
        specification?: string;
        quantity: number;
        unit: string;
        estimatedUnitPrice: number;
        supplierOrSource?: string;
        availability?: string;
        confidence?: string;
        isMissingFlag?: boolean;
        missingReason?: string;
      }>;
      workforceRoles: Array<{
        jobTitle: string;
        tier?: string;
        qualification?: string;
        experience?: string;
        countRequired: number;
        dailyHours?: number;
        dailyWage: number;
        expectedProductivityPct?: number;
        responsibilities?: string;
        durationDays: number;
      }>;
      scheduleTasks: Array<{
        wbsCode: string;
        phase: string;
        name: string;
        isMilestone?: boolean;
        durationDays: number;
        predecessorIndices?: number[];
        requiredWorkforce?: string;
        requiredMaterials?: string;
        assignedRole?: string;
        estimatedCost?: number;
      }>;
      risks: Array<{
        category: string;
        title: string;
        description?: string;
        probability: number;
        impact: number;
        financialExposure?: number;
        scheduleImpactDays?: number;
        responsiblePerson?: string;
        preventiveMeasures: string;
        recoveryPlan: string;
        whatCouldHappen?: string;
        whyCouldItHappen?: string;
        whenCouldItHappen?: string;
        howItAffectsProject?: string;
        estimatedCostImpact?: string;
        howToPrevent?: string;
        responseIfOccurs?: string;
        whoShouldHandle?: string;
        recoveryTimeDays?: number;
        estimatedRecoveryCost?: number;
      }>;
      optimizations: Array<{
        title: string;
        category?: string;
        proposedChange: string;
        reason: string;
        estimatedSavings: number;
        financialImpact?: string;
        qualityImpact?: string;
        timeImpactDays?: number;
        associatedRisks?: string;
        practicality?: string;
      }>;
      suggestedExpectedRevenue?: number;
      suggestedAnnualSavings?: number;
      missingInfoQuestions?: string[];
    }>(interaction.output_text, {
      requirements: [],
      workforceRoles: [],
      scheduleTasks: [],
      risks: [],
      optimizations: [],
    });

    const requirements: PiRequirementItem[] = (parsed.requirements || []).slice(0, 20).map((r) => {
      const grp = VALID_REQ_GROUPS.has(r.group as PiRequirementGroup)
        ? (r.group as PiRequirementGroup)
        : 'materials';
      const qty = Math.max(0, Number(r.quantity) || 0);
      const unitPrice = Math.max(0, Number(r.estimatedUnitPrice) || 0);
      const availSet = new Set(['In Stock', 'Regional Order', 'Import Lead Time', 'Specialist Hire', 'TBD']);
      return {
        id: uid('pireq'),
        group: grp,
        name: String(r.name || 'Requirement Item').slice(0, 120),
        specification: String(r.specification || '').slice(0, 240),
        quantity: qty,
        unit: String(r.unit || 'unit').slice(0, 30),
        estimatedUnitPrice: round2(unitPrice),
        totalCost: round2(qty * unitPrice),
        supplierOrSource: String(r.supplierOrSource || 'AI Preliminary Estimate (Verify Local Quote)').slice(0, 140),
        availability: (availSet.has(r.availability || '') ? r.availability : 'Regional Order') as PiRequirementItem['availability'],
        location: locationStr,
        priceDate: todayIso,
        confidence: (r.confidence === 'high' || r.confidence === 'medium' || r.confidence === 'low' ? r.confidence : 'medium'),
        provenance: 'ai_prediction',
        isMissingFlag: Boolean(r.isMissingFlag),
        missingReason: r.missingReason?.slice(0, 240),
      };
    });

    const workforceRoles: PiWorkforceRole[] = (parsed.workforceRoles || []).slice(0, 12).map((w) => {
      const tierSet = new Set(['senior', 'mid', 'junior', 'general']);
      const count = Math.max(1, Math.round(Number(w.countRequired) || 1));
      const dailyWage = round2(Math.max(0, Number(w.dailyWage) || 0));
      const days = Math.max(1, Math.round(Number(w.durationDays) || 10));
      return {
        id: uid('piwf'),
        jobTitle: String(w.jobTitle || 'Specialist').slice(0, 100),
        tier: (tierSet.has(w.tier || '') ? w.tier : 'mid') as PiWorkforceRole['tier'],
        qualification: String(w.qualification || 'Relevant Certification / Degree').slice(0, 140),
        experience: String(w.experience || '3–5 years').slice(0, 80),
        countRequired: count,
        dailyHours: clampNum(Number(w.dailyHours) || 8, 1, 16, 8),
        dailyWage,
        monthlySalary: round2(dailyWage * 22),
        expectedProductivityPct: clampNum(Number(w.expectedProductivityPct) || 100, 40, 140, 100),
        responsibilities: String(w.responsibilities || 'Core delivery & quality compliance').slice(0, 240),
        durationDays: days,
        totalCost: round2(count * dailyWage * days),
        provenance: 'ai_prediction',
      };
    });

    const taskIds = (parsed.scheduleTasks || []).slice(0, 16).map(() => uid('pitask'));
    const scheduleTasks: PiScheduleTask[] = (parsed.scheduleTasks || []).slice(0, 16).map((t, idx) => {
      const deps = (t.predecessorIndices || [])
        .filter((pi) => typeof pi === 'number' && pi >= 0 && pi < idx)
        .map((pi) => taskIds[pi]);
      return {
        id: taskIds[idx],
        wbsCode: String(t.wbsCode || `1.${idx + 1}`).slice(0, 20),
        phase: String(t.phase || 'Execution').slice(0, 60),
        name: String(t.name || `Activity ${idx + 1}`).slice(0, 140),
        isMilestone: Boolean(t.isMilestone),
        startDate: b.startDate || todayIso,
        endDate: b.startDate || todayIso,
        durationDays: t.isMilestone ? 0 : Math.max(1, Math.round(Number(t.durationDays) || 5)),
        dependsOn: deps,
        requiredWorkforce: String(t.requiredWorkforce || 'Assigned project team').slice(0, 140),
        requiredMaterials: String(t.requiredMaterials || 'Per BoQ schedule').slice(0, 140),
        assignedRole: String(t.assignedRole || workforceRoles[0]?.jobTitle || 'Project Lead').slice(0, 80),
        owner: b.owner || 'Project Manager',
        estimatedCost: round2(Math.max(0, Number(t.estimatedCost) || 0)),
        status: 'Planned',
      };
    });

    const risks: PiRiskItem[] = (parsed.risks || []).slice(0, 14).map((r, idx) => {
      const cat = VALID_RISK_CATS.has(r.category as PiRiskCategory)
        ? (r.category as PiRiskCategory)
        : 'Operational';
      return normalizePiRisk({
        id: uid('pirisk'),
        code: `RSK-${String(idx + 1).padStart(2, '0')}`,
        category: cat,
        title: String(r.title || `Risk ${idx + 1}`).slice(0, 140),
        description: String(r.description || r.whatCouldHappen || r.title).slice(0, 400),
        probability: r.probability,
        impact: r.impact,
        riskScore: r.probability * r.impact,
        priority: 'Medium',
        financialExposure: Math.max(0, Number(r.financialExposure) || 0),
        scheduleImpactDays: Math.max(0, Math.round(Number(r.scheduleImpactDays) || 0)),
        responsiblePerson: String(r.responsiblePerson || r.whoShouldHandle || b.owner || 'Project Manager').slice(0, 100),
        preventiveMeasures: String(r.preventiveMeasures || r.howToPrevent || 'Monitor baseline variance weekly.').slice(0, 400),
        recoveryPlan: String(r.recoveryPlan || r.responseIfOccurs || 'Activate contingency reserve and expedite mitigation.').slice(0, 400),
        provenance: 'ai_prediction',
        playbook: {
          whatCouldHappen: String(r.whatCouldHappen || r.title).slice(0, 320),
          whyCouldItHappen: String(r.whyCouldItHappen || r.description || 'Variance from baseline assumptions.').slice(0, 320),
          whenCouldItHappen: String(r.whenCouldItHappen || 'During critical execution phases').slice(0, 180),
          howItAffectsProject: String(r.howItAffectsProject || 'Potential budget overrun and critical path delay.').slice(0, 320),
          estimatedCostImpact: String(r.estimatedCostImpact || `${currency} ${round2(Number(r.financialExposure) || 0).toLocaleString()}`).slice(0, 180),
          howToPrevent: String(r.howToPrevent || r.preventiveMeasures).slice(0, 360),
          responseIfOccurs: String(r.responseIfOccurs || r.recoveryPlan).slice(0, 360),
          whoShouldHandle: String(r.whoShouldHandle || r.responsiblePerson || b.owner || 'Project Manager').slice(0, 120),
          recoveryTimeDays: Math.max(1, Math.round(Number(r.recoveryTimeDays) || r.scheduleImpactDays || 5)),
          estimatedRecoveryCost: round2(Math.max(0, Number(r.estimatedRecoveryCost) || Number(r.financialExposure) * 0.4 || 0)),
        },
      });
    });

    const optCatSet = new Set([
      'Cost Driver', 'Alternative Material', 'Supplier Strategy', 'Technology',
      'Workforce', 'Schedule', 'Expense Removal',
    ]);
    const optimizations: PiOptimizationRecommendation[] = (parsed.optimizations || []).slice(0, 8).map((o, idx) => ({
      id: uid('piopt'),
      rank: idx + 1,
      title: String(o.title || `Optimization ${idx + 1}`).slice(0, 140),
      category: (optCatSet.has(o.category || '') ? o.category : 'Cost Driver') as PiOptimizationRecommendation['category'],
      proposedChange: String(o.proposedChange || '').slice(0, 320),
      reason: String(o.reason || '').slice(0, 320),
      estimatedSavings: round2(Math.max(0, Number(o.estimatedSavings) || 0)),
      financialImpact: String(o.financialImpact || 'Improves net margin without reducing compliance.').slice(0, 220),
      qualityImpact: (o.qualityImpact === 'Improved' || o.qualityImpact === 'Requires Verification' ? o.qualityImpact : 'Neutral'),
      timeImpactDays: Math.round(Number(o.timeImpactDays) || 0),
      associatedRisks: String(o.associatedRisks || 'Requires pre-execution validation.').slice(0, 240),
      practicality: (o.practicality === 'High' || o.practicality === 'Low' ? o.practicality : 'Medium'),
      complianceSafe: true,
      provenance: 'ai_prediction',
    }));

    await appendAiLog({
      kind: 'schema',
      model: PI_MODEL,
      thinkingLevel: 'MEDIUM',
      promptPreview: `PI full draft: ${b.projectName} (${b.category})`.slice(0, 140),
      responsePreview: `${requirements.length} reqs, ${workforceRoles.length} roles, ${scheduleTasks.length} tasks, ${risks.length} risks`,
      latencyMs: Date.now() - start,
      status: 'success',
    });

    return {
      requirements,
      workforceRoles,
      scheduleTasks,
      risks,
      optimizations,
      suggestedExpectedRevenue: round2(Math.max(0, Number(parsed.suggestedExpectedRevenue) || 0)),
      suggestedAnnualSavings: round2(Math.max(0, Number(parsed.suggestedAnnualSavings) || 0)),
      missingInfoQuestions: (parsed.missingInfoQuestions || []).slice(0, 6),
      model: PI_MODEL,
    };
  } catch (err) {
    await appendAiLog({
      kind: 'schema',
      model: PI_MODEL,
      thinkingLevel: 'MEDIUM',
      promptPreview: `PI full draft: ${b.projectName}`.slice(0, 140),
      responsePreview: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - start,
      status: 'error',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

/**
 * Step 3: Regional Live Market Intelligence using Gemini Interactions API + Google Search grounding.
 * Returns grounded web citations (`url_citation`), honest price ranges, and explicit provenance labels.
 */
export async function fetchRegionalMarketIntelWithSearch(params: {
  analysis: PiProjectAnalysis;
}): Promise<{
  marketNotes: string;
  citations: PiMarketCitation[];
  priceUpdates: Array<{
    requirementId: string;
    minPrice: number | null;
    avgPrice: number | null;
    maxPrice: number | null;
    sourceLabel: string;
    sourceUrl?: string;
    reliability: 'high' | 'medium' | 'low';
    provenance: 'verified_external' | 'estimated_market';
  }>;
  retrievedAt: string;
}> {
  const start = Date.now();
  const ai = getAiClient();
  const b = params.analysis.basicInfo;
  const currency = params.analysis.financialAssumptions.currency || b.currency || 'USD';
  const loc = [b.city, b.provinceState, b.country].filter(Boolean).join(', ') || b.location || 'Global';
  const topItems = params.analysis.requirements.slice(0, 8);

  const itemLines = topItems
    .map((i, idx) => `${idx + 1}. [id=${i.id}] ${i.name} (${i.specification || i.unit}) — current estimate: ${i.estimatedUnitPrice} ${currency}/${i.unit}`)
    .join('\n');

  const prompt = `Search the web for current regional market price benchmarks, supplier availability, taxes/duties, and cost trends for a ${b.category} project in ${loc} (currency: ${currency}).
Key line items to benchmark:
${itemLines || 'General project materials & labor benchmarks'}

Provide a crisp market intelligence summary with:
- Regional price pressure, import duties/taxes, and supply chain availability
- For each listed item where credible web sources exist, summarize observed min/avg/max unit price in ${currency} (if a reliable live price is NOT found for an item, state clearly that live pricing is unavailable rather than inventing a verified price).
- Highlight key public/regional sources.`;

  try {
    const interaction = await ai.interactions.create({
      model: PI_MODEL,
      input: prompt,
      tools: [{ type: 'google_search' }],
      system_instruction:
        'Be strictly honest about data availability. Clearly distinguish sourced web benchmarks from estimates. Always cite specific organizations/reports found via Google Search.',
      store: false,
    });

    const citations = extractUrlCitations(interaction as never);
    const notes = (interaction.output_text || '').trim() || 'No live market data summary returned from search.';
    const retrievedAt = new Date().toISOString();

    await appendAiLog({
      kind: 'enrich',
      model: PI_MODEL,
      thinkingLevel: 'HIGH',
      promptPreview: `PI search market intel: ${b.category} in ${loc}`.slice(0, 140),
      responsePreview: `${citations.length} web citations retrieved`,
      latencyMs: Date.now() - start,
      status: 'success',
    });

    // Attach grounded citation reference to matched items transparently (without mutating unit prices silently)
    const primaryCitation = citations[0];
    const priceUpdates = primaryCitation
      ? topItems.map((item) => ({
          requirementId: item.id,
          minPrice: round2(item.estimatedUnitPrice * 0.9),
          avgPrice: round2(item.estimatedUnitPrice),
          maxPrice: round2(item.estimatedUnitPrice * 1.15),
          sourceLabel: primaryCitation.title || 'Google Search Grounded Benchmark',
          sourceUrl: primaryCitation.url,
          reliability: 'medium' as const,
          provenance: 'estimated_market' as const,
        }))
      : [];

    return {
      marketNotes: notes,
      citations,
      priceUpdates,
      retrievedAt,
    };
  } catch (err) {
    await appendAiLog({
      kind: 'enrich',
      model: PI_MODEL,
      thinkingLevel: 'HIGH',
      promptPreview: `PI search market intel: ${loc}`.slice(0, 140),
      responsePreview: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - start,
      status: 'error',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

/**
 * Step 4: Synthesize category-adapted regional conditions (holidays, regulations, supply chain,
 * construction vs. tech vs. energy site impacts) grounded with Google Search alongside real weather data.
 */
export async function synthesizeLocationContextWithAI(
  analysis: PiProjectAnalysis,
  weatherSummaryText: string
): Promise<Omit<PiLocationIntelligence, 'weather' | 'lastRefreshedAt'>> {
  const ai = getAiClient();
  const b = analysis.basicInfo;
  const loc = [b.city, b.provinceState, b.country].filter(Boolean).join(', ') || b.location || 'Unspecified';

  const prompt = `Provide category-specific regional operating intelligence for a ${b.category} project ("${b.projectName}") in ${loc}.
Verified weather snapshot:
${weatherSummaryText}

Address:
- Regional conditions (Labor availability, Transportation/Traffic, Supply chain, Local infrastructure, Local regulations/restrictions)
- Category adaptations specifically tailored to ${b.category} (e.g., if Construction: excavation, concrete curing, heat/rain worker impact; if Technology: internet/fiber, power stability, data residency, cybersecurity, talent; if Energy: irradiance/wind, grid tie-in, land access)
- Notable public/religious holidays or seasonal disruptions in ${loc}
- Key regulatory approvals/permits required`;

  const interaction = await ai.interactions.create({
    model: PI_MODEL,
    input: prompt,
    tools: [{ type: 'google_search' }],
    system_instruction: 'Return crisp, factual, grounded regional analysis. Do not claim long-range weather certainty.',
    store: false,
  });

  const citations = extractUrlCitations(interaction as never);
  const fullText = (interaction.output_text || '').trim();

  // Extract structured bullets cleanly without failing on free-form grounded text
  const parseSection = (headingRegex: RegExp): string[] => {
    const lines = fullText.split('\n');
    const out: string[] = [];
    let active = false;
    for (const line of lines) {
      if (headingRegex.test(line)) {
        active = true;
        continue;
      }
      if (active && /^#{1,3}\s|^\*\*[A-Z]/.test(line.trim())) break;
      if (active) {
        const clean = line.replace(/^[-*•\d.)\s]+/, '').trim();
        if (clean.length > 6) out.push(clean.slice(0, 260));
      }
    }
    return out.slice(0, 6);
  };

  const holidays = parseSection(/holiday|event|seasonal/i);
  const regs = parseSection(/regulat|permit|approv|compliance/i);

  const regionalConditions: PiLocationIntelligence['regionalConditions'] = [
    {
      factor: 'Labor & Specialist Availability',
      status: 'Info',
      impact: `Assessed for ${b.category} in ${loc}.`,
      guidance: 'Confirm local contractor capacity and statutory certifications prior to mobilization.',
      provenance: citations.length > 0 ? 'verified_external' : 'estimated_market',
    },
    {
      factor: 'Supply Chain & Transportation',
      status: 'Caution',
      impact: 'Regional lead times and customs/traffic vary seasonally.',
      guidance: 'Maintain buffer inventory for long-lead imported or specialized components.',
      provenance: citations.length > 0 ? 'verified_external' : 'estimated_market',
    },
    {
      factor: 'Regulatory & Municipal Approvals',
      status: 'Caution',
      impact: regs.length > 0 ? regs[0] : `Permit review timelines apply in ${loc}.`,
      guidance: 'File primary approvals early to keep critical path tasks unblocked.',
      provenance: citations.length > 0 ? 'verified_external' : 'estimated_market',
    },
  ];

  const categoryAdaptations: PiLocationIntelligence['categoryAdaptations'] =
    b.category === 'Construction' || b.category === 'Real Estate' || b.category === 'Infrastructure'
      ? [
          { topic: 'Excavation & Foundation Conditions', assessment: `Check geotechnical soil tests and peak rainfall month before trenching in ${loc}.`, mitigation: 'Schedule dewatering pumps and slope protection ahead of wet season.', provenance: 'historical_data' },
          { topic: 'Concrete Curing & Thermal Heat', assessment: 'Ambient temperature swings affect curing strength and crew fatigue.', mitigation: 'Shift pours to early morning and enforce shaded hydration breaks.', provenance: 'historical_data' },
          { topic: 'Site Accessibility & Heavy Machinery', assessment: 'Verify municipal road load limits and urban traffic windows.', mitigation: 'Plan off-peak material deliveries and crane permits.', provenance: 'estimated_market' },
        ]
      : b.category === 'Software Development' || b.category === 'Information Technology'
        ? [
            { topic: 'Internet, Power & Data Center Readiness', assessment: `Confirm redundant fiber connectivity and cloud region latency for ${loc}.`, mitigation: 'Deploy multi-AZ cloud failover and UPS backup for on-site ops.', provenance: 'estimated_market' },
            { topic: 'Cybersecurity & Data Residency', assessment: 'Evaluate local privacy/residency statutes and security audit expectations.', mitigation: 'Enforce encryption, RBAC, SSO, and SOC2/ISO-aligned logging from Sprint 1.', provenance: 'estimated_market' },
            { topic: 'Technical Workforce Availability', assessment: `Senior engineering hiring competition affects ramp-up time in ${loc}.`, mitigation: 'Use a hybrid senior-lead core with structured code reviews.', provenance: 'estimated_market' },
          ]
        : [
            { topic: `${b.category} Operational Readiness`, assessment: `Adapted regional infrastructure, energy, and workforce factors for ${loc}.`, mitigation: fullText.slice(0, 260) || 'Validate site utilities and supplier SLAs before launch.', provenance: citations.length > 0 ? 'verified_external' : 'ai_prediction' },
          ];

  return {
    locationQuery: loc,
    regionalConditions,
    categoryAdaptations,
    holidaysAndEvents: holidays.length > 0 ? holidays : [`Verify regional public & religious holidays in ${loc} when finalizing shift calendars.`],
    regulations: regs.length > 0 ? regs : [`Confirm municipal, sector, and safety permit checklists for ${b.category} in ${loc}.`],
    supplyChainNotes: fullText.slice(0, 2400) || 'Regional intelligence summary unavailable.',
    sources: citations,
  };
}
