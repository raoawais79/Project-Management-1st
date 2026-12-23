import type { User } from 'firebase/auth';
import { Check, Cloud, Cpu, Download, LogIn, LogOut, Palette, ShieldCheck, Upload, User as UserIcon } from 'lucide-react';
import { useState } from 'react';
import type {
  AIModelId,
  AssistantPersona,
  RowDensity,
  UserPreferences,
} from '../types/workspace';

interface PreferencesViewProps {
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  user: User | null;
  authBusy: boolean;
  cloudBusy: boolean;
  cloudNotice: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onPushCloud: () => Promise<void>;
  onPullCloud: () => Promise<void>;
}

const MODELS: Array<{
  id: AIModelId;
  label: string;
  tier: string;
  description: string;
}> = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Default)',
    tier: 'Standard / Free-Tier Ready',
    description: 'Balanced reasoning and speed for chat, schemas, formulas, and automations.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    tier: 'Ultra-Fast / Free-Tier Ready',
    description: 'Lowest-latency classification and rapid batch field enrichment.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (High Thinking)',
    tier: 'Requires Paid API Key',
    description: 'Maximum deep reasoning depth with ThinkingLevel.HIGH for complex analysis.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    tier: 'Requires Paid API Key',
    description: 'Advanced interactive multi-step workspace workflows and complex formulas.',
  },
];

export function PreferencesView({
  preferences,
  onSavePreferences,
  user,
  authBusy,
  cloudBusy,
  cloudNotice,
  onSignIn,
  onSignOut,
  onPushCloud,
  onPullCloud,
}: PreferencesViewProps) {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSavePreferences(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-transparent p-6">
      <form onSubmit={handleSubmit} className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              User Preferences & AI Configuration
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Customize workspace branding, appearance, grid defaults, and Gemini AI routing.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
            >
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </div>

        {/* Cloud Sync & Google Account */}
        <section className="rounded-2xl glass-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2>Firebase Cloud Sync</h2>
            </div>
            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy || cloudBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}
          </div>

          {user ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Signed in as <span className="font-semibold text-slate-900 dark:text-white">{user.email}</span>. Changes to your bases, tables, records, Project Suite, automations, and preferences sync to your private Firestore database.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onPushCloud}
                  disabled={cloudBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {cloudBusy ? 'Syncing...' : 'Sync Workspace to Cloud'}
                </button>
                <button
                  type="button"
                  onClick={onPullCloud}
                  disabled={cloudBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Pull Latest from Cloud
                </button>
                {cloudNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <Check className="w-3.5 h-3.5" />
                    {cloudNotice}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with Google to save your bases, tables, Project Suite documents, automations, and preferences privately to Cloud Firestore across devices.
            </p>
          )}
        </section>

        {/* Profile & White-Label Branding */}
        <section className="rounded-2xl glass-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <UserIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2>Workspace Identity & Profile</h2>
          </div>

          <div className="flex items-center gap-4 pb-2">
            <img
              src={draft.avatarUrl}
              alt={draft.ownerName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-full object-cover border border-white/70 dark:border-white/25 bg-white/40"
            />
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <div className="font-semibold text-slate-900 dark:text-white">
                {draft.ownerName}
              </div>
              <div>{draft.ownerEmail}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Workspace Brand Name
              </label>
              <input
                type="text"
                value={draft.workspaceBrandName}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, workspaceBrandName: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Owner Display Name
              </label>
              <input
                type="text"
                value={draft.ownerName}
                onChange={(e) => setDraft((d) => ({ ...d, ownerName: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Owner Email
              </label>
              <input
                type="email"
                value={draft.ownerEmail}
                onChange={(e) => setDraft((d) => ({ ...d, ownerEmail: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
          </div>
        </section>

        {/* Appearance & Grid Defaults */}
        <section className="rounded-2xl glass-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2>Appearance & Data Grid Defaults</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Interface Theme
              </label>
              <select
                value={draft.theme}
                onChange={(e) => {
                  const nextTheme = e.target.value as UserPreferences['theme'];
                  setDraft((d) => ({ ...d, theme: nextTheme }));
                  onSavePreferences({ theme: nextTheme });
                }}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value="light" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Light Canvas</option>
                <option value="dark" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Dark Slate</option>
                <option value="system" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Match System</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Default Row Density
              </label>
              <select
                value={draft.defaultDensity}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    defaultDensity: e.target.value as RowDensity,
                  }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value="compact" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Compact (36px)</option>
                <option value="standard" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Standard (40px)</option>
                <option value="tall" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Tall (56px)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Currency Symbol
              </label>
              <select
                value={draft.currencySymbol}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, currencySymbol: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value="$" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">USD ($)</option>
                <option value="€" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">EUR (€)</option>
                <option value="£" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">GBP (£)</option>
                <option value="¥" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">JPY (¥)</option>
              </select>
            </div>
          </div>
        </section>

        {/* Gemini AI Model & Thinking Configuration */}
        <section className="rounded-2xl glass-card p-6 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2>Gemini Model Routing & Thinking Controls</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {MODELS.map((m) => {
              const selected = draft.defaultModel === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, defaultModel: m.id }))}
                  className={`p-3.5 rounded-xl text-left transition-colors ${
                    selected
                      ? 'border border-blue-500/80 bg-blue-500/18 dark:bg-blue-500/20 backdrop-blur-md shadow-xs'
                      : 'glass-input hover:bg-white/65 dark:hover:bg-white/14'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {m.label}
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">{m.tier}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{m.description}</p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Thinking Depth
              </label>
              <select
                value={draft.thinkingMode}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    thinkingMode: e.target.value as UserPreferences['thinkingMode'],
                  }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value="high" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">High Thinking (Deeper reasoning & planning)</option>
                <option value="low" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Low Thinking (Faster responses)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Assistant System Persona
              </label>
              <select
                value={draft.assistantPersona}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    assistantPersona: e.target.value as AssistantPersona,
                  }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option value="operations_architect" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Operations Architect</option>
                <option value="executive_analyst" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Executive Analyst</option>
                <option value="data_steward" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Data Steward</option>
                <option value="custom" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Custom Instructions</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Custom System Instruction
            </label>
            <textarea
              rows={3}
              value={draft.customSystemPrompt}
              onChange={(e) =>
                setDraft((d) => ({ ...d, customSystemPrompt: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        </section>

        {/* AI Guardrails */}
        <section className="rounded-2xl glass-card p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2>Automation & AI Guardrails</h2>
          </div>

          <label className="flex items-center justify-between py-2 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-white">
                Auto-enrich AI Fields when new records are created
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                Automatically trigger Gemini cell generation on newly inserted rows.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.autoRunAiFields}
              onChange={(e) =>
                setDraft((d) => ({ ...d, autoRunAiFields: e.target.checked }))
              }
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>

          <label className="flex items-center justify-between py-2 border-t border-white/40 dark:border-white/12 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-white">
                Confirm before bulk AI cell overwrites
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                Require explicit confirmation when running AI Fields across multiple rows.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.confirmBulkAiWrites}
              onChange={(e) =>
                setDraft((d) => ({ ...d, confirmBulkAiWrites: e.target.checked }))
              }
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>
        </section>
      </form>
    </div>
  );
}
