import type { TopLevelSpec } from 'vega-lite';
import { ALL_AIRPORTS } from '../state/explorer';

/** Signage palette shared with the map: yellow marks the answer, greys the context. */
export const THEME = {
  sign: '#151515',
  amber: '#ffc800',
  paper: '#f2f2f2',
  g1: '#2e2e2e',
  g2: '#6b6b6b',
  g3: '#9a9a9a',
  cyan: '#4a9aa5',
};
const FONT = "Barlow, 'Helvetica Neue', Arial, sans-serif";
const SIGN_FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";

const config = {
  background: 'transparent',
  font: FONT,
  padding: 6,
  view: { stroke: null },
  axis: {
    labelColor: THEME.g3,
    titleColor: THEME.g3,
    gridColor: THEME.g1,
    domainColor: THEME.g2,
    tickColor: THEME.g2,
    labelFontSize: 14,
    labelFont: FONT,
    labelPadding: 6,
    title: null,
  },
  legend: { disable: true },
} as const;

const params = (year: number) => [
  { name: 'year', value: year },
  { name: 'ap', value: ALL_AIRPORTS },
];

const yearAxis = (first: number, last: number) => ({
  field: 'year',
  type: 'quantitative' as const,
  title: null,
  axis: { format: 'd', values: [first, 2010, 2020, last], grid: false },
  scale: { domain: [first, last], zero: false, nice: false },
});

const yearRule = (filter: string) => ({
  transform: [{ filter }],
  mark: { type: 'rule' as const, strokeWidth: 1.5, strokeDash: [4, 4] },
  encoding: { x: { field: 'year', type: 'quantitative' as const }, color: { value: THEME.paper } },
});

const endLabel = (field: string, filter: string, text: string, color: object) => ({
  transform: [{ filter }],
  mark: {
    type: 'text' as const,
    align: 'left' as const,
    dx: 10,
    fontSize: 15,
    fontWeight: 700,
    font: SIGN_FONT,
  },
  encoding: {
    x: { field: 'year', type: 'quantitative' as const },
    y: { field, type: 'quantitative' as const },
    text: { field: text },
    color,
  },
});

const base = (values: object[], year: number, height: number) => ({
  $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
  width: 'container' as const,
  height,
  autosize: { type: 'fit-x' as const, contains: 'padding' as const },
  config,
  params: params(year),
  data: { values },
});

/** Donut of the selected year: one labelled slice per large airline, the rest in grey. */
export function airlineDonutSpec(values: object[], year: number): TopLevelSpec {
  // A colour follows the airline across years; the others never share a year with each other.
  const color = {
    condition: [
      { test: "datum.code == 'TAM'", value: THEME.amber },
      { test: "datum.code == 'GLO'", value: THEME.paper },
      { test: "datum.code == 'OUTRAS'", value: THEME.g2 },
    ],
    value: THEME.cyan,
  };
  const theta = { field: 'share', type: 'quantitative', stack: true };
  const order = { field: 'order' };
  const tooltip = [
    { field: 'airline', title: 'Companhia' },
    { field: 'share', title: 'Parcela (%)', format: '.1f' },
  ];
  const label = (dy: number, fontSize: number, text: object) => ({
    mark: { type: 'text', radius: 155, dy, fontSize, fontWeight: 700 },
    encoding: { theta, order, color, text },
  });
  return {
    ...base(values, year, 400),
    autosize: { type: 'fit', contains: 'padding' },
    transform: [
      { filter: 'datum.year == year' },
      { calculate: "format(datum.share, '.1f') + '%'", as: 'label' },
    ],
    layer: [
      {
        mark: { type: 'arc', innerRadius: 68, outerRadius: 118, stroke: THEME.sign },
        encoding: { theta, order, color, tooltip },
      },
      label(-10, 16, { field: 'airline', type: 'nominal' }),
      label(12, 22, { field: 'label', type: 'nominal' }),
      {
        transform: [{ filter: 'datum.order == 0' }],
        mark: { type: 'text', fontSize: 30, fontWeight: 800, color: THEME.paper },
        encoding: { text: { field: 'year', type: 'nominal' } },
      },
    ],
  } as TopLevelSpec;
}

