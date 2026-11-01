import { useEffect, useState } from 'react';

interface Props {
  years: number[];
  year: number;
  onChange: (year: number) => void;
}
export function Timeline({ years, year, onChange }: Props) {
  const [playing, setPlaying] = useState(false);
  const index = Math.max(0, years.indexOf(year));

  useEffect(() => {
    if (!playing || years.length < 2) return;
    const timer = window.setInterval(() => {
      const current = years.indexOf(year);
      if (current >= years.length - 1) {
        setPlaying(false);
        return;
      }
      onChange(years[current + 1]);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [playing, year, years, onChange]);

  return (
    <div className="timeline">
      <button
        type="button"
        onClick={() => setPlaying((value) => !value)}
        aria-label={playing ? 'Pausar animação' : 'Iniciar animação'}
        disabled={years.length < 2}
      >
        {playing ? 'Pausar' : 'Reproduzir'}
      </button>
      <label htmlFor="year-slider">
        Ano: <strong>{year}</strong>
      </label>
      <input
        id="year-slider"
        type="range"
        min={0}
        max={Math.max(0, years.length - 1)}
        value={index}
        onChange={(event) => onChange(years[Number(event.target.value)])}
        disabled={!years.length}
      />
    </div>
  );
}
