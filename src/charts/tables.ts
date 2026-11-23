import type { TableData } from '../components/DataTable';
import { networkForYear } from '../lib/network';
import { monthLabel } from '../lib/format';
import type { Airport } from '../types/data';
import type { Dashboard } from '../types/dashboard';
import {
  airportChange,
  cityName,
  destinationShares,
  growthIndex,
  hubSeries,
  monthlySeries,
  scatterRoutes,
  top3Series,
} from './chartData';

const pct = (share: number) => Math.round(1000 * share) / 10;
const TIER = ['Demais rotas', 'Outra rota do Nordeste', 'Nordeste ↔ São Paulo'];

export function growthTable(dashboard: Dashboard, window: string): TableData {
  const byYear = new Map<number, Record<string, number>>();
  for (const row of growthIndex(dashboard)) {
    const entry = byYear.get(row.year) ?? {};
    entry[row.measure] = row.index;
    entry[`${row.measure}-value`] = row.value;
    byYear.set(row.year, entry);
  }
  return {
    caption: `Passageiros e rotas semanais em ${window}, índice do primeiro ano = 100`,
    columns: ['Ano', 'Passageiros (mi)', 'Índice passageiros', 'Rotas semanais', 'Índice rotas'],
    rows: [...byYear].map(([year, entry]) => [
      year,
      entry['PASSAGEIROS-value'] / 1e6,
      Math.round(entry.PASSAGEIROS),
      entry['ROTAS SEMANAIS-value'],
      Math.round(entry['ROTAS SEMANAIS']),
    ]),
  };
}

export function destinationTable(dashboard: Dashboard): TableData {
  const byYear = new Map<number, Record<string, number>>();
  for (const row of destinationShares(dashboard)) {
    byYear.set(row.year, { ...(byYear.get(row.year) ?? {}), [row.group]: row.share });
  }
  return {
    caption: 'Destino de quem embarca no Nordeste, % dos passageiros',
    columns: ['Ano', 'Sudeste (%)', 'Nordeste (%)', 'Outras regiões (%)'],
    rows: [...byYear]
      .sort(([a], [b]) => a - b)
      .map(([year, entry]) => [
        year,
        pct(entry.Sudeste ?? 0),
        pct(entry.Nordeste ?? 0),
        pct(entry.Outras ?? 0),
      ]),
  };
}

export function mapTable(
  dashboard: Dashboard,
  airports: Map<string, Airport>,
  year: number,
): TableData {
  const { routes } = networkForYear(dashboard.mapRoutes, airports, year);
  return {
    caption: `As 15 maiores ligações de ${year}`,
    columns: ['Rota', 'Passageiros', 'Tipo'],
    rows: [...routes]
      .sort((x, y) => y.passengers - x.passengers)
      .slice(0, 15)
      .map((route) => [
        `${cityName(route.a, airports)} – ${cityName(route.b, airports)}`,
        route.passengers,
        TIER[route.tier],
      ]),
  };
}

export function hubTable(dashboard: Dashboard, window: string): TableData {
  const byYear = new Map<number, Record<string, number>>();
  for (const row of hubSeries(dashboard)) {
    byYear.set(row.year, { ...(byYear.get(row.year) ?? {}), [row.airport]: row.millions });
  }
  return {
    caption: `Embarques em ${window}, milhões de passageiros`,
    columns: ['Ano', 'Recife', 'Salvador', 'Fortaleza'],
    rows: [...byYear]
      .sort(([a], [b]) => a - b)
      .map(([year, entry]) => [year, entry.SBRF ?? 0, entry.SBSV ?? 0, entry.SBFZ ?? 0]),
  };
}

export function changeTable(
  dashboard: Dashboard,
  airports: Map<string, Airport>,
  from: number,
  to: number,
): TableData {
  return {
    caption: `Embarques por aeroporto do Nordeste, ${from} e ${to}`,
    columns: ['Aeroporto', `${from}`, `${to}`, 'Variação (%)'],
    rows: airportChange(dashboard, airports, from, to)
      .sort((x, y) => y.change - x.change)
      .map((row) => [row.name, row.start, row.end, Math.round(10 * row.change) / 10]),
  };
}

export function top3Table(dashboard: Dashboard): TableData {
  return {
    caption: 'Parcela dos passageiros das três maiores companhias',
    columns: ['Ano', 'Três maiores (%)', 'Companhias ativas', 'HHI'],
    rows: top3Series(dashboard).map((row) => [
      row.year,
      Math.round(10 * row.share) / 10,
      row.airlines,
      Math.round(row.hhi),
    ]),
  };
}

export function calendarTable(dashboard: Dashboard): TableData {
  const byYear = new Map<number, number[]>();
  for (const row of monthlySeries(dashboard)) {
    const months = byYear.get(row.year) ?? [];
    months[row.month - 1] = row.millions;
    byYear.set(row.year, months);
  }
  return {
    caption: 'Passageiros por mês com origem ou destino no Nordeste, milhões',
    columns: ['Ano', ...Array.from({ length: 12 }, (_, index) => monthLabel(index + 1))],
    rows: [...byYear]
      .sort(([a], [b]) => a - b)
      .map(([year, months]) => [
        year,
        ...Array.from({ length: 12 }, (_, index) => months[index] ?? '—'),
      ]),
  };
}

export function scatterTable(
  dashboard: Dashboard,
  airports: Map<string, Airport>,
  year: number,
): TableData {
  return {
    caption: `As 20 maiores rotas de ${year}: distância e ocupação`,
    columns: ['Rota', 'Distância (km)', 'Ocupação (%)', 'Passageiros', 'Tipo'],
    rows: scatterRoutes(dashboard, airports)
      .filter((row) => row.year === year)
      .sort((x, y) => y.passengers - x.passengers)
      .slice(0, 20)
      .map((row) => [
        row.label,
        Math.round(row.stageKm),
        row.loadFactor,
        row.passengers,
        TIER[row.tier],
      ]),
  };
}
