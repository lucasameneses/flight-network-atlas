export type LegendItem = { label: string; color: string; shape?: 'square' | 'line' | 'dash' };

/** Text legend so no series is told apart by color alone (color-blind readers included). */
export function Legend({ items, label }: { items: LegendItem[]; label: string }) {
  return (
    <ul className="legend" aria-label={label}>
      {items.map((item) => (
        <li key={item.label}>
          <span
            className={`legend-mark legend-${item.shape ?? 'square'}`}
            style={{ ['--mark' as string]: item.color }}
            aria-hidden="true"
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
