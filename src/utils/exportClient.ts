import type {
  AiExtractionResult,
  ExportColumn,
  ExportRequestPayload,
  ExportRow,
} from '../types/export';

function parseFilenameFromHeader(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = header.match(/filename="?([^";\n]+)"?/i);
  return match?.[1]?.trim() || fallback;
}

export async function downloadExportFile(payload: ExportRequestPayload): Promise<string> {
  const res = await fetch('/api/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Export failed (${res.status})`);
  }

  const blob = await res.blob();
  const fallbackName = `export.${payload.format}`;
  const filename = parseFilenameFromHeader(res.headers.get('Content-Disposition'), fallbackName);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export async function runAiExtraction(params: {
  datasetName: string;
  instruction: string;
  columns: ExportColumn[];
  rows: ExportRow[];
}): Promise<AiExtractionResult> {
  const res = await fetch('/api/export/ai-extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as AiExtractionResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `AI extraction failed (${res.status})`);
  }
  return data;
}
