import type {
  PiAnnualImpactRow,
  PiClientOfferConfig,
  PiClientOfferFeasibility,
  PiConstructionImpactReport,
  PiConstructionProfile,
  PiConstructionRecommendation,
  PiFinancialMetrics,
  PiHolidayEntry,
  PiMonthlyImpactRow,
  PiNegotiationScenario,
  PiOfferFeasibilityStatus,
  PiOfferRevenueState,
  PiProjectAnalysis,
  PiScheduleResult,
  PiScheduleTask,
} from '../types/projectIntelligence.ts';
import { formatPiCurrency } from './piCatalog.ts';
import { clampNum, decSub, round2, safeDiv } from './piFinance.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isPakistanLocation(analysis: PiProjectAnalysis): boolean {
  const hay = [
    analysis.basicInfo.country,
    analysis.basicInfo.provinceState,
    analysis.basicInfo.city,
    analysis.basicInfo.location,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return (
    hay.includes('pakistan') ||
    hay.includes('lahore') ||
    hay.includes('karachi') ||
    hay.includes('islamabad') ||
    hay.includes('rawalpindi') ||
    hay.includes('multan') ||
    hay.includes('faisalabad') ||
    hay.includes('peshawar') ||
    hay.includes('quetta') ||
    hay.includes('punjab') ||
    hay.includes('sindh') ||
    /\bpk\b/.test(hay) ||
    analysis.financialAssumptions.currency.toUpperCase() === 'PKR'
  );
}

export function getDefaultConstructionProfile(analysis: PiProjectAnalysis): PiConstructionProfile {
  const pk = isPakistanLocation(analysis);
  const existing = analysis.basicInfo.constructionProfile;
  return {
    landArea: existing?.landArea ?? analysis.basicInfo.projectSize ?? '',
    floors: existing?.floors ?? null,
    dailyWorkingHours: clampNum(existing?.dailyWorkingHours ?? 8, 1, 16, 8),
    weeklyWorkingDays:
      Array.isArray(existing?.weeklyWorkingDays) && existing.weeklyWorkingDays.length > 0
        ? existing.weeklyWorkingDays
        : pk
          ? [1, 2, 3, 4, 5, 6] // Mon-Sat typical PK construction calendar (configurable)
          : [1, 2, 3, 4, 5],
    siteConditions: existing?.siteConditions ?? '',
    clientRequirements: existing?.clientRequirements ?? '',
    projectSpecifications: existing?.projectSpecifications ?? '',
    ramadanConfig: {
      enabled: existing?.ramadanConfig?.enabled ?? pk,
      mode: existing?.ramadanConfig?.mode ?? (pk ? 'reduced_hours' : 'maintain'),
      ramadanDailyHours: clampNum(existing?.ramadanConfig?.ramadanDailyHours ?? 6, 1, 16, 6),
      observingSharePct: clampNum(existing?.ramadanConfig?.observingSharePct ?? (pk ? 80 : 0), 0, 100, 0),
      taskEfficiencyPct: clampNum(existing?.ramadanConfig?.taskEfficiencyPct ?? 100, 30, 130, 100),
      eveningShiftPremiumPct: clampNum(existing?.ramadanConfig?.eveningShiftPremiumPct ?? 0, 0, 100, 0),
      customStartDate: existing?.ramadanConfig?.customStartDate || '',
      customEndDate: existing?.ramadanConfig?.customEndDate || '',
    },
    holidayConfig: {
      countryCode: existing?.holidayConfig?.countryCode ?? (pk ? 'PK' : 'GENERIC'),
      includeProvincialHolidays: existing?.holidayConfig?.includeProvincialHolidays ?? false,
      province: existing?.holidayConfig?.province ?? (analysis.basicInfo.provinceState || 'Punjab'),
      customHolidays: existing?.holidayConfig?.customHolidays ?? [],
      disabledHolidayDates: existing?.holidayConfig?.disabledHolidayDates ?? [],
      overtimeAllowed: existing?.holidayConfig?.overtimeAllowed ?? false,
    },
    weatherAssumptions: {
      heatThresholdC: clampNum(existing?.weatherAssumptions?.heatThresholdC ?? 40, 25, 55, 40),
      heatOutdoorReductionPct: clampNum(existing?.weatherAssumptions?.heatOutdoorReductionPct ?? 20, 0, 80, 20),
      heavyRainThresholdMm: clampNum(existing?.weatherAssumptions?.heavyRainThresholdMm ?? 15, 2, 200, 15),
      rainOutdoorLossPct: clampNum(existing?.weatherAssumptions?.rainOutdoorLossPct ?? 50, 0, 100, 50),
      windThresholdKmh: clampNum(existing?.weatherAssumptions?.windThresholdKmh ?? 45, 15, 150, 45),
      mitigationCostPerDisruptedDay: Math.max(0, Number(existing?.weatherAssumptions?.mitigationCostPerDisruptedDay ?? 0) || 0),
      dailyOverheadOnDelay: Math.max(0, Number(existing?.weatherAssumptions?.dailyOverheadOnDelay ?? 0) || 0),
      dailyEquipmentStandbyCost: Math.max(0, Number(existing?.weatherAssumptions?.dailyEquipmentStandbyCost ?? 0) || 0),
    },
  };
}

export function getDefaultClientOfferConfig(analysis: PiProjectAnalysis): PiClientOfferConfig {
  const existing = analysis.financialAssumptions.clientOffer;
  return {
    offeredPrice:
      existing && typeof existing.offeredPrice === 'number' && Number.isFinite(existing.offeredPrice)
        ? existing.offeredPrice
        : null,
    inputUnit: existing?.inputUnit ?? 'rupees',
    isApprovedContract: Boolean(existing?.isApprovedContract),
    taxMode: existing?.taxMode ?? 'exclusive',
    targetProfitMarginPct: clampNum(existing?.targetProfitMarginPct ?? 15, 0, 85, 15),
    minAcceptableMarginPct: clampNum(existing?.minAcceptableMarginPct ?? 10, 0, 85, 10),
    includeWeatherRamadanHolidayCosts: existing?.includeWeatherRamadanHolidayCosts ?? true,
    includeRiskExposure: existing?.includeRiskExposure ?? false,
    requiredProfitOverride:
      existing && typeof existing.requiredProfitOverride === 'number' && Number.isFinite(existing.requiredProfitOverride)
        ? Math.max(0, existing.requiredProfitOverride)
        : null,
    negotiationNote: existing?.negotiationNote ?? '',
  };
}

function parseIsoUtc(iso: string | undefined): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

function utcToIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysIso(iso: string, days: number): string {
  const ms = parseIsoUtc(iso);
  if (ms === null) return iso;
  return utcToIso(ms + Math.round(days) * DAY_MS);
}

/**
 * Classifies a construction task as outdoor / mixed / indoor based on explicit override
 * or activity name/phase keywords.
 */
export function inferTaskExposure(task: PiScheduleTask): 'outdoor' | 'mixed' | 'indoor' {
  if (task.exposure === 'outdoor' || task.exposure === 'mixed' || task.exposure === 'indoor') {
    return task.exposure;
  }
  const text = `${task.name} ${task.phase} ${task.requiredMaterials}`.toLowerCase();
  if (
    /interior|indoor|electrical|wiring|plumbing|tile|tiling|flooring|cabinet|kitchen|hvac duct|ceiling|drywall|paint|finishing|testing|commission|documentation|design|permit|approval|software|it\b|erp|audit/.test(
      text
    ) &&
    !/exterior|facade|roof|excavat|foundation|boundary|landscape|external/.test(text)
  ) {
    return 'indoor';
  }
  if (
    /excavat|earthwork|foundation|footing|piling|concrete|slab|brick|masonry|roof|steel|rebar|scaffolding|crane|facade|exterior|road|asphalt|paving|drainage|solar|trench|site prep|demolition|boundary/.test(
      text
    )
  ) {
    return 'outdoor';
  }
  return 'mixed';
}