export function growthSpec(
  values: object[],
  year: number,
  first: number,
  last: number,
): TopLevelSpec {
  const answer = { condition: { test: 'datum.answer == 1', value: THEME.amber }, value: THEME.g3 };
  return {
    ...base(values, year, 300),
    padding: { left: 6, top: 6, bottom: 6, right: 12 },
    layer: [
      {
        mark: { type: 'rule', strokeDash: [6, 6] },
        encoding: { y: { datum: 100 }, color: { value: THEME.g2 } },
      },
      yearRule('datum.year == year && datum.answer == 1'),
      {
        mark: { type: 'line', interpolate: 'monotone' },
        encoding: {
          x: yearAxis(first, last),
          y: {
            field: 'index',
            type: 'quantitative',
            title: null,
            axis: { values: [100, 200, 300] },
          },
          detail: { field: 'measure' },
          strokeWidth: { condition: { test: 'datum.answer == 1', value: 4 }, value: 3 },
          color: answer,
        },
      },
      {
        transform: [{ filter: 'datum.year == year' }],
        mark: { type: 'point', filled: true, size: 90, stroke: THEME.sign, strokeWidth: 2 },
        encoding: {
          x: { field: 'year', type: 'quantitative' },
          y: { field: 'index', type: 'quantitative' },
          color: answer,
          tooltip: [
            { field: 'measure', title: 'Medida' },
            { field: 'year', title: 'Ano' },
            { field: 'index', title: `Índice (${first} = 100)`, format: '.0f' },
            { field: 'value', title: 'Valor no período', format: ',.0f' },
          ],
        },
      },
      endLabel('index', `datum.year == ${last}`, 'measure', answer),
    ],
  } as TopLevelSpec;
}

export function destinationSpec(
  values: object[],
  year: number,
  first: number,
  last: number,
): TopLevelSpec {
  return {
    ...base(values, year, 320),
    mark: { type: 'bar', stroke: THEME.sign, strokeWidth: 1, cursor: 'pointer' },
    encoding: {
      x: {
        field: 'year',
        type: 'ordinal',
        title: null,
        axis: { labelAngle: 0, values: [first, 2010, 2020, last] },
      },
      y: {
        field: 'share',
        type: 'quantitative',
        stack: 'normalize',
        title: null,
        axis: { format: '%', values: [0, 0.5, 1] },
      },
      color: {
        field: 'group',
        type: 'nominal',
        scale: {
          domain: ['Sudeste', 'Nordeste', 'Outras'],
          range: [THEME.amber, THEME.cyan, THEME.g2],
        },
      },
      order: { field: 'group', sort: 'descending' },
      opacity: { condition: { test: 'datum.year == year', value: 1 }, value: 0.82 },
      tooltip: [
        { field: 'year', title: 'Ano' },
        { field: 'group', title: 'Destino' },
        { field: 'share', title: 'Parcela', format: '.1%' },
        { field: 'passengers', title: 'Passageiros', format: ',.0f' },
      ],
    },
  } as TopLevelSpec;
}

