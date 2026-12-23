import type { Express, Request } from 'express';
import type { PiBasicInfo, PiProjectAnalysis } from '../src/types/projectIntelligence.ts';
import { computeAnalysisBundle, computeSummaryStats } from '../src/utils/piBundle.ts';
import {
  discoverDynamicRequirementsWithAI,
  fetchRegionalMarketIntelWithSearch,
  generateFullIntelligenceDraftWithAI,
  synthesizeLocationContextWithAI,
} from './piAi.ts';
import { exportCharterToExcel, exportCharterToPdf, exportCharterToWord } from './piExport.ts';
import { fetchExchangeRateToUsd, fetchLocationWeatherIntelligence } from './piExternal.ts';
import {
  approveAndTransferAnalysis,
  createPiAnalysis,
  deletePiAnalysis,
  generateAndSaveCharter,
  getPiAnalysis,
  importPiAnalysis,
  listPiAnalyses,
  updatePiAnalysis,
} from './piStore.ts';

function getAiErrorStatus(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'AI request failed.');
  const lower = raw.toLowerCase();
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limit') ||
    lower.includes('resource_exhausted')
  ) {
    return {
      status: 429,
      message:
        'AI rate limit or quota reached on the configured Gemini API key. Wait a moment and try again, or check your plan/billing limits. All deterministic math, FX, and weather features still work normally.',
    };
  }
  return { status: 500, message: raw };
}

function getOwnerId(req: Request): string {
  const header = req.headers['x-user-id'];
  const raw = typeof header === 'string' ? header.trim() : '';
  return raw && /^[a-zA-Z0-9_\-]{1,128}$/.test(raw) ? raw : 'local-workspace';
}

// Simple per-owner sliding rate limiter for expensive external/AI calls
const aiRateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxPerMin = 18): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (aiRateBuckets.get(key) || []).filter((ts) => ts > windowStart);
  if (list.length >= maxPerMin) {
    aiRateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  aiRateBuckets.set(key, list);
  return true;
}

