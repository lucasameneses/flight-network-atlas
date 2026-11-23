import type { SourceDownload } from '../types/dashboard';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(kb)} KB`;
  }
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(kb / 1024)} MB`;
}

/** "Atualizado em: 2026-10-20" -> "20/10/2026"; anything else passes through unchanged. */
export function sourceDate(line: string): string {
  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(line);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : line;
}

export type DownloadCard = {
  href: string;
  fileName: string;
  rows: string;
  columns: number;
  zipSize: string;
  csvSize: string;
  updated: string;
  sourcePage: string;
};

export function downloadCard(download: SourceDownload, base: string): DownloadCard {
  return {
    href: `${base}data/${download.path}`,
    fileName: download.file,
    rows: new Intl.NumberFormat('pt-BR').format(download.rows),
    columns: download.columns.length,
    zipSize: formatBytes(download.zipBytes),
    csvSize: formatBytes(download.csvBytes),
    updated: sourceDate(download.sourceUpdated),
    sourcePage: download.sourcePage,
  };
}
