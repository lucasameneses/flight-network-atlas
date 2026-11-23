import type { Dashboard } from '../types/dashboard';
import { routeTier } from './network';

/** Headline figures shown beside each question, always derived from the loaded exports. */
export type Headlines = {
  latestYear: number;
  completeYear: number;
  windowMonths: number[];
  passengerGrowth: number; // window passengers latest / first year
  weeklyRoutesIndex: number; // window weekly routes latest / first year * 100
  southeastShare: (year: number) => number | null; // share of NE boardings landing in the Southeast
  gatewayAirport: string; // NE hub with most window passengers in the latest year
  fortalezaChange: number | null; // % change 2019 -> complete year
  top3Share: number; // top-3 airline share in the complete year (0-1)
  peakMonths: number[]; // three busiest calendar months on average
  busiestNeToSaoPaulo: { minLoadFactor: number; minStageKm: number } | null; // top 5 NE↔SP routes
};

const firstYear = (years: number[]) => Math.min(...years);

export function computeHeadlines(dashboard: Dashboard): Headlines {
  const { window } = dashboard.index;
  const latestYear = window.latestYear;
  const completeYear = window.months.length === 12 ? latestYear : latestYear - 1;

  const national = new Map(dashboard.national.map((row) => [row.year, row]));
  const start = national.get(firstYear([...national.keys()]));
  const latest = national.get(latestYear);
  if (!start || !latest) throw new Error('Série nacional incompleta.');

  const destTotals = new Map<number, number>();
  const southeast = new Map<number, number>();
  for (const row of dashboard.neDestinations) {
    destTotals.set(row.year, (destTotals.get(row.year) ?? 0) + row.passengers);
    if (row.destinationRegion === 'SUDESTE') southeast.set(row.year, row.passengers);
  }

  const hubs = new Set(dashboard.hubDestinations.map((row) => row.airport));
  const latestHubs = dashboard.neAirportYears.filter(
    (row) => row.year === latestYear && hubs.has(row.airport),
  );
  const gateway = latestHubs.reduce((best, row) =>
    row.windowPassengers > best.windowPassengers ? row : best,
  );

  const fortaleza = (year: number) =>
    dashboard.neAirportYears.find((row) => row.year === year && row.airport === 'SBFZ')?.passengers;
  const fz2019 = fortaleza(2019);
  const fzComplete = fortaleza(completeYear);

  const concentration = dashboard.airlineConcentration.find((row) => row.year === completeYear);

  const monthSums = new Array<number>(13).fill(0);
  const monthCounts = new Array<number>(13).fill(0);
  for (const row of dashboard.neMonthly) {
    if (row.year > completeYear) continue;
    monthSums[row.month] += row.passengers;
    monthCounts[row.month] += 1;
  }
  const peakMonths = monthSums
    .map((sum, month) => ({ month, mean: monthCounts[month] ? sum / monthCounts[month] : 0 }))
    .filter((entry) => entry.month > 0)
    .sort((a, b) => b.mean - a.mean)
    .slice(0, 3)
    .map((entry) => entry.month)
    .sort((a, b) => a - b);

  const airportsByIcao = new Map(dashboard.airports.map((item) => [item.icao, item]));
  const busiest = dashboard.mapRoutes
    .filter((row) => row.year === completeYear && row.loadFactor !== null)
    .filter((row) => {
      const a = airportsByIcao.get(row.a);
      const b = airportsByIcao.get(row.b);
      return a && b && routeTier(a, b) === 2;
    })
    .sort((x, y) => y.passengers - x.passengers)
    .slice(0, 5);

  return {
    busiestNeToSaoPaulo: busiest.length
      ? {
          minLoadFactor: Math.min(...busiest.map((row) => row.loadFactor ?? 0)),
          minStageKm: Math.min(...busiest.map((row) => row.stageKm)),
        }
      : null,
    latestYear,
    completeYear,
    windowMonths: window.months,
    passengerGrowth: latest.windowPassengers / start.windowPassengers,
    weeklyRoutesIndex: (100 * latest.windowWeeklyRoutes) / start.windowWeeklyRoutes,
    southeastShare: (year) => {
      const total = destTotals.get(year);
      const value = southeast.get(year);
      return total && value !== undefined ? value / total : null;
    },
    gatewayAirport: gateway.airport,
    fortalezaChange: fz2019 && fzComplete ? 100 * (fzComplete / fz2019 - 1) : null,
    top3Share: concentration?.top3Share ?? Number.NaN,
    peakMonths,
  };
}
