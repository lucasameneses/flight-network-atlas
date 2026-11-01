import { useEffect, useMemo, useRef } from 'react';
import embed from 'vega-embed';
import type { TopLevelSpec } from 'vega-lite';
import { passengersByDestination } from '../lib/metrics';
import type { Route } from '../types/data';

interface Props {
  routes: Route[];
  selectedAirport: string | null;
}

export function PassengerBarChart({ routes, selectedAirport }: Props) {
  const elementRef = useRef<HTMLDivElement>(null);
  const data = useMemo(
    () => passengersByDestination(routes, selectedAirport),
    [routes, selectedAirport],
  );

  useEffect(() => {
    const element = elementRef.current;
    if (!element || data.length === 0) return;
    let disposed = false;
    let finalize: (() => void) | undefined;
    const spec: TopLevelSpec = {
      $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
      width: 'container',
      height: 270,
      data: { values: data },
      mark: { type: 'bar', color: '#2685a2', tooltip: true },
      encoding: {
        x: { field: 'destination', type: 'nominal', title: 'Destino (ICAO)', sort: '-y' },
        y: { field: 'passengers', type: 'quantitative', title: 'Passageiros (etapas)' },
        tooltip: [
          { field: 'destination', type: 'nominal', title: 'Destino' },
          { field: 'passengers', type: 'quantitative', title: 'Passageiros', format: ',.0f' },
        ],
      },
      config: {
        background: 'transparent',
        axis: { labelColor: '#d6e5ee', titleColor: '#d6e5ee' },
        view: { stroke: null },
      },
    };
    void embed(element, spec, {
      actions: false,
      renderer: 'svg',
      formatLocale: { decimal: ',', thousands: '.', grouping: [3], currency: ['R$', ''] },
    })
      .then((result) => {
        if (disposed) result.finalize();
        else finalize = result.finalize;
      })
      .catch((error: unknown) => {
        console.error('Failed to render Vega chart', error);
      });
    return () => {
      disposed = true;
      finalize?.();
    };
  }, [data]);

  if (!data.length) return <p role="status">Sem rotas para o filtro selecionado.</p>;
  return <div ref={elementRef} aria-label="Passageiros por destino" className="chart-container" />;
}
