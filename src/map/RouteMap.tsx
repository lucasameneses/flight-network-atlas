import { useEffect, useMemo, useRef } from 'react';
import * as d3 from 'd3';
import { feature } from 'topojson-client';
import type { FeatureCollection } from 'geojson';
import type { GeometryCollection } from 'topojson-specification';
import { ALL_AIRPORTS } from '../state/explorer';
import {
  MAP_ROUTE_LIMITS,
  MAP_ROUTE_LIMITS_EXPANDED,
  networkForYear,
  touches,
  visibleRoutes,
} from '../lib/network';
import type { Airport } from '../types/data';
import type { Dashboard } from '../types/dashboard';

const COLORS = {
  sign: '#151515',
  amber: '#ffc800',
  paper: '#f2f2f2',
  g2: '#6b6b6b',
  g3: '#9a9a9a',
  cyan: '#4a9aa5',
  land: '#262626',
};
const LABELS: Record<string, string> = {
  SBGR: 'GUARULHOS',
  SBRF: 'RECIFE',
  SBSV: 'SALVADOR',
  SBFZ: 'FORTALEZA',
  SBBR: 'BRASÍLIA',
};
const shortLabel = (name: string) => (name.split(' - ')[0].split('/').pop() ?? name).toUpperCase();
const WIDTH = 560;
const HEIGHT = 560;
const formatter = new Intl.NumberFormat('pt-BR');
const radius = d3.scaleSqrt().domain([0, 30_000_000]).range([2, 14]);
const MAX_ZOOM = 8;
const LABEL_COUNT = 14; // airports named on the expanded map

type Selected = { airport: string };
type Sized = Airport & { passengers: number };

/** Marks keep their on-screen size while the map is zoomed: sizes are divided by the zoom factor. */
function sizeMarks(
  view: d3.Selection<SVGGElement, unknown, SVGSVGElement | null, unknown>,
  k: number,
  { airport }: Selected,
) {
  view
    .selectAll<SVGCircleElement, Sized>('g.nodes circle')
    .attr('r', (d) => radius(d.passengers) / k)
    .attr('stroke-width', (d) => (d.icao === airport ? 3 : 1.5) / k);
  view
    .selectAll<SVGTextElement, Sized>('g.labels text')
    .attr('dx', (d) => (radius(d.passengers) + 5) / k)
    .attr('dy', 5 / k)
    .attr('font-size', 15 / k);
}

type Props = {
  dashboard: Dashboard;
  year: number;
  airport?: string;
  interactive?: boolean;
  /** Fills its frame, draws more routes and labels, and can be zoomed and panned. */
  expanded?: boolean;
  onSelectAirport?: (icao: string) => void;
  label: string;
};

/** D3 network map: owns every SVG child inside its ref; React only supplies data and selection. */
export function RouteMap({
  dashboard,
  year,
  airport = ALL_AIRPORTS,
  interactive = false,
  expanded = false,
  onSelectAirport,
  label,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomK = useRef(1); // current zoom factor; marks keep their on-screen size
  const airportRef = useRef(airport);
  airportRef.current = airport;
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
    const limits = expanded ? MAP_ROUTE_LIMITS_EXPANDED : MAP_ROUTE_LIMITS;
    const routes = visibleRoutes(full.routes, airport === ALL_AIRPORTS ? null : airport, limits);
    const ends = new Set(routes.flatMap((route) => [route.a, route.b]));
    return { routes, nodes: full.nodes.filter((node) => ends.has(node.icao)) };
  }, [dashboard.mapRoutes, airports, year, airport, expanded]);

  // Zoom and pan only on the expanded map; leaving it puts the view back.
  useEffect(() => {
    if (!expanded || !svgRef.current) return;
    const svg = d3.select(svgRef.current);
    const view = svg.select<SVGGElement>('g.view');
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      .translateExtent([
        [0, 0],
        [WIDTH, HEIGHT],
      ])
      .on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        view.attr('transform', event.transform.toString());
        zoomK.current = event.transform.k;
        sizeMarks(view, event.transform.k, { airport: airportRef.current });
      });
    svg.call(zoom);
    return () => {
      svg.on('.zoom', null);
      view.attr('transform', null);
      zoomK.current = 1;
    };
  }, [expanded]);

  useEffect(() => {
    const svg = d3.select(svgRef.current);
    if (!svgRef.current) return;
    const view = svg
      .selectAll<SVGGElement, null>('g.view')
      .data([null])
      .join('g')
      .attr('class', 'view');
    const k = zoomK.current;
    const path = d3.geoPath(projection);
    const point = (item: Airport) => projection([item.longitude, item.latitude]) ?? [0, 0];
    const width = d3.scaleSqrt().domain([0, 3_500_000]).range([0.5, 4]);
    const selected = airport !== ALL_AIRPORTS;
    const topNodes = new Set(network.nodes.slice(0, LABEL_COUNT).map((node) => node.icao));

    view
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
      .attr('stroke-width', 1)
      .attr('vector-effect', 'non-scaling-stroke');

    const routeOpacity = (tier: number, hit: boolean) => {
      if (selected) return hit ? 0.95 : 0.08;
      return tier > 0 ? 0.95 : 0.4;
    };
    view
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
      .attr('stroke', (d) => (d.tier === 2 ? COLORS.amber : d.tier === 1 ? COLORS.cyan : COLORS.g2))
      .attr('stroke-width', (d) => width(d.passengers))
      .attr('stroke-linecap', 'round')
      .attr('vector-effect', 'non-scaling-stroke')
      .attr('stroke-opacity', (d) => routeOpacity(d.tier, touches(d, airport)))
      .selectAll('title')
      .data((d) => [d])
      .join('title')
      .text((d) => `${d.from.name} – ${d.to.name}: ${formatter.format(d.passengers)} passageiros`);

    const nodes = view
      .selectAll('g.nodes')
      .data([null])
      .join('g')
      .attr('class', 'nodes')
      .selectAll<SVGCircleElement, (typeof network.nodes)[number]>('circle')
      .data(network.nodes, (d) => d.icao)
      .join('circle')
      .attr('cx', (d) => point(d)[0])
      .attr('cy', (d) => point(d)[1])
      .attr('r', (d) => radius(d.passengers) / k)
      .attr('fill', (d) => (d.northeast ? COLORS.paper : COLORS.g3))
      .attr('stroke', (d) => (d.icao === airport ? COLORS.amber : COLORS.sign))
      .attr('stroke-width', (d) => (d.icao === airport ? 3 : 1.5) / k)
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

    view
      .selectAll('g.labels')
      .data([null])
      .join('g')
      .attr('class', 'labels')
      .selectAll('text')
      .data(
        network.nodes.filter((d) => LABELS[d.icao] || (expanded && topNodes.has(d.icao))),
        (d) => (d as (typeof network.nodes)[number]).icao,
      )
      .join('text')
      .attr('x', (d) => point(d)[0])
      .attr('y', (d) => point(d)[1])
      .attr('dx', (d) => (radius(d.passengers) + 5) / k)
      .attr('dy', 5 / k)
      .attr('fill', COLORS.paper)
      .attr('font-family', "'Barlow Condensed', 'Arial Narrow', sans-serif")
      .attr('font-weight', 700)
      .attr('font-size', 15 / k)
      .attr('pointer-events', 'none')
      .text((d) => LABELS[d.icao] ?? shortLabel(d.name));
  }, [network, projection, states, airport, interactive, expanded, onSelectAirport]);

  return (
    <svg
      ref={svgRef}
      className={expanded ? 'route-map route-map-expanded' : 'route-map'}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
    />
  );
}
