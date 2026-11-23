const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

export const monthLabel = (month: number) => MONTHS[month - 1] ?? String(month);

export const monthInitial = (month: number) => monthLabel(month).charAt(0);

export const formatPercent = (share: number, digits = 0) =>
  new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: digits }).format(share);

export const formatSigned = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(Math.round(value))}%`;

export const formatMultiplier = (value: number) =>
  `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)}x`;

export const formatInteger = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

export const windowLabel = (months: number[]) =>
  months.length === 12
    ? 'ano completo'
    : `${monthLabel(months[0]).toLowerCase()}–${monthLabel(months[months.length - 1]).toLowerCase()}`;
