import { Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { FieldDef, FieldType, SelectOption, SelectTone } from '../types/workspace';

export function NewBaseModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreate(name.trim(), description.trim());
      setName('');
      setDescription('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 dark:bg-black/45 backdrop-blur-md p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-[22px] glass-window p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Create New Base
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Base Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Client Operations Portal"
              className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What workflow or team data lives in this base?"
              className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
          >
            {busy ? 'Creating...' : 'Create Base'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function AddFieldModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (field: Omit<FieldDef, 'id'>) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<FieldType>('text');
  const [optionsText, setOptionsText] = useState('Planned, Active, Done');
  const [formula, setFormula] = useState('{Budget} * 0.1');
  const [aiPrompt, setAiPrompt] = useState('Write a crisp 10-word next step for this record.');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const tones: SelectTone[] = ['slate', 'blue', 'emerald', 'amber', 'indigo', 'rose'];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const options: SelectOption[] | undefined =
        type === 'singleSelect' || type === 'multiSelect'
          ? optionsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .map((label, idx) => ({
                id: `opt_${Date.now()}_${idx}`,
                label,
                tone: tones[idx % tones.length],
              }))
          : undefined;

      await onCreate({
        name: name.trim(),
        type,
        width: type === 'ai' || type === 'text' ? 220 : 150,
        options,
        formula: type === 'formula' ? formula.trim() : undefined,
        aiPrompt: type === 'ai' ? aiPrompt.trim() : undefined,
        currencySymbol: type === 'currency' ? '$' : undefined,
      });
      setName('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 dark:bg-black/45 backdrop-blur-md p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-[22px] glass-window p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Add Table Column
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Field Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Priority, Margin, AI Brief"
              className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Field Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as FieldType)}
              className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="text" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Single Line Text</option>
              <option value="singleSelect" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Single Select</option>
              <option value="multiSelect" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Multi Select</option>
              <option value="number" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Number</option>
              <option value="currency" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Currency</option>
              <option value="date" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Date</option>
              <option value="checkbox" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Checkbox</option>
              <option value="rating" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Star Rating (1–5)</option>
              <option value="email" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Email</option>
              <option value="url" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">URL</option>
              <option value="attachment" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Attachment Image URL</option>
              <option value="formula" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Formula</option>
              <option value="ai" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">AI Field (Gemini Auto-Enrich)</option>
            </select>
          </div>

          {(type === 'singleSelect' || type === 'multiSelect') && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Options (comma-separated)
              </label>
              <input
                type="text"
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
          )}

          {type === 'formula' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Formula Expression
              </label>
              <input
                type="text"
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                Reference columns via {'{Field Name}'}. Supports +, -, *, /, ROUND(), IF(), CONCAT().
              </p>
            </div>
          )}

          {type === 'ai' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Gemini Prompt Template
              </label>
              <textarea
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
          >
            {busy ? 'Adding...' : 'Add Column'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function AiSchemaModal({
  open,
  onClose,
  onGenerate,
}: {
  open: boolean;
  onClose: () => void;
  onGenerate: (description: string) => Promise<void>;
}) {
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const examples = [
    'SaaS customer onboarding tracker with account tier, go-live date, health rating, and AI risk summary',
    'Inventory & vendor purchase orders with unit cost, quantity, order status, and delivery date',
    'Real estate property pipeline with asking price, neighborhood status, inspection checkbox, and AI pitch',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onGenerate(description.trim());
      setDescription('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Schema generation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 dark:bg-black/45 backdrop-blur-md p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-[22px] glass-window p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              AI Table Architect
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-700 dark:text-slate-200">
          Describe the workflow or dataset you need. Gemini will design typed columns, status options, views, and starter records.
        </p>

        <textarea
          rows={3}
          required
          autoFocus
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe your table structure..."
          className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Try an example:</div>
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setDescription(ex)}
              className="block w-full text-left px-2.5 py-1.5 rounded-lg glass-input text-[11px] text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/14 truncate transition-colors"
            >
              {ex}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-lg border border-rose-400/50 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
          >
            {busy ? 'Designing Table...' : 'Generate Table'}
          </button>
        </div>
      </form>
    </div>
  );
}
