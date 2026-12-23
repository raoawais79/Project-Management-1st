import { AlertTriangle, ExternalLink, Globe, Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type {
  PiProjectAnalysis,
  PiRequirementGroup,
  PiRequirementItem,
} from '../../types/projectIntelligence';
import {
  formatPiCurrency,
  PI_PROVENANCE_META,
  PI_REQUIREMENT_GROUPS,
} from '../../utils/piCatalog';

interface PiRequirementsMarketTabProps {
  analysis: PiProjectAnalysis;
  onSavePatch: (patch: Partial<PiProjectAnalysis>, reason?: string) => Promise<void>;
  onRefreshMarket: () => Promise<void>;
  busyAction: string | null;
}

export function PiRequirementsMarketTab({
  analysis,
  onSavePatch,
  onRefreshMarket,
  busyAction,
}: PiRequirementsMarketTabProps) {
  const curr = analysis.financialAssumptions.currency;
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState<PiRequirementGroup>('materials');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState('unit');
  const [newPrice, setNewPrice] = useState('0');

  const items = analysis.requirements.filter((r) => groupFilter === 'all' || r.group === groupFilter);

  const handleUpdateItem = (id: string, patch: Partial<PiRequirementItem>) => {
    const next = analysis.requirements.map((r) => {
      if (r.id !== id) return r;
      const updated: PiRequirementItem = { ...r, ...patch };
      if ('estimatedUnitPrice' in patch || 'quantity' in patch) {
        updated.totalCost = Math.round(updated.quantity * updated.estimatedUnitPrice * 100) / 100;
        if ('estimatedUnitPrice' in patch && !patch.provenance) {
          updated.provenance = 'user_entered';
        }
      }
      return updated;
    });
    void onSavePatch({ requirements: next });
  };

  const handleAdd = () => {
    if (!newName.trim()) return;
    const qty = Math.max(0, Number(newQty) || 0);
    const price = Math.max(0, Number(newPrice) || 0);
    const item: PiRequirementItem = {
      id: `req_${Date.now().toString(36)}`,
      group: newGroup,
      name: newName.trim(),
      specification: '',
      quantity: qty,
      unit: newUnit.trim() || 'unit',
      estimatedUnitPrice: price,
      totalCost: Math.round(qty * price * 100) / 100,
      supplierOrSource: 'User Entry',
      availability: 'Regional Order',
      location: [analysis.basicInfo.city, analysis.basicInfo.country].filter(Boolean).join(', ') || 'TBD',
      priceDate: new Date().toISOString().slice(0, 10),
      confidence: 'medium',
      provenance: 'user_entered',
    };
    void onSavePatch(
      { requirements: [...analysis.requirements, item] },
      `Added requirement "${item.name}"`
    );
    setNewName('');
    setNewQty('1');
    setNewPrice('0');
  };

  const handleDelete = (id: string) => {
    void onSavePatch(
      { requirements: analysis.requirements.filter((r) => r.id !== id) },
      'Removed requirement item'
    );
  };

  const missingFlags = analysis.requirements.filter((r) => r.isMissingFlag);

  return (
    <div className="space-y-4">
      {/* Regional Live Market Intelligence Bar */}
      <div className="p-4 rounded-2xl glass-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-blue-600" />
              <span>Regional Live Market Intelligence</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Benchmarks pricing, availability, taxes &amp; duties for{' '}
              <strong>
                {[analysis.basicInfo.city, analysis.basicInfo.country].filter(Boolean).join(', ') ||
                  'project location'}
              </strong>{' '}
              using Google Search grounding. Every source is labeled honestly by data provenance.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction === 'market'}
            onClick={() => void onRefreshMarket()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60"
          >
            {busyAction === 'market' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Globe className="w-3.5 h-3.5" />
            )}
            <span>Refresh Live Market Prices</span>
          </button>
        </div>

        {/* Provenance Legend */}
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(PI_PROVENANCE_META).map(([key, meta]) => (
            <span
              key={key}
              className={`text-[10px] font-medium px-2 py-0.5 rounded border ${meta.className}`}
            >
              {meta.label}
            </span>
          ))}
        </div>

        {analysis.marketNotes && (
          <div className="p-3 rounded-xl bg-white/35 dark:bg-white/5 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-52 overflow-y-auto">
            {analysis.marketNotes}
          </div>
        )}

        {analysis.marketCitations.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Grounded Sources ({analysis.marketCitations.length})
              {analysis.lastMarketRefreshAt ? ` · Refreshed ${analysis.lastMarketRefreshAt.slice(0, 16).replace('T', ' ')}` : ''}
            </div>
            <div className="flex flex-wrap gap-2">
              {analysis.marketCitations.map((c, idx) => (
                <a
                  key={`${c.url}_${idx}`}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-white/45 dark:bg-white/10 text-blue-700 dark:text-blue-300 hover:underline max-w-[260px] truncate"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span className="truncate">{c.title || c.url}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Missing requirement warnings */}
      {missingFlags.length > 0 && (
        <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-200 text-xs space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Missing or Unverified Requirements Flagged ({missingFlags.length})</span>
          </div>
          {missingFlags.map((m) => (
            <div key={m.id}>
              • <strong>{m.name}:</strong> {m.missingReason || 'Verify specification and supplier quote before approval.'}
            </div>
          ))}
        </div>
      )}

      {/* Filter & Add Item */}
      <div className="p-4 rounded-2xl glass-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Universal Requirements &amp; Bill of Quantities ({items.length})
            </h3>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-2.5 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            >
              <option value="all" className="text-slate-900">All 18 Groups</option>
              {PI_REQUIREMENT_GROUPS.map((g) => (
                <option key={g.key} value={g.key} className="text-slate-900">
                  {g.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Editable Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/40 dark:border-white/15 text-left text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-2">Group</th>
                <th className="py-2 px-2">Item &amp; Spec</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2">Unit</th>
                <th className="py-2 px-2 text-right">Unit Price ({curr})</th>
                <th className="py-2 px-2 text-right">Total</th>
                <th className="py-2 px-2">Market Range</th>
                <th className="py-2 px-2">Provenance</th>
                <th className="py-2 pl-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/25 dark:divide-white/10">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No requirements in this filter. Add a line item below or run AI Generation.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const prov = PI_PROVENANCE_META[item.provenance] || PI_PROVENANCE_META.estimated_market;
                  return (
                    <tr key={item.id} className="hover:bg-white/20 dark:hover:bg-white/5 align-top">
                      <td className="py-2 pr-2 whitespace-nowrap capitalize text-slate-600 dark:text-slate-300">
                        {item.group.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2 px-2 min-w-[200px]">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => handleUpdateItem(item.id, { name: e.target.value })}
                          className="w-full px-2 py-1 text-xs rounded glass-input font-medium text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={item.specification}
                          onChange={(e) => handleUpdateItem(item.id, { specification: e.target.value })}
                          placeholder="Specification / grade"
                          className="w-full mt-1 px-2 py-0.5 text-[11px] rounded bg-white/25 dark:bg-white/5 text-slate-600 dark:text-slate-300"
                        />
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {item.supplierOrSource} · {item.availability} · {item.priceDate}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={item.quantity}
                          onChange={(e) => handleUpdateItem(item.id, { quantity: Number(e.target.value) || 0 })}
                          className="w-20 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={item.unit}
                          onChange={(e) => handleUpdateItem(item.id, { unit: e.target.value })}
                          className="w-16 px-2 py-1 text-xs rounded glass-input text-slate-900 dark:text-white"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.estimatedUnitPrice}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { estimatedUnitPrice: Number(e.target.value) || 0 })
                          }
                          className="w-24 px-2 py-1 text-xs text-right rounded glass-input tabular-nums text-slate-900 dark:text-white"
                        />
                      </td>
                      <td className="py-2 px-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                        {formatPiCurrency(item.totalCost, curr)}
                      </td>
                      <td className="py-2 px-2 text-[10px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {item.market ? (
                          <div>
                            <div>Min {formatPiCurrency(item.market.minPrice, curr)}</div>
                            <div>Avg {formatPiCurrency(item.market.avgPrice, curr)}</div>
                            <div>Max {formatPiCurrency(item.market.maxPrice, curr)}</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Not benchmarked</span>
                        )}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${prov.className}`}>
                          {prov.short}
                        </span>
                      </td>
                      <td className="py-2 pl-2">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Quick add row */}
        <div className="pt-3 border-t border-white/30 dark:border-white/10 flex flex-wrap items-center gap-2">
          <select
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value as PiRequirementGroup)}
            className="px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          >
            {PI_REQUIREMENT_GROUPS.map((g) => (
              <option key={g.key} value={g.key} className="text-slate-900">
                {g.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Item name"
            className="flex-1 min-w-[160px] px-3 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={0}
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            placeholder="Qty"
            className="w-20 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value)}
            placeholder="Unit"
            className="w-20 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={0}
            step="0.01"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            placeholder={`Unit price (${curr})`}
            className="w-28 px-2.5 py-1.5 text-xs rounded-lg glass-input tabular-nums text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Item</span>
          </button>
        </div>
      </div>
    </div>
  );
}
