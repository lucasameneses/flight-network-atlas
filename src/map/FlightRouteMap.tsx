import { useEffect, useRef } from 'react';
import { geoGraticule, geoMercator, geoPath, scaleSqrt, select } from 'd3';
import type { Airport, Route } from '../types/data';

interface Props {
  airports: Airport[];
  routes: Route[];
  selectedAirport: string | null;
  onSelectAirport: (icao: string | null) => void;
}

export function FlightRouteMap({ airports, routes, selectedAirport, onSelectAirport }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;
    const width = 840;
    const height = 490;
    const svg = select(svgRef.current).attr('viewBox', `0 0 ${width} ${height}`);
    svg.selectAll('*').remove(); // D3 owns this subtree; React owns only the svg element.
    const projection = geoMercator()
      .center([-53, -15])
      .scale(740)
      .translate([width / 2, height / 2]);
    const path = geoPath(projection);
    const airportByCode = new Map(airports.map((airport) => [airport.icao, airport]));
    const widths = scaleSqrt()
      .domain([0, Math.max(1, ...routes.map((route) => route.passengers))])
      .range([1, 6]);

    svg.append('rect').attr('width', width).attr('height', height).attr('fill', '#101e2f');
    svg
      .append('path')
      .datum(geoGraticule().step([10, 10])())
      .attr('d', path)
      .attr('stroke', '#314458')
      .attr('stroke-width', 0.7)
      .attr('fill', 'none');

    const validRoutes = routes.filter(
      (route) => airportByCode.has(route.origin) && airportByCode.has(route.destination),
    );
    svg
      .append('g')
      .selectAll<SVGPathElement, Route>('path')
      .data(validRoutes)
      .join('path')
      .attr('d', (route) => {
        const origin = airportByCode.get(route.origin)!;
        const destination = airportByCode.get(route.destination)!;
        return (
          path({
            type: 'LineString',
            coordinates: [
              [origin.longitude, origin.latitude],
              [destination.longitude, destination.latitude],
            ],
          }) ?? ''
        );
      })
      .attr('fill', 'none')
      .attr('stroke', (route) =>
        selectedAirport && route.origin !== selectedAirport && route.destination !== selectedAirport
          ? '#405264'
          : '#53c7dd',
      )
      .attr('stroke-opacity', (route) =>
        selectedAirport && route.origin !== selectedAirport && route.destination !== selectedAirport
          ? 0.25
          : 0.8,
      )
      .attr('stroke-width', (route) => widths(route.passengers));

    const points = svg
      .append('g')
      .selectAll<SVGCircleElement, Airport>('circle')
      .data(airports, (airport) => airport.icao)
      .join('circle')
      .attr('cx', (airport) => projection([airport.longitude, airport.latitude])?.[0] ?? 0)
      .attr('cy', (airport) => projection([airport.longitude, airport.latitude])?.[1] ?? 0)
      .attr('r', (airport) => (airport.icao === selectedAirport ? 9 : 6))
      .attr('fill', (airport) => (airport.icao === selectedAirport ? '#ffd67b' : '#edf7ff'))
      .attr('stroke', '#101e2f')
      .attr('stroke-width', 2)
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-label', (airport) => `Selecionar aeroporto ${airport.name}`)
      .style('cursor', 'pointer')
      .on('click', (_event, airport) =>
        onSelectAirport(airport.icao === selectedAirport ? null : airport.icao),
      )
      .on('keydown', (event: KeyboardEvent, airport) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelectAirport(airport.icao === selectedAirport ? null : airport.icao);
        }
      });
    points.append('title').text((airport) => `${airport.name} (${airport.icao})`);

    svg
      .append('text')
      .attr('x', 20)
      .attr('y', height - 20)
      .attr('fill', '#a6b9cc')
      .attr('font-size', 13)
      .text('Projeção geográfica ilustrativa · contornos IBGE ainda não integrados');
  }, [airports, routes, selectedAirport, onSelectAirport]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label="Mapa de aeroportos e rotas. Use Tab para selecionar um aeroporto."
      className="route-map"
    />
  );
}