export function hubSpec(values: object[], year: number, first: number, last: number): TopLevelSpec {
  const color = {
    condition: [
      { test: "datum.airport == 'SBRF'", value: THEME.amber },
      { test: "datum.airport == 'SBFZ'", value: THEME.paper },
    ],
    value: THEME.g2,
  };
  return {
    ...base(values, year, 300),
    padding: { left: 6, top: 6, bottom: 6, right: 12 },
    layer: [
      yearRule("datum.year == year && datum.airport == 'SBRF'"),
      {
        mark: { type: 'line', interpolate: 'monotone' },
        encoding: {
          x: yearAxis(first, last),
          y: { field: 'millions', type: 'quantitative', title: null, axis: { values: [1, 2, 3] } },
          detail: { field: 'airport' },
          strokeWidth: { condition: { test: "datum.airport == 'SBRF'", value: 4 }, value: 3 },
          // Fortaleza is dashed so it never depends on color alone.
          strokeDash: {
            condition: { test: "datum.airport == 'SBFZ'", value: [7, 4] },
            value: [1, 0],
          },
          color,
          opacity: {
            condition: { test: `ap == '${ALL_AIRPORTS}' || datum.airport == ap`, value: 1 },
            value: 0.3,
          },
        },
      },
      {
        transform: [{ filter: 'datum.year == year' }],
        mark: { type: 'point', filled: true, size: 80, stroke: THEME.sign, strokeWidth: 2 },
        encoding: {
          x: { field: 'year', type: 'quantitative' },
          y: { field: 'millions', type: 'quantitative' },
          color,
          tooltip: [
            { field: 'city', title: 'Cidade' },
            { field: 'year', title: 'Ano' },
            { field: 'millions', title: 'Embarques no período (mi)', format: '.2f' },
            { field: 'weekly', title: 'Destinos semanais' },
          ],
        },
      },
      endLabel('millions', `datum.year == ${last}`, 'city', color),
    ],
  } as TopLevelSpec;
}

export function changeSpec(values: object[], year: number, from: number, to: number): TopLevelSpec {
  return {
    ...base(values, year, Math.max(220, values.length * 22)),
    layer: [
      {
        mark: { type: 'bar', height: { band: 0.7 }, cursor: 'pointer' },
        encoding: {
          y: {
            field: 'name',
            type: 'nominal',
            sort: '-x',
            title: null,
            axis: { labelColor: THEME.paper, domain: false, ticks: false, labelFontSize: 13 },
          },
          x: {
            field: 'change',
            type: 'quantitative',
            title: null,
            axis: { labelExpr: "(datum.value > 0 ? '+' : '') + datum.value + '%'", tickCount: 5 },
          },
          color: {
            condition: [
              { test: `ap != '${ALL_AIRPORTS}' && datum.icao == ap`, value: THEME.paper },
              { test: "datum.icao == 'SBFZ'", value: THEME.amber },
            ],
            value: THEME.g2,
          },
          tooltip: [
            { field: 'name', title: 'Aeroporto' },
            { field: 'start', title: `Embarques ${from}`, format: ',.0f' },
            { field: 'end', title: `Embarques ${to}`, format: ',.0f' },
            { field: 'change', title: 'Variação (%)', format: '+.1f' },
          ],
        },
      },
      { mark: 'rule', encoding: { x: { datum: 0 }, color: { value: THEME.paper } } },
    ],
  } as TopLevelSpec;
}

export function top3Spec(
  values: object[],
  year: number,
  first: number,
  last: number,
): TopLevelSpec {
  return {
    ...base(values, year, 260),
    layer: [
      {
        mark: { type: 'bar', color: THEME.g1, width: { band: 0.78 }, cursor: 'pointer' },
        encoding: {
          x: {
            field: 'year',
            type: 'ordinal',
            title: null,
            axis: { labelAngle: 0, values: [first, 2010, 2020, last] },
          },
          y: { datum: 100, type: 'quantitative' },
        },
      },
      {
        mark: { type: 'bar', width: { band: 0.78 }, cursor: 'pointer' },
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: {
            field: 'share',
            type: 'quantitative',
            title: null,
            scale: { domain: [0, 100] },
            axis: { values: [0, 50, 100], labelExpr: "datum.value + '%'" },
          },
          color: { condition: { test: 'datum.year == year', value: THEME.amber }, value: THEME.g3 },
          tooltip: [
            { field: 'year', title: 'Ano' },
            { field: 'share', title: 'Parcela das 3 maiores (%)', format: '.1f' },
            { field: 'airlines', title: 'Companhias no ano' },
            { field: 'hhi', title: 'HHI', format: ',.0f' },
          ],
        },
      },
    ],
  } as TopLevelSpec;
}

