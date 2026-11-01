import { useNetworkExplorer } from './state/useNetworkExplorer';
import { FlightRouteMap } from './map/FlightRouteMap';
import { PassengerBarChart } from './charts/PassengerBarChart';
import { Timeline } from './components/Timeline';
import { routeTotalPassengers } from './lib/metrics';

const formatNumber = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

export default function App() {
  const { catalog, routes, year, setYear, selectedAirport, setSelectedAirport, loading, error } =
    useNetworkExplorer();
  return (
    <main className="page">
      <header className="masthead">
        <span className="eyebrow">FLIGHT NETWORK ATLAS · PESQUISA EM VISUALIZAÇÃO DE DADOS</span>
        <h1>Todo voo passa por São Paulo?</h1>
        <p>A transformação da malha aérea brasileira vista do Nordeste.</p>
      </header>
      {catalog?.mode === 'demo' && (
        <div className="demo-banner" role="status">
          <strong>DEMONSTRAÇÃO:</strong> aeroportos ilustrativos e números fictícios. Não são
          estatísticas da ANAC.
        </div>
      )}
      {error && (
        <div role="alert" className="error">
          <strong>Dados indisponíveis.</strong> {error} Consulte a documentação para exportar dados
          oficiais validados.
        </div>
      )}
      {!catalog ? (
        <section className="panel">
          <p>{loading ? 'Carregando dados…' : 'Nenhum conjunto de dados disponível.'}</p>
        </section>
      ) : (
        <>
          <section className="filters" aria-label="Filtros coordenados">
            <Timeline years={catalog.manifest.availableYears} year={year} onChange={setYear} />
            <label htmlFor="airport">Aeroporto</label>
            <select
              id="airport"
              value={selectedAirport ?? ''}
              onChange={(event) => setSelectedAirport(event.target.value || null)}
            >
              <option value="">Todos os aeroportos</option>
              {catalog.airports.map((airport) => (
                <option key={airport.icao} value={airport.icao}>
                  {airport.name} ({airport.icao})
                </option>
              ))}
            </select>
          </section>
          <div className="summary" aria-live="polite">
            <span>
              <strong>{formatNumber(routes.length)}</strong> registros de rotas direcionais no ano
            </span>
            <span>
              <strong>{formatNumber(routeTotalPassengers(routes))}</strong> passageiros (etapas
              registradas)
            </span>
            <span>{loading ? 'Atualizando…' : `Ano selecionado: ${year}`}</span>
          </div>
          <div className="dashboard">
            <section className="panel map-panel">
              <h2>Rede aérea · {year}</h2>
              <p>Selecione um aeroporto no mapa ou no filtro para explorar suas conexões.</p>
              <FlightRouteMap
                airports={catalog.airports}
                routes={routes}
                selectedAirport={selectedAirport}
                onSelectAirport={setSelectedAirport}
              />
            </section>
            <section className="panel chart-panel">
              <h2>Passageiros por destino</h2>
              <p>
                {selectedAirport
                  ? `Origem selecionada: ${selectedAirport}`
                  : 'Origens: todos os aeroportos'}
              </p>
              <PassengerBarChart routes={routes} selectedAirport={selectedAirport} />
            </section>
          </div>
          <footer>
            Fonte prevista: ANAC · Dados de demonstração nunca representam resultados oficiais. ·{' '}
            {catalog.manifest.coverageNote}
          </footer>
        </>
      )}
    </main>
  );
}
