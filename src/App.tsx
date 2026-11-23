import { useMemo } from 'react';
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
import { RouteMap } from './map/RouteMap';
import { ALL_AIRPORTS, useExplorer } from './state/explorer';
import { useDashboard } from './state/useDashboard';
import type { Dashboard } from './types/dashboard';

const AIRPORT_OPTIONS = [
  { icao: ALL_AIRPORTS, label: 'Todos' },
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
        <div className="hero-map">
          {state.status === 'ready' ? (
            <RouteMap
              dashboard={state.dashboard}
              year={2025}
              label="Mapa das maiores rotas domésticas de 2025; em amarelo, as rotas do Nordeste para São Paulo."
            />
          ) : (
            <ChartSlot label="Mapa de 2025" />
          )}
        </div>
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
  const years = dashboard.national.map((row) => row.year);
  const explorer = useExplorer({
    year: headlines.completeYear,
    firstYear: Math.min(...years),
    lastYear: Math.max(...years),
  });
  const { year, airport } = explorer;
  const airportOptions = useMemo(() => {
    if (AIRPORT_OPTIONS.some((option) => option.icao === airport)) return AIRPORT_OPTIONS;
    const picked = dashboard.airports.find((item) => item.icao === airport);
    return [...AIRPORT_OPTIONS, { icao: airport, label: picked ? picked.name : airport }];
  }, [airport, dashboard.airports]);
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
              min={explorer.firstYear}
              max={explorer.lastYear}
              step={1}
              value={year}
              onChange={(event) => explorer.setYear(Number(event.target.value))}
            />
            <output htmlFor="year">{year}</output>
          </label>
          <button type="button" aria-pressed={explorer.playing} onClick={explorer.togglePlay}>
            {explorer.playing ? '❚❚ Pausar' : '▶ Animar'}
          </button>
          <label htmlFor="airport">
            Aeroporto
            <select
              id="airport"
              value={airport}
              onChange={(event) => explorer.setAirport(event.target.value)}
            >
              {airportOptions.map((option) => (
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
            <RouteMap
              dashboard={dashboard}
              year={year}
              airport={airport}
              interactive
              onSelectAirport={explorer.toggleAirport}
              label={`Mapa das maiores rotas de ${year}. Clique num aeroporto para filtrar as visões.`}
            />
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
