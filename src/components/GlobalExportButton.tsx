import { Download } from 'lucide-react';
import { useExport } from './ExportProvider';

interface GlobalExportButtonProps {
  preferredDatasetId?: string;
  label?: string;
  variant?: 'topbar' | 'toolbar';
  className?: string;
}

/**
 * Reusable Export trigger. Automatically hides itself on pages without exportable datasets.
 */
export function GlobalExportButton({
  preferredDatasetId,
  label = 'Export',
  variant = 'toolbar',
  className = '',
}: GlobalExportButtonProps) {
  const { datasets, openExportModal } = useExport();

  if (datasets.length === 0) {
    return null;
  }

  const baseClass =
    variant === 'topbar'
      ? 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-input text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
      : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-input text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/15 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600';

  return (
    <button
      type="button"
      onClick={() => openExportModal(preferredDatasetId)}
      title="Export data to Excel, CSV, or PDF"
      className={`${baseClass} ${className}`}
    >
      <Download className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
}
