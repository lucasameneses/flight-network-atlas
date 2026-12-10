import { useEffect, useState } from 'react';

export type DotItem = { id: string; label: string };

/** The section crossing the middle of the viewport; null until the observer reports one. */
function useActiveSection(ids: readonly string[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

/**
 * Vertical dot navigation on the right edge: one dot per screen (cover and questions), the
 * current one filled. It only moves the page; the reader still scrolls freely.
 */
export function SectionDots({ items }: { items: readonly DotItem[] }) {
  const ids = items.map((item) => item.id);
  const active = useActiveSection(ids);
  const go = (id: string) => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  };
  return (
    <nav className="dots" aria-label="Seções da página">
      <ol>
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={item.id === active ? 'location' : undefined}
              onClick={(event) => {
                event.preventDefault();
                go(item.id);
              }}
            >
              <span className="visually-hidden">{item.label}</span>
              <span className="dots-mark" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
