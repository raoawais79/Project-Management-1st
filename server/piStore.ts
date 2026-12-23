import type {
  PiBasicInfo,
  PiProjectAnalysis,
  PiRequirementItem,
} from '../src/types/projectIntelligence.ts';
import type { BaseDef, FieldDef, ProjectSuiteData, RecordRow } from '../src/types/workspace.ts';
import {
  buildDeterministicOptimizations,
  buildVersionSnapshot,
  computeAnalysisBundle,
  generateProjectCharterDoc,
} from '../src/utils/piBundle.ts';
import { currencySymbolFor, getDynamicFieldsForCategory } from '../src/utils/piCatalog.ts';
import { round2 } from '../src/utils/piFinance.ts';
import { normalizePiRisk } from '../src/utils/piRisk.ts';
import { getDb, persistDb, uid } from './store.ts';

function getAnalysesList(db: Awaited<ReturnType<typeof getDb>>): PiProjectAnalysis[] {
  if (!db.projectIntelligenceAnalyses) {
    db.projectIntelligenceAnalyses = [];
  }
  return db.projectIntelligenceAnalyses;
}

export async function listPiAnalyses(ownerId: string): Promise<PiProjectAnalysis[]> {
  const db = await getDb();
  return getAnalysesList(db).filter((a) => !ownerId || ownerId === 'local-workspace' || a.ownerId === ownerId || a.ownerId === 'local-workspace');
}

export async function getPiAnalysis(id: string): Promise<PiProjectAnalysis | null> {
  const db = await getDb();
  return getAnalysesList(db).find((a) => a.id === id) || null;
}

export function createEmptyBasicInfo(overrides?: Partial<PiBasicInfo>): PiBasicInfo {
  const category = overrides?.category || 'Construction';
  const today = new Date();
  const target = new Date(today.getTime() + 180 * 24 * 60 * 60 * 1000);
  return {
    projectName: overrides?.projectName?.trim() || 'New Project Analysis',
    category,
    projectType: overrides?.projectType?.trim() || '',
    description: overrides?.description?.trim() || '',
    location: overrides?.location?.trim() || '',
    country: overrides?.country?.trim() || '',
    provinceState: overrides?.provinceState?.trim() || '',
    city: overrides?.city?.trim() || '',
    owner: overrides?.owner?.trim() || '',
    client: overrides?.client?.trim() || '',
    startDate: overrides?.startDate || today.toISOString().slice(0, 10),
    expectedCompletionDate: overrides?.expectedCompletionDate || target.toISOString().slice(0, 10),
    currency: overrides?.currency || 'USD',
    projectSize: overrides?.projectSize?.trim() || '',
    projectCapacity: overrides?.projectCapacity?.trim() || '',
    scope: overrides?.scope?.trim() || '',
    objectives: overrides?.objectives?.trim() || '',
    isCommercial: overrides?.isCommercial ?? true,
    dynamicFields:
      overrides?.dynamicFields && overrides.dynamicFields.length > 0
        ? overrides.dynamicFields
        : getDynamicFieldsForCategory(category),
    missingInfoQuestions: overrides?.missingInfoQuestions || [],
  };
}

