import { z } from 'zod';
import type { Topology } from 'topojson-specification';
import { airportSchema } from '../types/data';
import { dashboardIndexSchema, dashboardSchemas } from '../types/dashboard';
import type { Dashboard, DashboardDatasetId } from '../types/dashboard';

export class DashboardDataError extends Error {}

type Fetcher = (path: string) => Promise<unknown>;

const base = import.meta.env.BASE_URL;

async function fetchDashboardJson(path: string): Promise<unknown> {
  const response = await fetch(`${base}data/${path}`);
  const contentType = response.headers.get('content-type') ?? '';
  // Vite dev falls back to index.html (status 200) for a missing asset.
  if (response.status === 404 || (response.ok && contentType.includes('text/html'))) {
    throw new DashboardDataError(`Arquivo de dados ausente: ${path}.`);
  }
  if (!response.ok) {
    throw new DashboardDataError(`Não foi possível carregar ${path} (${response.status}).`);
  }
  return response.json();
}

function parse<T>(schema: z.ZodType<T>, data: unknown, path: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.length ? ` em ${issue.path.join('.')}` : '';
    throw new DashboardDataError(
      `Dados inválidos em ${path}${where}: ${issue?.message ?? 'formato inesperado'}.`,
    );
  }
  return result.data;
}

/** Load and validate every dashboard dataset; any missing or invalid file rejects the whole load. */
export async function loadDashboard(fetcher: Fetcher = fetchDashboardJson): Promise<Dashboard> {
  const index = parse(
    dashboardIndexSchema,
    await fetcher('dashboard/index.json'),
    'dashboard/index.json',
  );
  const ids = Object.keys(dashboardSchemas) as DashboardDatasetId[];
  const listed = new Set(index.datasets.map((entry) => entry.id));
  const missing = ids.filter((id) => !listed.has(id));
  if (missing.length) {
    throw new DashboardDataError(`O índice não lista os conjuntos: ${missing.join(', ')}.`);
  }
  const airports = parse(
    z.array(airportSchema).nonempty(),
    await fetcher('airports.json'),
    'airports.json',
  );
  const topology = (await fetcher(index.geography.path)) as Partial<Topology> | null;
  const layer =
    topology?.type === 'Topology' ? topology.objects?.[index.geography.object] : undefined;
  if (
    !layer ||
    layer.type !== 'GeometryCollection' ||
    layer.geometries.length !== index.geography.features
  ) {
    throw new DashboardDataError(`Contorno dos estados inválido em ${index.geography.path}.`);
  }
  const rows = await Promise.all(
    ids.map(async (id) => {
      const path = `dashboard/${id}.json`;
      const schema = dashboardSchemas[id] as z.ZodType<unknown>;
      const data = parse(z.array(schema).nonempty(), await fetcher(path), path);
      return [id, data] as const;
    }),
  );
  const byId = Object.fromEntries(rows) as Record<DashboardDatasetId, unknown>;
  return {
    index,
    national: byId.national as Dashboard['national'],
    neDestinations: byId['ne-destinations'] as Dashboard['neDestinations'],
    neAirportYears: byId['ne-airport-years'] as Dashboard['neAirportYears'],
    hubDestinations: byId['hub-destinations'] as Dashboard['hubDestinations'],
    neMonthly: byId['ne-monthly'] as Dashboard['neMonthly'],
    airlineConcentration: byId['airline-concentration'] as Dashboard['airlineConcentration'],
    mapRoutes: byId['map-routes'] as Dashboard['mapRoutes'],
    airports,
    geography: { topology: topology as Topology, object: index.geography.object },
  };
}
