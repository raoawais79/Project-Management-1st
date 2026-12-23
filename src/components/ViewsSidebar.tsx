import {
  BarChart3,
  Calendar,
  ClipboardList,
  Columns3,
  Copy,
  GanttChart,
  Grid3X3,
  LayoutGrid,
  Plus,
  Sparkles,
  Table,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { BaseDef, TableDef, ViewType, WorkspaceView } from '../types/workspace';

interface ViewsSidebarProps {
  base: BaseDef;
  activeTable: TableDef;
  activeView: WorkspaceView;
  onSelectTable: (tableId: string) => void;
  onSelectView: (viewId: string) => void;
  onCreateTable: (name: string) => Promise<void>;
  onOpenAiSchemaModal: () => void;
  onCreateView: (type: ViewType, name: string) => Promise<void>;
  onDuplicateView: (view: WorkspaceView) => Promise<void>;
  onDeleteView: (viewId: string) => Promise<void>;
}

const VIEW_ICON: Record<ViewType, typeof Grid3X3> = {
  grid: Grid3X3,
  kanban: Columns3,
  calendar: Calendar,
  gallery: LayoutGrid,
  dashboard: BarChart3,
  form: ClipboardList,
  gantt: GanttChart,
};

const VIEW_MENU_LABELS: Record<ViewType, string> = {
  grid: 'Grid View',
  kanban: 'Kanban Board',
  calendar: 'Calendar View',
  gantt: 'Gantt Timeline',
  gallery: 'Gallery View',
  dashboard: 'Insights Dashboard',
  form: 'Intake Form',
};

export function ViewsSidebar({
  base,
  activeTable,
  activeView,
  onSelectTable,
  onSelectView,
  onCreateTable,
  onOpenAiSchemaModal,
  onCreateView,
  onDuplicateView,
  onDeleteView,
}: ViewsSidebarProps) {
  const [newTableName, setNewTableName] = useState('');
  const [showNewTableInput, setShowNewTableInput] = useState(false);
  const [showNewViewMenu, setShowNewViewMenu] = useState(false);

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableName.trim()) return;
    await onCreateTable(newTableName.trim());
    setNewTableName('');
    setShowNewTableInput(false);
  };

  const handleQuickCreateView = async (type: ViewType) => {
    const labelMap: Record<ViewType, string> = {
      grid: 'Custom Grid',
      kanban: 'Kanban Board',
      calendar: 'Schedule Calendar',
      gantt: 'Project Gantt',
      gallery: 'Card Gallery',
      dashboard: 'Insights',
      form: 'Intake Form',
    };
    await onCreateView(type, `${labelMap[type]} ${activeTable.views.length + 1}`);
    setShowNewViewMenu(false);
  };

  return (
    <aside className="w-64 shrink-0 m-3 mr-0 rounded-2xl glass-sidebar flex flex-col overflow-hidden">
      {/* Tables Section */}
      <div className="p-3.5 border-b border-white/45 dark:border-white/15">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Tables in Base
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenAiSchemaModal}
              title="Generate table with AI Architect"
              className="p-1 rounded text-blue-600 dark:text-blue-400 hover:bg-white/60 dark:hover:bg-white/10 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowNewTableInput((v) => !v)}
              title="Add blank table"
              className="p-1 rounded text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          {base.tables.map((tbl) => {
            const selected = tbl.id === activeTable.id;
            return (
              <button
                key={tbl.id}
                type="button"
                onClick={() => onSelectTable(tbl.id)}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left text-xs font-medium transition-colors ${
                  selected
                    ? 'bg-white/65 dark:bg-white/18 text-slate-950 dark:text-white border border-white/80 dark:border-white/25 shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/10 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Table className="w-3.5 h-3.5 shrink-0 text-slate-600 dark:text-slate-300" />
                  <span className="truncate">{tbl.name}</span>
                </span>
                <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300 shrink-0 ml-2">
                  {tbl.records.length}
                </span>
              </button>
            );
          })}
        </div>

        {showNewTableInput && (
          <form onSubmit={handleAddTable} className="mt-2 flex items-center gap-1.5">
            <input
              type="text"
              value={newTableName}
              onChange={(e) => setNewTableName(e.target.value)}
              placeholder="Table name..."
              autoFocus
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 shrink-0"
            >
              Add
            </button>
          </form>
        )}
      </div>

      {/* Custom Views Section */}
      <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Saved Views
            </span>
            <button
              type="button"
              onClick={() => setShowNewViewMenu((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline"
            >
              <Plus className="w-3 h-3" />
              <span>New View</span>
            </button>
          </div>

          {showNewViewMenu && (
            <div className="mb-3 p-2 rounded-xl glass-card space-y-1">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 px-1.5 pb-1">
                Select layout type
              </div>
              {(['grid', 'kanban', 'calendar', 'gantt', 'gallery', 'dashboard', 'form'] as ViewType[]).map(
                (vt) => {
                  const Icon = VIEW_ICON[vt];
                  return (
                    <button
                      key={vt}
                      type="button"
                      onClick={() => handleQuickCreateView(vt)}
                      className="w-full flex items-center gap-2 px-2 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/60 dark:hover:bg-white/10 rounded-lg"
                    >
                      <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{VIEW_MENU_LABELS[vt]}</span>
                    </button>
                  );
                }
              )}
            </div>
          )}

          <div className="space-y-1">
            {activeTable.views.map((view) => {
              const Icon = VIEW_ICON[view.type];
              const isSelected = view.id === activeView.id;
              return (
                <div
                  key={view.id}
                  className={`group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-blue-600/15 dark:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-400/45 dark:border-blue-400/35'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/10 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectView(view.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{view.name}</span>
                  </button>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateView(view)}
                      title="Duplicate view"
                      className="p-1 rounded hover:bg-white/70 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {activeTable.views.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteView(view.id)}
                        title="Delete view"
                        className="p-1 rounded hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-white/45 dark:border-white/15 mt-4">
          <button
            type="button"
            onClick={onOpenAiSchemaModal}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl glass-input text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>AI Table Architect</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