export async function createPiAnalysis(
  ownerId: string,
  basicOverrides?: Partial<PiBasicInfo>
): Promise<PiProjectAnalysis> {
  const db = await getDb();
  const list = getAnalysesList(db);
  const now = new Date().toISOString();
  const basicInfo = createEmptyBasicInfo({
    owner: basicOverrides?.owner || db.preferences.ownerName,
    ...basicOverrides,
  });

  const analysis: PiProjectAnalysis = {
    id: uid('pi'),
    ownerId,
    status: 'draft',
    currentVersion: 1,
    createdAt: now,
    updatedAt: now,
    basicInfo,
    requirements: [],
    financialAssumptions: {
      currency: basicInfo.currency || 'USD',
      exchangeRateToUsd: 1,
      exchangeRateSource: 'Base USD (refresh for live FX)',
      exchangeRateDate: now.slice(0, 10),
      exchangeRateProvenance: basicInfo.currency === 'USD' ? 'verified_external' : 'estimated_market',
      isCommercial: basicInfo.isCommercial,
      expectedRevenue: 0,
      annualBenefitOrSavings: 0,
      projectHorizonYears: 3,
      expectedUnits: 1,
      unitPrice: 0,
      variableCostPerUnit: 0,
      overheadPercent: 5,
      adminPercent: 6,
      transportationAllowance: 0,
      taxPercent: 8,
      insurancePercent: 2,
      financingPercent: 3,
      contingencyPercent: 10,
      unexpectedExpensePercent: 5,
      discountRatePercent: 8,
      inflationRatePercent: 3,
      initialInvestmentOverride: null,
      cashFlowSpreadWeights: [0.3, 0.35, 0.35],
    },
    selectedWorkforceScenario: 'mixed',
    workforceRoles: [],
    scheduleTasks: [],
    locationIntel: null,
    risks: [],
    customScenario: {
      name: 'Custom Scenario',
      materialPriceDeltaPct: 5,
      laborCostDeltaPct: 5,
      delayDays: 14,
      revenueDeltaPct: -5,
      weatherDisruptionDays: 4,
      equipmentFailureCost: 2500,
      workforceProductivityDeltaPct: -5,
      currencyFluctuationPct: 3,
      inflationDeltaPct: 1.5,
    },
    optimizations: [],
    charter: null,
    marketCitations: [],
    marketNotes: '',
    lastMarketRefreshAt: null,
    versions: [],
    auditLog: [
      {
        id: uid('piaud'),
        timestamp: now,
        actor: ownerId,
        action: 'CREATED',
        detail: `Created draft analysis "${basicInfo.projectName}" (${basicInfo.category}).`,
        version: 1,
      },
    ],
  };

  const bundle = computeAnalysisBundle(analysis);
  analysis.versions.push(buildVersionSnapshot(analysis, bundle, ownerId, 'Initial creation', true));
  list.unshift(analysis);
  await persistDb();
  return analysis;
}

/**
 * Updates an analysis while preserving baseline history.
 * If the analysis was previously approved or if `createVersion` is true, creates a new immutable version.
 */
