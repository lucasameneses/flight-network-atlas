import { routeTier } from '../lib/network';
import type { Airport } from '../types/data';
import type { Dashboard } from '../types/dashboard';

export const HUBS = ['SBRF', 'SBSV', 'SBFZ'] as const;

/** Presentation names for Northeast airports (city, not the register's official airport name). */
export const CITY: Record<string, string> = {
  SBRF: 'Recife',
  SBSV: 'Salvador',
  SBFZ: 'Fortaleza',
  SBMO: 'Maceió',
  SBPS: 'Porto Seguro',
  SBSG: 'Natal',
  SBJP: 'João Pessoa',
  SBSL: 'São Luís',
  SBAR: 'Aracaju',
  SBTE: 'Teresina',
  SBIL: 'Ilhéus',
  SBPL: 'Petrolina',
  SBJU: 'Juazeiro do Norte',
  SBIZ: 'Imperatriz',
  SBFN: 'Noronha',
  SBJE: 'Jericoacoara',
  SBCV: 'Caravelas',
  SBVC: 'Vitória da Conquista',
  SBKG: 'Campina Grande',
  SBMS: 'Mossoró',
};

export const cityName = (icao: string, airports: Map<string, Airport>) =>
  CITY[icao] ?? airports.get(icao)?.name ?? icao;

/** Short names for axis labels: the register's official names are too long to read in a list. */
const SHORT: Record<string, string> = {
  ...CITY,
  SBGR: 'Guarulhos',
  SBSP: 'Congonhas',
  SBKP: 'Viracopos',
  SBGL: 'Galeão',
  SBRJ: 'Santos Dumont',
  SBBR: 'Brasília',
  SBCF: 'Confins',
  SBPA: 'Porto Alegre',
  SBCT: 'Curitiba',
  SBGO: 'Goiânia',
  SBBE: 'Belém',
  SBEG: 'Manaus',
  SBVT: 'Vitória',
  SBFL: 'Florianópolis',
  SBCY: 'Cuiabá',
};

export const shortName = (icao: string, airports: Map<string, Airport>) =>
  SHORT[icao] ?? airports.get(icao)?.name.split(' - ')[0].split('/').pop() ?? icao;

/** P1: window passengers and weekly routes indexed to the first year (= 100). */
export function growthIndex(dashboard: Dashboard) {
  const rows = [...dashboard.national].sort((a, b) => a.year - b.year);
  const first = rows[0];
  return rows.flatMap((row) => [
    {
      year: row.year,
      measure: 'PASSAGEIROS',
      index: (100 * row.windowPassengers) / first.windowPassengers,
      value: row.windowPassengers,
      answer: 1,
    },
    {
      year: row.year,
      measure: 'ROTAS SEMANAIS',
      index: (100 * row.windowWeeklyRoutes) / first.windowWeeklyRoutes,
      value: row.windowWeeklyRoutes,
      answer: 0,
    },
  ]);
}

/** P2: share of Northeast boardings by destination group, per year. */
export function destinationShares(dashboard: Dashboard) {
  const groups = new Map<string, number>();
  const totals = new Map<number, number>();
  for (const row of dashboard.neDestinations) {
    const group =
      row.destinationRegion === 'SUDESTE'
        ? 'Sudeste'
        : row.destinationRegion === 'NORDESTE'
          ? 'Nordeste'
          : 'Outras';
    groups.set(`${row.year}|${group}`, (groups.get(`${row.year}|${group}`) ?? 0) + row.passengers);
    totals.set(row.year, (totals.get(row.year) ?? 0) + row.passengers);
  }
  return [...groups].map(([key, passengers]) => {
    const [year, group] = key.split('|');
    return {
      year: Number(year),
      group,
      passengers,
      share: passengers / (totals.get(Number(year)) ?? 1),
    };
  });
}

