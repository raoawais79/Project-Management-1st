import {
  ArrowUpDown,
  ChevronDown,
  EyeOff,
  FilePlus2,
  Filter,
  Layers,
  Pencil,
  Plus,
  Rows3,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  FieldDef,
  FilterGroup,
  RecordTemplate,
  RowDensity,
  SortRule,
  WorkspaceView,
} from '../types/workspace';
import {
  countFilterConditions,
  fieldDefsToDynamicFields,
  normalizeToFilterGroup,
} from '../utils/filterEngine';
import { GlobalExportButton } from './GlobalExportButton';
import { SmartFilterBuilder } from './SmartFilterBuilder';

interface ViewToolbarProps {
  tableName: string;
  fields: FieldDef[];
  templates: RecordTemplate[];
  activeView: WorkspaceView;
  searchQuery: string;
  filteredCount: number;
  totalCount: number;
  onSearchChange: (q: string) => void;
  onUpdateView: (patch: Partial<WorkspaceView>) => Promise<void>;
  onAddRecord: () => Promise<void>;
  onUseTemplate: (template: RecordTemplate) => Promise<void>;
  onOpenNewTemplate: () => void;
  onEditTemplate: (template: RecordTemplate) => void;
  onDeleteTemplate: (templateId: string) => Promise<void>;
  onOpenAddField: () => void;
  onExportCsv?: () => void;
  onImportCsv: (file: File) => Promise<void>;
  onRunAllAiFields: () => Promise<void>;
  aiRunningAll: boolean;
  preferredExportDatasetId?: string;
  selectedCount?: number;
  onClearSelection?: () => void;
}

