import { z } from 'zod';
import { airportSchema, manifestSchema, routeSchema } from '../types/data';
import type { Catalog, Route } from '../types/data';

const base = import.meta.env.BASE_URL;

class MissingExportError extends Error {}

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(`${base}data/${path}`);
  const contentType = response.headers.get('content-type') ?? '';
  // Vite dev sometimes falls back to index.html (status 200) for a missing asset.
  if (response.status === 404 || (response.ok && contentType.includes('text/html'))) {
    throw new MissingExportError(`Arquivo de dados ausente: ${path}.`);
  }
  if (!response.ok) throw new Error(`Não foi possível carregar ${path} (${response.status}).`);
  return response.json();
}

export async function loadCatalog(): Promise<Catalog> {
  let manifestData: unknown;
  try {
    manifestData = await fetchJson('manifest.json');
  } catch (error) {
    // Only the missing manifest activates the synthetic demo in local development.
    // Invalid official exports must fail loudly instead of being masked by mock data.
    if (!import.meta.env.DEV || !(error instanceof MissingExportError)) throw error;
    console.warn('Using development-only synthetic fixture:', error);
    const { demoAirports } = await import('./demoFixture');
    return {
      manifest: {
        schemaVersion: 1,
        source: 'ANAC',
        status: 'verified',
        updatedAt: 'DEV FIXTURE — NOT REAL ANAC DATA',
        availableYears: [2000, 2019, 2025],
        coverageNote: 'Valores fictícios de demonstração, sem valor de pesquisa.',
      },
      airports: demoAirports,
      mode: 'demo',
    };
  }
  const manifest = manifestSchema.parse(manifestData);
  const airports = z.array(airportSchema).parse(await fetchJson('airports.json'));
  return { manifest, airports, mode: 'official' };
}

export async function loadRoutes(catalog: Catalog, year: number): Promise<Route[]> {
  if (!catalog.manifest.availableYears.includes(year)) {
    throw new Error(`O ano ${year} não está disponível na base carregada.`);
  }
  if (catalog.mode === 'demo') {
    if (!import.meta.env.DEV) throw new Error('Dados de demonstração indisponíveis na produção.');
    const { demoRoutes } = await import('./demoFixture');
    return demoRoutes.filter((item) => item.year === year);
  }
  return z.array(routeSchema).parse(await fetchJson(`routes/${year}.json`));
}
