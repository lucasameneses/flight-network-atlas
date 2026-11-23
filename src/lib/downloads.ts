import type { DashboardIndex, DatasetEntry } from '../types/dashboard';

/** pt-BR description of each exported dataset; ids come from dashboard/index.json. */
const DESCRIPTIONS: Record<string, { title: string; content: string; view: string }> = {
  national: {
    title: 'Totais nacionais',
    content:
      'Passageiros, decolagens, assentos por voo, ocupação, etapa média e rotas semanais por ano',
    view: 'P1',
  },
  'ne-destinations': {
    title: 'Destinos de quem sai do Nordeste',
    content: 'Passageiros embarcados no Nordeste por região de destino e ano',
    view: 'P2',
  },
  'ne-airport-years': {
    title: 'Aeroportos do Nordeste',
    content: 'Passageiros embarcados por aeroporto de origem e ano',
    view: 'P3',
  },
  'hub-destinations': {
    title: 'Destinos semanais das capitais',
    content: 'Destinos com voo semanal a partir de Recife, Salvador e Fortaleza',
    view: 'P3',
  },
  'airline-concentration': {
    title: 'Concentração das companhias',
    content: 'Companhias ativas, parcela das 3 maiores e índice HHI por ano',
    view: 'P4',
  },
  'ne-monthly': {
    title: 'Mensal do Nordeste',
    content: 'Passageiros por mês com origem ou destino no Nordeste',
    view: 'P5',
  },
  'map-routes': {
    title: 'Rotas do mapa',
    content: '160 maiores ligações por ano, com passageiros, ocupação e distância',
    view: 'Mapa · scatter',
  },
  routes: {
    title: 'Todas as rotas',
    content: 'Passageiros e decolagens por rota (origem → destino) e ano',
    view: 'Base',
  },
};

export type DownloadRow = {
  id: string;
  title: string;
  content: string;
  view: string;
  rows: string;
  period: string;
  csv: { href: string; size: string };
  json: { href: string; size: string } | null;
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024)
    return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(kb)} KB`;
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(kb / 1024)} MB`;
}

function toRow(entry: DatasetEntry, base: string, fallbackPeriod: string): DownloadRow {
  const text = DESCRIPTIONS[entry.id] ?? {
    title: entry.id,
    content: entry.columns.join(', '),
    view: '—',
  };
  // A pattern such as routes/{year}.json has no single file to link to.
  const singleJson = !entry.json.includes('{') && entry.jsonBytes !== undefined;
  return {
    id: entry.id,
    ...text,
    rows: new Intl.NumberFormat('pt-BR').format(entry.rows),
    period: entry.years ? `${entry.years[0]}–${entry.years[1]}` : fallbackPeriod,
    csv: { href: `${base}data/${entry.csv}`, size: formatBytes(entry.csvBytes) },
    json: singleJson
      ? { href: `${base}data/${entry.json}`, size: formatBytes(entry.jsonBytes ?? 0) }
      : null,
  };
}

export function downloadRows(index: DashboardIndex, base: string): DownloadRow[] {
  const years = index.datasets.flatMap((entry) => entry.years ?? []);
  const fallback = years.length ? `${Math.min(...years)}–${Math.max(...years)}` : '—';
  return index.datasets.map((entry) => toRow(entry, base, fallback));
}