export function registerProjectIntelligenceRoutes(app: Express): void {
  // List analyses + summary KPI stats
  app.get('/api/pi/analyses', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const analyses = await listPiAnalyses(ownerId);
      res.json({
        stats: computeSummaryStats(analyses),
        analyses,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load analyses.' });
    }
  });

  // Get single analysis + fresh deterministic computed bundle
  app.get('/api/pi/analyses/:id', async (req, res) => {
    try {
      const analysis = await getPiAnalysis(req.params.id);
      if (!analysis) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      res.json({
        analysis,
        computed: computeAnalysisBundle(analysis),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load analysis.' });
    }
  });

  // Create new draft analysis
  app.post('/api/pi/analyses', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const basicInfo = (req.body?.basicInfo || {}) as Partial<PiBasicInfo>;
      if (!basicInfo.projectName || !String(basicInfo.projectName).trim()) {
        res.status(400).json({ error: 'Project name is required.' });
        return;
      }
      const created = await createPiAnalysis(ownerId, basicInfo);
      res.status(201).json({
        analysis: created,
        computed: computeAnalysisBundle(created),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create analysis.' });
    }
  });

  // Update analysis (with optional immutable version bump)
  app.patch('/api/pi/analyses/:id', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const { patch, createVersion, reason } = (req.body || {}) as {
        patch?: Partial<PiProjectAnalysis>;
        createVersion?: boolean;
        reason?: string;
      };
      if (!patch || typeof patch !== 'object') {
        res.status(400).json({ error: 'Valid patch object required.' });
        return;
      }
      const updated = await updatePiAnalysis(req.params.id, ownerId, patch, {
        createVersion: Boolean(createVersion),
        reason: typeof reason === 'string' ? reason.slice(0, 220) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      res.json({
        analysis: updated,
        computed: computeAnalysisBundle(updated),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update analysis.' });
    }
  });

  app.post('/api/pi/analyses/import', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const analysis = req.body?.analysis as PiProjectAnalysis | undefined;
      if (!analysis || !analysis.id || !analysis.basicInfo?.projectName) {
        res.status(400).json({ error: 'Valid analysis payload with id and projectName is required.' });
        return;
      }
      const saved = await importPiAnalysis(ownerId, analysis);
      res.json({
        analysis: saved,
        computed: computeAnalysisBundle(saved),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to restore analysis.' });
    }
  });

  app.delete('/api/pi/analyses/:id', async (req, res) => {
    try {
      const ok = await deletePiAnalysis(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete analysis.' });
    }
  });

  // AI Step 1: Discover dynamic requirements & missing questions
  app.post('/api/pi/discover-requirements', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      if (!checkRateLimit(`disc:${ownerId}`, 20)) {
        res.status(429).json({ error: 'Rate limit reached. Please wait a moment and try again.' });
        return;
      }
      const basicInfo = req.body?.basicInfo as PiBasicInfo | undefined;
      if (!basicInfo || !basicInfo.projectName?.trim()) {
        res.status(400).json({ error: 'Project name and basic info are required.' });
        return;
      }
      const result = await discoverDynamicRequirementsWithAI(basicInfo);
      res.json(result);
    } catch (err) {
      const { status, message } = getAiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Step 2: Generate complete feasibility draft (requirements, workforce, schedule, risks, optimizations)
  app.post('/api/pi/analyses/:id/generate', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      if (!checkRateLimit(`gen:${ownerId}`, 10)) {
        res.status(429).json({ error: 'Rate limit reached for AI generation. Please wait a moment.' });
        return;
      }
      const existing = await getPiAnalysis(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      const draft = await generateFullIntelligenceDraftWithAI(existing);
      // Fetch live FX rate in parallel (best-effort)
      const fx = await fetchExchangeRateToUsd(existing.financialAssumptions.currency).catch(() => null);
      const nextFinancials = {
        ...existing.financialAssumptions,
        ...(fx
          ? {
              exchangeRateToUsd: fx.rateToUsd,
              exchangeRateSource: fx.source,
              exchangeRateDate: fx.date,
              exchangeRateProvenance: fx.provenance,
            }
          : {}),
        ...(existing.financialAssumptions.isCommercial && draft.suggestedExpectedRevenue > 0
          ? {
              expectedRevenue: draft.suggestedExpectedRevenue,
              unitPrice: draft.suggestedExpectedRevenue,
              expectedUnits: 1,
            }
          : {}),
        ...(!existing.financialAssumptions.isCommercial && draft.suggestedAnnualSavings > 0
          ? { annualBenefitOrSavings: draft.suggestedAnnualSavings }
          : {}),
      };

      const updated = await updatePiAnalysis(
        existing.id,
        ownerId,
        {
          basicInfo: {
            ...existing.basicInfo,
            missingInfoQuestions: draft.missingInfoQuestions,
          },
          requirements: draft.requirements,
          workforceRoles: draft.workforceRoles,
          scheduleTasks: draft.scheduleTasks,
          risks: draft.risks,
          optimizations: draft.optimizations,
          financialAssumptions: nextFinancials,
          aiAnalysisModel: draft.model,
          aiGeneratedAt: new Date().toISOString(),
        },
        {
          createVersion: existing.requirements.length > 0,
          reason: `Generated universal AI feasibility draft (${draft.requirements.length} items, ${draft.workforceRoles.length} roles, ${draft.scheduleTasks.length} tasks, ${draft.risks.length} risks).`,
        }
      );

      res.json({
        analysis: updated,
        computed: updated ? computeAnalysisBundle(updated) : null,
      });
    } catch (err) {
      const { status, message } = getAiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  // Live FX exchange rate refresh
  app.post('/api/pi/analyses/:id/refresh-fx', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const existing = await getPiAnalysis(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      const currency = String(req.body?.currency || existing.financialAssumptions.currency || 'USD').toUpperCase();
      const fx = await fetchExchangeRateToUsd(currency, true);
      const updated = await updatePiAnalysis(
        existing.id,
        ownerId,
        {
          financialAssumptions: {
            ...existing.financialAssumptions,
            currency,
            exchangeRateToUsd: fx.rateToUsd,
            exchangeRateSource: fx.source,
            exchangeRateDate: fx.date,
            exchangeRateProvenance: fx.provenance,
          },
        },
        {
          createVersion: existing.status === 'approved',
          reason: `Refreshed FX rate for ${currency}: ${fx.rateToUsd} per USD (${fx.source}).`,
        }
      );
      res.json({
        fx,
        analysis: updated,
        computed: updated ? computeAnalysisBundle(updated) : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'FX refresh failed.' });
    }
  });

  // Regional live market intelligence (Google Search grounded)
  app.post('/api/pi/analyses/:id/refresh-market', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      if (!checkRateLimit(`mkt:${ownerId}`, 12)) {
        res.status(429).json({ error: 'Rate limit reached for market intelligence refresh.' });
        return;
      }
      const existing = await getPiAnalysis(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      const market = await fetchRegionalMarketIntelWithSearch({ analysis: existing });
      const updateMap = new Map(market.priceUpdates.map((p) => [p.requirementId, p]));
      const nextReqs = existing.requirements.map((item) => {
        const up = updateMap.get(item.id);
        if (!up) return item;
        return {
          ...item,
          market: {
            minPrice: up.minPrice,
            avgPrice: up.avgPrice,
            maxPrice: up.maxPrice,
            selectedPrice: item.estimatedUnitPrice,
            transportationCost: item.market?.transportationCost ?? 0,
            taxesPercent: item.market?.taxesPercent ?? 0,
            dutiesPercent: item.market?.dutiesPercent ?? 0,
            importCharges: item.market?.importCharges ?? 0,
            source: up.sourceLabel,
            sourceUrl: up.sourceUrl,
            retrievalDate: market.retrievedAt.slice(0, 10),
            currency: existing.financialAssumptions.currency,
            location: item.location,
            reliability: up.reliability,
            provenance: up.provenance,
          },
        };
      });

      const updated = await updatePiAnalysis(
        existing.id,
        ownerId,
        {
          requirements: nextReqs,
          marketCitations: market.citations,
          marketNotes: market.marketNotes,
          lastMarketRefreshAt: market.retrievedAt,
        },
        { reason: `Refreshed regional market intelligence (${market.citations.length} grounded web sources).` }
      );
      res.json({
        analysis: updated,
        computed: updated ? computeAnalysisBundle(updated) : null,
      });
    } catch (err) {
      const { status, message } = getAiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  // Weather & Location Intelligence (Open-Meteo live forecast + prior-year historical archive + regional synthesis)
  app.post('/api/pi/analyses/:id/refresh-location', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const existing = await getPiAnalysis(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      const b = existing.basicInfo;
      const query = String(
        req.body?.locationQuery || [b.city, b.provinceState, b.country].filter(Boolean).join(', ') || b.location || ''
      ).trim();
      if (!query) {
        res.status(400).json({ error: 'Enter a city or country in Project Info before refreshing location intelligence.' });
        return;
      }

      const weather = await fetchLocationWeatherIntelligence(query, true);
      const weatherText = [
        `Resolved: ${weather.resolvedLocation} (${weather.latitude.toFixed(2)}, ${weather.longitude.toFixed(2)})`,
        weather.shortTermSummary
          ? `14-day Forecast: avg ${weather.shortTermSummary.avgTempC}°C, max ${weather.shortTermSummary.maxTempC}°C, min ${weather.shortTermSummary.minTempC}°C, rain ${weather.shortTermSummary.totalPrecipMm}mm, extreme heat days ${weather.shortTermSummary.extremeHeatDays}, heavy rain days ${weather.shortTermSummary.heavyRainDays}`
          : '14-day forecast unavailable.',
        weather.historicalBaseline
          ? `Historical (${weather.historicalBaseline.periodLabel}): annual avg ${weather.historicalBaseline.annualAvgTempC}°C, rainfall ${weather.historicalBaseline.annualRainfallMm}mm, wettest month ${weather.historicalBaseline.wettestMonth}, hottest month ${weather.historicalBaseline.hottestMonth}, flood risk ${weather.historicalBaseline.floodRiskLevel}`
          : 'Historical archive unavailable.',
      ].join('\n');

      let regional: Awaited<ReturnType<typeof synthesizeLocationContextWithAI>>;
      try {
        regional = await synthesizeLocationContextWithAI(existing, weatherText);
      } catch {
        regional = {
          locationQuery: weather.resolvedLocation,
          regionalConditions: [
            {
              factor: 'Weather & Climate Verified',
              status: weather.historicalBaseline?.floodRiskLevel === 'High' ? 'High Risk' : 'Info',
              impact: `Flood risk: ${weather.historicalBaseline?.floodRiskLevel || 'Unknown'}.`,
              guidance: 'AI regional regulatory synthesis unavailable; review verified weather metrics directly.',
              provenance: 'verified_external',
            },
          ],
          categoryAdaptations: [],
          holidaysAndEvents: ['AI regional synthesis unavailable; verify local holidays manually.'],
          regulations: ['AI regional synthesis unavailable; confirm municipal permits manually.'],
          supplyChainNotes: 'Weather data loaded directly from Open-Meteo. Regional text synthesis skipped due to upstream AI error.',
          sources: [],
        };
      }

      const updated = await updatePiAnalysis(
        existing.id,
        ownerId,
        {
          locationIntel: {
            ...regional,
            weather,
            lastRefreshedAt: new Date().toISOString(),
          },
        },
        { reason: `Refreshed live weather & location intelligence for ${weather.resolvedLocation}.` }
      );
      res.json({
        analysis: updated,
        computed: updated ? computeAnalysisBundle(updated) : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Location & weather refresh failed.' });
    }
  });

  // Generate formal Project Charter
  app.post('/api/pi/analyses/:id/charter', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const updated = await generateAndSaveCharter(req.params.id, ownerId);
      if (!updated) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      res.json({
        analysis: updated,
        computed: computeAnalysisBundle(updated),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Charter generation failed.' });
    }
  });

  // Export Project Charter to PDF / Excel / Word
  app.get('/api/pi/analyses/:id/export-charter/:format', async (req, res) => {
    try {
      const analysis = await getPiAnalysis(req.params.id);
      if (!analysis) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      const bundle = computeAnalysisBundle(analysis);
      const format = String(req.params.format || 'pdf').toLowerCase();

      if (format === 'xlsx' || format === 'excel') {
        const file = await exportCharterToExcel(analysis, bundle);
        res.setHeader('Content-Type', file.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(file.buffer);
        return;
      }
      if (format === 'doc' || format === 'word') {
        const file = await exportCharterToWord(analysis, bundle);
        res.setHeader('Content-Type', file.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(file.buffer);
        return;
      }
      const file = await exportCharterToPdf(analysis, bundle);
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(file.buffer);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Charter export failed.' });
    }
  });

  // Save as Proposal (Draft / Pending Approval)
  app.post('/api/pi/analyses/:id/submit-proposal', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const existing = await getPiAnalysis(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Analysis not found.' });
        return;
      }
      const targetStatus = req.body?.status === 'draft' ? 'draft' : 'pending_approval';
      const updated = await updatePiAnalysis(
        existing.id,
        ownerId,
        {
          status: targetStatus,
        },
        {
          createVersion: true,
          reason:
            targetStatus === 'pending_approval'
              ? 'Submitted proposal snapshot for approval (existing project modules untouched).'
              : 'Saved draft proposal snapshot inside AI Project Intelligence.',
        }
      );
      res.json({
        analysis: updated,
        computed: updated ? computeAnalysisBundle(updated) : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save proposal.' });
    }
  });

  // Approve and Transfer Project into existing Folio Harbor modules (requires explicit confirmation)
  app.post('/api/pi/analyses/:id/approve-transfer', async (req, res) => {
    try {
      const ownerId = getOwnerId(req);
      const confirmed = req.body?.confirmed === true;
      const result = await approveAndTransferAnalysis(req.params.id, ownerId, confirmed);
      res.json({
        ...result,
        computed: computeAnalysisBundle(result.analysis),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Approval & transfer failed.';
      res.status(msg.includes('confirmation') ? 400 : 500).json({ error: msg });
    }
  });
}
