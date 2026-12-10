import { useEffect, useMemo, useRef } from 'react';
import * as d3 from 'd3';
import { feature } from 'topojson-client';
import type { FeatureCollection } from 'geojson';
import type { GeometryCollection } from 'topojson-specification';
import { ALL_AIRPORTS } from '../state/explorer';
import { networkForYear, touches, visibleRoutes } from '../lib/network';
import type { Airport } from '../types/data';
import type { Dashboard } from '../types/dashboard';

const COLORS = {
  sign: '#151515',
  amber: '#ffc800',
  paper: '#f2f2f2',
  g2: '#6b6b6b',
  g3: '#9a9a9a',
  land: '#262626',
};
const LABELS: Record<string, string> = {
  SBGR: 'GUARULHOS',
  SBRF: 'RECIFE',
  SBSV: 'SALVADOR',
  SBFZ: 'FORTALEZA',
  SBBR: 'BRASÍLIA',
};
const WIDTH = 560;
const HEIGHT = 560;
const formatter = new Intl.NumberFormat('pt-BR');

type Props = {
  dashboard: Dashboard;
  year: number;
  airport?: string;
  interactive?: boolean;
  onSelectAirport?: (icao: string) => void;
  label: string;
};

/** D3 network map: owns every SVG child inside its ref; React only supplies data and selection. */
export function RouteMap({
  dashboard,
  year,
  airport = ALL_AIRPORTS,
  interactive = false,
  onSelectAirport,
  label,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const airports = useMemo(
    () => new Map<string, Airport>(dashboard.airports.map((item) => [item.icao, item])),
    [dashboard.airports],
  );
  const states = useMemo(() => {
    const { topology, object } = dashboard.geography;
    return feature(topology, topology.objects[object] as GeometryCollection) as FeatureCollection;
  }, [dashboard.geography]);
  const projection = useMemo(
    () =>
      d3.geoMercator().fitExtent(
        [
          [8, 8],
          [WIDTH - 96, HEIGHT - 8],
        ],
        states,
      ),
    [states],
  );
  const network = useMemo(() => {
    const full = networkForYear(dashboard.mapRoutes, airports, year);
    const routes = visibleRoutes(full.routes, airport === ALL_AIRPORTS ? null : airport);
    const ends = new Set(routes.flatMap((route) => [route.a, route.b]));
    return { routes, nodes: full.nodes.filter((node) => ends.has(node.icao)) };
  }, [dashboard.mapRoutes, airports, year, airport]);

  useEffect(() => {
    const svg = d3.select(svgRef.current);
    if (!svgRef.current) return;
    const path = d3.geoPath(projection);
    const point = (item: Airport) => projection([item.longitude, item.latitude]) ?? [0, 0];
    const width = d3.scaleSqrt().domain([0, 3_500_000]).range([0.5, 4]);
    const radius = d3.scaleSqrt().domain([0, 30_000_000]).range([2, 14]);
    const selected = airport !== ALL_AIRPORTS;

    svg
      .selectAll('g.states')
      .data([null])
      .join('g')
      .attr('class', 'states')
      .selectAll('path')
      .data(states.features)
      .join('path')
      .attr('d', path)
      .attr('fill', COLORS.land)
      .attr('stroke', COLORS.sign)
      .attr('stroke-width', 1);

    const routeOpacity = (tier: number, hit: boolean) => {
      if (selected) return hit ? 0.95 : 0.08;
      return tier > 0 ? 0.95 : 0.4;
    };
    svg
      .selectAll('g.routes')
      .data([null])
      .join('g')
      .attr('class', 'routes')
      .selectAll('line')
      .data(
        network.routes,
        (d) =>
          `${(d as (typeof network.routes)[number]).a}-${(d as (typeof network.routes)[number]).b}`,
      )
      .join('line')
      .attr('x1', (d) => point(d.from)[0])
      .attr('y1', (d) => point(d.from)[1])
      .attr('x2', (d) => point(d.to)[0])
      .attr('y2', (d) => point(d.to)[1])
      .attr('stroke', (d) => (d.tier === 2 ? COLORS.amber : d.tier === 1 ? COLORS.g3 : COLORS.g2))
      .attr('stroke-width', (d) => width(d.passengers))
      .attr('stroke-linecap', 'round')
      .attr('stroke-opacity', (d) => routeOpacity(d.tier, touches(d, airport)))
      .selectAll('title')
      .data((d) => [d])
      .join('title')
      .text((d) => `${d.from.name} – ${d.to.name}: ${formatter.format(d.passengers)} passageiros`);

    const nodes = svg
      .selectAll('g.nodes')
      .data([null])
      .join('g')
      .attr('class', 'nodes')
      .selectAll<SVGCircleElement, (typeof network.nodes)[number]>('circle')
      .data(network.nodes, (d) => d.icao)
      .join('circle')
      .attr('cx', (d) => point(d)[0])
      .attr('cy', (d) => point(d)[1])
      .attr('r', (d) => radius(d.passengers))
      .attr('fill', (d) => (d.northeast ? COLORS.paper : COLORS.g3))
      .attr('stroke', (d) => (d.icao === airport ? COLORS.amber : COLORS.sign))
      .attr('stroke-width', (d) => (d.icao === airport ? 3 : 1.5))
      .attr('opacity', (d) => (!selected || d.icao === airport ? 1 : 0.4))
      .style('cursor', interactive ? 'pointer' : 'default')
      .on('click', (_event: PointerEvent, d) => {
        if (interactive && onSelectAirport) onSelectAirport(d.icao);
      });
    nodes
      .selectAll('title')
      .data((d) => [d])
      .join('title')
      .text((d) => `${d.name} (${d.icao})`);

    svg
      .selectAll('g.labels')
      .data([null])
      .join('g')
      .attr('class', 'labels')
      .selectAll('text')
      .data(
        network.nodes.filter((d) => LABELS[d.icao]),
        (d) => (d as (typeof network.nodes)[number]).icao,
      )
      .join('text')
      .attr('x', (d) => point(d)[0] + radius(d.passengers) + 5)
      .attr('y', (d) => point(d)[1] + 5)
      .attr('fill', COLORS.paper)
      .attr('font-family', "'Barlow Condensed', 'Arial Narrow', sans-serif")
      .attr('font-weight', 700)
      .attr('font-size', 15)
      .attr('pointer-events', 'none')
      .text((d) => LABELS[d.icao]);
  }, [network, projection, states, airport, interactive, onSelectAirport]);

  return (
    <svg
      ref={svgRef}
      className="route-map"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
    />
  );
}