export async function updatePiAnalysis(
  id: string,
  ownerId: string,
  patch: Partial<PiProjectAnalysis>,
  options?: { createVersion?: boolean; reason?: string }
): Promise<PiProjectAnalysis | null> {
  const db = await getDb();
  const list = getAnalysesList(db);
  const idx = list.findIndex((a) => a.id === id);
  if (idx === -1) return null;
  const existing = list[idx];
  const now = new Date().toISOString();

  // Recompute requirement totalCosts deterministically on server
  const nextRequirements: PiRequirementItem[] = patch.requirements
    ? patch.requirements.map((r) => {
        const qty = Math.max(0, Number(r.quantity) || 0);
        const unit = Math.max(0, Number(r.estimatedUnitPrice) || 0);
        return {
          ...r,
          quantity: qty,
          estimatedUnitPrice: round2(unit),
          totalCost: round2(qty * unit),
        };
      })
    : existing.requirements;

  const nextRisks = patch.risks ? patch.risks.map(normalizePiRisk) : existing.risks;

  const nextWorkforce = patch.workforceRoles
    ? patch.workforceRoles.map((w) => {
        const count = Math.max(0, Math.round(Number(w.countRequired) || 0));
        const daily = round2(Math.max(0, Number(w.dailyWage) || 0));
        const days = Math.max(1, Math.round(Number(w.durationDays) || 1));
        return {
          ...w,
          countRequired: count,
          dailyWage: daily,
          monthlySalary: round2(daily * 22),
          durationDays: days,
          totalCost: round2(count * daily * days),
        };
      })
    : existing.workforceRoles;

  const shouldBumpVersion = Boolean(
    options?.createVersion ||
      existing.status === 'approved' &&
        (patch.requirements || patch.workforceRoles || patch.financialAssumptions || patch.scheduleTasks || patch.basicInfo)
  );

  const nextVersion = shouldBumpVersion ? existing.currentVersion + 1 : existing.currentVersion;

  const updated: PiProjectAnalysis = {
    ...existing,
    ...(patch.basicInfo ? { basicInfo: { ...existing.basicInfo, ...patch.basicInfo } } : {}),
    requirements: nextRequirements,
    ...(patch.financialAssumptions
      ? { financialAssumptions: { ...existing.financialAssumptions, ...patch.financialAssumptions } }
      : {}),
    ...(patch.selectedWorkforceScenario ? { selectedWorkforceScenario: patch.selectedWorkforceScenario } : {}),
    workforceRoles: nextWorkforce,
    ...(patch.scheduleTasks ? { scheduleTasks: patch.scheduleTasks } : {}),
    ...(patch.locationIntel !== undefined ? { locationIntel: patch.locationIntel } : {}),
    risks: nextRisks,
    ...(patch.customScenario ? { customScenario: { ...existing.customScenario, ...patch.customScenario } } : {}),
    ...(patch.optimizations ? { optimizations: patch.optimizations } : {}),
    ...(patch.charter !== undefined ? { charter: patch.charter } : {}),
    ...(patch.marketCitations ? { marketCitations: patch.marketCitations } : {}),
    ...(patch.marketNotes !== undefined ? { marketNotes: patch.marketNotes } : {}),
    ...(patch.lastMarketRefreshAt !== undefined ? { lastMarketRefreshAt: patch.lastMarketRefreshAt } : {}),
    ...(patch.aiAnalysisModel ? { aiAnalysisModel: patch.aiAnalysisModel } : {}),
    ...(patch.aiGeneratedAt ? { aiGeneratedAt: patch.aiGeneratedAt } : {}),
    ...(patch.status && ['draft', 'pending_approval', 'rejected', 'archived'].includes(patch.status)
      ? { status: patch.status }
      : {}),
    currentVersion: nextVersion,
    updatedAt: now,
  };

  const bundle = computeAnalysisBundle(updated);
  updated.optimizations = buildDeterministicOptimizations(updated, bundle);

  if (shouldBumpVersion) {
    updated.versions = [
      ...existing.versions,
      buildVersionSnapshot(
        updated,
        bundle,
        ownerId,
        options?.reason || 'Assumptions or baseline updated',
        false
      ),
    ];
    updated.auditLog = [
      {
        id: uid('piaud'),
        timestamp: now,
        actor: ownerId,
        action: 'VERSION_CREATED',
        detail: `Saved v${nextVersion}: ${options?.reason || 'Assumptions updated'}. Previous baseline preserved.`,
        version: nextVersion,
      },
      ...existing.auditLog,
    ].slice(0, 120);
  } else if (options?.reason) {
    updated.auditLog = [
      {
        id: uid('piaud'),
        timestamp: now,
        actor: ownerId,
        action: 'UPDATED',
        detail: options.reason,
        version: nextVersion,
      },
      ...existing.auditLog,
    ].slice(0, 120);
  }

  list[idx] = updated;
  await persistDb();
  return updated;
}

export async function deletePiAnalysis(id: string): Promise<boolean> {
  const db = await getDb();
  const list = getAnalysesList(db);
  const before = list.length;
  db.projectIntelligenceAnalyses = list.filter((a) => a.id !== id);
  if (db.projectIntelligenceAnalyses.length === before) return false;
  await persistDb();
  return true;
}

/**
 * Idempotently imports or updates an analysis restored from Firestore cloud sync.
 */
