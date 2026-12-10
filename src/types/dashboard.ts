import { z } from 'zod';
import type { Topology } from 'topojson-specification';
import type { Airport } from './data';

const year = z.number().int().min(2000).max(2100);
const icao = z.string().regex(/^[A-Z0-9]{4}$/);
const count = z.number().int().nonnegative();
const region = z.enum(['NORTE', 'NORDESTE', 'CENTRO-OESTE', 'SUDESTE', 'SUL']);

export const nationalRowSchema = z.object({
  year,
  passengers: count,
  windowPassengers: count,
  windowDepartures: count,
  seatsPerDeparture: z.number().nonnegative(),
  loadFactor: z.number().min(0).max(100),
  stageKm: z.number().nonnegative(),
  windowWeeklyRoutes: count,
});

export const neDestinationRowSchema = z.object({
  year,
  destinationRegion: region,
  passengers: count,
});

export const neAirportYearRowSchema = z.object({
  year,
  airport: icao,
  passengers: count,
  windowPassengers: count,
});

export const hubDestinationRowSchema = z.object({
  year,
  airport: icao,
  windowWeeklyDestinations: count,
});

export const neMonthlyRowSchema = z.object({
  year,
  month: z.number().int().min(1).max(12),
  passengers: count,
});

export const airlineConcentrationRowSchema = z.object({
  year,
  airlines: count,
  top3Share: z.number().min(0).max(1),
  top: z.array(z.object({ airline: z.string(), share: z.number().min(0).max(1) })).max(3),
  hhi: z.number().min(0).max(10000),
});

export const mapRouteRowSchema = z
  .object({
    year,
    a: icao,
    b: icao,
    passengers: count,
    departures: z.number().int().positive(),
    loadFactor: z.number().min(0).max(100).nullable(),
    stageKm: z.number().positive(),
  })
  .refine((row) => row.a < row.b, { message: 'map route pair must be ordered (a < b)' });

export const datasetEntrySchema = z.object({
  id: z.string().min(1),
  json: z.string().min(1),
  rows: count,
  columns: z.array(z.string()).nonempty(),
  years: z.tuple([year, year]).nullable().optional(),
  jsonBytes: count,
});

export const dashboardIndexSchema = z.object({
  schemaVersion: z.literal(1),
  generatedBy: z.string(),
  generatedAt: z.string(),
  source: z.string(),
  window: z.object({
    latestYear: year,
    months: z.array(z.number().int().min(1).max(12)).nonempty(),
    weeklyMinDepartures: z.number().int().positive(),
  }),
  definitions: z.record(z.string(), z.string()),
  sourceIssues: z
    .object({
      loadFactorAboveCapacity: z.array(
        z.object({
          year,
          a: icao,
          b: icao,
          passengers: count,
          departures: count,
          sourceLoadFactor: z.number(),
        }),
      ),
    })
    .optional(),
  datasets: z.array(datasetEntrySchema).nonempty(),
  geography: z.object({ path: z.string().min(1), object: z.string().min(1), features: count }),
  download: z.object({
    path: z.string().regex(/^download\/[\w.-]+\.zip$/),
    file: z.string().min(1),
    rows: count,
    columns: z.array(z.string()).nonempty(),
    csvBytes: count,
    zipBytes: count,
    sourceUpdated: z.string(),
    sourcePage: z.url(),
  }),
});

export const dashboardSchemas = {
  national: nationalRowSchema,
  'ne-destinations': neDestinationRowSchema,
  'ne-airport-years': neAirportYearRowSchema,
  'hub-destinations': hubDestinationRowSchema,
  'ne-monthly': neMonthlyRowSchema,
  'airline-concentration': airlineConcentrationRowSchema,
  'map-routes': mapRouteRowSchema,
} as const;

export type DashboardDatasetId = keyof typeof dashboardSchemas;
export type NationalRow = z.infer<typeof nationalRowSchema>;
export type NeDestinationRow = z.infer<typeof neDestinationRowSchema>;
export type NeAirportYearRow = z.infer<typeof neAirportYearRowSchema>;
export type HubDestinationRow = z.infer<typeof hubDestinationRowSchema>;
export type NeMonthlyRow = z.infer<typeof neMonthlyRowSchema>;
export type AirlineConcentrationRow = z.infer<typeof airlineConcentrationRowSchema>;
export type MapRouteRow = z.infer<typeof mapRouteRowSchema>;
export type DatasetEntry = z.infer<typeof datasetEntrySchema>;
export type SourceDownload = z.infer<typeof dashboardIndexSchema>['download'];
export type DashboardIndex = z.infer<typeof dashboardIndexSchema>;

export type Dashboard = {
  index: DashboardIndex;
  national: NationalRow[];
  neDestinations: NeDestinationRow[];
  neAirportYears: NeAirportYearRow[];
  hubDestinations: HubDestinationRow[];
  neMonthly: NeMonthlyRow[];
  airlineConcentration: AirlineConcentrationRow[];
  mapRoutes: MapRouteRow[];
  airports: Airport[];
  geography: { topology: Topology; object: string };
};
