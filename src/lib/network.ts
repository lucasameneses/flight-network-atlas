import type { Airport } from '../types/data';
import type { MapRouteRow } from '../types/dashboard';

export const NORTHEAST_STATES = new Set(['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE']);
/** São Paulo metropolitan airports: Guarulhos, Congonhas and Viracopos. */
export const SAO_PAULO_AIRPORTS = new Set(['SBGR', 'SBSP', 'SBKP']);

/** 2 = Northeast ↔ São Paulo (the answer, drawn in yellow), 1 = other Northeast route, 0 = rest. */
export type RouteTier = 0 | 1 | 2;

export type MapRoute = MapRouteRow & {
  tier: RouteTier;
  from: Airport;
  to: Airport;
};

export type MapNode = Airport & { passengers: number; northeast: boolean };

export function isNortheast(airport: Airport | undefined): boolean {
  return airport ? NORTHEAST_STATES.has(airport.state) : false;
}

export function routeTier(a: Airport, b: Airport): RouteTier {
  const northeast = isNortheast(a) || isNortheast(b);
  if (!northeast) return 0;
  const saoPaulo = SAO_PAULO_AIRPORTS.has(a.icao) || SAO_PAULO_AIRPORTS.has(b.icao);
  return saoPaulo ? 2 : 1;
}

/** Routes of one year joined to their airports, plus each airport's passengers on those routes. */
export function networkForYear(
  rows: MapRouteRow[],
  airports: Map<string, Airport>,
  year: number,
): { routes: MapRoute[]; nodes: MapNode[] } {
  const routes: MapRoute[] = [];
  const nodes = new Map<string, MapNode>();
  for (const row of rows) {
    if (row.year !== year) continue;
    const from = airports.get(row.a);
    const to = airports.get(row.b);
    if (!from || !to) continue; // export guarantees registered endpoints; stay defensive
    routes.push({ ...row, from, to, tier: routeTier(from, to) });
    for (const airport of [from, to]) {
      const node = nodes.get(airport.icao) ?? {
        ...airport,
        passengers: 0,
        northeast: isNortheast(airport),
      };
      node.passengers += row.passengers;
      nodes.set(airport.icao, node);
    }
  }
  routes.sort((x, y) => x.tier - y.tier || x.passengers - y.passengers);
  return { routes, nodes: [...nodes.values()].sort((x, y) => y.passengers - x.passengers) };
}

export const touches = (route: MapRoute, icao: string) => route.a === icao || route.b === icao;

/** How many routes of each tier the map draws; the rest stay in the totals but off the map. */
export const MAP_ROUTE_LIMITS: Record<RouteTier, number> = { 2: 20, 1: 14, 0: 10 };

/**
 * The routes worth drawing: the largest of each tier (the answer, yellow, first), plus every
 * route of the selected airport so choosing one never shows an empty map. Order is kept.
 */
/** Limits for the expanded map, where the reader wants detail. */
export const MAP_ROUTE_LIMITS_EXPANDED: Record<RouteTier, number> = { 2: 40, 1: 40, 0: 40 };

export function visibleRoutes(
  routes: MapRoute[],
  airport: string | null,
  limits: Record<RouteTier, number> = MAP_ROUTE_LIMITS,
): MapRoute[] {
  const ranked = new Map<RouteTier, MapRoute[]>();
  for (const route of routes) ranked.set(route.tier, [...(ranked.get(route.tier) ?? []), route]);
  const keep = new Set<MapRoute>();
  for (const [tier, list] of ranked)
    [...list]
      .sort((x, y) => y.passengers - x.passengers)
      .slice(0, limits[tier])
      .forEach((route) => keep.add(route));
  return routes.filter((route) => keep.has(route) || (airport !== null && touches(route, airport)));
}
