import { Cpu, Plus, Send, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AIModelId,
  BaseDef,
  ChatMessage,
  TableDef,
  ThinkingMode,
  UserPreferences,
} from '../types/workspace';

interface AIChatDrawerProps {
  open: boolean;
  onClose: () => void;
  activeBase: BaseDef;
  activeTable: TableDef;
  preferences: UserPreferences;
  messages: ChatMessage[];
  onSendMessage: (
    message: string,
    overrideModel?: AIModelId,
    overrideThinking?: ThinkingMode
  ) => Promise<void>;
  onClearChat: () => Promise<void>;
  onExecuteSuggestedAction: (action: NonNullable<ChatMessage['suggestedAction']>) => Promise<void>;
}

const STARTER_PROMPTS = [
  'Summarize top risks or blockers in this table.',
  'Which items have the highest budget or ARR impact?',
  'Suggest 2 automation rules for this table.',
];

export function AIChatDrawer({
  open,
  onClose,
  activeBase,
  activeTable,
  preferences,
  messages,
  onSendMessage,
  onClearChat,
  onExecuteSuggestedAction,
}: AIChatDrawerProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [model, setModel] = useState<AIModelId>(preferences.defaultModel);
  const [thinking, setThinking] = useState<ThinkingMode>(preferences.thinkingMode);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setModel(preferences.defaultModel);
    setThinking(preferences.thinkingMode);
  }, [preferences.defaultModel, preferences.thinkingMode]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, open]);

  if (!open) return null;

  const handleSend = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;
    if (!textToSend) setInput('');
    setSending(true);
    setErrorMsg(null);
    try {
      await onSendMessage(content, model, thinking);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Gemini assistant.');
    } finally {
      setSending(false);
    }
  };

  return (
    <aside className="w-96 shrink-0 m-3 ml-0 rounded-2xl glass-sidebar flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-white/40 dark:border-white/12 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              Workspace Assistant
            </h2>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
            Context: {activeBase.name} / {activeTable.name}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              title="Clear conversation"
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-rose-600 hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI assistant"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Model & Thinking Mode Controls */}
      <div className="px-4 py-2 border-b border-white/40 dark:border-white/12 bg-white/15 dark:bg-white/4 flex items-center justify-between gap-2">
        <select
          aria-label="Select chat model"
          value={model}
          onChange={(e) => setModel(e.target.value as AIModelId)}
          className="px-2 py-1 text-[11px] font-mono rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        >
          <option value="gemini-4-hydrogen" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">gemini-4-hydrogen</option>
          <option value="gemini-3.1-flash-lite" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">gemini-3.1-flash-lite</option>
          <option value="gemini-4-carbon" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">gemini-4-carbon (Paid)</option>
          <option value="gemini-4-neon" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">gemini-4-neon (Paid)</option>
        </select>

        <button
          type="button"
          onClick={() => setThinking((t) => (t === 'high' ? 'low' : 'high'))}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
            thinking === 'high'
              ? 'bg-blue-500/18 text-blue-900 border-blue-400/50 dark:bg-blue-500/25 dark:text-blue-100 dark:border-blue-400/40'
              : 'glass-input text-slate-700 dark:text-slate-200'
          }`}
        >
          {thinking === 'high' ? 'High Thinking' : 'Fast Mode'}
        </button>
      </div>

      {/* Scrollable Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4 pt-4">
            <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              Ask questions about <strong className="text-slate-900 dark:text-white">{activeTable.name}</strong>, analyze budgets and dates, or request new rows and formulas.
            </div>
            <div className="space-y-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="w-full text-left p-2.5 rounded-xl glass-card text-xs text-slate-800 dark:text-slate-100 hover:bg-white/60 dark:hover:bg-white/14 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-1 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                    : 'glass-card text-slate-900 dark:text-slate-100'
                }`}
              >
                {msg.content}
              </div>

              {msg.suggestedAction && (
                <button
                  type="button"
                  onClick={() => onExecuteSuggestedAction(msg.suggestedAction!)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-500/18 dark:bg-blue-500/25 border border-blue-400/50 dark:border-blue-400/40 text-xs font-medium text-blue-900 dark:text-blue-100 hover:bg-blue-500/28 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{msg.suggestedAction.label}</span>
                </button>
              )}

              <span className="text-[10px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                {msg.role === 'assistant' && msg.model ? `${msg.model} · ` : ''}
                {new Date(msg.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))
        )}

        {sending && (
          <div className="text-xs text-slate-700 dark:text-slate-200 animate-pulse">
            Analyzing {activeTable.name} ({thinking === 'high' ? 'high thinking' : 'fast'})...
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg border border-rose-400/50 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs">
            {errorMsg}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 border-t border-white/40 dark:border-white/12 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about records, formulas, risks..."
          className="flex-1 px-3 py-2 text-xs rounded-full glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="p-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 shadow-sm"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
}
