import type { ReactNode } from 'react';

/** ICAO location sign: black plate, yellow border and lettering. Marks where the reader is. */
export function LocationSign({ children }: { children: ReactNode }) {
  return <span className="sign-location">{children}</span>;
}

/** ICAO direction sign: yellow plate, black lettering. Points somewhere else on the page. */
export function DirectionSign({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="sign-direction" href={href}>
      {children}
    </a>
  );
}
