import {
  AlertTriangle,
  CalendarDays,
  CloudRain,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  ThermometerSun,
  Trash2,
  Wind,
} from 'lucide-react';
import { useState } from 'react';
import type {
  PiComputedBundle,
  PiCustomHoliday,
  PiProjectAnalysis,
  PiRamadanMode,
} from '../../types/projectIntelligence';
import { formatPiCurrency, PI_PROVENANCE_META } from '../../utils/piCatalog';
import { getDefaultConstructionProfile } from '../../utils/piConstructionIntel';

interface PiLocationWeatherTabProps {
  analysis: PiProjectAnalysis;
  computed: PiComputedBundle;
  onRefreshLocation: (query?: string) => Promise<void>;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
  busyAction: string | null;
}

export function PiLocationWeatherTab({
  analysis,
  computed,
  onRefreshLocation,
  onSavePatch,
  busyAction,
}: PiLocationWeatherTabProps) {
  const defaultLoc = [
    analysis.basicInfo.city,
    analysis.basicInfo.provinceState,
    analysis.basicInfo.country,
  ]
    .filter(Boolean)
    .join(', ');
  const [query, setQuery] = useState(defaultLoc || analysis.basicInfo.location || '');
  const [customDate, setCustomDate] = useState('');
  const [customName, setCustomName] = useState('');
  const [customType, setCustomType] = useState<'non_working' | 'partial'>('non_working');

  const intel = analysis.locationIntel;
  const w = intel?.weather;
  const ci = computed.constructionImpact;
  const curr = computed.financials.currency;
  const profile = getDefaultConstructionProfile(analysis);

  const maxMonthlyRain = Math.max(
    ...(w?.historicalBaseline?.monthly.map((m) => m.precipMm ?? 0) || [1]),
    1
  );

  const updateProfile = (patch: Partial<typeof profile>) => {
    void onSavePatch({
      basicInfo: {
        ...analysis.basicInfo,
        constructionProfile: {
          ...profile,
          ...patch,
        },
      },
    });
  };

  const toggleHoliday = (date: string) => {
    const disabled = new Set(profile.holidayConfig.disabledHolidayDates || []);
    if (disabled.has(date)) disabled.delete(date);
    else disabled.add(date);
    updateProfile({
      holidayConfig: {
        ...profile.holidayConfig,
        disabledHolidayDates: Array.from(disabled),
      },
    });
  };

  const addCustomHoliday = () => {
    if (!customDate || !customName.trim()) return;
    const entry: PiCustomHoliday = {
      date: customDate,
      name: customName.trim(),
      type: customType,
      hoursAvailable: customType === 'partial' ? Math.round(profile.dailyWorkingHours / 2) : 0,
    };
    updateProfile({
      holidayConfig: {
        ...profile.holidayConfig,
        customHolidays: [...(profile.holidayConfig.customHolidays || []), entry],
      },
    });
    setCustomDate('');
    setCustomName('');
  };

  const removeCustomHoliday = (date: string, name: string) => {
    updateProfile({
      holidayConfig: {
        ...profile.holidayConfig,
        customHolidays: (profile.holidayConfig.customHolidays || []).filter(
          (ch) => !(ch.date === date && ch.name === name)
        ),
      },
    });
  };

  const updateTaskExposure = (taskId: string, exposure: 'outdoor' | 'mixed' | 'indoor') => {
    const nextTasks = analysis.scheduleTasks.map((t) =>
      t.id === taskId ? { ...t, exposure } : t
    );
    void onSavePatch({ scheduleTasks: nextTasks });
  };

  return (
    <div className="space-y-5">
      {/* Control Header */}
      <div className="p-4 rounded-2xl glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-blue-600" />
            <span>Location, Weather &amp; Construction Impact Intelligence</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Pulls live 14-day forecasts and prior-year historical climate archives from Open-Meteo, coupled with Ramadan &amp; public holiday scheduling for{' '}
            <strong>{analysis.basicInfo.category}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="City, Country (e.g., Lahore, Pakistan)"
            className="w-60 px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <button
            type="button"
            disabled={busyAction === 'location'}
            onClick={() => void onRefreshLocation(query)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60"
          >
            {busyAction === 'location' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CloudRain className="w-3.5 h-3.5" />
            )}
            <span>Fetch Live Intelligence</span>
          </button>
        </div>
      </div>

      {/* Existing Live Open-Meteo Short-Term + Historical Climate Section */}
      {!intel || !w ? (
        <div className="p-6 rounded-2xl glass-card text-center text-xs text-slate-600 dark:text-slate-300">
          Enter a city and country above and click <strong>Fetch Live Intelligence</strong> to retrieve real 14-day weather forecasts and 12-month historical climate baselines. The Ramadan &amp; public holiday calendar below still runs deterministically.
        </div>
      ) : (
        <>
          <div className="p-3 rounded-xl border border-blue-500/35 bg-blue-500/10 text-xs text-blue-900 dark:text-blue-200 space-y-1">
            <div className="font-semibold">
              {w.resolvedLocation} ({w.latitude.toFixed(2)}°, {w.longitude.toFixed(2)}°) · Source: {w.source}
            </div>
            <div className="text-[11px] opacity-90">{w.note}</div>
          </div>

          {w.shortTermSummary && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {[
                { icon: ThermometerSun, label: '14d Temp Range', value: `${w.shortTermSummary.minTempC ?? '—'}°C – ${w.shortTermSummary.maxTempC ?? '—'}°C`, sub: `Forecast · Avg ${w.shortTermSummary.avgTempC ?? '—'}°C` },
                { icon: CloudRain, label: '14d Total Rain', value: `${w.shortTermSummary.totalPrecipMm ?? 0} mm`, sub: `${w.shortTermSummary.heavyRainDays} heavy rain days` },
                { icon: Wind, label: 'Peak Wind', value: `${w.shortTermSummary.maxWindKmh ?? '—'} km/h`, sub: `${w.shortTermSummary.highWindDays} high-wind days` },
                { icon: ShieldCheck, label: 'Flood Risk (Hist.)', value: w.historicalBaseline?.floodRiskLevel || 'Unknown', sub: `Wettest: ${w.historicalBaseline?.wettestMonth || '—'}` },
                { icon: ThermometerSun, label: 'Extreme Heat', value: `${w.shortTermSummary.extremeHeatDays}d`, sub: w.historicalBaseline?.extremeHeatMonths.length ? `Hist: ${w.historicalBaseline.extremeHeatMonths.join(', ')}` : 'Low heat stress' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="p-3.5 rounded-xl glass-card space-y-1">
                    <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                      <Icon className="w-3.5 h-3.5 text-blue-600" />
                      <span>{c.label}</span>
                    </div>
                    <div className="text-base font-bold tabular-nums text-slate-950 dark:text-white">{c.value}</div>
                    <div className="text-[10px] text-slate-500">{c.sub}</div>
                  </div>
                );
              })}
            </div>
          )}

          {w.historicalBaseline && (
            <div className="p-4 rounded-2xl glass-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Historical Monthly Rainfall &amp; Avg Temp ({w.historicalBaseline.periodLabel}) — Historical Baseline, Not Forecast
                </h4>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  Annual Rain: {w.historicalBaseline.annualRainfallMm ?? '—'} mm · Annual Avg: {w.historicalBaseline.annualAvgTempC ?? '—'}°C
                </span>
              </div>
              <div className="h-44 flex items-end gap-2 pt-3 px-1">
                {w.historicalBaseline.monthly.map((m) => {
                  const pct = Math.max(4, Math.round(((m.precipMm ?? 0) / maxMonthlyRain) * 100));
                  return (
                    <div key={m.month} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                      <div className="text-[9px] text-slate-600 dark:text-slate-300 tabular-nums">
                        {m.avgTempC ?? '—'}°
                      </div>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className="w-full rounded-t bg-blue-500/80"
                          style={{ height: `${pct}%` }}
                          title={`${m.month}: ${m.precipMm ?? 0}mm rain, avg ${m.avgTempC ?? '—'}°C, max wind ${m.maxWindKmh ?? '—'} km/h`}
                        />
                      </div>
                      <div className="text-[10px] text-slate-500">{m.month}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* PART 2: Project-Specific Annual Construction Impact Analysis */}
      <div className="p-4 rounded-2xl glass-card border border-indigo-500/25 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4 text-indigo-600" />
              <span>Project-Specific Annual Construction Impact Analysis</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Unified day-by-day calendar for <strong>{ci.locationLabel}</strong> ({ci.projectStartDate} → {ci.baselineEndDate}). Overlapping rest days, holidays, Ramadan, and weather are automatically deduplicated.
            </p>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 font-medium">
            Revised End: {ci.revisedEndDate}
          </span>
        </div>

        <div className="text-[11px] p-2.5 rounded-lg bg-white/40 dark:bg-white/5 text-slate-600 dark:text-slate-300">
          <strong>Data Basis:</strong> {ci.sourceSummary}
        </div>

        {ci.missingInfo.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Missing / Provisional Inputs Detected
            </div>
            {ci.missingInfo.map((m, i) => <div key={i}>• {m}</div>)}
          </div>
        )}

        {/* Deduplicated Schedule Impact Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs tabular-nums">
          {[
            { k: 'Baseline Days', v: `${ci.baselineDurationDays}d`, sub: `${ci.workingDays} work / ${ci.restDays} rest` },
            { k: 'Weather Only', v: `+${ci.weatherOnlyDelayDays}d`, sub: 'Hist. climate' },
            { k: 'Ramadan Only', v: `+${ci.ramadanOnlyDelayDays}d`, sub: `${ci.ramadanWorkingDays} work days` },
            { k: 'Holiday Only', v: `+${ci.holidayOnlyDelayDays}d`, sub: `${ci.activeHolidayDays} active days` },
            { k: 'Overlap Saved', v: `-${ci.overlapDaysSaved}d`, sub: 'Deduplicated' },
            { k: 'Combined Realistic', v: `+${ci.combinedDelayDays}d`, sub: 'Added to schedule', tone: 'text-amber-700 dark:text-amber-300' },
            { k: 'Productive Hours', v: `${ci.availableProductiveHours.toLocaleString()}`, sub: `of ${ci.baselineProductiveHours.toLocaleString()} hrs` },
            { k: 'Additional Cost', v: formatPiCurrency(ci.totalAdditionalCost, curr), sub: 'Editable daily rates' },
          ].map((c) => (
            <div key={c.k} className="p-2.5 rounded-xl bg-white/40 dark:bg-white/5 space-y-0.5">
              <div className="text-[10px] text-slate-500">{c.k}</div>
              <div className={`text-sm font-bold ${c.tone || 'text-slate-950 dark:text-white'}`}>{c.v}</div>
              <div className="text-[9px] text-slate-500">{c.sub}</div>
            </div>
          ))}
        </div>

        {/* Editable Ramadan & Weather Productivity Assumptions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* Ramadan Controls */}
          <div className="p-3.5 rounded-xl bg-white/35 dark:bg-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900 dark:text-white">
                Ramadan Working Schedule (User Assumption)
              </h4>
              <label className="inline-flex items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={profile.ramadanConfig.enabled}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, enabled: e.target.checked },
                    })
                  }
                />
                <span>Enabled</span>
              </label>
            </div>
            {ci.ramadanWindowLabel && (
              <div className="text-[10px] text-slate-600 dark:text-slate-300">
                Window: <strong>{ci.ramadanWindowLabel}</strong>
              </div>
            )}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              <label className="block space-y-0.5">
                <span className="text-[10px] text-slate-500">Mode</span>
                <select
                  value={profile.ramadanConfig.mode}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, mode: e.target.value as PiRamadanMode },
                    })
                  }
                  className="w-full px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                >
                  <option value="maintain" className="text-slate-900">Maintain Hours</option>
                  <option value="reduced_hours" className="text-slate-900">Reduced Hours</option>
                  <option value="shift_adjusted" className="text-slate-900">Shift Adjusted</option>
                  <option value="evening_shift" className="text-slate-900">Evening Shift</option>
                  <option value="reschedule" className="text-slate-900">Reschedule</option>
                </select>
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-slate-500">Ramadan Hrs/Day</span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  step={0.5}
                  value={profile.ramadanConfig.ramadanDailyHours}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, ramadanDailyHours: Number(e.target.value) || 6 },
                    })
                  }
                  className="w-full px-2 py-1 rounded glass-input tabular-nums text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-slate-500">Observing Share %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={profile.ramadanConfig.observingSharePct}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, observingSharePct: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-2 py-1 rounded glass-input tabular-nums text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-slate-500">Efficiency %</span>
                <input
                  type="number"
                  min={30}
                  max={130}
                  value={profile.ramadanConfig.taskEfficiencyPct}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, taskEfficiencyPct: Number(e.target.value) || 100 },
                    })
                  }
                  className="w-full px-2 py-1 rounded glass-input tabular-nums text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-slate-500">Evening Premium %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={profile.ramadanConfig.eveningShiftPremiumPct}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, eveningShiftPremiumPct: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-2 py-1 rounded glass-input tabular-nums text-slate-950 dark:text-white"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-slate-500">Confirmed Start</span>
                <input
                  type="date"
                  value={profile.ramadanConfig.customStartDate || ''}
                  onChange={(e) =>
                    updateProfile({
                      ramadanConfig: { ...profile.ramadanConfig, customStartDate: e.target.value },
                    })
                  }
                  className="w-full px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
                />
              </label>
            </div>
            <div className="text-[10px] text-slate-500">
              Never assumes all workers are observing or fasting; set Observing Share % to match your actual crew. Dates are provisional pending official moon-sighting confirmation.
            </div>
          </div>

          {/* Editable Weather Assumptions & Delay Cost Rates */}
          <div className="p-3.5 rounded-xl bg-white/35 dark:bg-white/5 space-y-3">
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Weather Thresholds &amp; Delay Cost Rates (User Assumption)
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              {[
                { label: 'Heat Threshold (°C)', key: 'heatThresholdC' as const },
                { label: 'Heat Outdoor Loss (%)', key: 'heatOutdoorReductionPct' as const },
                { label: 'Heavy Rain (mm)', key: 'heavyRainThresholdMm' as const },
                { label: 'Rain Outdoor Loss (%)', key: 'rainOutdoorLossPct' as const },
                { label: `Mitigation / Day (${curr})`, key: 'mitigationCostPerDisruptedDay' as const },
                { label: `Delay Overhead / Day (${curr})`, key: 'dailyOverheadOnDelay' as const },
              ].map((ctrl) => (
                <label key={ctrl.key} className="block space-y-0.5">
                  <span className="text-[10px] text-slate-500">{ctrl.label}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={profile.weatherAssumptions[ctrl.key]}
                    onChange={(e) =>
                      updateProfile({
                        weatherAssumptions: {
                          ...profile.weatherAssumptions,
                          [ctrl.key]: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                    className="w-full px-2 py-1 rounded glass-input tabular-nums text-slate-950 dark:text-white"
                  />
                </label>
              ))}
            </div>
            <div className="text-[10px] text-slate-500">
              All productivity percentages and daily delay costs are explicitly user-editable assumptions — no scientific percentages are fabricated.
            </div>
          </div>
        </div>

        {/* Interactive Eid & Public Holidays Calendar */}
        <div className="p-3.5 rounded-xl bg-white/35 dark:bg-white/5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Eid, Pakistan Public &amp; Custom Holiday Calendar ({ci.holidays.length} in range)
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={profile.holidayConfig.countryCode}
                onChange={(e) =>
                  updateProfile({
                    holidayConfig: { ...profile.holidayConfig, countryCode: e.target.value },
                  })
                }
                className="px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
              >
                <option value="PK" className="text-slate-900">Pakistan (2025–2029)</option>
                <option value="GENERIC" className="text-slate-900">Custom Only</option>
              </select>
              <label className="inline-flex items-center gap-1 text-[11px]">
                <input
                  type="checkbox"
                  checked={profile.holidayConfig.includeProvincialHolidays}
                  onChange={(e) =>
                    updateProfile({
                      holidayConfig: {
                        ...profile.holidayConfig,
                        includeProvincialHolidays: e.target.checked,
                      },
                    })
                  }
                />
                <span>Provincial</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
            />
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Add custom shutdown / holiday..."
              className="flex-1 min-w-[180px] px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
            />
            <select
              value={customType}
              onChange={(e) => setCustomType(e.target.value as 'non_working' | 'partial')}
              className="px-2 py-1 rounded glass-input text-slate-950 dark:text-white"
            >
              <option value="non_working" className="text-slate-900">Non-Working</option>
              <option value="partial" className="text-slate-900">Partial Day</option>
            </select>
            <button
              type="button"
              onClick={addCustomHoliday}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 text-white font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>

          {ci.holidays.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded-lg border border-white/30 dark:border-white/10">
              <table className="w-full text-[11px]">
                <thead className="bg-white/40 dark:bg-white/5 text-left text-slate-600 dark:text-slate-300 sticky top-0">
                  <tr>
                    <th className="p-2">Active</th>
                    <th className="p-2">Date</th>
                    <th className="p-2">Holiday</th>
                    <th className="p-2">Type</th>
                    <th className="p-2">Status</th>
                    <th className="p-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/25 dark:divide-white/10">
                  {ci.holidays.map((h) => (
                    <tr key={`${h.date}_${h.name}`}>
                      <td className="p-2">
                        <input
                          type="checkbox"
                          checked={h.active}
                          onChange={() => toggleHoliday(h.date)}
                          aria-label={`Toggle ${h.name}`}
                        />
                      </td>
                      <td className="p-2 tabular-nums whitespace-nowrap font-medium">{h.date}</td>
                      <td className="p-2">
                        <div>{h.name}</div>
                        <div className="text-[10px] text-slate-500">{h.sourceNote}</div>
                      </td>
                      <td className="p-2 capitalize">{h.category}</td>
                      <td className="p-2">
                        {h.provisional ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[10px]">
                            Provisional Lunar
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-[10px]">
                            Fixed
                          </span>
                        )}
                      </td>
                      <td className="p-2">
                        {h.category === 'custom' && (
                          <button
                            type="button"
                            onClick={() => removeCustomHoliday(h.date, h.name)}
                            className="text-rose-600 hover:opacity-80"
                            aria-label={`Remove ${h.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Task-Level Outdoor / Mixed / Indoor Weather Exposure */}
        {ci.taskImpacts.length > 0 && (
          <div className="p-3.5 rounded-xl bg-white/35 dark:bg-white/5 space-y-2.5 text-xs overflow-x-auto">
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Activity-Level Weather Exposure (Outdoor vs. Mixed vs. Indoor)
            </h4>
            <table className="w-full text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-white/35 dark:border-white/10 text-left text-slate-600 dark:text-slate-300">
                  <th className="py-1.5 pr-2">WBS</th>
                  <th className="py-1.5 pr-2">Activity</th>
                  <th className="py-1.5 px-2">Exposure</th>
                  <th className="py-1.5 px-2 text-right">Baseline</th>
                  <th className="py-1.5 px-2 text-right">Est. Impact</th>
                  <th className="py-1.5 pl-2">Critical</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/25 dark:divide-white/10">
                {ci.taskImpacts.map((t) => (
                  <tr key={t.taskId}>
                    <td className="py-1.5 pr-2 font-mono">{t.wbsCode}</td>
                    <td className="py-1.5 pr-2 font-medium">{t.name}</td>
                    <td className="py-1.5 px-2">
                      <select
                        value={t.exposure}
                        onChange={(e) =>
                          updateTaskExposure(t.taskId, e.target.value as 'outdoor' | 'mixed' | 'indoor')
                        }
                        className="px-1.5 py-0.5 rounded glass-input text-slate-950 dark:text-white"
                      >
                        <option value="outdoor" className="text-slate-900">Outdoor</option>
                        <option value="mixed" className="text-slate-900">Mixed</option>
                        <option value="indoor" className="text-slate-900">Indoor</option>
                      </select>
                    </td>
                    <td className="py-1.5 px-2 text-right">{t.baselineDays}d</td>
                    <td className="py-1.5 px-2 text-right font-semibold text-amber-700 dark:text-amber-300">
                      +{t.estimatedExtraDays}d
                    </td>
                    <td className="py-1.5 pl-2">
                      {t.isCritical ? (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-200 text-[10px] font-semibold">
                          YES
                        </span>
                      ) : (
                        'No'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Monthly Breakdown Report */}
        <div className="space-y-2 overflow-x-auto">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
            Month-by-Month Project Impact Report ({ci.monthlyBreakdown.length} months)
          </h4>
          <table className="w-full text-[11px] tabular-nums">
            <thead>
              <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
                <th className="py-1.5 pr-2">Month</th>
                <th className="py-1.5 px-2">Temp / Rain</th>
                <th className="py-1.5 px-2">Risk</th>
                <th className="py-1.5 px-2 text-right">Work Days</th>
                <th className="py-1.5 px-2 text-right">Ramadan</th>
                <th className="py-1.5 px-2">Holidays</th>
                <th className="py-1.5 px-2 text-right">Avail. Hrs</th>
                <th className="py-1.5 px-2 text-right">Est. Delay</th>
                <th className="py-1.5 pl-2">Recommended Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/25 dark:divide-white/10">
              {ci.monthlyBreakdown.map((m) => (
                <tr key={m.monthKey}>
                  <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">{m.label}</td>
                  <td className="py-1.5 px-2 whitespace-nowrap">
                    {m.avgTempC !== null ? `${m.avgTempC}°C` : '—'} / {m.precipMm !== null ? `${m.precipMm}mm` : '—'}
                  </td>
                  <td className="py-1.5 px-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        m.weatherRiskLevel === 'High'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-200'
                          : m.weatherRiskLevel === 'Moderate'
                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m.weatherRiskLevel}
                    </span>
                  </td>
                  <td className="py-1.5 px-2 text-right">{m.workingDays}</td>
                  <td className="py-1.5 px-2 text-right">{m.ramadanDaysInMonth || '—'}</td>
                  <td className="py-1.5 px-2 max-w-[160px] truncate" title={m.holidaysInMonth.join(', ')}>
                    {m.holidaysInMonth.length > 0 ? m.holidaysInMonth.join(', ') : '—'}
                  </td>
                  <td className="py-1.5 px-2 text-right">{m.availableProductiveHours}</td>
                  <td className="py-1.5 px-2 text-right font-semibold text-amber-700 dark:text-amber-300">
                    +{m.estimatedDelayDays}d
                  </td>
                  <td className="py-1.5 pl-2 min-w-[220px] text-slate-600 dark:text-slate-300">
                    {m.recommendedAction}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Annual Rollup for multi-year projects */}
        {ci.annualBreakdown.length > 1 && (
          <div className="space-y-1.5 overflow-x-auto">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Annual Rollup Summary</h4>
            <table className="w-full text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-white/35 dark:border-white/10 text-left text-slate-600 dark:text-slate-300">
                  <th className="py-1 pr-2">Year</th>
                  <th className="py-1 px-2 text-right">Work Days</th>
                  <th className="py-1 px-2 text-right">Avail. Hours</th>
                  <th className="py-1 px-2 text-right">Ramadan Days</th>
                  <th className="py-1 px-2 text-right">Holidays</th>
                  <th className="py-1 px-2 text-right">Est. Delay</th>
                  <th className="py-1 pl-2 text-right">Add. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/20 dark:divide-white/10">
                {ci.annualBreakdown.map((y) => (
                  <tr key={y.year}>
                    <td className="py-1 pr-2 font-semibold">{y.year}</td>
                    <td className="py-1 px-2 text-right">{y.workingDays}</td>
                    <td className="py-1 px-2 text-right">{y.availableProductiveHours.toLocaleString()}</td>
                    <td className="py-1 px-2 text-right">{y.ramadanDays}</td>
                    <td className="py-1 px-2 text-right">{y.holidayDays}</td>
                    <td className="py-1 px-2 text-right font-semibold">+{y.estimatedDelayDays}d</td>
                    <td className="py-1 pl-2 text-right">{formatPiCurrency(y.additionalCost, curr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Project-Specific Actionable Recommendations */}
        {ci.recommendations.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
              Project-Specific Weather, Ramadan &amp; Holiday Recommendations
            </h4>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              {ci.recommendations.map((rec) => {
                const prov = PI_PROVENANCE_META[rec.provenance] || PI_PROVENANCE_META.estimated_market;
                return (
                  <div key={rec.id} className="p-3 rounded-xl bg-white/40 dark:bg-white/5 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-slate-950 dark:text-white">{rec.problem}</strong>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${prov.className}`}>
                        {prov.short}
                      </span>
                    </div>
                    <div><strong>Affected:</strong> {rec.affectedActivities}</div>
                    <div><strong>Reason:</strong> {rec.reason}</div>
                    <div className="text-blue-700 dark:text-blue-300">
                      <strong>Adjustment:</strong> {rec.proposedAdjustment}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums pt-1">
                      <span>Schedule Impact: <strong>+{rec.scheduleImpactDays}d</strong></span>
                      <span>Cost Impact: <strong>{formatPiCurrency(rec.financialImpact, curr)}</strong></span>
                    </div>
                    <div className="text-[10px] text-slate-500 italic">{rec.assumptionsUsed}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Category Adaptations & Regional Conditions */}
      {intel && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl glass-card space-y-2.5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              {analysis.basicInfo.category}-Specific Site Impact Analysis
            </h4>
            {intel.categoryAdaptations.map((item, i) => {
              const prov = PI_PROVENANCE_META[item.provenance] || PI_PROVENANCE_META.estimated_market;
              return (
                <div key={i} className="p-2.5 rounded-xl bg-white/35 dark:bg-white/5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-slate-900 dark:text-white">{item.topic}</strong>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${prov.className}`}>{prov.short}</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{item.assessment}</p>
                  <p className="text-[11px] text-blue-700 dark:text-blue-300">Mitigation: {item.mitigation}</p>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-2xl glass-card space-y-3 text-xs">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-1.5">
                Regional Conditions &amp; Permits
              </h4>
              <div className="space-y-1.5">
                {intel.regionalConditions.map((rc, i) => (
                  <div key={i} className="p-2 rounded-lg bg-white/35 dark:bg-white/5">
                    <div className="flex items-center justify-between">
                      <strong>{rc.factor}</strong>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15">{rc.status}</span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{rc.impact} — {rc.guidance}</div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-100 mb-1">Local Regulations &amp; Approvals</div>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                {intel.regulations.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </div>

            {intel.sources.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {intel.sources.map((s, idx) => (
                  <a
                    key={idx}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-white/40 dark:bg-white/10 text-blue-700 dark:text-blue-300 hover:underline max-w-[240px] truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{s.title || s.url}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
