export type ExportFormat = 'xlsx' | 'csv' | 'pdf';

export type ExportScope = 'current_page' | 'filtered' | 'selected' | 'all';

export type ExportColumnType = 'text' | 'number' | 'currency' | 'date' | 'boolean';

export type ExportCellValue = string | number | boolean | null;

export interface ExportColumn {
  key: string;
  label: string;
  type?: ExportColumnType;
  currencySymbol?: string;
}

export interface ExportRow {
  id: string;
  values: Record<string, ExportCellValue>;
}

export interface ExportDataset {
  id: string;
  name: string;
  description?: string;
  sourcePage: string;
  columns: ExportColumn[];
  defaultSelectedColumns?: string[];
  currentPageRows?: ExportRow[];
  filteredRows?: ExportRow[];
  selectedRows?: ExportRow[];
  allRows: ExportRow[];
  metadata?: Record<string, string>;
  authorized?: boolean;
}

export interface ExportRequestPayload {
  format: ExportFormat;
  title: string;
  subtitle?: string;
  sourcePage?: string;
  scope?: ExportScope;
  columns: ExportColumn[];
  rows: ExportRow[];
  metadata?: Record<string, string>;
}

export interface AiExtractionResult {
  title: string;
  summary: string;
  columns: ExportColumn[];
  rows: ExportRow[];
}
