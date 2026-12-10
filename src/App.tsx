import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChartSlot, QuestionSection } from './components/QuestionSection';
import { Legend } from './components/Legend';
import { SectionDots } from './components/SectionDots';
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
  airlineSlices,
} from './charts/chartData';
import {
  calendarSpec,
  changeSpec,
  destinationSpec,
  growthSpec,
  hubSpec,
  routesSpec,
  top3Spec,
  airlineDonutSpec,
} from './charts/specs';
import { THEME } from './charts/specs';
import { VegaChart } from './charts/VegaChart';
import { computeHeadlines } from './lib/headlines';
import {
  formatMultiplier,
  formatPercent,
  formatSigned,
  monthLabel,
  windowLabel,
} from './lib/format';
import { RouteMap } from './map/RouteMap';
import { ALL_AIRPORTS, useExplorer } from './state/explorer';
import { useDashboard } from './state/useDashboard';
import type { Dashboard } from './types/dashboard';

const ROUTE_LEGEND: LegendItem[] = [
  { label: 'Nordeste ↔ São Paulo', color: THEME.amber, shape: 'line' },
  { label: 'Outra rota do Nordeste', color: THEME.cyan, shape: 'line' },
  { label: 'Demais rotas', color: THEME.g2, shape: 'line' },
];
const DESTINATION_LEGEND: LegendItem[] = [
  { label: 'Sudeste', color: THEME.amber },
  { label: 'Nordeste', color: THEME.cyan },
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

const DOTS = [
  { id: 'capa', label: 'Capa' },
  { id: 'p2', label: 'Para onde vai quem embarca?' },
  { id: 'p1', label: 'Mais rotas ou aviões mais cheios?' },
  { id: 'p3', label: 'Quem virou a porta de entrada?' },
  { id: 'p4', label: 'Quantas companhias?' },
  { id: 'p5', label: 'Quando o Nordeste voa?' },
  { id: 'p6', label: 'Rotas longas e cheias?' },
] as const;

export default function App() {
  const state = useDashboard();
  return (
    <div className="page">
      <header className="hero" id="capa">
        <div className="hero-text">
          <LocationSign>Flight Network Atlas</LocationSign>
          <h1>Para onde voa o Nordeste?</h1>
          <p className="caption">ANAC · voos domésticos · 2000–2026</p>
          <nav className="hero-nav" aria-label="Seções">
            <DirectionSign href="#perguntas">↓ Perguntas</DirectionSign>
            <DirectionSign href="https://www.anac.gov.br/acesso-a-informacao/dados-abertos/areas-de-atuacao/voos-e-operacoes-aereas/dados-estatisticos-do-transporte-aereo">
              Dados da ANAC ↗
            </DirectionSign>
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
  // The first question screen plays the years once by itself (not under reduced motion).
  const [mapExpanded, setMapExpanded] = useState(false);
  useEffect(() => {
    if (!mapExpanded) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMapExpanded(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [mapExpanded]);
  const autoplayed = useRef(false);
  const looping = useRef(false);
  const { togglePlay, setYear: restart, firstYear: seriesStart } = explorer;
  const playingRef = useRef(false);
  playingRef.current = explorer.playing;
  const [mapInView, setMapInView] = useState(false);
  useEffect(() => {
    const first = document.getElementById('p2');
    if (!first || globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || autoplayed.current) return;
        autoplayed.current = true;
        looping.current = true;
        restart(seriesStart);
        togglePlay();
      },
      { threshold: 0.35 },
    );
    observer.observe(first);
    const presence = new IntersectionObserver(([entry]) => setMapInView(entry.isIntersecting));
    presence.observe(first);
    return () => {
      observer.disconnect();
      presence.disconnect();
    };
  }, [togglePlay, restart, seriesStart]);

  // The automatic loop only runs while the first question is on screen.
  const heldByScroll = useRef(false);
  useEffect(() => {
    if (!looping.current) return;
    if (!mapInView && playingRef.current) {
      heldByScroll.current = true;
      togglePlay();
    } else if (mapInView && heldByScroll.current) {
      heldByScroll.current = false;
      if (!playingRef.current) togglePlay();
    }
  }, [mapInView, togglePlay]);

  // Once the years have played to the end, they start again, until the reader takes over.
  const { playing, year: shownYear, lastYear: seriesEnd } = explorer;
  useEffect(() => {
    if (!looping.current || !mapInView || playing || shownYear < seriesEnd) return;
    const timer = setTimeout(() => {
      if (!looping.current) return;
      restart(seriesStart);
      togglePlay();
    }, 4000);
    return () => clearTimeout(timer);
  }, [mapInView, playing, shownYear, seriesEnd, seriesStart, restart, togglePlay]);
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
      airlineDonut: airlineDonutSpec(airlineSlices(dashboard), start),
      calendar: calendarSpec(monthlySeries(dashboard), start, lastYear - firstYear + 1, lastYear),
      routes: routesSpec(scatterRoutes(dashboard, airportsByIcao), start),
    };
  }, [dashboard, airportsByIcao, headlines.completeYear, firstYear, lastYear]);
  const signals = useMemo(() => ({ year, ap: airport }), [year, airport]);
  // Any choice by the reader (a chart, the map, a control) ends the automatic loop.
  const { setYear: pickYear, toggleAirport, setAirport } = explorer;
  const byReader = useCallback(
    <A extends unknown[]>(action: (...args: A) => void) =>
      (...args: A) => {
        looping.current = false;
        action(...args);
      },
    [],
  );
  const chooseYear = useMemo(() => byReader(pickYear), [byReader, pickYear]);
  const chooseAirport = useMemo(() => byReader(toggleAirport), [byReader, toggleAirport]);
  const onCalendarPick = useCallback(
    (_: string, value: unknown) => {
      const picked = (value as { year?: number[] } | null)?.year?.[0];
      if (picked) chooseYear(picked);
    },
    [chooseYear],
  );
  const onYearBar = useCallback(
    (datum: Record<string, unknown>) => {
      const picked = Number(datum.year);
      if (Number.isInteger(picked)) chooseYear(picked);
    },
    [chooseYear],
  );
  const onAirportBar = useCallback(
    (datum: Record<string, unknown>) => {
      if (typeof datum.icao === 'string') chooseAirport(datum.icao);
    },
    [chooseAirport],
  );
  const selectedName = airport === ALL_AIRPORTS ? null : cityName(airport, airportsByIcao);
  const controlsBar = (
    <div className="controls" role="group" aria-label="Filtros">
      <button
        type="button"
        className="icon-button"
        aria-pressed={explorer.playing}
        aria-label={explorer.playing ? 'Pausar a animação' : 'Reproduzir a animação'}
        title={explorer.playing ? 'Pausar' : 'Reproduzir'}
        onClick={byReader(explorer.togglePlay)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {explorer.playing ? (
            <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
          ) : (
            <path d="M8 5l11 7-11 7z" />
          )}
        </svg>
      </button>
      <button
        type="button"
        className="icon-button speed"
        aria-label={`Velocidade da animação: ${explorer.speed}×. Clique para mudar.`}
        title="Velocidade"
        onClick={explorer.cycleSpeed}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 6l8 6-8 6zM12 6l8 6-8 6z" />
        </svg>
        <span>{explorer.speed}×</span>
      </button>
      <label htmlFor="year" className="timeline">
        <span className="visually-hidden">Ano</span>
        <span className="timeline-end" aria-hidden="true">
          {explorer.firstYear}
        </span>
        <input
          id="year"
          type="range"
          min={explorer.firstYear}
          max={explorer.lastYear}
          step={1}
          value={year}
          onChange={(event) => chooseYear(Number(event.target.value))}
        />
        <span className="timeline-end" aria-hidden="true">
          {explorer.lastYear}
        </span>
        <output htmlFor="year">{year}</output>
      </label>
      <label htmlFor="airport" className="airport">
        <span className="visually-hidden">Aeroporto</span>
        <select
          id="airport"
          value={airport}
          onChange={(event) => byReader(setAirport)(event.target.value)}
        >
          {airportOptions.map((option) => (
            <option key={option.icao} value={option.icao}>
              {option.icao === ALL_AIRPORTS ? 'Todos os aeroportos' : option.label}
            </option>
          ))}
        </select>
      </label>
      {year === headlines.latestYear && <span className="controls-note">{window}</span>}
    </div>
  );
  const mapFrame = (
    <div className={mapExpanded ? 'map-frame expanded' : 'map-frame'}>
      {mapExpanded && controlsBar}
      <div className="map-toolbar">
        <Legend items={ROUTE_LEGEND} label="Legenda do mapa" />
        <button
          type="button"
          className="icon-button map-expand"
          aria-pressed={mapExpanded}
          aria-label={mapExpanded ? 'Sair da tela cheia do mapa' : 'Expandir o mapa'}
          title={mapExpanded ? 'Fechar (Esc)' : 'Expandir o mapa'}
          onClick={() => setMapExpanded((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {mapExpanded ? (
              <path d="M9 3H7v4H3v2h6zM15 3h2v4h4v2h-6zM9 21H7v-4H3v-2h6zM15 21h2v-4h4v-2h-6z" />
            ) : (
              <path d="M3 3h6v2H5v4H3zM21 3v6h-2V5h-4V3zM3 21v-6h2v4h4v2zM21 21h-6v-2h4v-4h2z" />
            )}
          </svg>
        </button>
      </div>
      {mapExpanded && (
        <p className="map-hint">Roda do mouse para aproximar · arraste para mover · Esc fecha</p>
      )}
      <RouteMap
        dashboard={dashboard}
        year={year}
        airport={airport}
        interactive
        expanded={mapExpanded}
        onSelectAirport={chooseAirport}
        label={`Mapa das maiores rotas de ${year}. Clique num aeroporto para filtrar as visões.`}
      />
    </div>
  );
  const busiest = headlines.busiestNeToSaoPaulo;

  return (
    <main>
      <SectionDots items={DOTS} />
      <section id="perguntas" className="questions" aria-label="Perguntas">
        {!mapExpanded && controlsBar}

        <QuestionSection
          id="p2"
          kicker="Principal 1 de 3"
          question="Para onde vai quem embarca no Nordeste?"
          figure={southeast === null ? '—' : formatPercent(southeast)}
          figureCaption={`desce no Sudeste · ${year}`}
          howTo="Amarelo liga o Nordeste a São Paulo; clique num aeroporto ou numa barra para filtrar."
        >
          <div className="screen screen-map">
            {mapExpanded ? createPortal(mapFrame, document.body) : mapFrame}
          </div>
          <div className="screen">
            <Legend items={DESTINATION_LEGEND} label="Legenda das barras" />
            <VegaChart
              spec={specs.destination}
              signals={signals}
              onClick={onYearBar}
              label="Barras por ano com a parcela de quem embarca no Nordeste e desce no Sudeste, no próprio Nordeste ou em outras regiões; clique numa barra para escolher o ano."
            />
          </div>
        </QuestionSection>
        <QuestionSection
          id="p1"
          kicker="Principal 2 de 3"
          question="Mais rotas ou aviões mais cheios?"
          figure={formatMultiplier(headlines.passengerGrowth)}
          figureCaption={`passageiros · rotas semanais ${Math.round(headlines.weeklyRoutesIndex)}`}
          howTo="No Brasil, com o primeiro ano valendo 100, compare passageiros e rotas."
        >
          <div className="screen">
            <VegaChart
              spec={specs.growth}
              signals={signals}
              label={`Linha de ${firstYear} a ${lastYear}: passageiros crescem ${formatMultiplier(headlines.passengerGrowth)}, rotas semanais ficam no índice ${Math.round(headlines.weeklyRoutesIndex)}.`}
            />
          </div>
        </QuestionSection>
        <QuestionSection
          id="p3"
          kicker="Principal 3 de 3"
          question="Quem virou a porta de entrada?"
          figure={headlines.gatewayAirport === 'SBRF' ? 'Recife' : headlines.gatewayAirport}
          figureCaption={
            headlines.fortalezaChange === null
              ? 'embarques nas capitais'
              : `Fortaleza ${formatSigned(headlines.fortalezaChange)} desde 2019`
          }
          howTo="Linhas mostram embarques; barras, a variação desde 2019 (clique para destacar)."
        >
          <div className="screen">
            <Legend items={HUB_LEGEND} label="Legenda das linhas" />
            <VegaChart
              spec={specs.hubs}
              signals={signals}
              label="Linhas de embarques por ano em Recife, Salvador e Fortaleza."
            />
          </div>
          <div className="screen">
            <p className="caption">
              Variação dos embarques de {changeFrom} a {headlines.completeYear} · {changeFrom} é o
              último ano completo antes da pandemia · clique numa barra para filtrar
            </p>
            <VegaChart
              spec={specs.change}
              signals={signals}
              onClick={onAirportBar}
              label={`Variação dos embarques de ${changeFrom} a ${headlines.completeYear} por aeroporto do Nordeste${selectedName ? `; destaque para ${selectedName}` : ''}.`}
            />
          </div>
        </QuestionSection>
        <QuestionSection
          id="p4"
          kicker="Específica 1 de 3"
          question="Quantas companhias decidem a malha?"
          figure="3"
          figureCaption={`fazem ${formatPercent(headlines.top3Share, 1)}`}
          howTo="Nas barras, a parcela dos passageiros do Brasil nas três maiores companhias; na rosca, quanto cabe a cada uma no ano escolhido."
        >
          <div className="screen">
            <VegaChart
              spec={specs.top3}
              signals={signals}
              onClick={onYearBar}
              label="Barras por ano com a parcela dos passageiros das três maiores companhias; clique numa barra para escolher o ano."
            />
          </div>
          <div className="screen">
            <p className="caption">Quem são as três maiores em {year}</p>
            <VegaChart
              spec={specs.airlineDonut}
              signals={signals}
              label={`Rosca com a parcela dos passageiros de cada uma das três maiores companhias e das demais em ${year}.`}
            />
          </div>
        </QuestionSection>
        <QuestionSection
          id="p5"
          kicker="Específica 2 de 3"
          question="Quando o Nordeste voa?"
          figure={headlines.peakMonths.map(monthLabel).join(' · ')}
          figureCaption="meses de pico, todo ano"
          howTo="Quanto mais amarelo o mês, mais passageiros no Nordeste; clique para escolher o ano."
        >
          <div className="screen">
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
          </div>
        </QuestionSection>
        <QuestionSection
          id="p6"
          kicker="Específica 3 de 3"
          question="As rotas do Nordeste são longas e cheias?"
          figure={busiest ? `${Math.floor(busiest.minLoadFactor)}%+` : '—'}
          figureCaption={
            busiest
              ? `ocupação · +${new Intl.NumberFormat('pt-BR').format(Math.floor(busiest.minStageKm / 100) * 100)} km`
              : 'ocupação × distância'
          }
          howTo="Rotas da mais longa à mais curta; a barra mostra a ocupação dos assentos."
        >
          <div className="screen">
            <Legend
              items={ROUTE_LEGEND.map((item) => ({ ...item, shape: 'square' }))}
              label="Legenda das barras"
            />
            <VegaChart
              spec={specs.routes}
              signals={signals}
              label="Barras das maiores rotas do ano, da mais longa para a mais curta; o comprimento é a ocupação dos assentos e, em amarelo, as rotas entre o Nordeste e São Paulo."
            />
          </div>
        </QuestionSection>
      </section>

      <footer className="footnote">
        Fonte:{' '}
        <a href="https://www.anac.gov.br/acesso-a-informacao/dados-abertos/areas-de-atuacao/voos-e-operacoes-aereas/dados-estatisticos-do-transporte-aereo">
          ANAC, Dados Estatísticos do Transporte Aéreo
        </a>{' '}
        (voos domésticos regulares, 2000 a {headlines.latestYear}; {headlines.latestYear} só{' '}
        {window}), Aeródromos Públicos e IBGE. Passageiros pagos + grátis por etapa de voo.
      </footer>
    </main>
  );
}