/**
 * Provisional astronomical estimates for Ramadan windows by Gregorian year.
 * Explicitly labeled provisional because exact dates in Pakistan follow Ruet-e-Hilal moon sighting.
 */
const PROVISIONAL_RAMADAN_WINDOWS: Record<number, { start: string; end: string }> = {
  2025: { start: '2025-03-01', end: '2025-03-30' },
  2026: { start: '2026-02-19', end: '2026-03-20' },
  2027: { start: '2027-02-08', end: '2027-03-09' },
  2028: { start: '2028-01-28', end: '2028-02-26' },
  2029: { start: '2029-01-16', end: '2029-02-14' },
  2030: { start: '2030-01-05', end: '2030-02-03' },
};

/**
 * Year-specific Pakistan public holiday calendar.
 * Fixed national holidays are exact; lunar religious holidays are explicitly marked provisional.
 */
const PAKISTAN_LUNAR_HOLIDAYS: Record<
  number,
  Array<{ date: string; name: string; note: string }>
> = {
  2025: [
    { date: '2025-03-31', name: 'Eid-ul-Fitr (Day 1)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2025-04-01', name: 'Eid-ul-Fitr (Day 2)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2025-04-02', name: 'Eid-ul-Fitr (Day 3)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2025-06-07', name: 'Eid-ul-Adha (Day 1)', note: 'Provisional — subject to moon sighting' },
    { date: '2025-06-08', name: 'Eid-ul-Adha (Day 2)', note: 'Provisional — subject to moon sighting' },
    { date: '2025-06-09', name: 'Eid-ul-Adha (Day 3)', note: 'Provisional — subject to moon sighting' },
    { date: '2025-07-05', name: 'Ashura (9th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2025-07-06', name: 'Ashura (10th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2025-09-05', name: 'Eid Milad-un-Nabi', note: 'Provisional — subject to moon sighting' },
  ],
  2026: [
    { date: '2026-03-21', name: 'Eid-ul-Fitr (Day 1)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2026-03-22', name: 'Eid-ul-Fitr (Day 2)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2026-03-23', name: 'Eid-ul-Fitr (Day 3)', note: 'Provisional — overlaps Pakistan Day (deduplicated)' },
    { date: '2026-05-27', name: 'Eid-ul-Adha (Day 1)', note: 'Provisional — subject to moon sighting' },
    { date: '2026-05-28', name: 'Eid-ul-Adha (Day 2)', note: 'Provisional — subject to moon sighting' },
    { date: '2026-05-29', name: 'Eid-ul-Adha (Day 3)', note: 'Provisional — subject to moon sighting' },
    { date: '2026-06-25', name: 'Ashura (9th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2026-06-26', name: 'Ashura (10th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2026-08-26', name: 'Eid Milad-un-Nabi', note: 'Provisional — subject to moon sighting' },
  ],
  2027: [
    { date: '2027-03-10', name: 'Eid-ul-Fitr (Day 1)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2027-03-11', name: 'Eid-ul-Fitr (Day 2)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2027-03-12', name: 'Eid-ul-Fitr (Day 3)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2027-05-17', name: 'Eid-ul-Adha (Day 1)', note: 'Provisional — subject to moon sighting' },
    { date: '2027-05-18', name: 'Eid-ul-Adha (Day 2)', note: 'Provisional — subject to moon sighting' },
    { date: '2027-05-19', name: 'Eid-ul-Adha (Day 3)', note: 'Provisional — subject to moon sighting' },
    { date: '2027-06-14', name: 'Ashura (9th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2027-06-15', name: 'Ashura (10th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2027-08-15', name: 'Eid Milad-un-Nabi', note: 'Provisional — subject to moon sighting' },
  ],
  2028: [
    { date: '2028-02-27', name: 'Eid-ul-Fitr (Day 1)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2028-02-28', name: 'Eid-ul-Fitr (Day 2)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2028-02-29', name: 'Eid-ul-Fitr (Day 3)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2028-05-05', name: 'Eid-ul-Adha (Day 1)', note: 'Provisional — subject to moon sighting' },
    { date: '2028-05-06', name: 'Eid-ul-Adha (Day 2)', note: 'Provisional — subject to moon sighting' },
    { date: '2028-05-07', name: 'Eid-ul-Adha (Day 3)', note: 'Provisional — subject to moon sighting' },
    { date: '2028-06-02', name: 'Ashura (9th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2028-06-03', name: 'Ashura (10th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2028-08-03', name: 'Eid Milad-un-Nabi', note: 'Provisional — subject to moon sighting' },
  ],
  2029: [
    { date: '2029-02-15', name: 'Eid-ul-Fitr (Day 1)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2029-02-16', name: 'Eid-ul-Fitr (Day 2)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2029-02-17', name: 'Eid-ul-Fitr (Day 3)', note: 'Provisional — subject to Ruet-e-Hilal moon sighting' },
    { date: '2029-04-24', name: 'Eid-ul-Adha (Day 1)', note: 'Provisional — subject to moon sighting' },
    { date: '2029-04-25', name: 'Eid-ul-Adha (Day 2)', note: 'Provisional — subject to moon sighting' },
    { date: '2029-04-26', name: 'Eid-ul-Adha (Day 3)', note: 'Provisional — subject to moon sighting' },
    { date: '2029-05-23', name: 'Ashura (9th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2029-05-24', name: 'Ashura (10th Muharram)', note: 'Provisional — subject to moon sighting' },
    { date: '2029-07-24', name: 'Eid Milad-un-Nabi', note: 'Provisional — subject to moon sighting' },
  ],
};

