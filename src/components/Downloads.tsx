import { useMemo } from 'react';
import { LocationSign } from './Signs';
import { downloadCard } from '../lib/downloads';
import { windowLabel } from '../lib/format';
import type { DashboardIndex } from '../types/dashboard';

const base = import.meta.env.BASE_URL;

/** One file for new research: every source row behind the views, unaggregated, as ANAC publishes it. */
export function Downloads({ index }: { index: DashboardIndex }) {
  const card = useMemo(() => downloadCard(index.download, base), [index.download]);
  const latest = index.window.latestYear;
  return (
    <section id="dados" className="downloads" aria-labelledby="dados-title">
      <LocationSign>Baixar os dados</LocationSign>
      <div className="download-card">
        <div className="download-text">
          <h2 id="dados-title">A base completa que usamos</h2>
          <p>
            Todos os voos domésticos regulares da ANAC de 2000 a {latest}, sem nenhuma agregação:
            uma linha por companhia, mês e etapa de voo, com as {card.columns} colunas originais.
          </p>
          <p className="caption">
            {card.rows} linhas · CSV de {card.csvSize} · separador ; · vírgula decimal · {latest} só{' '}
            {windowLabel(index.window.months)} · fonte atualizada em {card.updated}
          </p>
        </div>
        <a className="sign-direction download-button" href={card.href} download>
          Baixar CSV · {card.zipSize} (.zip)
        </a>
      </div>
      <p className="download-note">
        Quer também voos internacionais e não regulares? O arquivo original completo está na{' '}
        <a href={card.sourcePage} rel="noreferrer" target="_blank">
          página de dados abertos da ANAC
        </a>
        . Ao reutilizar, cite a ANAC como fonte. Passageiros são contados por etapa de voo, não por
        itinerário.
      </p>
    </section>
  );
}
