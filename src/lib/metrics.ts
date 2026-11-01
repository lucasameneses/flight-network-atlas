import type { Route } from '../types/data';

export interface DestinationVolume {
  destination: string;
  passengers: number;
}

/**
 * Sum directional origin→destination passenger legs, not connecting passenger itineraries.
 */
export function passengersByDestination(
  routes: Route[],
  selectedAirport: string | null,
): DestinationVolume[] {
  const totals = new Map<string, number>();
  for (const route of routes) {
    if (selectedAirport && route.origin !== selectedAirport) continue;
    totals.set(route.destination, (totals.get(route.destination) ?? 0) + route.passengers);
  }
  return Array.from(totals, ([destination, passengers]) => ({ destination, passengers })).sort(
    (a, b) => b.passengers - a.passengers,
  );
}

export function routeTotalPassengers(routes: Route[]): number {
  return routes.reduce((sum, item) => sum + item.passengers, 0);
}