export async function importPiAnalysis(
  ownerId: string,
  incoming: PiProjectAnalysis
): Promise<PiProjectAnalysis> {
  const db = await getDb();
  const list = getAnalysesList(db);
  const cleanId = String(incoming.id || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  if (!cleanId) {
    throw new Error('Analysis ID is required for import.');
  }
  const normalized: PiProjectAnalysis = {
    ...incoming,
    id: cleanId,
    ownerId: incoming.ownerId || ownerId,
    updatedAt: incoming.updatedAt || new Date().toISOString(),
  };
  const idx = list.findIndex((a) => a.id === cleanId);
  if (idx === -1) {
    list.push(normalized);
  } else {
    const existingTime = Date.parse(list[idx].updatedAt || '') || 0;
    const incomingTime = Date.parse(normalized.updatedAt || '') || 0;
    if (incomingTime >= existingTime) {
      list[idx] = normalized;
    } else {
      return list[idx];
    }
  }
  await persistDb();
  return normalized;
}

/**
 * Generates and stores a formal Project Charter derived from live analysis calculations.
 */
export async function generateAndSaveCharter(
  id: string,
  ownerId: string
): Promise<PiProjectAnalysis | null> {
  const analysis = await getPiAnalysis(id);
  if (!analysis) return null;
  const bundle = computeAnalysisBundle(analysis);
  const charter = generateProjectCharterDoc(analysis, bundle);
  return updatePiAnalysis(
    id,
    ownerId,
    { charter },
    { reason: 'Generated formal Project Charter from current analysis baseline.' }
  );
}

/**
 * Approves a proposal and atomically transfers it into Folio Harbor's existing project modules
 * (creates a new BaseDef with WBS/Gantt Schedule Table + populated ProjectSuiteData).
 * Prevents duplicate project creation if already transferred. Never loses the approved analysis on error.
 */
export async function approveAndTransferAnalysis(
  id: string,
  ownerId: string,
  confirmed: boolean
): Promise<{ analysis: PiProjectAnalysis; createdBase: BaseDef | null; alreadyTransferred: boolean }> {
  if (!confirmed) {
    throw new Error('Explicit user confirmation is required before approving and transferring a project.');
  }

  const db = await getDb();
  const list = getAnalysesList(db);
  const idx = list.findIndex((a) => a.id === id);
  if (idx === -1) {
    throw new Error('Project analysis not found.');
  }
  const analysis = list[idx];
  const now = new Date().toISOString();

  // Duplicate guard
  if (analysis.transferredBaseId) {
    const existingBase = db.bases.find((b) => b.id === analysis.transferredBaseId) || null;
    if (existingBase) {
      return { analysis, createdBase: existingBase, alreadyTransferred: true };
    }
  }

  const bundle = computeAnalysisBundle(analysis);
  const charterDoc = analysis.charter || generateProjectCharterDoc(analysis, bundle);

  // Record approval & preserve immutable baseline BEFORE transfer so approved data is never lost
  analysis.status = 'approved';
  analysis.approvedAt = now;
  analysis.approvedBy = ownerId;
  analysis.charter = charterDoc;
  analysis.updatedAt = now;
  analysis.versions.push(
    buildVersionSnapshot(analysis, bundle, ownerId, 'Approved baseline snapshot', true)
  );
  analysis.auditLog.unshift({
    id: uid('piaud'),
    timestamp: now,
    actor: ownerId,
    action: 'APPROVED',
    detail: `Proposal approved (v${analysis.currentVersion}, Budget: ${bundle.financials.totalProjectCost} ${bundle.financials.currency}).`,
    version: analysis.currentVersion,
  });

  try {
    const baseName = analysis.basicInfo.projectName.trim() || 'Approved Project';
    const existingSameName = db.bases.find(
      (b) => b.name.toLowerCase() === baseName.toLowerCase()
    );
    const finalBaseName = existingSameName ? `${baseName} (PI v${analysis.currentVersion})` : baseName;

    const baseId = uid('base');
    const tableId = uid('tbl');
    const fName = uid('fld');
    const fPhase = uid('fld');
    const fStatus = uid('fld');
    const fOwner = uid('fld');
    const fStart = uid('fld');
    const fEnd = uid('fld');
    const fBudget = uid('fld');
    const currSym = currencySymbolFor(bundle.financials.currency);

    const fields: FieldDef[] = [
      { id: fName, name: 'Activity', type: 'text', width: 260, required: true },
      { id: fPhase, name: 'Phase', type: 'text', width: 160 },
      {
        id: fStatus,
        name: 'Status',
        type: 'singleSelect',
        width: 140,
        options: [
          { id: uid('opt'), label: 'Planned', tone: 'slate' },
          { id: uid('opt'), label: 'Ready', tone: 'indigo' },
          { id: uid('opt'), label: 'In Progress', tone: 'blue' },
          { id: uid('opt'), label: 'Complete', tone: 'emerald' },
        ],
      },
      { id: fOwner, name: 'Owner', type: 'text', width: 150 },
      { id: fStart, name: 'Start Date', type: 'date', width: 130 },
      { id: fEnd, name: 'End Date', type: 'date', width: 130 },
      { id: fBudget, name: 'Budget', type: 'currency', width: 140, currencySymbol: currSym },
    ];

    const taskIdMap = new Map<string, string>();
    for (const t of bundle.schedule.tasks) {
      taskIdMap.set(t.id, uid('rec'));
    }

    const records: RecordRow[] = bundle.schedule.tasks.map((t) => ({
      id: taskIdMap.get(t.id)!,
      wbsCode: t.wbsCode,
      dependsOn: t.dependsOn.map((d) => taskIdMap.get(d)).filter((x): x is string => Boolean(x)),
      createdAt: now,
      updatedAt: now,
      cells: {
        [fName]: t.name,
        [fPhase]: t.phase,
        [fStatus]: t.status || 'Planned',
        [fOwner]: t.owner || analysis.basicInfo.owner,
        [fStart]: t.startDate,
        [fEnd]: t.endDate,
        [fBudget]: t.estimatedCost,
      },
    }));

    const createdBase: BaseDef = {
      id: baseId,
      name: finalBaseName,
      description: `${analysis.basicInfo.category} — Approved from AI Project Intelligence v${analysis.currentVersion}`,
      accent: 'indigo',
      createdAt: now,
      tables: [
        {
          id: tableId,
          name: 'WBS & Schedule',
          description: 'Transferred critical path schedule from AI Project Intelligence',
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
            {
              id: uid('vw'),
              name: 'Gantt & CPM Timeline',
              type: 'gantt',
              tableId,
              filters: [],
              filterConjunction: 'and',
              sorts: [],
              groupByFieldId: null,
              hiddenFieldIds: [],
              rowDensity: db.preferences.defaultDensity,
              ganttStartFieldId: fStart,
              ganttEndFieldId: fEnd,
              ganttColorFieldId: fStatus,
              ganttZoom: 'week',
            },
            {
              id: uid('vw'),
              name: 'Execution Kanban',
              type: 'kanban',
              tableId,
              filters: [],
              filterConjunction: 'and',
              sorts: [],
              groupByFieldId: null,
              hiddenFieldIds: [],
              rowDensity: db.preferences.defaultDensity,
              kanbanFieldId: fStatus,
            },
          ],
        },
      ],
    };

    const budgetCategoryMap = (grp: string): 'Engineering' | 'Design' | 'Operations' | 'Security' | 'Marketing' | 'Contingency' => {
      if (['technology', 'software', 'hardware', 'equipment', 'machinery', 'materials'].includes(grp)) return 'Engineering';
      if (['licenses', 'permissions', 'insurance'].includes(grp)) return 'Security';
      if (['contingency'].includes(grp)) return 'Contingency';
      return 'Operations';
    };

    const riskCatMap = (cat: string): 'Technical' | 'Schedule' | 'Budget' | 'Security' | 'Vendor' | 'Compliance' => {
      if (cat === 'Financial' || cat === 'Market') return 'Budget';
      if (cat === 'Legal' || cat === 'Regulatory' || cat === 'Safety') return 'Compliance';
      if (cat === 'Security') return 'Security';
      if (cat === 'Supply Chain') return 'Vendor';
      if (cat === 'Weather' || cat === 'Environmental' || cat === 'Operational') return 'Schedule';
      return 'Technical';
    };

    const pmSuite: ProjectSuiteData = {
      charter: {
        projectTitle: charterDoc.projectTitle,
        sponsor: analysis.basicInfo.client || analysis.basicInfo.owner,
        projectManager: charterDoc.projectManager,
        startDate: bundle.schedule.projectStartDate,
        targetEndDate: bundle.schedule.projectEndDate,
        approvalStatus: 'Approved',
        businessCase: charterDoc.businessJustification,
        objectives: charterDoc.objectives,
        highLevelDeliverables: charterDoc.deliverables,
        successCriteria: charterDoc.successCriteria,
        constraintsAssumptions: [...charterDoc.assumptions, ...charterDoc.constraints].join(' '),
        updatedAt: now,
      },
      scope: {
        scopeStatement: charterDoc.scope,
        inScopeSummary: charterDoc.deliverables.slice(0, 6),
        outOfScopeSummary: ['Items not explicitly authorized in approved AI Project Intelligence baseline.'],
        deliverables: bundle.schedule.tasks.slice(0, 10).map((t) => ({
          id: uid('scp'),
          wbsCode: t.wbsCode,
          name: t.name,
          status: 'In Scope',
          acceptanceCriteria: `Completed within scheduled window (${t.endDate}) and verified against quality plan.`,
          owner: t.owner || analysis.basicInfo.owner,
          verified: false,
        })),
      },
      budgetItems: [
        ...analysis.requirements.map((r, i) => ({
          id: uid('bgt'),
          wbsCode: `1.${i + 1}`,
          category: budgetCategoryMap(r.group),
          description: `${r.name} (${r.quantity} ${r.unit})`,
          plannedAmount: r.totalCost,
          actualAmount: 0,
          owner: analysis.basicInfo.owner,
        })),
        {
          id: uid('bgt'),
          wbsCode: '2.1',
          category: 'Operations',
          description: `Workforce (${analysis.selectedWorkforceScenario} scenario)`,
          plannedAmount: bundle.financials.costs.laborAndWorkforce,
          actualAmount: 0,
          owner: analysis.basicInfo.owner,
        },
        {
          id: uid('bgt'),
          wbsCode: '3.1',
          category: 'Contingency',
          description: 'Contingency & Unexpected Reserve',
          plannedAmount: round2(bundle.financials.costs.contingency + bundle.financials.costs.unexpectedExpenses),
          actualAmount: 0,
          owner: analysis.basicInfo.owner,
        },
      ],
      contingencyPercent: analysis.financialAssumptions.contingencyPercent,
      quality: {
        controlMetricName: 'Baseline Compliance Score',
        controlUnit: '%',
        defects: [],
        controlPoints: [],
        checklist: charterDoc.qualityRequirements.map((criterion) => ({
          id: uid('qc'),
          criterion,
          category: analysis.basicInfo.category,
          targetMetric: '100% Compliant',
          actualResult: 'Pending',
          status: 'Pending',
        })),
      },
      risks: analysis.risks.map((r) => ({
        id: uid('rsk'),
        code: r.code,
        title: r.title,
        category: riskCatMap(r.category),
        probability: r.probability,
        impact: r.impact,
        mitigationPlan: r.preventiveMeasures,
        contingencyTrigger: r.recoveryPlan,
        owner: r.responsiblePerson,
        status: 'Open',
      })),
      stakeholders: charterDoc.stakeholders.map((s) => ({
        id: uid('stk'),
        name: s.name,
        role: s.role,
        email: db.preferences.ownerEmail,
        power: 4,
        interest: 4,
        currentEngagement: 'Supportive',
        desiredEngagement: 'Leading',
        communicationPlan: s.interest,
      })),
    };

    db.bases.push(createdBase);
    if (!db.pmSuites) db.pmSuites = {};
    db.pmSuites[baseId] = pmSuite;

    analysis.transferredBaseId = baseId;
    analysis.transferredAt = now;
    analysis.transferError = undefined;
    analysis.auditLog.unshift({
      id: uid('piaud'),
      timestamp: now,
      actor: ownerId,
      action: 'TRANSFERRED',
      detail: `Transferred to active project base "${finalBaseName}" (${records.length} WBS tasks, ${pmSuite.budgetItems.length} budget lines, ${pmSuite.risks.length} risks).`,
      version: analysis.currentVersion,
    });

    await persistDb();
    return { analysis, createdBase, alreadyTransferred: false };
  } catch (err) {
    analysis.transferError = err instanceof Error ? err.message : 'Transfer failed.';
    analysis.auditLog.unshift({
      id: uid('piaud'),
      timestamp: new Date().toISOString(),
      actor: ownerId,
      action: 'TRANSFER_FAILED',
      detail: analysis.transferError,
      version: analysis.currentVersion,
    });
    await persistDb();
    throw err;
  }
}
