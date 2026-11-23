import { useMemo } from 'react';
import { LocationSign } from './Signs';
import { downloadRows } from '../lib/downloads';
import { windowLabel } from '../lib/format';
import type { DashboardIndex } from '../types/dashboard';

const base = import.meta.env.BASE_URL;

/** Every dataset behind the views, as the static site serves it: CSV for spreadsheets, JSON for code. */
export function Downloads({ index }: { index: DashboardIndex }) {
  const rows = useMemo(() => downloadRows(index, base), [index]);
  return (
    <section id="dados" className="downloads" aria-labelledby="dados-title">
      <LocationSign>Baixar os dados</LocationSign>
      <h2 id="dados-title">Os dados que usamos</h2>
      <div className="table-wrap">
        <table className="download-table">
          <thead>
            <tr>
              <th scope="col">Conjunto</th>
              <th scope="col">Visão</th>
              <th scope="col">Linhas</th>
              <th scope="col">Período</th>
              <th scope="col">Baixar</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  <span className="download-title">{row.title}</span>
                  <span className="download-content">{row.content}</span>
                </th>
                <td className="caption">{row.view}</td>
                <td className="num">{row.rows}</td>
                <td className="num">{row.period}</td>
                <td>
                  <span className="download-links">
                    <a className="sign-direction" href={row.csv.href} download>
                      CSV · {row.csv.size}
                    </a>
                    {row.json && (
                      <a className="download-json" href={row.json.href} download>
                        JSON · {row.json.size}
                      </a>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="download-docs">
        <li>
          <a href={`${base}data/dashboard/index.json`}>Definições e janela de comparação</a>{' '}
          (index.json)
        </li>
        <li>
          <a href={`${base}data/metrics-audit.json`}>Auditoria da reconciliação</a>{' '}
          (metrics-audit.json)
        </li>
        <li>
          <a href={`${base}data/airports.json`}>Aeroportos e coordenadas</a> (airports.json)
        </li>
        <li>
          <a href={`${base}data/${index.geography.path}`}>Contorno dos estados</a> (IBGE, TopoJSON)
        </li>
      </ul>
      <p className="download-note">
        Agregados dos dados abertos da ANAC (Dados Estatísticos do Transporte Aéreo e Aeródromos
        Públicos) e da malha de estados do IBGE. Ao reutilizar, cite as fontes originais.
        Passageiros são contados por etapa de voo, não por itinerário; {index.window.latestYear}{' '}
        cobre só {windowLabel(index.window.months)}.
      </p>
    </section>
  );
}