export function getPublicHolidaysInRange(
  startIso: string,
  endIso: string,
  profile: PiConstructionProfile
): PiHolidayEntry[] {
  const startMs = parseIsoUtc(startIso);
  const endMs = parseIsoUtc(endIso);
  if (startMs === null || endMs === null || endMs < startMs) return [];

  const startYear = new Date(startMs).getUTCFullYear();
  const endYear = new Date(endMs).getUTCFullYear();
  const disabled = new Set(profile.holidayConfig.disabledHolidayDates || []);
  const byDate = new Map<string, PiHolidayEntry>();

  const add = (entry: Omit<PiHolidayEntry, 'active'>) => {
    const ms = parseIsoUtc(entry.date);
    if (ms === null || ms < startMs || ms > endMs) return;
    const prev = byDate.get(entry.date);
    if (prev) {
      // Prevent duplicate day records while preserving both names visibly
      if (!prev.name.includes(entry.name)) {
        prev.name = `${prev.name} / ${entry.name}`;
      }
      prev.provisional = prev.provisional || entry.provisional;
      return;
    }
    byDate.set(entry.date, {
      ...entry,
      active: !disabled.has(entry.date) && entry.type !== 'working',
    });
  };

  if (profile.holidayConfig.countryCode === 'PK') {
    for (let y = startYear; y <= endYear; y++) {
      // Fixed national holidays (exact dates)
      const fixed = [
        { date: `${y}-02-05`, name: 'Kashmir Day' },
        { date: `${y}-03-23`, name: 'Pakistan Day' },
        { date: `${y}-05-01`, name: 'Labour Day' },
        { date: `${y}-08-14`, name: 'Independence Day' },
        { date: `${y}-11-09`, name: 'Iqbal Day' },
        { date: `${y}-12-25`, name: 'Quaid-e-Azam Day' },
      ];
      for (const f of fixed) {
        add({
          date: f.date,
          name: f.name,
          category: 'national',
          provisional: false,
          type: 'non_working',
          hoursAvailable: 0,
          sourceNote: 'Fixed Pakistan federal public holiday (verify official Cabinet Division notification).',
        });
      }
      for (const l of PAKISTAN_LUNAR_HOLIDAYS[y] || []) {
        add({
          date: l.date,
          name: l.name,
          category: 'religious',
          provisional: true,
          type: 'non_working',
          hoursAvailable: 0,
          sourceNote: l.note,
        });
      }
      if (profile.holidayConfig.includeProvincialHolidays) {
        const provLower = (profile.holidayConfig.province || '').toLowerCase();
        if (provLower.includes('punjab')) {
          add({
            date: `${y}-03-29`,
            name: 'Provincial Optional Holiday (Verify Punjab Notification)',
            category: 'provincial',
            provisional: true,
            type: 'partial',
            hoursAvailable: Math.max(0, profile.dailyWorkingHours * 0.5),
            sourceNote: 'Optional provincial holiday — confirm Punjab Govt gazette.',
          });
        }
        if (provLower.includes('sindh')) {
          add({
            date: `${y}-12-06`,
            name: 'Sindh Cultural / Provincial Day (Optional)',
            category: 'provincial',
            provisional: true,
            type: 'partial',
            hoursAvailable: Math.max(0, profile.dailyWorkingHours * 0.5),
            sourceNote: 'Optional provincial observance — configurable by admin.',
          });
        }
      }
    }
  }

  for (const ch of profile.holidayConfig.customHolidays || []) {
    if (!ch.date || !ch.name) continue;
    add({
      date: ch.date,
      name: ch.name,
      category: 'custom',
      provisional: false,
      type: ch.type,
      hoursAvailable:
        ch.type === 'working'
          ? profile.dailyWorkingHours
          : ch.type === 'partial'
            ? clampNum(ch.hoursAvailable ?? profile.dailyWorkingHours / 2, 0, profile.dailyWorkingHours, 0)
            : 0,
      sourceNote: ch.notes || 'Project-specific holiday / shutdown entry.',
    });
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function getRamadanWindowsForRange(
  startIso: string,
  endIso: string,
  profile: PiConstructionProfile
): Array<{ start: string; end: string; provisional: boolean }> {
  if (!profile.ramadanConfig.enabled) return [];
  if (profile.ramadanConfig.customStartDate && profile.ramadanConfig.customEndDate) {
    return [
      {
        start: profile.ramadanConfig.customStartDate,
        end: profile.ramadanConfig.customEndDate,
        provisional: false,
      },
    ];
  }
  const sMs = parseIsoUtc(startIso);
  const eMs = parseIsoUtc(endIso);
  if (sMs === null || eMs === null) return [];
  const sy = new Date(sMs).getUTCFullYear();
  const ey = new Date(eMs).getUTCFullYear();
  const wins: Array<{ start: string; end: string; provisional: boolean }> = [];
  for (let y = sy; y <= ey; y++) {
    const w = PROVISIONAL_RAMADAN_WINDOWS[y];
    if (w) wins.push({ ...w, provisional: true });
  }
  return wins;
}

/**
 * Unified day-by-day construction impact analysis.
 * Guarantees overlapping weather, Ramadan, holidays, and weekly rest days are NEVER double-counted.
 */
export function computeConstructionImpactAnalysis(
  analysis: PiProjectAnalysis,
  schedule: PiScheduleResult
): PiConstructionImpactReport {
  const profile = getDefaultConstructionProfile(analysis);
  const missingInfo: string[] = [];

  const locationLabel =
    [analysis.basicInfo.city, analysis.basicInfo.provinceState, analysis.basicInfo.country]
      .filter(Boolean)
      .join(', ') ||
    analysis.basicInfo.location ||
    'Location Not Specified';

  if (!analysis.basicInfo.city && !analysis.basicInfo.location) {
    missingInfo.push('Project city/location is missing — location-specific weather and holiday rules require it.');
  }
  if (!analysis.locationIntel?.weather) {
    missingInfo.push('Live Open-Meteo weather & historical climate baseline has not been fetched yet.');
  }
  if (analysis.scheduleTasks.length === 0) {
    missingInfo.push('No WBS/schedule activities defined — task-level indoor vs. outdoor exposure analysis uses project-level defaults.');
  }
  if (profile.ramadanConfig.enabled && !profile.ramadanConfig.customStartDate) {
    missingInfo.push('Ramadan dates use provisional astronomical estimates; confirm official Ruet-e-Hilal moon sighting or set exact dates.');
  }
  if (!profile.landArea) {
    missingInfo.push('Land / construction area is not recorded.');
  }

  const startIso = schedule.projectStartDate || analysis.basicInfo.startDate || utcToIso(Date.now());
  const baselineDays = Math.max(1, schedule.totalDurationDays || 30);
  const rawEndIso =
    schedule.totalDurationDays > 0
      ? schedule.projectEndDate
      : analysis.basicInfo.expectedCompletionDate || addDaysIso(startIso, baselineDays);

  const startMs = parseIsoUtc(startIso) ?? Date.now();
  const endMs = Math.max(startMs, parseIsoUtc(rawEndIso) ?? startMs + baselineDays * DAY_MS);
  const clampedDays = Math.min(1460, Math.floor((endMs - startMs) / DAY_MS) + 1); // cap at 4 yrs for safety
  const effectiveEndIso = utcToIso(startMs + (clampedDays - 1) * DAY_MS);

  const workingDaySet = new Set(profile.weeklyWorkingDays);
  const holidays = getPublicHolidaysInRange(startIso, effectiveEndIso, profile);
  const holidayByDate = new Map(holidays.filter((h) => h.active).map((h) => [h.date, h]));
  const ramadanWindows = getRamadanWindowsForRange(startIso, effectiveEndIso, profile);

  const isDateInRamadan = (iso: string): boolean =>
    ramadanWindows.some((w) => iso >= w.start && iso <= w.end);

  const weatherMonthly = analysis.locationIntel?.weather?.historicalBaseline?.monthly || [];
  const monthStatsByIdx = new Map(
    weatherMonthly.map((m) => [MONTH_NAMES.findIndex((n) => m.month.toLowerCase().startsWith(n.toLowerCase())), m])
  );
  const shortTerm = analysis.locationIntel?.weather?.shortTermSummary;
  const hasHistorical = weatherMonthly.length > 0;

  // Map tasks with exposure
  const enrichedTasks = schedule.tasks.map((t) => ({
    ...t,
    exposure: inferTaskExposure(t),
  }));

  const monthAggMap = new Map<
    string,
    {
      monthKey: string;
      monthIdx: number;
      year: number;
      totalDaysInRange: number;
      workingDays: number;
      ramadanDaysInMonth: number;
      holidaysInMonth: string[];
      baselineHours: number;
      availableHours: number;
      weatherLostHours: number;
      ramadanLostHours: number;
      holidayLostHours: number;
      combinedLostHours: number;
      activeTasks: Map<string, 'outdoor' | 'mixed' | 'indoor'>;
      heatApplied: boolean;
      avgTempC: number | null;
      precipMm: number | null;
      maxWindKmh: number | null;
      dataSourceLabel: string;
      weatherRiskLevel: 'Low' | 'Moderate' | 'High' | 'Unknown';
    }
  >();

  let totalCalendarDays = 0;
  let workingDays = 0;
  let restDays = 0;
  let activeHolidayDays = 0;
  let ramadanWorkingDays = 0;
  let weatherDisruptedWorkingDays = 0;

  let baselineProductiveHours = 0;
  let availableProductiveHours = 0;
  let soleWeatherLostHours = 0;
  let soleRamadanLostHours = 0;
  let soleHolidayLostHours = 0;
  let combinedLostHours = 0;

  const dailyHours = Math.max(1, profile.dailyWorkingHours);
  const obsShare = clampNum(profile.ramadanConfig.observingSharePct, 0, 100, 0) / 100;
  const ramEff = clampNum(profile.ramadanConfig.taskEfficiencyPct, 30, 130, 100) / 100;

  for (let i = 0; i < clampedDays; i++) {
    const curMs = startMs + i * DAY_MS;
    const d = new Date(curMs);
    const iso = utcToIso(curMs);
    const year = d.getUTCFullYear();
    const monthIdx = d.getUTCMonth();
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const dow = d.getUTCDay();
    totalCalendarDays += 1;

    if (!monthAggMap.has(monthKey)) {
      const mHist = monthStatsByIdx.get(monthIdx);
      const avgTemp = mHist?.avgTempC ?? null;
      const precipMm = mHist?.precipMm ?? null;
      const maxWindKmh = mHist?.maxWindKmh ?? null;
      const heatRisk =
        avgTemp !== null && avgTemp >= profile.weatherAssumptions.heatThresholdC - 6; // monthly avg ~34C implies peak >40C
      const rainRisk =
        precipMm !== null && precipMm >= profile.weatherAssumptions.heavyRainThresholdMm * 4;
      const windRisk =
        maxWindKmh !== null && maxWindKmh >= profile.weatherAssumptions.windThresholdKmh;
      const riskLevel: 'Low' | 'Moderate' | 'High' | 'Unknown' = !hasHistorical
        ? 'Unknown'
        : heatRisk || rainRisk
          ? 'High'
          : windRisk || (precipMm !== null && precipMm >= 40)
            ? 'Moderate'
            : 'Low';

      monthAggMap.set(monthKey, {
        monthKey,
        monthIdx,
        year,
        totalDaysInRange: 0,
        workingDays: 0,
        ramadanDaysInMonth: 0,
        holidaysInMonth: [],
        baselineHours: 0,
        availableHours: 0,
        weatherLostHours: 0,
        ramadanLostHours: 0,
        holidayLostHours: 0,
        combinedLostHours: 0,
        activeTasks: new Map(),
        heatApplied: false,
        avgTempC: avgTemp,
        precipMm,
        maxWindKmh,
        dataSourceLabel: hasHistorical
          ? `Open-Meteo Historical Baseline (${analysis.locationIntel?.weather?.historicalBaseline?.periodLabel || 'prior year'})`
          : shortTerm
            ? '14-Day Forecast Only (fetch historical baseline)'
            : 'No Weather Data (fetch live data)',
        weatherRiskLevel: riskLevel,
      });
    }

    const agg = monthAggMap.get(monthKey)!;
    agg.totalDaysInRange += 1;

    // Identify active tasks on this day
    let dayOutdoorWeight = 0;
    let dayTaskCount = 0;
    for (const t of enrichedTasks) {
      if (iso >= t.startDate && iso <= t.endDate) {
        agg.activeTasks.set(t.name, t.exposure);
        dayTaskCount += 1;
        dayOutdoorWeight += t.exposure === 'outdoor' ? 1 : t.exposure === 'mixed' ? 0.5 : 0;
      }
    }
    // If no tasks fall on this day, assume typical outdoor exposure for construction, lower for IT
    const isConstructionLike = /construct|infra|real estate|renewable|engineer|manufactur/i.test(
      `${analysis.basicInfo.category} ${analysis.basicInfo.projectType}`
    );
    const outdoorShare = dayTaskCount > 0 ? dayOutdoorWeight / dayTaskCount : isConstructionLike ? 0.7 : 0.1;

    const isRest = !workingDaySet.has(dow);
    const holiday = holidayByDate.get(iso);
    const inRamadan = isDateInRamadan(iso);

    if (holiday && !agg.holidaysInMonth.includes(holiday.name)) {
      agg.holidaysInMonth.push(holiday.name);
    }
    if (inRamadan) agg.ramadanDaysInMonth += 1;

    // Weekly rest day -> zero baseline hours, NO holiday/Ramadan/weather double-counting!
    if (isRest) {
      restDays += 1;
      continue;
    }

    baselineProductiveHours += dailyHours;
    agg.baselineHours += dailyHours;

    // Standalone Holiday hours lost on a scheduled working day
    const hAvail = holiday ? holiday.hoursAvailable : dailyHours;
    const hLost = Math.max(0, dailyHours - hAvail);
    if (holiday && hLost > 0) {
      activeHolidayDays += 1;
      soleHolidayLostHours += hLost;
      agg.holidayLostHours += hLost;
    }

    // Standalone Ramadan hours lost on a scheduled working day
    let rAvail = dailyHours;
    if (inRamadan) {
      ramadanWorkingDays += 1;
      if (profile.ramadanConfig.mode === 'reduced_hours') {
        const effDayHrs = profile.ramadanConfig.ramadanDailyHours * ramEff;
        rAvail = dailyHours * (1 - obsShare) + Math.min(dailyHours, effDayHrs) * obsShare;
      } else if (profile.ramadanConfig.mode === 'shift_adjusted' || profile.ramadanConfig.mode === 'evening_shift') {
        const effDayHrs = dailyHours * ramEff;
        rAvail = dailyHours * (1 - obsShare) + Math.min(dailyHours, effDayHrs) * obsShare;
      } else if (profile.ramadanConfig.mode === 'reschedule') {
        rAvail = dailyHours * (1 - obsShare) + profile.ramadanConfig.ramadanDailyHours * obsShare;
      }
    }
    const rLost = Math.max(0, dailyHours - rAvail);
    if (rLost > 0) {
      soleRamadanLostHours += rLost;
      agg.ramadanLostHours += rLost;
    }

    // Standalone Weather factor for this day based on historical climate baseline (clearly NOT guaranteed forecast!)
    const mHist = monthStatsByIdx.get(monthIdx);
    let weatherFactor = 1.0;
    if (mHist) {
      // Heat stress check: monthly avg >= heatThreshold - 6 implies hot afternoons (Lahore Jun avg ~34-36°C => peaks 42-46°C)
      const peakProxyC = mHist.avgTempC !== null ? mHist.avgTempC + 7 : null;
      if (peakProxyC !== null && peakProxyC >= profile.weatherAssumptions.heatThresholdC) {
        const red = (profile.weatherAssumptions.heatOutdoorReductionPct / 100) * outdoorShare;
        // Scale down since monthly heat peaks occur mainly midday rather than every full hour
        weatherFactor *= Math.max(0.2, 1 - red * 0.65);
        agg.heatApplied = true;
      }
      // Rain disruption check: spread expected heavy-rain loss proportionally over monthly rain volume
      if (mHist.precipMm !== null && mHist.precipMm >= profile.weatherAssumptions.heavyRainThresholdMm * 3) {
        const approxRainDaysShare = Math.min(0.45, mHist.precipMm / 350);
        const rainRed =
          approxRainDaysShare * (profile.weatherAssumptions.rainOutdoorLossPct / 100) * outdoorShare;
        weatherFactor *= Math.max(0.25, 1 - rainRed);
      }
    }
    const wLost = Math.max(0, dailyHours * (1 - weatherFactor));
    if (wLost > 0) {
      soleWeatherLostHours += wLost;
      agg.weatherLostHours += wLost;
      if (wLost >= dailyHours * 0.08) weatherDisruptedWorkingDays += 1;
    }

    // COMBINED DEDUPLICATED AVAILABLE HOURS ON THIS SINGLE DAY:
    // If holiday shuts down the site, available = 0 (Ramadan & Weather do NOT subtract more hours!)
    // Otherwise start with min(holiday-capped, Ramadan-adjusted) then multiply by weather factor!
    const afterHolidayAndRamadan = Math.min(hAvail, rAvail);
    const combinedAvail = afterHolidayAndRamadan * weatherFactor;
    const dayLost = Math.max(0, dailyHours - combinedAvail);

    workingDays += hAvail > 0 ? 1 : 0;
    agg.workingDays += hAvail > 0 ? 1 : 0;
    availableProductiveHours += combinedAvail;
    agg.availableHours += combinedAvail;
    combinedLostHours += dayLost;
    agg.combinedLostHours += dayLost;
  }

  const weatherOnlyDelayDays = round2(soleWeatherLostHours / dailyHours);
  const ramadanOnlyDelayDays = round2(soleRamadanLostHours / dailyHours);
  const holidayOnlyDelayDays = round2(soleHolidayLostHours / dailyHours);
  const combinedDelayDays = Math.ceil(combinedLostHours / dailyHours);
  const sumIndependent = weatherOnlyDelayDays + ramadanOnlyDelayDays + holidayOnlyDelayDays;
  const overlapDaysSaved = round2(Math.max(0, sumIndependent - combinedLostHours / dailyHours));

  const revisedEndDate = addDaysIso(effectiveEndIso, combinedDelayDays);

  // Cost impacts (explicitly derived from user-configured daily rates — zero invented rates!)
  const weatherMitigationCost = round2(
    weatherDisruptedWorkingDays * profile.weatherAssumptions.mitigationCostPerDisruptedDay
  );
  const dailyCrewCost = analysis.workforceRoles.reduce((s, r) => s + r.dailyWage * r.countRequired, 0);
  const hourlyCrewCost = dailyHours > 0 ? dailyCrewCost / dailyHours : 0;
  const ramadanPremiumCost = round2(
    profile.ramadanConfig.mode === 'evening_shift'
      ? ramadanWorkingDays *
          dailyHours *
          (profile.ramadanConfig.eveningShiftPremiumPct / 100) *
          hourlyCrewCost
      : 0
  );
  const delayOverheadCost = round2(
    combinedDelayDays * profile.weatherAssumptions.dailyOverheadOnDelay
  );
  const equipmentStandbyCost = round2(
    combinedDelayDays * profile.weatherAssumptions.dailyEquipmentStandbyCost
  );
  const totalAdditionalCost = round2(
    weatherMitigationCost + ramadanPremiumCost + delayOverheadCost + equipmentStandbyCost
  );

  // Task-specific impacts
  const taskImpacts = enrichedTasks.map((t) => {
    let taskLostHrs = 0;
    const tStart = parseIsoUtc(t.startDate);
    const tEnd = parseIsoUtc(t.endDate);
    if (tStart !== null && tEnd !== null && tEnd >= tStart && !t.isMilestone) {
      const len = Math.min(365, Math.floor((tEnd - tStart) / DAY_MS) + 1);
      for (let i = 0; i < len; i++) {
        const cm = tStart + i * DAY_MS;
        const dd = new Date(cm);
        const iso = utcToIso(cm);
        if (!workingDaySet.has(dd.getUTCDay())) continue;
        const h = holidayByDate.get(iso);
        const hAv = h ? h.hoursAvailable : dailyHours;
        let rAv = dailyHours;
        if (isDateInRamadan(iso) && profile.ramadanConfig.mode !== 'maintain') {
          const effHrs =
            profile.ramadanConfig.mode === 'reduced_hours' || profile.ramadanConfig.mode === 'reschedule'
              ? profile.ramadanConfig.ramadanDailyHours * ramEff
              : dailyHours * ramEff;
          rAv = dailyHours * (1 - obsShare) + Math.min(dailyHours, effHrs) * obsShare;
        }
        const mHist = monthStatsByIdx.get(dd.getUTCMonth());
        let wF = 1;
        const expFactor = t.exposure === 'outdoor' ? 1 : t.exposure === 'mixed' ? 0.5 : 0;
        if (mHist && expFactor > 0) {
          const peakProxyC = mHist.avgTempC !== null ? mHist.avgTempC + 7 : null;
          if (peakProxyC !== null && peakProxyC >= profile.weatherAssumptions.heatThresholdC) {
            wF *= Math.max(0.2, 1 - (profile.weatherAssumptions.heatOutdoorReductionPct / 100) * expFactor * 0.65);
          }
          if (mHist.precipMm !== null && mHist.precipMm >= profile.weatherAssumptions.heavyRainThresholdMm * 3) {
            const rainShare = Math.min(0.45, mHist.precipMm / 350);
            wF *= Math.max(0.25, 1 - rainShare * (profile.weatherAssumptions.rainOutdoorLossPct / 100) * expFactor);
          }
        }
        const av = Math.min(hAv, rAv) * wF;
        taskLostHrs += Math.max(0, dailyHours - av);
      }
    }
    return {
      taskId: t.id,
      name: t.name,
      wbsCode: t.wbsCode,
      exposure: t.exposure,
      baselineDays: t.durationDays,
      estimatedExtraDays: round2(taskLostHrs / dailyHours),
      isCritical: Boolean(t.isCritical),
    };
  });

  // Monthly breakdown
  const monthlyBreakdown: PiMonthlyImpactRow[] = Array.from(monthAggMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map((m) => {
      const mDelay = round2(m.combinedLostHours / dailyHours);
      const actEntries = Array.from(m.activeTasks.entries());
      const outdoorNames = actEntries.filter(([, e]) => e === 'outdoor').map(([n]) => n);
      let action = 'Proceed with standard monitoring and weekly progress checks.';
      if (m.holidaysInMonth.length > 0 && m.ramadanDaysInMonth > 0) {
        action = `Coordinate pre-holiday material deliveries and adjust shifts for ${m.ramadanDaysInMonth} Ramadan days + ${m.holidaysInMonth.length} holiday(s).`;
      } else if (m.heatApplied && outdoorNames.length > 0) {
        action = `Schedule outdoor work (${outdoorNames.slice(0, 2).join(', ')}) in early morning hours, enforce hydration/shade breaks, and protect worker safety.`;
      } else if (m.weatherRiskLevel === 'High' && (m.precipMm ?? 0) >= 60) {
        action = 'Protect excavation/materials from heavy rain, verify site drainage, and sequence indoor backup tasks.';
      } else if (m.holidaysInMonth.length > 0) {
        action = `Confirm workforce availability around ${m.holidaysInMonth.slice(0, 2).join(', ')} and buffer supplier lead times.`;
      } else if (m.ramadanDaysInMonth > 0) {
        action = `Apply configured Ramadan shift mode (${profile.ramadanConfig.mode.replace('_', ' ')}) and monitor critical-path productivity.`;
      }
      const mShare = combinedLostHours > 0 ? m.combinedLostHours / combinedLostHours : 0;
      return {
        monthKey: m.monthKey,
        label: `${MONTH_NAMES[m.monthIdx]} ${m.year}`,
        year: m.year,
        activeActivities: actEntries.map(([n, e]) => `${n} (${e})`),
        avgTempC: m.avgTempC,
        precipMm: m.precipMm,
        maxWindKmh: m.maxWindKmh,
        dataSourceLabel: m.dataSourceLabel,
        weatherRiskLevel: m.weatherRiskLevel,
        heatRestrictionApplied: m.heatApplied,
        ramadanDaysInMonth: m.ramadanDaysInMonth,
        holidaysInMonth: m.holidaysInMonth,
        totalDaysInRange: m.totalDaysInRange,
        workingDays: m.workingDays,
        baselineProductiveHours: round2(m.baselineHours),
        availableProductiveHours: round2(m.availableHours),
        weatherDelayHours: round2(m.weatherLostHours),
        ramadanDelayHours: round2(m.ramadanLostHours),
        holidayDelayHours: round2(m.holidayLostHours),
        estimatedDelayDays: mDelay,
        additionalCost: round2(totalAdditionalCost * mShare),
        recommendedAction: action,
      };
    });

  // Annual rollup (for multi-year projects)
  const yearMap = new Map<number, PiAnnualImpactRow>();
  for (const row of monthlyBreakdown) {
    const cur = yearMap.get(row.year) || {
      year: row.year,
      workingDays: 0,
      availableProductiveHours: 0,
      estimatedDelayDays: 0,
      ramadanDays: 0,
      holidayDays: 0,
      additionalCost: 0,
    };
    cur.workingDays += row.workingDays;
    cur.availableProductiveHours = round2(cur.availableProductiveHours + row.availableProductiveHours);
    cur.estimatedDelayDays = round2(cur.estimatedDelayDays + row.estimatedDelayDays);
    cur.ramadanDays += row.ramadanDaysInMonth;
    cur.holidayDays += row.holidaysInMonth.length;
    cur.additionalCost = round2(cur.additionalCost + row.additionalCost);
    yearMap.set(row.year, cur);
  }

  // Project-specific actionable recommendations
  const recommendations: PiConstructionRecommendation[] = [];
  const hotMonths = monthlyBreakdown.filter((m) => m.heatRestrictionApplied);
  if (hotMonths.length > 0) {
    const affected = taskImpacts
      .filter((t) => t.exposure === 'outdoor' && t.estimatedExtraDays > 0)
      .slice(0, 4)
      .map((t) => t.name)
      .join(', ');
    recommendations.push({
      id: 'rec_heat',
      problem: `Extreme heat exposure detected across ${hotMonths.length} month(s): ${hotMonths.map((m) => m.label).join(', ')}.`,
      affectedActivities: affected || 'Outdoor site activities',
      reason: `Projected afternoon peak proxies exceed configured heat threshold (${profile.weatherAssumptions.heatThresholdC}°C).`,
      proposedAdjustment: 'Move concrete pours, excavation, and roofing to early morning shifts (e.g., 6 AM–11 AM), mandate hydration/cooling breaks, and prioritize indoor tasks midday.',
      scheduleImpactDays: weatherOnlyDelayDays,
      financialImpact: weatherMitigationCost,
      assumptionsUsed: `User-editable outdoor productivity reduction assumption: ${profile.weatherAssumptions.heatOutdoorReductionPct}%. Historical Open-Meteo baseline (not a guaranteed forecast).`,
      provenance: 'historical_data',
    });
  }
  if (ramadanWorkingDays > 0 && profile.ramadanConfig.mode !== 'maintain') {
    recommendations.push({
      id: 'rec_ramadan',
      problem: `Project overlaps Ramadan (${ramadanWorkingDays} scheduled working days).`,
      affectedActivities: 'All active site activities during Ramadan window',
      reason: `Configured mode "${profile.ramadanConfig.mode.replace('_', ' ')}" changes available daily hours for ${profile.ramadanConfig.observingSharePct}% of workforce.`,
      proposedAdjustment: 'Evaluate shift-adjusted morning or approved evening work (with proper lighting & safety compliance) on critical-path items to limit completion slip.',
      scheduleImpactDays: ramadanOnlyDelayDays,
      financialImpact: ramadanPremiumCost,
      assumptionsUsed: `Configured ${profile.ramadanConfig.ramadanDailyHours} hrs/day during Ramadan (efficiency assumption ${profile.ramadanConfig.taskEfficiencyPct}%). Dates provisional pending moon sighting.`,
      provenance: 'user_entered',
    });
  }
  if (activeHolidayDays > 0) {
    recommendations.push({
      id: 'rec_holidays',
      problem: `${activeHolidayDays} active public/religious/custom holiday(s) fall on scheduled working days.`,
      affectedActivities: 'Material deliveries, inspections, and critical-path handovers',
      reason: 'Labor & supplier shutdowns reduce available working days during holiday windows.',
      proposedAdjustment: 'Pre-order long-lead cement, steel, and finishing items 7–10 days before Eid/public holidays to avoid idle site standby.',
      scheduleImpactDays: holidayOnlyDelayDays,
      financialImpact: delayOverheadCost,
      assumptionsUsed: `${profile.holidayConfig.countryCode === 'PK' ? 'Pakistan federal/provisional lunar calendar' : 'Custom holiday calendar'}. Weekly rest days deduplicated automatically.`,
      provenance: 'estimated_market',
    });
  }
  const criticalImpacted = taskImpacts.filter((t) => t.isCritical && t.estimatedExtraDays >= 0.5);
  if (criticalImpacted.length > 0) {
    recommendations.push({
      id: 'rec_cpm',
      problem: `${criticalImpacted.length} critical-path task(s) face direct calendar/weather exposure.`,
      affectedActivities: criticalImpacted.map((t) => `${t.wbsCode} ${t.name}`).join(', '),
      reason: 'Zero float means any lost hours directly push the project completion date.',
      proposedAdjustment: `Add a realistic schedule buffer of ${combinedDelayDays} day(s) to client commitments or pre-authorize parallel indoor sequencing.`,
      scheduleImpactDays: combinedDelayDays,
      financialImpact: round2(delayOverheadCost + equipmentStandbyCost),
      assumptionsUsed: 'Derived from unified day-by-day calendar with overlap deduplication.',
      provenance: 'historical_data',
    });
  }

  const coordsLabel = analysis.locationIntel?.weather
    ? `${analysis.locationIntel.weather.latitude.toFixed(3)}°, ${analysis.locationIntel.weather.longitude.toFixed(3)}°`
    : 'Not resolved yet';

  return {
    locationLabel,
    coordinatesLabel: coordsLabel,
    projectStartDate: startIso,
    baselineEndDate: effectiveEndIso,
    revisedEndDate,
    baselineDurationDays: baselineDays,
    weatherOnlyDelayDays,
    ramadanOnlyDelayDays,
    holidayOnlyDelayDays,
    combinedDelayDays,
    overlapDaysSaved,
    totalCalendarDays,
    workingDays,
    restDays,
    activeHolidayDays,
    ramadanOverlaps: ramadanWindows.some((w) => w.end >= startIso && w.start <= effectiveEndIso),
    ramadanWindowLabel:
      ramadanWindows.length > 0
        ? ramadanWindows
            .map((w) => `${w.start} to ${w.end}${w.provisional ? ' (provisional lunar)' : ''}`)
            .join('; ')
        : null,
    ramadanWorkingDays,
    baselineProductiveHours: round2(baselineProductiveHours),
    availableProductiveHours: round2(availableProductiveHours),
    weatherMitigationCost,
    ramadanPremiumCost,
    delayOverheadCost,
    equipmentStandbyCost,
    totalAdditionalCost,
    holidays,
    monthlyBreakdown,
    annualBreakdown: Array.from(yearMap.values()).sort((a, b) => a.year - b.year),
    taskImpacts,
    missingInfo,
    recommendations,
    sourceSummary: hasHistorical
      ? `Open-Meteo historical climate baseline (${analysis.locationIntel?.weather?.historicalBaseline?.periodLabel || 'prior year'}) combined with ${profile.holidayConfig.countryCode === 'PK' ? 'year-specific Pakistan holiday calendar' : 'custom holiday calendar'} and user-editable productivity assumptions. Historical estimates are NOT guaranteed future weather forecasts.`
      : 'No historical climate baseline fetched yet. Refresh live weather data to populate Open-Meteo monthly estimates.',
  };
}

/**
 * Deterministic Client Offer vs. Total Expected Delivery Cost feasibility engine.
 * Never confuses missing offer with confirmed zero, and never marks incomplete data as ACCEPT.
 */
export function computeClientOfferFeasibility(
  analysis: PiProjectAnalysis,
  financials: PiFinancialMetrics,
  constructionImpact: PiConstructionImpactReport,
  riskExposureTotal: number
): PiClientOfferFeasibility {
  const cfg = getDefaultClientOfferConfig(analysis);
  const curr = financials.currency;
  const missingItems: string[] = [];

  const baseEstimatedCost = financials.totalProjectCost;
  const weatherRamadanHolidayCost = cfg.includeWeatherRamadanHolidayCosts
    ? constructionImpact.totalAdditionalCost
    : 0;
  const riskExposureCost = cfg.includeRiskExposure ? round2(riskExposureTotal) : 0;
  const contingencyAmount = financials.costs.contingency;
  const totalExpectedDeliveryCost = round2(
    baseEstimatedCost + weatherRamadanHolidayCost + riskExposureCost
  );

  // Determine exact revenue/offer state (never silently turn missing offer into confirmed 0!)
  let revenueState: PiOfferRevenueState = 'not_entered';
  let activeOffer: number | null = null;

  if (cfg.offeredPrice !== null && Number.isFinite(cfg.offeredPrice)) {
    if (cfg.offeredPrice === 0) {
      revenueState = 'confirmed_zero';
      activeOffer = 0;
    } else {
      revenueState = cfg.isApprovedContract ? 'approved_contract' : 'indicative_offer';
      activeOffer = round2(cfg.offeredPrice);
    }
  } else if (analysis.financialAssumptions.isCommercial && financials.expectedRevenueOrBenefit > 0) {
    revenueState = 'indicative_offer';
    activeOffer = round2(financials.expectedRevenueOrBenefit);
  } else {
    revenueState = 'not_entered';
    activeOffer = null;
  }

  if (baseEstimatedCost <= 0) {
    missingItems.push('Project base cost is zero or empty (add BoQ requirements or workforce roles).');
  }
  if (activeOffer === null) {
    missingItems.push('Client Maximum Offered Price has not been entered yet.');
  }
  if (analysis.requirements.length === 0) {
    missingItems.push('No detailed material/equipment requirements entered.');
  }

  // Exact formulas from Part 3.3 & Part 3.5:
  // Break-Even Price = Total Expected Delivery Cost
  // Minimum Acceptable Price = Total Expected Delivery Cost + Required Profit
  // If user specifies targetProfitMarginPct m%, P - C = (m/100)*P => P = C / (1 - m/100)
  const targetMarginFrac = clampNum(cfg.targetProfitMarginPct, 0, 85, 15) / 100;
  const requiredProfitTarget =
    cfg.requiredProfitOverride !== null
      ? round2(cfg.requiredProfitOverride)
      : round2(totalExpectedDeliveryCost * (targetMarginFrac / Math.max(0.15, 1 - targetMarginFrac)));

  const breakEvenPrice = totalExpectedDeliveryCost;
  const minimumAcceptablePrice = round2(totalExpectedDeliveryCost + requiredProfitTarget);

  const expectedProfit =
    activeOffer !== null ? decSub(activeOffer, totalExpectedDeliveryCost) : null;
  const profitMarginPct =
    expectedProfit !== null && activeOffer !== null && activeOffer > 0
      ? round2((expectedProfit / activeOffer) * 100)
      : null;
  const returnOnCostPct =
    expectedProfit !== null && totalExpectedDeliveryCost > 0
      ? round2((safeDiv(expectedProfit, totalExpectedDeliveryCost) ?? 0) * 100)
      : null;

  const offerGap =
    activeOffer !== null ? round2(activeOffer - minimumAcceptablePrice) : null;
  const requiredCostReduction =
    activeOffer !== null ? round2(Math.max(0, minimumAcceptablePrice - activeOffer)) : null;

  // Separate verified vs hypothetical optimization savings (deduplicated by id)
  let verifiedSavingsAvailable = 0;
  let hypotheticalSavingsAvailable = 0;
  const uniqueOpts = Array.from(new Map(analysis.optimizations.map((o) => [o.id, o])).values());
  for (const opt of uniqueOpts) {
    if (opt.provenance === 'verified_external' || opt.provenance === 'historical_data' || opt.provenance === 'user_entered') {
      verifiedSavingsAvailable += opt.estimatedSavings || 0;
    } else {
      hypotheticalSavingsAvailable += opt.estimatedSavings || 0;
    }
  }
  verifiedSavingsAvailable = round2(verifiedSavingsAvailable);
  hypotheticalSavingsAvailable = round2(hypotheticalSavingsAvailable);

  const optimizedDeliveryCost = round2(
    Math.max(0, totalExpectedDeliveryCost - verifiedSavingsAvailable - hypotheticalSavingsAvailable)
  );
  const revisedProfitAfterSavings =
    activeOffer !== null ? round2(activeOffer - optimizedDeliveryCost) : null;
  const revisedMarginAfterSavingsPct =
    revisedProfitAfterSavings !== null && activeOffer !== null && activeOffer > 0
      ? round2((revisedProfitAfterSavings / activeOffer) * 100)
      : null;
  const viableAfterOptimizations =
    revisedProfitAfterSavings !== null &&
    revisedMarginAfterSavingsPct !== null &&
    revisedMarginAfterSavingsPct >= cfg.targetProfitMarginPct;

  // Commercial recommendation engine (never ACCEPT when data incomplete!)
  let status: PiOfferFeasibilityStatus = 'INSUFFICIENT INFORMATION';
  let statusReason = '';

  if (baseEstimatedCost <= 0 || activeOffer === null) {
    status = 'INSUFFICIENT INFORMATION';
    statusReason =
      activeOffer === null
        ? 'Enter Client Maximum Offered Price to evaluate commercial feasibility.'
        : 'Add material, equipment, or workforce cost estimates before evaluating the offer.';
  } else if (expectedProfit !== null && expectedProfit < 0) {
    status = 'FINANCIALLY UNACCEPTABLE';
    statusReason = `Offer (${formatPiCurrency(activeOffer, curr)}) is ${formatPiCurrency(Math.abs(expectedProfit), curr)} below total expected delivery cost (${formatPiCurrency(totalExpectedDeliveryCost, curr)}).`;
  } else if (
    profitMarginPct !== null &&
    profitMarginPct >= cfg.targetProfitMarginPct &&
    (missingItems.length === 0 || analysis.requirements.length > 0)
  ) {
    status = 'FINANCIALLY ACCEPTABLE';
    statusReason = `Offer covers delivery cost and meets the ${cfg.targetProfitMarginPct}% target profit margin (${profitMarginPct}% actual, ${returnOnCostPct ?? 0}% return on cost).`;
  } else {
    status = 'NEGOTIATION REQUIRED';
    statusReason = `Offer produces ${profitMarginPct ?? 0}% margin (${formatPiCurrency(expectedProfit ?? 0, curr)}), below the ${cfg.targetProfitMarginPct}% target. Minimum acceptable price is ${formatPiCurrency(minimumAcceptablePrice, curr)}.`;
  }

  return {
    revenueState,
    status,
    statusReason,
    currency: curr,
    taxMode: cfg.taxMode,
    clientOfferedPrice: activeOffer,
    baseEstimatedCost,
    weatherRamadanHolidayCost,
    riskExposureCost,
    contingencyAmount,
    totalExpectedDeliveryCost,
    expectedProfit,
    profitMarginPct,
    returnOnCostPct,
    breakEvenPrice,
    requiredProfitTarget,
    minimumAcceptablePrice,
    offerGap,
    requiredCostReduction,
    verifiedSavingsAvailable,
    hypotheticalSavingsAvailable,
    optimizedDeliveryCost,
    revisedProfitAfterSavings,
    revisedMarginAfterSavingsPct,
    viableAfterOptimizations,
    missingItems,
  };
}

/**
 * Generates deterministic Scenarios A–G connecting Client Offer, Optimizations,
 * Weather/Ramadan/Holiday impacts, and Workforce Acceleration.
 */
export function computeNegotiationScenarios(
  analysis: PiProjectAnalysis,
  offer: PiClientOfferFeasibility,
  impact: PiConstructionImpactReport
): PiNegotiationScenario[] {
  const cfg = getDefaultClientOfferConfig(analysis);
  const baseCost = offer.baseEstimatedCost;
  const fullCost = offer.totalExpectedDeliveryCost;
  const price = offer.clientOfferedPrice;
  const targetMin = offer.minimumAcceptablePrice;
  const targetMargin = cfg.targetProfitMarginPct;

  const evalRow = (
    code: string,
    name: string,
    description: string,
    estCost: number,
    refPrice: number | null,
    durDays: number,
    riskNote: string
  ): PiNegotiationScenario => {
    const c = round2(Math.max(0, estCost));
    const p = refPrice !== null ? round2(refPrice) : null;
    const prof = p !== null ? round2(p - c) : null;
    const margin = prof !== null && p !== null && p > 0 ? round2((prof / p) * 100) : null;
    let status: PiOfferFeasibilityStatus = 'INSUFFICIENT INFORMATION';
    if (c <= 0 || p === null) status = 'INSUFFICIENT INFORMATION';
    else if (prof !== null && prof < 0) status = 'FINANCIALLY UNACCEPTABLE';
    else if (margin !== null && margin >= targetMargin) status = 'FINANCIALLY ACCEPTABLE';
    else status = 'NEGOTIATION REQUIRED';

    return {
      code,
      name,
      description,
      estimatedCost: c,
      offeredOrTargetPrice: p,
      expectedProfit: prof,
      profitMarginPct: margin,
      durationDays: Math.max(1, Math.round(durDays)),
      completionDate: addDaysIso(impact.projectStartDate, Math.max(1, Math.round(durDays))),
      riskNote,
      feasibilityStatus: status,
    };
  };

  const totalOpt = offer.verifiedSavingsAvailable + offer.hypotheticalSavingsAvailable;
  const accelExtraCost = round2(
    Math.min(impact.combinedDelayDays, 15) *
      Math.max(0, analysis.workforceRoles.reduce((s, r) => s + r.dailyWage * r.countRequired, 0) * 0.25)
  );
  const accelDur = Math.max(impact.baselineDurationDays, impact.baselineDurationDays + Math.round(impact.combinedDelayDays * 0.4));

  return [
    evalRow(
      'A',
      'Original Cost & Current Offer',
      'Baseline project cost plus current configured weather/holiday allowances vs. client offer.',
      fullCost,
      price,
      impact.baselineDurationDays + impact.combinedDelayDays,
      'Reflects current assumptions with no negotiation or cost engineering.'
    ),
    evalRow(
      'B',
      'Optimized Cost (Safe Savings)',
      'Applies compliance-safe procurement/resource savings without reducing safety or quality.',
      Math.max(0, fullCost - totalOpt),
      price,
      impact.baselineDurationDays + impact.combinedDelayDays,
      offer.hypotheticalSavingsAvailable > 0
        ? 'Includes hypothetical savings — verify vendor quotes before committing.'
        : 'Based on entered/verified optimization estimates.'
    ),
    evalRow(
      'C',
      'Negotiated Higher Client Offer',
      `Counter-offer raised to Minimum Acceptable Price (${targetMargin}% target margin).`,
      fullCost,
      targetMin,
      impact.baselineDurationDays + impact.combinedDelayDays,
      'Commercial negotiation required; unaccepted offer is not guaranteed revenue.'
    ),
    evalRow(
      'D',
      'Weather & Calendar-Adjusted Cost',
      'Explicitly includes full Open-Meteo heat/rain, Ramadan shift, and holiday delay allowances.',
      round2(baseCost + impact.totalAdditionalCost + offer.riskExposureCost),
      price,
      impact.baselineDurationDays + impact.combinedDelayDays,
      `Includes +${impact.combinedDelayDays}d combined delay (${impact.overlapDaysSaved}d overlaps removed).`
    ),
    evalRow(
      'E',
      'Accelerated Recovery Workforce',
      'Adds supplemental shift capacity to recover up to 60% of calendar/weather delays.',
      round2(fullCost + accelExtraCost),
      price,
      accelDur,
      'Higher labor/supervision cost; verify site safety and congestion limits.'
    ),
    evalRow(
      'F',
      'Phased / Modified Approved Scope',
      'Defers non-critical optional finishes (illustrative 10% scope reduction pending client approval).',
      round2(fullCost * 0.9),
      price,
      Math.max(1, Math.round((impact.baselineDurationDays + impact.combinedDelayDays) * 0.92)),
      'Requires formal written client change order before removing any scope.'
    ),
    evalRow(
      'G',
      'Combined Cost + Negotiation Plan',
      'Combines verified safe savings with a modest negotiated price bridge (+50% of gap).',
      Math.max(0, fullCost - offer.verifiedSavingsAvailable - offer.hypotheticalSavingsAvailable * 0.5),
      price !== null ? round2(price + Math.max(0, targetMin - price) * 0.5) : targetMin,
      impact.baselineDurationDays + Math.round(impact.combinedDelayDays * 0.75),
      'Balanced target for client commercial discussions.'
    ),
  ];
}
