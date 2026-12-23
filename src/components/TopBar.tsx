import type { User } from 'firebase/auth';
import { ChevronDown, LogIn, LogOut, MessageSquare, Plus, Table2 } from 'lucide-react';
import type {
  BaseDef,
  UserPreferences,
  WorkspaceRiskAssessmentResponse,
} from '../types/workspace';
import { GlobalExportButton } from './GlobalExportButton';
import { RiskAlertIndicator } from './RiskAlertIndicator';

export type AppSection =
  | 'workspace'
  | 'project-suite'
  | 'reports'
  | 'automations'
  | 'ai-studio'
  | 'preferences';

interface TopBarProps {
  preferences: UserPreferences;
  bases: BaseDef[];
  activeBase: BaseDef;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onSelectBase: (baseId: string) => void;
  onOpenNewBaseModal: () => void;
  onToggleChat: () => void;
  chatOpen: boolean;
  user: User | null;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  riskAssessment: WorkspaceRiskAssessmentResponse | null;
  riskDrawerOpen: boolean;
  onToggleRiskDrawer: () => void;
}

export function TopBar({
  preferences,
  bases,
  activeBase,
  activeSection,
  onSelectSection,
  onSelectBase,
  onOpenNewBaseModal,
  onToggleChat,
  chatOpen,
  user,
  authBusy,
  onSignIn,
  onSignOut,
  riskAssessment,
  riskDrawerOpen,
  onToggleRiskDrawer,
}: TopBarProps) {
  const navItems: Array<{ id: AppSection; label: string }> = [
    { id: 'workspace', label: 'Workspace' },
    { id: 'project-suite', label: 'Project Suite' },
    { id: 'reports', label: 'Reports & AI' },
    { id: 'automations', label: 'Automations' },
    { id: 'ai-studio', label: 'AI Studio' },
    { id: 'preferences', label: 'Preferences' },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-white/45 dark:border-white/15 bg-white/25 dark:bg-white/5 px-5 flex items-center justify-between gap-8">
      {/* Zone 1: Brand + Base Switcher */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={() => onSelectSection('workspace')}
          className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md px-1 py-0.5"
        >
          <span className="w-6 h-6 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Table2 className="w-3.5 h-3.5" />
          </span>
          <span>{preferences.workspaceBrandName || 'Folio Harbor'}</span>
        </button>

        <span className="text-slate-500/70 dark:text-white/30 select-none" aria-hidden="true">
          /
        </span>

        <div className="relative flex items-center">
          <select
            aria-label="Switch active base"
            value={activeBase.id}
            onChange={(e) => {
              onSelectBase(e.target.value);
              onSelectSection('workspace');
            }}
            className="appearance-none glass-input rounded-lg pl-2.5 pr-7 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-white/80 dark:hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer max-w-[190px] truncate"
          >
            {bases.map((b) => (
              <option key={b.id} value={b.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                {b.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 pointer-events-none absolute right-2" />
        </div>

        <button
          type="button"
          onClick={onOpenNewBaseModal}
          title="Create new base"
          className="p-1.5 rounded-lg glass-input text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Zone 2: Primary Navigation Links */}
      <nav aria-label="Primary navigation" className="flex items-center gap-6 overflow-x-auto">
        {navItems.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                active
                  ? 'text-slate-950 dark:text-white font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Global Export, Account & Primary Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <GlobalExportButton variant="topbar" />
        {user ? (
          <div className="inline-flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg glass-input shrink-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account'}
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="hidden lg:inline text-xs font-medium text-slate-900 dark:text-slate-100 max-w-[110px] truncate">
              {user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account'}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              title="Sign out"
              className="p-1 rounded hover:bg-white/60 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{authBusy ? 'Signing in...' : 'Sign in'}</span>
          </button>
        )}

        <RiskAlertIndicator
          assessment={riskAssessment}
          open={riskDrawerOpen}
          onClick={onToggleRiskDrawer}
        />

        <button
          type="button"
          onClick={onToggleChat}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            chatOpen
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>AI Assistant</span>
        </button>
      </div>
    </header>
  );
}
