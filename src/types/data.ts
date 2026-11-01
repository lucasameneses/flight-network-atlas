import { z } from 'zod';

export const airportSchema = z.object({
  icao: z.string().regex(/^[A-Z0-9]{4}$/),
  name: z.string().min(1),
  state: z.string().length(2),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const routeSchema = z.object({
  year: z.number().int().min(2000),
  origin: z.string().regex(/^[A-Z0-9]{4}$/),
  destination: z.string().regex(/^[A-Z0-9]{4}$/),
  passengers: z.number().int().nonnegative(),
  departures: z.number().int().nonnegative(),
});

export const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  status: z.literal('verified'),
  source: z.literal('ANAC'),
  updatedAt: z.string(),
  availableYears: z.array(z.number().int().min(2000)).nonempty(),
  coverageNote: z.string(),
});

export type Airport = z.infer<typeof airportSchema>;
export type Route = z.infer<typeof routeSchema>;
export type Manifest = z.infer<typeof manifestSchema>;
export type Catalog = { manifest: Manifest; airports: Airport[]; mode: 'official' | 'demo' };
