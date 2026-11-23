import { useCallback, useMemo } from 'react';
import { ChartSlot, QuestionSection } from './components/QuestionSection';
import { DataTable } from './components/DataTable';
import { Downloads } from './components/Downloads';
import { Legend } from './components/Legend';
import type { LegendItem } from './components/Legend';
import { DirectionSign, LocationSign } from './components/Signs';
import {
  airportChange,
  cityName,
  destinationShares,
  growthIndex,
  hubSeries,
  monthlySeries,
  scatterRoutes,
  top3Series,
} from './charts/chartData';
import {
  calendarSpec,
  changeSpec,
  destinationSpec,
  growthSpec,
  hubSpec,
  scatterSpec,
  top3Spec,
} from './charts/specs';
import { THEME } from './charts/specs';
import {
  calendarTable,
  changeTable,
  destinationTable,
  growthTable,
  hubTable,
  mapTable,
  scatterTable,
  top3Table,
} from './charts/tables';
import { VegaChart } from './charts/VegaChart';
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

const ROUTE_LEGEND: LegendItem[] = [
  { label: 'Nordeste ↔ São Paulo', color: THEME.amber, shape: 'line' },
  { label: 'Outra rota do Nordeste', color: THEME.g3, shape: 'line' },
  { label: 'Demais rotas', color: THEME.g2, shape: 'line' },
];
const DESTINATION_LEGEND: LegendItem[] = [
  { label: 'Sudeste', color: THEME.amber },
  { label: 'Nordeste', color: THEME.paper },
  { label: 'Outras regiões', color: THEME.g2 },
];
const HUB_LEGEND: LegendItem[] = [
  { label: 'Recife', color: THEME.amber, shape: 'line' },
  { label: 'Salvador', color: THEME.g2, shape: 'line' },
  { label: 'Fortaleza (tracejada)', color: THEME.paper, shape: 'dash' },
];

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
  const { firstYear, lastYear } = explorer;
  const changeFrom = 2019;
  const airportsByIcao = useMemo(
    () => new Map(dashboard.airports.map((item) => [item.icao, item])),
    [dashboard.airports],
  );
  // Specs are built once per dataset; year and airport travel as Vega signals.
  const specs = useMemo(() => {
    const start = headlines.completeYear;
    return {
      growth: growthSpec(growthIndex(dashboard), start, firstYear, lastYear),
      destination: destinationSpec(destinationShares(dashboard), start, firstYear, lastYear),
      hubs: hubSpec(hubSeries(dashboard), start, firstYear, lastYear),
      change: changeSpec(
        airportChange(dashboard, airportsByIcao, changeFrom, headlines.completeYear),
        start,
        changeFrom,
        headlines.completeYear,
      ),
      top3: top3Spec(top3Series(dashboard), start, firstYear, lastYear),
      calendar: calendarSpec(monthlySeries(dashboard), start, lastYear - firstYear + 1, lastYear),
      scatter: scatterSpec(scatterRoutes(dashboard, airportsByIcao), start),
    };
  }, [dashboard, airportsByIcao, headlines.completeYear, firstYear, lastYear]);
  const signals = useMemo(() => ({ year, ap: airport }), [year, airport]);
  const setYear = explorer.setYear;
  const onCalendarPick = useCallback(
    (_: string, value: unknown) => {
      const picked = (value as { year?: number[] } | null)?.year?.[0];
      if (picked) setYear(picked);
    },
    [setYear],
  );
  const selectedName = airport === ALL_AIRPORTS ? null : cityName(airport, airportsByIcao);
  // Alternative tables: series tables once per dataset, year-specific ones follow the filter.
  const tables = useMemo(
    () => ({
      growth: growthTable(dashboard, window),
      destination: destinationTable(dashboard),
      hubs: hubTable(dashboard, window),
      change: changeTable(dashboard, airportsByIcao, changeFrom, headlines.completeYear),
      top3: top3Table(dashboard),
      calendar: calendarTable(dashboard),
    }),
    [dashboard, airportsByIcao, window, headlines.completeYear],
  );
  const yearTables = useMemo(
    () => ({
      map: mapTable(dashboard, airportsByIcao, year),
      scatter: scatterTable(dashboard, airportsByIcao, year),
    }),
    [dashboard, airportsByIcao, year],
  );
  const busiest = headlines.busiestNeToSaoPaulo;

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
          <VegaChart
            spec={specs.growth}
            signals={signals}
            label={`Linha de ${firstYear} a ${lastYear}: passageiros crescem ${formatMultiplier(headlines.passengerGrowth)}, rotas semanais ficam no índice ${Math.round(headlines.weeklyRoutesIndex)}.`}
          />
          <DataTable table={tables.growth} />
        </QuestionSection>

        <QuestionSection
          id="p2"
          kicker="P2 · mapa · especial"
          question="Para onde vai quem embarca no Nordeste?"
          figure={southeast === null ? '—' : formatPercent(southeast)}
          figureCaption={`desce no Sudeste · ${year}`}
        >
          <div className="two-up legends">
            <Legend items={ROUTE_LEGEND} label="Legenda do mapa" />
            <Legend items={DESTINATION_LEGEND} label="Legenda das barras" />
          </div>
          <div className="two-up">
            <RouteMap
              dashboard={dashboard}
              year={year}
              airport={airport}
              interactive
              onSelectAirport={explorer.toggleAirport}
              label={`Mapa das maiores rotas de ${year}. Clique num aeroporto para filtrar as visões.`}
            />
            <VegaChart
              spec={specs.destination}
              signals={signals}
              label="Barras por ano com a parcela de quem embarca no Nordeste e desce no Sudeste, no próprio Nordeste ou em outras regiões."
            />
          </div>
          <DataTable table={yearTables.map} />
          <DataTable table={tables.destination} />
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
          <Legend items={HUB_LEGEND} label="Legenda das linhas" />
          <div className="two-up">
            <VegaChart
              spec={specs.hubs}
              signals={signals}
              label="Linhas de embarques por ano em Recife, Salvador e Fortaleza."
            />
            <VegaChart
              spec={specs.change}
              signals={signals}
              label={`Variação dos embarques de ${changeFrom} a ${headlines.completeYear} por aeroporto do Nordeste${selectedName ? `; destaque para ${selectedName}` : ''}.`}
            />
          </div>
          <DataTable table={tables.hubs} />
          <DataTable table={tables.change} />
        </QuestionSection>

        <QuestionSection
          id="p4"
          kicker="P4 · barras"
          question="Quantas companhias decidem a malha?"
          figure="3"
          figureCaption={`fazem ${formatPercent(headlines.top3Share, 1)}`}
        >
          <VegaChart
            spec={specs.top3}
            signals={signals}
            label="Barras por ano com a parcela dos passageiros das três maiores companhias."
          />
          <DataTable table={tables.top3} />
        </QuestionSection>

        <QuestionSection
          id="p5"
          kicker="P5 · calendário · especial"
          question="Quando o Nordeste voa?"
          figure={headlines.peakMonths.map(monthInitial).join(' · ')}
          figureCaption="picos todo ano"
        >
          <VegaChart
            spec={specs.calendar}
            signals={signals}
            selections={['pickYear']}
            onSelect={onCalendarPick}
            label="Calendário com passageiros por mês e ano no Nordeste; clique numa linha para escolher o ano."
          />
          <p className="caption">
            Mais escuro = menos passageiros · mais amarelo = mais passageiros
          </p>
          <DataTable table={tables.calendar} />
        </QuestionSection>

        <QuestionSection
          id="p6"
          kicker="P1 · P2 · scatter"
          question="As rotas do Nordeste são longas e cheias?"
          figure={busiest ? `${Math.floor(busiest.minLoadFactor)}%+` : '—'}
          figureCaption={
            busiest
              ? `ocupação · +${new Intl.NumberFormat('pt-BR').format(Math.floor(busiest.minStageKm / 100) * 100)} km`
              : 'ocupação × distância'
          }
        >
          <Legend
            items={ROUTE_LEGEND.map((item) => ({ ...item, shape: 'square' }))}
            label="Legenda do scatter"
          />
          <VegaChart
            spec={specs.scatter}
            signals={signals}
            label="Dispersão das maiores rotas do ano: distância da etapa no eixo horizontal, ocupação no vertical; em amarelo, Nordeste para São Paulo."
          />
          <DataTable table={yearTables.scatter} />
        </QuestionSection>
      </section>

      <Downloads index={dashboard.index} />

      <footer className="footnote">
        Fonte: ANAC, Dados Estatísticos do Transporte Aéreo (voos domésticos regulares, 2000 a{' '}
        {headlines.latestYear}; {headlines.latestYear} só {window}), Aeródromos Públicos e IBGE.
        Passageiros pagos + grátis por etapa de voo.
      </footer>
    </main>
  );
}