export function calendarSpec(
  values: object[],
  year: number,
  years: number,
  last: number,
): TopLevelSpec {
  const months = "['','JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ']";
  const spec = base(values, year, years * 14);
  return {
    ...spec,
    params: [
      ...spec.params,
      { name: 'pickYear', select: { type: 'point', fields: ['year'], on: 'click' } },
    ],
    mark: { type: 'rect', cursor: 'pointer' },
    encoding: {
      x: {
        field: 'month',
        type: 'ordinal',
        title: null,
        axis: {
          orient: 'top',
          labelAngle: 0,
          domain: false,
          ticks: false,
          labelExpr: `${months}[datum.value]`,
          labelFont: SIGN_FONT,
        },
      },
      y: {
        field: 'year',
        type: 'ordinal',
        title: null,
        axis: {
          domain: false,
          ticks: false,
          labelExpr: `(datum.value % 5 == 0 && datum.value < ${last - 1}) || datum.value == ${last} ? datum.label : ""`,
        },
      },
      color: {
        field: 'millions',
        type: 'quantitative',
        scale: { range: ['#262626', '#6b5a12', THEME.amber] },
      },
      stroke: { condition: { test: 'datum.year == year', value: THEME.paper }, value: THEME.sign },
      strokeWidth: { condition: { test: 'datum.year == year', value: 2 }, value: 1.5 },
      tooltip: [
        { field: 'year', title: 'Ano' },
        { field: 'month', title: 'Mês' },
        { field: 'millions', title: 'Passageiros (mi)', format: '.2f' },
      ],
    },
  } as TopLevelSpec;
}

/** The year's largest routes, longest first: bar length is the load factor, color the tier. */
export function routesSpec(values: object[], year: number): TopLevelSpec {
  const color = {
    condition: [
      { test: 'datum.tier == 2', value: THEME.amber },
      { test: 'datum.tier == 1', value: THEME.cyan },
    ],
    value: THEME.g2,
  };
  const x = {
    field: 'loadFactor',
    type: 'quantitative',
    title: null,
    scale: { domain: [0, 100] },
    axis: { values: [0, 25, 50, 75, 100], labelExpr: "datum.value + '%'" },
  };
  return {
    ...base(values, year, 460),
    transform: [
      { filter: 'datum.year == year' },
      {
        window: [{ op: 'rank', as: 'rank' }],
        sort: [{ field: 'passengers', order: 'descending' }],
      },
      { filter: 'datum.rank <= 20' },
      { calculate: `ap == '${ALL_AIRPORTS}' || datum.a == ap || datum.b == ap`, as: 'hit' },
      {
        calculate: "datum.short + ' · ' + round(datum.stageKm) + ' km'",
        as: 'name',
      },
      { calculate: "round(datum.loadFactor) + '%'", as: 'pct' },
    ],
    encoding: {
      y: {
        field: 'name',
        type: 'nominal',
        title: null,
        sort: { field: 'stageKm', order: 'descending' },
        axis: { labelLimit: 280, ticks: false, domain: false },
      },
    },
    layer: [
      {
        mark: { type: 'bar', height: { band: 0.72 } },
        encoding: {
          x,
          color,
          opacity: { condition: { test: 'datum.hit', value: 1 }, value: 0.18 },
          tooltip: [
            { field: 'label', title: 'Rota' },
            { field: 'stageKm', title: 'Distância (km)', format: ',.0f' },
            { field: 'loadFactor', title: 'Ocupação (%)', format: '.1f' },
            { field: 'passengers', title: 'Passageiros', format: ',.0f' },
          ],
        },
      },
      {
        mark: { type: 'text', align: 'right', dx: -6, color: THEME.sign, fontWeight: 700 },
        encoding: {
          x,
          text: { field: 'pct' },
          opacity: { condition: { test: 'datum.hit', value: 1 }, value: 0 },
        },
      },
    ],
  } as TopLevelSpec;
}
