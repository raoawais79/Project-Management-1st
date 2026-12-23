import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Eye,
  Send,
  Star,
  Table2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CellValue, FieldDef, WorkspaceView } from '../types/workspace';
import { api } from '../utils/api';
import { cellToString } from '../utils/viewEngine';

interface FormViewProps {
  baseId: string;
  tableId: string;
  tableName: string;
  fields: FieldDef[];
  view: WorkspaceView;
  onUpdateView: (patch: Partial<WorkspaceView>) => Promise<void>;
  onSubmitRecord: (cells: Record<string, CellValue>) => Promise<void>;
  onOpenStandalonePreview: () => void;
}

function IntakeFormFields({
  fields,
  values,
  onChange,
}: {
  fields: FieldDef[];
  values: Record<string, CellValue>;
  onChange: (fieldId: string, val: CellValue) => void;
}) {
  return (
    <div className="space-y-4">
      {fields.map((field) => {
        const raw = values[field.id];
        return (
          <div key={field.id} className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
              {field.name}
              {field.required && <span className="text-rose-600 dark:text-rose-400 ml-1">*</span>}
            </label>

            {field.type === 'checkbox' ? (
              <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(raw)}
                  onChange={(e) => onChange(field.id, e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>{Boolean(raw) ? 'Yes' : 'No'}</span>
              </label>
            ) : field.type === 'rating' ? (
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChange(field.id, Number(raw) === n ? 0 : n)}
                    className="p-0.5"
                    aria-label={`Rate ${n} stars`}
                  >
                    <Star
                      className={`w-5 h-5 transition-colors ${
                        n <= Number(raw || 0)
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                  </button>
                ))}
              </div>
            ) : field.type === 'singleSelect' && field.options ? (
              <select
                required={field.required}
                value={cellToString(raw)}
                onChange={(e) => onChange(field.id, e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                <option
                  value=""
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  Select {field.name}...
                </option>
                {field.options.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.label}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : field.type === 'multiSelect' && field.options ? (
              <div className="flex flex-wrap gap-1.5">
                {field.options.map((opt) => {
                  const selectedList = Array.isArray(raw) ? raw : [];
                  const active = selectedList.includes(opt.label);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? selectedList.filter((item) => item !== opt.label)
                          : [...selectedList, opt.label];
                        onChange(field.id, next);
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'glass-input text-slate-800 dark:text-slate-200 hover:bg-white/65 dark:hover:bg-white/14'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <input
                type={
                  field.type === 'date'
                    ? 'date'
                    : field.type === 'number' || field.type === 'currency'
                      ? 'number'
                      : field.type === 'email'
                        ? 'email'
                        : field.type === 'url' || field.type === 'attachment'
                          ? 'url'
                          : 'text'
                }
                required={field.required}
                value={cellToString(raw)}
                onChange={(e) => {
                  const v = e.target.value;
                  if (field.type === 'number' || field.type === 'currency') {
                    onChange(field.id, v === '' ? null : Number(v));
                  } else {
                    onChange(field.id, v);
                  }
                }}
                placeholder={`Enter ${field.name.toLowerCase()}...`}
                className="w-full px-3 py-2 text-xs rounded-lg glass-input text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function FormView({
  baseId,
  tableId,
  tableName,
  fields,
  view,
  onUpdateView,
  onSubmitRecord,
  onOpenStandalonePreview,
}: FormViewProps) {
  const [values, setValues] = useState<Record<string, CellValue>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [copied, setCopied] = useState(false);

  const [titleDraft, setTitleDraft] = useState(view.formTitle || `Submit to ${tableName}`);
  const [descDraft, setDescDraft] = useState(
    view.formDescription || 'Fill out the fields below to add a record directly into this table.'
  );
  const [btnDraft, setBtnDraft] = useState(view.formSubmitLabel || 'Submit Response');

  useEffect(() => {
    setTitleDraft(view.formTitle || `Submit to ${tableName}`);
    setDescDraft(
      view.formDescription || 'Fill out the fields below to add a record directly into this table.'
    );
    setBtnDraft(view.formSubmitLabel || 'Submit Response');
  }, [view.id, view.formTitle, view.formDescription, view.formSubmitLabel, tableName]);

  const editableFields = fields.filter((f) => f.type !== 'formula' && f.type !== 'ai');
  const visibleFields = editableFields.filter((f) => !view.hiddenFieldIds.includes(f.id));

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?form=${encodeURIComponent(`${baseId}:${tableId}:${view.id}`)}`
      : '';

  const handleCopyLink = async () => {
    if (!shareUrl || !navigator.clipboard) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleField = (fieldId: string) => {
    const hidden = new Set(view.hiddenFieldIds);
    if (hidden.has(fieldId)) {
      hidden.delete(fieldId);
    } else {
      hidden.add(fieldId);
    }
    onUpdateView({ hiddenFieldIds: Array.from(hidden) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (visibleFields.length === 0) return;
    setSubmitting(true);
    try {
      await onSubmitRecord(values);
      setValues({});
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex overflow-hidden bg-transparent">
      {/* Left Form Builder Controls */}
      <aside className="w-76 shrink-0 m-3 mr-0 rounded-2xl glass-sidebar p-4 flex flex-col gap-4 overflow-y-auto">
        <div>
          <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
            Form Builder
          </h2>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
            Customize fields and share a clean intake link.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-200 mb-1">
              Form Title
            </label>
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => onUpdateView({ formTitle: titleDraft })}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-200 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              onBlur={() => onUpdateView({ formDescription: descDraft })}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-200 mb-1">
              Submit Button Text
            </label>
            <input
              type="text"
              value={btnDraft}
              onChange={(e) => setBtnDraft(e.target.value)}
              onBlur={() => onUpdateView({ formSubmitLabel: btnDraft })}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg glass-input text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-white/40 dark:border-white/12 space-y-2">
          <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
            Included Fields ({visibleFields.length}/{editableFields.length})
          </div>
          <div className="space-y-1.5">
            {editableFields.map((f) => {
              const included = !view.hiddenFieldIds.includes(f.id);
              return (
                <label
                  key={f.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/40 dark:hover:bg-white/10 cursor-pointer text-xs"
                >
                  <span className="text-slate-800 dark:text-slate-100 truncate">{f.name}</span>
                  <input
                    type="checkbox"
                    checked={included}
                    onChange={() => toggleField(f.id)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                </label>
              );
            })}
          </div>
        </div>

        <div className="mt-auto pt-3 border-t border-white/40 dark:border-white/12 space-y-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl glass-input text-xs font-semibold text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Share Link Copied</span>
              </>
            ) : (
              <>
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>Copy Share Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenStandalonePreview}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Public Form</span>
          </button>
        </div>
      </aside>

      {/* Right Live Form Preview */}
      <div className="flex-1 overflow-y-auto p-6 flex justify-center items-start">
        <div className="w-full max-w-xl rounded-2xl glass-card p-6 sm:p-8">
          {submitted ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  Entry Recorded in {tableName}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Any matching table automations and AI fields have been queued automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
              >
                Submit Another Response
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="border-b border-white/40 dark:border-white/12 pb-4 space-y-1">
                <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                  {titleDraft}
                </h2>
                {descDraft && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {descDraft}
                  </p>
                )}
              </div>

              {visibleFields.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-600 dark:text-slate-300">
                  Enable at least one field in the left panel to collect responses.
                </div>
              ) : (
                <IntakeFormFields
                  fields={visibleFields}
                  values={values}
                  onChange={(fid, v) => setValues((prev) => ({ ...prev, [fid]: v }))}
                />
              )}

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={submitting || visibleFields.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : btnDraft || 'Submit Response'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

interface PublicFormPayload {
  brandName: string;
  baseName: string;
  tableName: string;
  view: WorkspaceView;
  fields: FieldDef[];
}

export function StandaloneFormPage({
  baseId,
  tableId,
  viewId,
  onExitPreview,
}: {
  baseId: string;
  tableId: string;
  viewId: string;
  onExitPreview?: () => void;
}) {
  const [payload, setPayload] = useState<PublicFormPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, CellValue>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    api
      .get<PublicFormPayload>(`/api/public/form/${baseId}/${tableId}/${viewId}`)
      .then(setPayload)
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to load form.'));
  }, [baseId, tableId, viewId]);

  const editableFields = (payload?.fields || []).filter(
    (f) =>
      f.type !== 'formula' &&
      f.type !== 'ai' &&
      !(payload?.view.hiddenFieldIds || []).includes(f.id)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.post(`/api/public/form/${baseId}/${tableId}/submit`, { cells: values });
      setValues({});
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit form.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-screen overflow-y-auto p-4 sm:p-8 flex flex-col items-center justify-center bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <img
        src="/src/assets/images/cover_product_launch_1795430760934.jpg"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none fixed inset-0 w-full h-full object-cover scale-105 blur-[6px] brightness-105 dark:brightness-55"
      />
      <div
        className="pointer-events-none fixed inset-0 bg-gradient-to-br from-white/25 via-transparent to-white/15 dark:from-slate-950/35 dark:via-slate-950/20 dark:to-black/45"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl space-y-3">
        {onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-input text-xs font-semibold text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Workspace</span>
          </button>
        )}

        <div className="rounded-[24px] glass-window p-6 sm:p-8">
          {errorMsg && !payload ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{errorMsg}</p>
            </div>
          ) : !payload ? (
            <div className="py-12 text-center text-xs text-slate-700 dark:text-slate-200">
              Loading intake form...
            </div>
          ) : submitted ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                  Thank you! Your response was submitted.
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Saved to {payload.baseName} · {payload.tableName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
              >
                Submit Another Response
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="border-b border-white/45 dark:border-white/15 pb-4 space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="w-5 h-5 rounded bg-blue-600 text-white flex items-center justify-center">
                    <Table2 className="w-3 h-3" />
                  </span>
                  <span>
                    {payload.brandName} · {payload.tableName}
                  </span>
                </div>
                <h1 className="text-xl font-bold text-slate-950 dark:text-white">
                  {payload.view.formTitle || `Submit to ${payload.tableName}`}
                </h1>
                {payload.view.formDescription && (
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {payload.view.formDescription}
                  </p>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg border border-rose-400/50 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs">
                  {errorMsg}
                </div>
              )}

              <IntakeFormFields
                fields={editableFields}
                values={values}
                onChange={(fid, v) => setValues((prev) => ({ ...prev, [fid]: v }))}
              />

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || editableFields.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? 'Submitting...'
                      : payload.view.formSubmitLabel || 'Submit Response'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
