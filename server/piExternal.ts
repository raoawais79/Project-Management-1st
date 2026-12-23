import type { PiDataProvenance, PiWeatherSnapshot } from '../src/types/projectIntelligence.ts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const weatherCache = new Map<string, CacheEntry<PiWeatherSnapshot>>();
const fxCache = new Map<string, CacheEntry<{ rates: Record<string, number>; date: string; source: string; provenance: PiDataProvenance }>>();

const WEATHER_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FX_TTL_MS = 60 * 60 * 1000; // 1 hour

async function fetchJsonWithRetry(url: string, timeoutMs = 8000, retries = 1): Promise<unknown> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'Accept': 'application/json', 'User-Agent': 'FolioHarbor-ProjectIntelligence/1.0' },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from external provider`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function avg(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

function sum(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return Math.round(nums.reduce((a, b) => a + b, 0) * 10) / 10;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Fetches live currency exchange rates from api.frankfurter.app (ECB reference rates, no API key).
 * Clearly tags fallback status when offline or when a currency code is not supported by ECB feed.
 */
export async function fetchExchangeRateToUsd(
  currencyCode: string,
  forceRefresh = false
): Promise<{
  rateToUsd: number;
  date: string;
  source: string;
  provenance: PiDataProvenance;
  note?: string;
}> {
  const code = String(currencyCode || 'USD').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
  if (code === 'USD') {
    return {
      rateToUsd: 1,
      date: new Date().toISOString().slice(0, 10),
      source: 'Base USD (1:1)',
      provenance: 'verified_external',
    };
  }

  const cacheKey = 'USD_BASE';
  let cached = fxCache.get(cacheKey);
  if (forceRefresh || !cached || Date.now() > cached.expiresAt) {
    try {
      const data = (await fetchJsonWithRetry('https://api.frankfurter.app/latest?from=USD', 7000, 1)) as {
        date?: string;
        rates?: Record<string, number>;
      };
      if (data && data.rates && typeof data.rates === 'object') {
        cached = {
          value: {
            rates: data.rates,
            date: data.date || new Date().toISOString().slice(0, 10),
            source: 'European Central Bank (via frankfurter.app)',
            provenance: 'verified_external',
          },
          expiresAt: Date.now() + FX_TTL_MS,
        };
        fxCache.set(cacheKey, cached);
      }
    } catch {
      // Fall through to honest fallback below
    }
  }

  const liveRate = cached?.value.rates[code];
  if (typeof liveRate === 'number' && Number.isFinite(liveRate) && liveRate > 0) {
    return {
      rateToUsd: Math.round(liveRate * 10000) / 10000,
      date: cached!.value.date,
      source: cached!.value.source,
      provenance: 'verified_external',
    };
  }

  // Approximate reference fallback rates ONLY when live provider doesn't cover the currency (clearly labeled)
  const fallbackTable: Record<string, number> = {
    PKR: 278.5,
    AED: 3.6725,
    SAR: 3.75,
    INR: 84.5,
    EUR: 0.92,
    GBP: 0.79,
    CAD: 1.39,
    AUD: 1.54,
  };
  return {
    rateToUsd: fallbackTable[code] ?? 1,
    date: new Date().toISOString().slice(0, 10),
    source: 'Reference Fallback (live ECB feed unavailable for this currency)',
    provenance: 'estimated_market',
    note: `Live rate for ${code} was unavailable; please verify and override exchange rate manually if needed.`,
  };
}

/**
 * Fetches REAL short-term weather forecast (Open-Meteo Forecast API) AND 12-month historical
 * climate baseline (Open-Meteo Archive API) for any global city/location. No API key required.
 */
export async function fetchLocationWeatherIntelligence(
  locationQuery: string,
  forceRefresh = false
): Promise<PiWeatherSnapshot> {
  const cleanQuery = String(locationQuery || '').trim().slice(0, 140);
  if (!cleanQuery) {
    throw new Error('Location (city and country) is required for weather analysis.');
  }

  const cacheKey = cleanQuery.toLowerCase();
  const cached = weatherCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  // 1. Geocode city/location
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQuery)}&count=1&language=en&format=json`;
  const geoRaw = (await fetchJsonWithRetry(geoUrl, 8000, 1)) as {
    results?: Array<{
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
    }>;
  };
  let place = geoRaw.results?.[0];
  if (!place && cleanQuery.includes(',')) {
    // Retry using just city name before first comma
    const cityOnly = cleanQuery.split(',')[0].trim();
    if (cityOnly) {
      const retryUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityOnly)}&count=1&language=en&format=json`;
      const retryRaw = (await fetchJsonWithRetry(retryUrl, 8000, 0)) as typeof geoRaw;
      place = retryRaw.results?.[0];
    }
  }
  if (!place) {
    throw new Error(`Could not geocode "${cleanQuery}". Try a clearer city and country name.`);
  }

  const { latitude, longitude } = place;
  const resolvedLocation = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
  const retrievedAt = new Date().toISOString();

  // 2. Short-term forecast (next 14 days)
  let shortTermSummary: PiWeatherSnapshot['shortTermSummary'] = null;
  try {
    const fUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&hourly=relative_humidity_2m&forecast_days=14&timezone=auto`;
    const fData = (await fetchJsonWithRetry(fUrl, 9000, 1)) as {
      daily?: {
        time: string[];
        temperature_2m_max: Array<number | null>;
        temperature_2m_min: Array<number | null>;
        precipitation_sum: Array<number | null>;
        wind_speed_10m_max: Array<number | null>;
      };
      hourly?: {
        relative_humidity_2m: Array<number | null>;
      };
    };
    if (fData.daily?.time?.length) {
      const maxT = fData.daily.temperature_2m_max || [];
      const minT = fData.daily.temperature_2m_min || [];
      const precip = fData.daily.precipitation_sum || [];
      const wind = fData.daily.wind_speed_10m_max || [];
      const humidity = fData.hourly?.relative_humidity_2m || [];

      const dailyRows = fData.daily.time.map((date, idx) => ({
        date,
        tempMaxC: maxT[idx] ?? null,
        tempMinC: minT[idx] ?? null,
        precipMm: precip[idx] ?? null,
        windMaxKmh: wind[idx] ?? null,
      }));
      const allDailyAvg = dailyRows.map((d) =>
        d.tempMaxC !== null && d.tempMinC !== null ? (d.tempMaxC + d.tempMinC) / 2 : null
      );
      shortTermSummary = {
        days: dailyRows.length,
        avgTempC: avg(allDailyAvg),
        maxTempC: Math.max(...maxT.filter((v): v is number => typeof v === 'number'), -999) === -999 ? null : Math.max(...maxT.filter((v): v is number => typeof v === 'number')),
        minTempC: Math.min(...minT.filter((v): v is number => typeof v === 'number'), 999) === 999 ? null : Math.min(...minT.filter((v): v is number => typeof v === 'number')),
        totalPrecipMm: sum(precip),
        maxWindKmh: Math.max(...wind.filter((v): v is number => typeof v === 'number'), -1) === -1 ? null : Math.max(...wind.filter((v): v is number => typeof v === 'number')),
        avgHumidityPct: avg(humidity.slice(0, 24 * 14)),
        extremeHeatDays: maxT.filter((v) => typeof v === 'number' && v >= 38).length,
        heavyRainDays: precip.filter((v) => typeof v === 'number' && v >= 20).length,
        highWindDays: wind.filter((v) => typeof v === 'number' && v >= 45).length,
        daily: dailyRows,
      };
    }
  } catch {
    shortTermSummary = null;
  }

  // 3. Historical climate baseline (last full 12 months)
  let historicalBaseline: PiWeatherSnapshot['historicalBaseline'] = null;
  try {
    const now = new Date();
    const lastYear = now.getUTCFullYear() - 1;
    const startDate = `${lastYear}-01-01`;
    const endDate = `${lastYear}-12-31`;
    const aUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${latitude}&longitude=${longitude}&start_date=${startDate}&end_date=${endDate}&daily=temperature_2m_mean,precipitation_sum,wind_speed_10m_max&timezone=auto`;
    const aData = (await fetchJsonWithRetry(aUrl, 10000, 1)) as {
      daily?: {
        time: string[];
        temperature_2m_mean: Array<number | null>;
        precipitation_sum: Array<number | null>;
        wind_speed_10m_max: Array<number | null>;
      };
    };
    if (aData.daily?.time?.length) {
      const monthBuckets = Array.from({ length: 12 }, () => ({
        temps: [] as number[],
        precips: [] as number[],
        winds: [] as number[],
      }));
      aData.daily.time.forEach((iso, idx) => {
        const m = Number(iso.slice(5, 7)) - 1;
        if (m < 0 || m > 11) return;
        const t = aData.daily!.temperature_2m_mean[idx];
        const p = aData.daily!.precipitation_sum[idx];
        const w = aData.daily!.wind_speed_10m_max[idx];
        if (typeof t === 'number' && Number.isFinite(t)) monthBuckets[m].temps.push(t);
        if (typeof p === 'number' && Number.isFinite(p)) monthBuckets[m].precips.push(p);
        if (typeof w === 'number' && Number.isFinite(w)) monthBuckets[m].winds.push(w);
      });

      const monthly = monthBuckets.map((b, mIdx) => ({
        month: MONTH_NAMES[mIdx],
        avgTempC: avg(b.temps),
        precipMm: sum(b.precips),
        maxWindKmh: b.winds.length ? Math.round(Math.max(...b.winds) * 10) / 10 : null,
      }));

      const annualAvgTempC = avg(monthly.map((m) => m.avgTempC));
      const annualRainfallMm = sum(monthly.map((m) => m.precipMm));
      const wettest = [...monthly].sort((a, b) => (b.precipMm ?? 0) - (a.precipMm ?? 0))[0];
      const hottest = [...monthly].sort((a, b) => (b.avgTempC ?? -99) - (a.avgTempC ?? -99))[0];
      const coldest = [...monthly].sort((a, b) => (a.avgTempC ?? 99) - (b.avgTempC ?? 99))[0];
      const extremeHeatMonths = monthly
        .filter((m) => (m.avgTempC ?? -99) >= 33)
        .map((m) => m.month);

      const peakMonthRain = wettest?.precipMm ?? 0;
      const floodRiskLevel: 'Low' | 'Moderate' | 'High' | 'Unknown' =
        annualRainfallMm === null
          ? 'Unknown'
          : peakMonthRain >= 220 || annualRainfallMm >= 1600
            ? 'High'
            : peakMonthRain >= 110 || annualRainfallMm >= 850
              ? 'Moderate'
              : 'Low';

      historicalBaseline = {
        periodLabel: `${lastYear} Full-Year Climate Archive`,
        annualAvgTempC,
        annualRainfallMm,
        wettestMonth: wettest?.month || null,
        hottestMonth: hottest?.month || null,
        coldestMonth: coldest?.month || null,
        extremeHeatMonths,
        floodRiskLevel,
        monthly,
      };
    }
  } catch {
    historicalBaseline = null;
  }

  const snapshot: PiWeatherSnapshot = {
    source: 'Open-Meteo Geocoding, Forecast & ERA5 Historical Archive',
    retrievedAt,
    latitude,
    longitude,
    resolvedLocation,
    shortTermForecastAvailable: Boolean(shortTermSummary),
    historicalClimateAvailable: Boolean(historicalBaseline),
    shortTermSummary,
    historicalBaseline,
    note: 'Short-term 14-day forecast is suitable for immediate scheduling only. Long-term planning relies on prior-year historical climate averages — multi-month weather forecasts are never presented as certain.',
  };

  weatherCache.set(cacheKey, { value: snapshot, expiresAt: Date.now() + WEATHER_TTL_MS });
  return snapshot;
}
