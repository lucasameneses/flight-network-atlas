import { useEffect, useRef, useState } from 'react';
import type { TopLevelSpec } from 'vega-lite';
import type { View } from 'vega';

type Signals = Record<string, string | number>;

type Props = {
  spec: TopLevelSpec;
  signals: Signals; // pushed into the view without re-embedding
  label: string; // accessible description of the chart
  onSelect?: (name: string, value: unknown) => void; // Vega selection params to listen to
  selections?: string[];
  /** A click on a mark that carries data; the datum is the mark's row. */
  onClick?: (datum: Record<string, unknown>) => void;
};

const LOCALE = {
  decimal: ',',
  thousands: '.',
  grouping: [3],
  currency: ['R$', ''] as [string, string],
};

/** Vega-Embed owns its container. The spec embeds once; filter changes travel as signals. */
export function VegaChart({ spec, signals, label, onSelect, selections = [], onClick }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View | null>(null);
  const signalsRef = useRef(signals);
  const onSelectRef = useRef(onSelect);
  const onClickRef = useRef(onClick);
  const [error, setError] = useState<string | null>(null);
  signalsRef.current = signals;
  onSelectRef.current = onSelect;
  onClickRef.current = onClick;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    let disposed = false;
    let finalize: (() => void) | undefined;
    // One host per embed: StrictMode runs this twice, and finalizing the stale view
    // must not strip the click listeners of the live one.
    const host = element.appendChild(document.createElement('div'));
    host.style.width = '100%';
    // Vega is loaded on demand so the first paint does not wait for it.
    void import('vega-embed')
      .then(({ default: embed }) =>
        embed(host, spec, { actions: false, renderer: 'svg', formatLocale: LOCALE }),
      )
      .then((result) => {
        if (disposed) {
          result.finalize();
          return;
        }
        finalize = result.finalize;
        viewRef.current = result.view;
        for (const [name, value] of Object.entries(signalsRef.current))
          result.view.signal(name, value);
        for (const name of selections) {
          result.view.addSignalListener(name, (_, value) => onSelectRef.current?.(name, value));
        }
        result.view.addEventListener('click', (_, item) => {
          const datum = (item as { datum?: Record<string, unknown> } | null)?.datum;
          if (datum) onClickRef.current?.(datum);
        });
        void result.view.runAsync();
      })
      .catch((cause: unknown) => {
        if (!disposed)
          setError(cause instanceof Error ? cause.message : 'Falha ao desenhar o gráfico.');
      });
    return () => {
      disposed = true;
      viewRef.current = null;
      finalize?.();
      host.remove();
    };
    // Only spec identity re-embeds; selections are a static list per chart.
  }, [spec]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    for (const [name, value] of Object.entries(signals)) view.signal(name, value);
    void view.runAsync();
  }, [signals]);

  if (error) {
    return (
      <p className="status status-error" role="alert">
        Gráfico indisponível: {error}
      </p>
    );
  }
  return <div ref={containerRef} className="vega-chart" role="img" aria-label={label} />;
}