/** P3: window boardings of the three hubs, in millions, with weekly destinations. */
export function hubSeries(dashboard: Dashboard) {
  const weekly = new Map(
    dashboard.hubDestinations.map((row) => [
      `${row.year}|${row.airport}`,
      row.windowWeeklyDestinations,
    ]),
  );
  return dashboard.neAirportYears
    .filter((row) => (HUBS as readonly string[]).includes(row.airport))
    .map((row) => ({
      year: row.year,
      airport: row.airport,
      city: (CITY[row.airport] ?? row.airport).toUpperCase(),
      millions: row.windowPassengers / 1e6,
      weekly: weekly.get(`${row.year}|${row.airport}`) ?? 0,
    }));
}

/** P3: % change of boardings between two complete years for Northeast airports above a floor. */
export function airportChange(
  dashboard: Dashboard,
  airports: Map<string, Airport>,
  from: number,
  to: number,
  floor = 150_000,
) {
  const value = (year: number, icao: string) =>
    dashboard.neAirportYears.find((row) => row.year === year && row.airport === icao)?.passengers;
  const icaos = new Set(
    dashboard.neAirportYears.filter((row) => row.year === from).map((row) => row.airport),
  );
  return [...icaos]
    .map((icao) => ({ icao, start: value(from, icao) ?? 0, end: value(to, icao) ?? 0 }))
    .filter((row) => row.start >= floor)
    .map((row) => ({
      ...row,
      name: cityName(row.icao, airports),
      change: 100 * (row.end / row.start - 1),
    }));
}

/** P4: passenger share of the three largest airlines, in percent. */
export const top3Series = (dashboard: Dashboard) =>
  dashboard.airlineConcentration.map((row) => ({
    year: row.year,
    share: 100 * row.top3Share,
    airlines: row.airlines,
    hhi: row.hhi,
  }));

/** Display names for the ANAC airline codes that ever ranked among the three largest. */
const AIRLINE: Record<string, string> = {
  TAM: 'TAM',
  GLO: 'Gol',
  AZU: 'Azul',
  VRG: 'Varig',
  VRN: 'Varig (VRG)',
  RSL: 'Rio Sul',
  VSP: 'VASP',
  WEB: 'Webjet',
};

/** P4 donut: each year split between its three largest airlines and everyone else. */
export const airlineSlices = (dashboard: Dashboard) =>
  dashboard.airlineConcentration.flatMap((row) => [
    ...row.top.map(({ airline, share }, order) => ({
      year: row.year,
      code: airline,
      // TAM trades as LATAM from 2016 on; the ANAC code stays TAM.
      airline: airline === 'TAM' && row.year >= 2016 ? 'LATAM' : (AIRLINE[airline] ?? airline),
      share: 100 * share,
      order,
    })),
    {
      year: row.year,
      code: 'OUTRAS',
      airline: 'Demais',
      share: 100 * (1 - row.top3Share),
      order: row.top.length,
    },
  ]);

/** P5: passengers touching the Northeast per month, in millions. */
export const monthlySeries = (dashboard: Dashboard) =>
  dashboard.neMonthly.map((row) => ({
    year: row.year,
    month: row.month,
    millions: row.passengers / 1e6,
  }));

/** Scatter: map routes with a valid load factor, tiered like the map. */
export function scatterRoutes(dashboard: Dashboard, airports: Map<string, Airport>) {
  return dashboard.mapRoutes.flatMap((row) => {
    const from = airports.get(row.a);
    const to = airports.get(row.b);
    if (!from || !to || row.loadFactor === null) return [];
    return [
      {
        year: row.year,
        a: row.a,
        b: row.b,
        label: `${cityName(row.a, airports)} – ${cityName(row.b, airports)}`,
        short: `${shortName(row.a, airports)} – ${shortName(row.b, airports)}`,
        passengers: row.passengers,
        loadFactor: row.loadFactor,
        stageKm: row.stageKm,
        tier: routeTier(from, to),
      },
    ];
  });
}