export function ViewToolbar({
  tableName,
  fields,
  templates,
  activeView,
  searchQuery,
  filteredCount,
  totalCount,
  onSearchChange,
  onUpdateView,
  onAddRecord,
  onUseTemplate,
  onOpenNewTemplate,
  onEditTemplate,
  onDeleteTemplate,
  onOpenAddField,
  onImportCsv,
  onRunAllAiFields,
  aiRunningAll,
  preferredExportDatasetId,
  selectedCount = 0,
  onClearSelection,
}: ViewToolbarProps) {
  const [openPanel, setOpenPanel] = useState<
    'filter' | 'sort' | 'group' | 'fields' | 'templates' | null
  >(null);
  const [showNewRecordMenu, setShowNewRecordMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasAiField = fields.some((f) => f.type === 'ai');

  const togglePanel = (
    panel: 'filter' | 'sort' | 'group' | 'fields' | 'templates'
  ) => {
    setShowNewRecordMenu(false);
    setOpenPanel((cur) => (cur === panel ? null : panel));
  };

  const dynamicFields = fieldDefsToDynamicFields(fields);
  const currentFilterGroup = normalizeToFilterGroup(
    activeView.filterGroup,
    activeView.filters,
    activeView.filterConjunction
  );
  const activeFilterCount = countFilterConditions(currentFilterGroup);

  const handleFilterGroupChange = (nextGroup: FilterGroup) => {
    onUpdateView({
      filterGroup: nextGroup,
      filterConjunction: nextGroup.conjunction,
      filters: nextGroup.rules,
    });
  };

  const addSortRule = () => {
    const firstField = fields[0];
    if (!firstField) return;
    const newSort: SortRule = {
      id: `srt_${Date.now()}`,
      fieldId: firstField.id,
      direction: 'asc',
    };
    onUpdateView({ sorts: [...activeView.sorts, newSort] });
  };

  const toggleFieldVisibility = (fieldId: string) => {
    const hidden = new Set(activeView.hiddenFieldIds);
    if (hidden.has(fieldId)) {
      hidden.delete(fieldId);
    } else {
      hidden.add(fieldId);
    }
    onUpdateView({ hiddenFieldIds: Array.from(hidden) });
  };

  const cycleDensity = () => {
    const order: RowDensity[] = ['compact', 'standard', 'tall'];
    const next = order[(order.indexOf(activeView.rowDensity) + 1) % order.length];
    onUpdateView({ rowDensity: next });
  };

  const isFormView = activeView.type === 'form';

  return (
    <div className="relative z-20 border-b border-white/45 dark:border-white/15 bg-white/20 dark:bg-white/4 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-semibold text-slate-950 dark:text-white mr-2 whitespace-nowrap">
          {activeView.name}
        </span>
        <span className="text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap mr-2">
          {isFormView
            ? `Intake form for ${tableName}`
            : `${filteredCount} of ${totalCount} records in ${tableName}`}
        </span>
        {!isFormView && selectedCount > 0 && (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 text-[11px] font-medium tabular-nums">
            <span>{selectedCount} selected</span>
            {onClearSelection && (
              <button
                type="button"
                onClick={onClearSelection}
                className="hover:text-blue-950 dark:hover:text-white"
                aria-label="Clear selection"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        )}

        {!isFormView && (
          <>
            {/* Filter Button */}
            <button
              type="button"
              onClick={() => togglePanel('filter')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeFilterCount > 0 || openPanel === 'filter'
                  ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-400/50 dark:border-blue-400/35'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 border border-transparent'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {/* Sort Button */}
            <button
              type="button"
              onClick={() => togglePanel('sort')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeView.sorts.length > 0 || openPanel === 'sort'
                  ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-400/50 dark:border-blue-400/35'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 border border-transparent'
              }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Sort{activeView.sorts.length > 0 ? ` (${activeView.sorts.length})` : ''}</span>
            </button>
          </>
        )}

        {/* Group Button */}
        {activeView.type === 'grid' && (
          <button
            type="button"
            onClick={() => togglePanel('group')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              activeView.groupByFieldId || openPanel === 'group'
                ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-400/50 dark:border-blue-400/35'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 border border-transparent'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Group</span>
          </button>
        )}

        {/* Hide Fields */}
        <button
          type="button"
          onClick={() => togglePanel('fields')}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
            activeView.hiddenFieldIds.length > 0 || openPanel === 'fields'
              ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-400/50 dark:border-blue-400/35'
              : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 border border-transparent'
          }`}
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span>
            Fields{activeView.hiddenFieldIds.length > 0 ? ` (${activeView.hiddenFieldIds.length} hidden)` : ''}
          </span>
        </button>

        {!isFormView && (
          /* Record Templates Button */
          <button
            type="button"
            onClick={() => togglePanel('templates')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              openPanel === 'templates'
                ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-400/50 dark:border-blue-400/35'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 border border-transparent'
            }`}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Templates{templates.length > 0 ? ` (${templates.length})` : ''}</span>
          </button>
        )}

        {/* Density Toggle */}
        {activeView.type === 'grid' && (
          <button
            type="button"
            onClick={cycleDensity}
            title={`Row height: ${activeView.rowDensity}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 capitalize whitespace-nowrap"
          >
            <Rows3 className="w-3.5 h-3.5" />
            <span>{activeView.rowDensity}</span>
          </button>
        )}
      </div>

      {/* Right Toolbar Actions */}
      <div className="flex items-center gap-2">
        {!isFormView && (
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Find in view..."
                className="pl-8 pr-7 py-1.5 w-44 text-xs rounded-full glass-input text-slate-900 dark:text-white placeholder:text-slate-600 dark:placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {hasAiField && (
              <button
                type="button"
                disabled={aiRunningAll}
                onClick={onRunAllAiFields}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{aiRunningAll ? 'Enriching...' : 'Run AI Fields'}</span>
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  await onImportCsv(file);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Import CSV rows"
              className="p-1.5 rounded-lg glass-input text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
            <GlobalExportButton
              preferredDatasetId={preferredExportDatasetId}
              variant="toolbar"
              label={selectedCount > 0 ? `Export (${selectedCount})` : 'Export'}
            />
          </>
        )}

        <button
          type="button"
          onClick={onOpenAddField}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Field</span>
        </button>

        {!isFormView && (
          /* Split New Record + From Template Button */
          <div className="relative inline-flex items-center">
            <button
              type="button"
              onClick={onAddRecord}
              className="inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 rounded-l-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Record</span>
            </button>
            <button
              type="button"
              onClick={() => setShowNewRecordMenu((v) => !v)}
              aria-label="Create record from template"
              className="px-1.5 py-1.5 rounded-r-lg border-l border-slate-700 dark:border-slate-300 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {showNewRecordMenu && (
              <div className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-xl glass-card py-1.5">
                <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                  Create from Template
                </div>
                {templates.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-slate-500">
                    No templates defined for this table yet.
                  </div>
                ) : (
                  templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={async () => {
                        setShowNewRecordMenu(false);
                        await onUseTemplate(tpl);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-white/80 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {tpl.name}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {Object.keys(tpl.cells).length} fields
                      </span>
                    </button>
                  ))
                )}
                <div className="mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800 px-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewRecordMenu(false);
                      onOpenNewTemplate();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50/80 dark:hover:bg-blue-950/50 flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Define New Template</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Popover Panels */}
      {openPanel === 'filter' && (
        <div className="w-full pt-3 mt-1 border-t border-white/40 dark:border-white/12">
          <SmartFilterBuilder
            fields={dynamicFields}
            value={currentFilterGroup}
            onChange={handleFilterGroupChange}
            scopeKey={`table:${activeView.tableId}`}
            activePresetId={activeView.activeSavedFilterId}
            onPresetApplied={(preset) =>
              onUpdateView({ activeSavedFilterId: preset?.id })
            }
          />
        </div>
      )}

      {openPanel === 'sort' && (
        <div className="w-full pt-3 mt-1 border-t border-slate-200/70 dark:border-slate-800 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Sort records by</span>
            <button
              type="button"
              onClick={addSortRule}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              + Add sort rule
            </button>
          </div>
          {activeView.sorts.length === 0 ? (
            <div className="text-xs text-slate-400 py-1">No sort rules applied.</div>
          ) : (
            <div className="space-y-1.5">
              {activeView.sorts.map((sort) => (
                <div key={sort.id} className="flex items-center gap-2">
                  <select
                    value={sort.fieldId}
                    onChange={(e) =>
                      onUpdateView({
                        sorts: activeView.sorts.map((s) =>
                          s.id === sort.id ? { ...s, fieldId: e.target.value } : s
                        ),
                      })
                    }
                    className="px-2 py-1 text-xs rounded border border-slate-200/80 dark:border-slate-700 bg-white/75 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  >
                    {fields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sort.direction}
                    onChange={(e) =>
                      onUpdateView({
                        sorts: activeView.sorts.map((s) =>
                          s.id === sort.id
                            ? { ...s, direction: e.target.value as 'asc' | 'desc' }
                            : s
                        ),
                      })
                    }
                    className="px-2 py-1 text-xs rounded border border-slate-200/80 dark:border-slate-700 bg-white/75 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  >
                    <option value="asc">Ascending (A-Z / 0-9)</option>
                    <option value="desc">Descending (Z-A / 9-0)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateView({
                        sorts: activeView.sorts.filter((s) => s.id !== sort.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {openPanel === 'group' && (
        <div className="w-full pt-3 mt-1 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-3">
          <span className="text-xs font-medium text-slate-500">Group rows by field:</span>
          <select
            value={activeView.groupByFieldId || ''}
            onChange={(e) =>
              onUpdateView({ groupByFieldId: e.target.value ? e.target.value : null })
            }
            className="px-2.5 py-1 text-xs rounded border border-slate-200/80 dark:border-slate-700 bg-white/75 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="">None (Flat list)</option>
            {fields
              .filter((f) => f.type === 'singleSelect' || f.type === 'checkbox' || f.type === 'text')
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
        </div>
      )}

      {openPanel === 'fields' && (
        <div className="w-full pt-3 mt-1 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap gap-2">
          {fields.map((f) => {
            const visible = !activeView.hiddenFieldIds.includes(f.id);
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => toggleFieldVisibility(f.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                  visible
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white/70 dark:bg-slate-900 text-slate-500 border-slate-200/80 dark:border-slate-800'
                }`}
              >
                {f.name}
              </button>
            );
          })}
        </div>
      )}

      {openPanel === 'templates' && (
        <div className="w-full pt-3 mt-1 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Record Templates for {tableName}
              </span>
              <p className="text-[11px] text-slate-500">
                Pre-fill common field combinations when creating new entries.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenNewTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Template</span>
            </button>
          </div>

          {templates.length === 0 ? (
            <div className="py-4 px-4 rounded-md border border-dashed border-slate-200/80 dark:border-slate-800 bg-white/40 dark:bg-transparent text-xs text-slate-500 flex items-center justify-between">
              <span>No record templates created yet for {tableName}.</span>
              <button
                type="button"
                onClick={onOpenNewTemplate}
                className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
              >
                Create your first template
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {templates.map((tpl) => {
                const filledCount = Object.keys(tpl.cells).length;
                return (
                  <div
                    key={tpl.id}
                    className="p-3.5 rounded-2xl glass-card flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {tpl.name}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                          {filledCount} fields
                        </span>
                      </div>
                      {tpl.description && (
                        <p className="text-[11px] text-slate-500 line-clamp-2">
                          {tpl.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => onUseTemplate(tpl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Use Template</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTemplate(tpl)}
                          title="Edit template"
                          className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTemplate(tpl.id)}
                          title="Delete template"
                          className="p-1.5 rounded text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
