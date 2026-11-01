import { useEffect, useState } from 'react';
import { loadCatalog, loadRoutes } from '../data/loadData';
import type { Catalog, Route } from '../types/data';

export function useNetworkExplorer() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [year, setYear] = useState<number>(2025);
  const [selectedAirport, setSelectedAirport] = useState<string | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void loadCatalog()
      .then((result) => {
        if (cancelled) return;
        setCatalog(result);
        setYear(
          result.manifest.availableYears.includes(2025) ? 2025 : result.manifest.availableYears[0],
        );
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error ? cause.message : 'Erro desconhecido ao carregar os dados.',
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!catalog) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void loadRoutes(catalog, year)
      .then((records) => {
        if (!cancelled) setRoutes(records);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setRoutes([]);
          setError(cause instanceof Error ? cause.message : 'Erro desconhecido nos dados.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [catalog, year]);

  return { catalog, year, setYear, selectedAirport, setSelectedAirport, routes, loading, error };
}
