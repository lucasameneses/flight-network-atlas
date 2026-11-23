import { useMemo, useState } from 'react';
import { ChartSlot, QuestionSection } from './components/QuestionSection';
import { DirectionSign, LocationSign } from './components/Signs';
import { computeHeadlines } from './lib/headlines';
import {
  formatMultiplier,
  formatPercent,
  formatSigned,
  monthInitial,
  windowLabel,
} from './lib/format';
import { useDashboard } from './state/useDashboard';
import type { Dashboard } from './types/dashboard';

const AIRPORT_OPTIONS = [
  { icao: 'ALL', label: 'Todos' },
  { icao: 'SBRF', label: 'Recife' },
  { icao: 'SBFZ', label: 'Fortaleza' },
  { icao: 'SBSV', label: 'Salvador' },
  { icao: 'SBSG', label: 'Natal' },
  { icao: 'SBMO', label: 'Maceió' },
];

export default function App() {
  const state = useDashboard();
  return (
    <div className="page">
      <header className="hero">
        <div className="hero-text">
          <LocationSign>Flight Network Atlas</LocationSign>
          <h1>Para onde voa o Nordeste?</h1>
          <p className="caption">ANAC · voos domésticos · 2000–2026</p>
          <nav className="hero-nav" aria-label="Seções">
            <DirectionSign href="#perguntas">↓ Perguntas</DirectionSign>
            <DirectionSign href="#dados">Baixar os dados →</DirectionSign>
          </nav>
        </div>
        <ChartSlot label="Mapa de 2025" />
      </header>
      {state.status === 'loading' && <p className="status">Carregando dados da ANAC…</p>}
      {state.status === 'error' && (
        <p className="status status-error" role="alert">
          <b>Dados indisponíveis.</b> {state.message}
        </p>
      )}
      {state.status === 'ready' && <Explorer dashboard={state.dashboard} />}
    </div>
  );
}

function Explorer({ dashboard }: { dashboard: Dashboard }) {
  const headlines = useMemo(() => computeHeadlines(dashboard), [dashboard]);
  const [year, setYear] = useState(headlines.completeYear);
  const [airport, setAirport] = useState('ALL');
  const years = dashboard.national.map((row) => row.year);
  const southeast = headlines.southeastShare(year);
  const window = windowLabel(headlines.windowMonths);

  return (
    <main>
      <section id="perguntas" className="questions" aria-label="Perguntas">
        <div className="controls" role="group" aria-label="Filtros">
          <label htmlFor="year">
            Ano
            <input
              id="year"
              type="range"
              min={Math.min(...years)}
              max={Math.max(...years)}
              step={1}
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            />
            <output htmlFor="year">{year}</output>
          </label>
          <label htmlFor="airport">
            Aeroporto
            <select
              id="airport"
              value={airport}
              onChange={(event) => setAirport(event.target.value)}
            >
              {AIRPORT_OPTIONS.map((option) => (
                <option key={option.icao} value={option.icao}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {year === headlines.latestYear && <span className="controls-note">{window}</span>}
        </div>

        <QuestionSection
          id="p1"
          kicker="P1 · linha"
          question="Mais rotas ou aviões mais cheios?"
          figure={formatMultiplier(headlines.passengerGrowth)}
          figureCaption={`passageiros · rotas semanais ${Math.round(headlines.weeklyRoutesIndex)}`}
        >
          <ChartSlot label="Linha índice 2000 = 100" />
        </QuestionSection>

        <QuestionSection
          id="p2"
          kicker="P2 · mapa · especial"
          question="Para onde vai quem embarca no Nordeste?"
          figure={southeast === null ? '—' : formatPercent(southeast)}
          figureCaption={`desce no Sudeste · ${year}`}
        >
          <div className="two-up">
            <ChartSlot label="Mapa com rede" />
            <ChartSlot label="Barras 100% por destino" />
          </div>
        </QuestionSection>

        <QuestionSection
          id="p3"
          kicker="P3 · linha + divergentes"
          question="Quem virou a porta de entrada?"
          figure={headlines.gatewayAirport === 'SBRF' ? 'Recife' : headlines.gatewayAirport}
          figureCaption={
            headlines.fortalezaChange === null
              ? 'embarques nas capitais'
              : `Fortaleza ${formatSigned(headlines.fortalezaChange)} desde 2019`
          }
        >
          <div className="two-up">
            <ChartSlot label="Embarques por capital" />
            <ChartSlot label="Variação por aeroporto" />
          </div>
        </QuestionSection>

        <QuestionSection
          id="p4"
          kicker="P4 · barras"
          question="Quantas companhias decidem a malha?"
          figure="3"
          figureCaption={`fazem ${formatPercent(headlines.top3Share, 1)}`}
        >
          <ChartSlot label="Parcela das 3 maiores" />
        </QuestionSection>

        <QuestionSection
          id="p5"
          kicker="P5 · calendário · especial"
          question="Quando o Nordeste voa?"
          figure={headlines.peakMonths.map(monthInitial).join(' · ')}
          figureCaption="picos todo ano"
        >
          <ChartSlot label="Calendário mês × ano" />
        </QuestionSection>

        <QuestionSection
          id="p6"
          kicker="P1 · P2 · scatter"
          question="As rotas do Nordeste são longas e cheias?"
          figure="—"
          figureCaption="ocupação × distância"
        >
          <ChartSlot label="Scatter de rotas" />
        </QuestionSection>
      </section>

      <section id="dados" className="downloads" aria-label="Baixar os dados">
        <LocationSign>Baixar os dados</LocationSign>
        <ChartSlot label="Tabela de downloads" />
      </section>

      <footer className="footnote">
        Fonte: ANAC, Dados Estatísticos do Transporte Aéreo (voos domésticos regulares, 2000 a{' '}
        {headlines.latestYear}; {headlines.latestYear} só {window}), Aeródromos Públicos e IBGE.
        Passageiros pagos + grátis por etapa de voo.
      </footer>
    </main>
  );
}
