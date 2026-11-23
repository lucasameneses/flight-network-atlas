import { useEffect, useState } from 'react';
import { loadDashboard } from '../data/loadDashboard';
import type { Dashboard } from '../types/dashboard';

type State =
  | { status: 'loading' }
  | { status: 'ready'; dashboard: Dashboard }
  | { status: 'error'; message: string };

/** Load the validated dashboard exports once; invalid or missing data ends in an error state. */
export function useDashboard(): State {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    loadDashboard()
      .then((dashboard) => {
        if (!cancelled) setState({ status: 'ready', dashboard });
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message:
              cause instanceof Error ? cause.message : 'Erro desconhecido ao carregar os dados.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}
