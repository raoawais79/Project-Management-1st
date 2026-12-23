import { Bookmark, FolderPlus, Plus, Star, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  DynamicFilterField,
  FilterGroup,
  FilterOperator,
  FilterRule,
  SavedFilterPreset,
} from '../types/workspace';
import { api } from '../utils/api';
import {
  FILTER_OPERATOR_LABELS,
  countFilterConditions,
  createFilterGroup,
  createFilterRule,
  getOperatorsForKind,
} from '../utils/filterEngine';

interface SmartFilterBuilderProps {
  fields: DynamicFilterField[];
  value: FilterGroup;
  onChange: (next: FilterGroup) => void;
  scopeKey?: string; // When provided, enables user-specific Saved Filter presets
  activePresetId?: string;
  onPresetApplied?: (preset: SavedFilterPreset | null) => void;
  compact?: boolean;
}

function FilterGroupEditor({
  group,
  fields,
  depth,
  onChange,
  onRemove,
}: {
  group: FilterGroup;
  fields: DynamicFilterField[];
  depth: number;
  onChange: (next: FilterGroup) => void;
  onRemove?: () => void;
}) {
  const firstField = fields[0];

  const updateRule = (ruleId: string, patch: Partial<FilterRule>) => {
    onChange({
      ...group,
      rules: group.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    });
  };

  const removeRule = (ruleId: string) => {
    onChange({
      ...group,
      rules: group.rules.filter((r) => r.id !== ruleId),
    });
  };

  const addRule = () => {
    if (!firstField) return;
    const ops = getOperatorsForKind(firstField.kind);
    onChange({
      ...group,
      rules: [...group.rules, createFilterRule(firstField.id, ops[0])],
    });
  };

  const addSubGroup = () => {
    if (depth >= 2) return;
    const sub = createFilterGroup(group.conjunction === 'and' ? 'or' : 'and');
    if (firstField) {
      sub.rules.push(createFilterRule(firstField.id, getOperatorsForKind(firstField.kind)[0]));
    }
    onChange({
      ...group,
      groups: [...group.groups, sub],
    });
  };

  const updateSubGroup = (subId: string, nextSub: FilterGroup) => {
    onChange({
      ...group,
      groups: group.groups.map((g) => (g.id === subId ? nextSub : g)),
    });
  };

  const removeSubGroup = (subId: string) => {
    onChange({
      ...group,
      groups: group.groups.filter((g) => g.id !== subId),
    });
  };

  return (
    <div
      className={`space-y-2 ${
        depth > 0
          ? 'pl-3 ml-2 border-l-2 border-blue-500/40 dark:border-blue-400/40 pt-1 pb-1'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-medium">{depth === 0 ? 'Match' : 'Group:'}</span>
          <select
            value={group.conjunction}
            onChange={(e) =>
              onChange({ ...group, conjunction: e.target.value as 'and' | 'or' })
            }
            className="px-2 py-1 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          >
            <option value="and" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
              ALL conditions (AND)
            </option>
            <option value="or" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
              ANY condition (OR)
            </option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addRule}
            disabled={!firstField}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/12 disabled:opacity-50"
          >
            <Plus className="w-3 h-3" />
            <span>Condition</span>
          </button>
          {depth < 2 && (
            <button
              type="button"
              onClick={addSubGroup}
              disabled={!firstField}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/12 disabled:opacity-50"
            >
              <FolderPlus className="w-3 h-3" />
              <span>Nested Group</span>
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              title="Remove group"
              className="p-1 rounded text-slate-500 hover:text-rose-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {group.rules.length === 0 && group.groups.length === 0 && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 py-1">
          No conditions in this group. Add a condition or nested AND/OR group.
        </div>
      )}

      {group.rules.map((rule) => {
        const field = fields.find((f) => f.id === rule.fieldId) || fields[0];
        const operators = field ? getOperatorsForKind(field.kind) : (['contains', 'equals'] as FilterOperator[]);
        const hideValue = rule.operator === 'is_empty' || rule.operator === 'is_not_empty';
        const isBetween = rule.operator === 'between';
        const inputType =
          field?.kind === 'date'
            ? 'date'
            : field?.kind === 'number' || field?.kind === 'currency'
              ? 'number'
              : 'text';

        return (
          <div key={rule.id} className="flex flex-wrap items-center gap-2">
            <select
              value={rule.fieldId}
              onChange={(e) => {
                const nextField = fields.find((f) => f.id === e.target.value);
                const nextOps = nextField ? getOperatorsForKind(nextField.kind) : operators;
                updateRule(rule.id, {
                  fieldId: e.target.value,
                  operator: nextOps.includes(rule.operator) ? rule.operator : nextOps[0],
                  value: '',
                  valueTo: '',
                });
              }}
              className="px-2 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white max-w-[170px]"
            >
              {fields.map((f) => (
                <option
                  key={f.id}
                  value={f.id}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {f.label}
                </option>
              ))}
            </select>

            <select
              value={rule.operator}
              onChange={(e) =>
                updateRule(rule.id, { operator: e.target.value as FilterOperator })
              }
              className="px-2 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
            >
              {operators.map((op) => (
                <option
                  key={op}
                  value={op}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {FILTER_OPERATOR_LABELS[op]}
                </option>
              ))}
            </select>

            {!hideValue && field?.kind === 'select' && field.options && field.options.length > 0 && !isBetween ? (
              <select
                value={rule.value}
                onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                className="px-2 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white min-w-[140px]"
              >
                <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  Any value...
                </option>
                {field.options.map((opt) => (
                  <option
                    key={opt}
                    value={opt}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {opt}
                  </option>
                ))}
              </select>
            ) : !hideValue && field?.kind === 'boolean' ? (
              <select
                value={rule.value}
                onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                className="px-2 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white"
              >
                <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  Select...
                </option>
                <option value="true" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  Yes / True
                </option>
                <option value="false" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  No / False
                </option>
              </select>
            ) : !hideValue ? (
              <div className="flex items-center gap-1.5">
                <input
                  type={inputType}
                  value={rule.value}
                  onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                  placeholder={isBetween ? 'From...' : 'Value...'}
                  className="px-2.5 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 w-36"
                />
                {isBetween && (
                  <>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">and</span>
                    <input
                      type={inputType}
                      value={rule.valueTo || ''}
                      onChange={(e) => updateRule(rule.id, { valueTo: e.target.value })}
                      placeholder="To..."
                      className="px-2.5 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 w-36"
                    />
                  </>
                )}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => removeRule(rule.id)}
              aria-label="Remove condition"
              className="p-1 text-slate-500 hover:text-rose-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}

      {group.groups.map((sub) => (
        <FilterGroupEditor
          key={sub.id}
          group={sub}
          fields={fields}
          depth={depth + 1}
          onChange={(nextSub) => updateSubGroup(sub.id, nextSub)}
          onRemove={() => removeSubGroup(sub.id)}
        />
      ))}
    </div>
  );
}

export function SmartFilterBuilder({
  fields,
  value,
  onChange,
  scopeKey,
  activePresetId,
  onPresetApplied,
  compact = false,
}: SmartFilterBuilderProps) {
  const [presets, setPresets] = useState<SavedFilterPreset[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [setAsDefault, setSetAsDefault] = useState(false);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPresets = useCallback(async () => {
    if (!scopeKey) return;
    try {
      const items = await api.get<SavedFilterPreset[]>(
        `/api/saved-filters?scopeKey=${encodeURIComponent(scopeKey)}`
      );
      setPresets(items);
    } catch {
      // fail gracefully without blocking filtering
    }
  }, [scopeKey]);

  useEffect(() => {
    void loadPresets();
  }, [loadPresets]);

  const handleSavePreset = async () => {
    if (!scopeKey || !presetName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const saved = await api.post<SavedFilterPreset>('/api/saved-filters', {
        ...(editingPresetId ? { id: editingPresetId } : {}),
        name: presetName.trim(),
        scopeKey,
        filterGroup: value,
        isDefault: setAsDefault,
      });
      await loadPresets();
      onPresetApplied?.(saved);
      setSaveOpen(false);
      setPresetName('');
      setSetAsDefault(false);
      setEditingPresetId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save filter.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePreset = async (id: string) => {
    try {
      await api.delete(`/api/saved-filters/${id}`);
      await loadPresets();
      if (activePresetId === id) {
        onPresetApplied?.(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete filter.');
    }
  };

  const handleSetDefault = async (preset: SavedFilterPreset) => {
    try {
      await api.post('/api/saved-filters', {
        id: preset.id,
        name: preset.name,
        scopeKey: preset.scopeKey,
        filterGroup: preset.filterGroup,
        isDefault: !preset.isDefault,
      });
      await loadPresets();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update default filter.');
    }
  };

  const totalConds = countFilterConditions(value);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {/* Saved Filters Row */}
      {scopeKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/35 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 mr-1">
              <Bookmark className="w-3 h-3" />
              Saved:
            </span>
            {presets.length === 0 ? (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                No saved filters yet
              </span>
            ) : (
              presets.map((p) => {
                const isSelected = activePresetId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg text-[11px] font-medium border transition-colors ${
                      isSelected
                        ? 'bg-blue-600/18 border-blue-500/50 text-blue-800 dark:text-blue-200'
                        : 'bg-white/40 dark:bg-white/8 border-white/50 dark:border-white/15 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onChange(p.filterGroup);
                        onPresetApplied?.(p);
                      }}
                      className="hover:underline"
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSetDefault(p)}
                      title={p.isDefault ? 'Default filter' : 'Set as default'}
                      className={`p-0.5 rounded ${
                        p.isDefault ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`w-2.5 h-2.5 ${p.isDefault ? 'fill-amber-500' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPresetId(p.id);
                        setPresetName(p.name);
                        setSetAsDefault(Boolean(p.isDefault));
                        setSaveOpen(true);
                      }}
                      title="Edit filter name/default"
                      className="text-[10px] px-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePreset(p.id)}
                      title="Delete saved filter"
                      className="p-0.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-2">
            {totalConds > 0 && (
              <button
                type="button"
                onClick={() => {
                  onChange(createFilterGroup('and'));
                  onPresetApplied?.(null);
                }}
                className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingPresetId(null);
                setPresetName('');
                setSaveOpen((o) => !o);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700"
            >
              <Bookmark className="w-3 h-3" />
              <span>Save Filter</span>
            </button>
          </div>
        </div>
      )}

      {saveOpen && (
        <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white/45 dark:bg-white/6 border border-white/50 dark:border-white/15">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Filter preset name (e.g. High-Priority Q4)"
            className="px-2.5 py-1 text-xs rounded-lg glass-input text-slate-900 dark:text-white flex-1 min-w-[180px]"
          />
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={setAsDefault}
              onChange={(e) => setSetAsDefault(e.target.checked)}
              className="rounded border-slate-400"
            />
            Default for me
          </label>
          <button
            type="button"
            disabled={busy || !presetName.trim()}
            onClick={() => void handleSavePreset()}
            className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-semibold disabled:opacity-50"
          >
            {busy ? 'Saving...' : editingPresetId ? 'Update' : 'Save'}
          </button>
          <button
            type="button"
            onClick={() => setSaveOpen(false)}
            className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
          >
            Cancel
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="text-[11px] text-rose-700 dark:text-rose-300">{errorMsg}</div>
      )}

      <FilterGroupEditor
        group={value}
        fields={fields}
        depth={0}
        onChange={onChange}
      />
    </div>
  );
}
