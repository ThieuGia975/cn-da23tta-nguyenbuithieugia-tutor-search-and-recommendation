import type { SVGProps } from 'react';
const path = {
  brand: 'M2 9.5 12 4l10 5.5L12 15z M6 11.7V16c3.4 2.9 8.6 2.9 12 0v-4.3 M21 10v6',
  search: 'm20 20-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  bars: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  chevron: 'm9 6 6 6-6 6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2',
  star: 'm12 3 2.7 5.8 6.3.8-4.6 4.5 1.1 6.4-5.5-3-5.5 3 1.1-6.4L3 9.6l6.3-.8z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Zm-3-10 2 2 4-4',
  calendar: 'M4 7h16v13H4zm0 4h16M8 4v5m8-5v5m-8 5h2m4 0h2m-8 3h2',
  book: 'M12 5v15M3 5c3-.7 6-.4 9 1 3-1.4 6-1.7 9-1v14c-3-.7-6-.4-9 1-3-1.4-6-1.7-9-1z',
  heart:
    'M20.9 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  help: 'M12 18h.01M9.1 9a3 3 0 1 1 5.1 2.1c-1 .9-2.2 1.4-2.2 3m10-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  scale: 'M12 3v17m-6 0h12M5 6h14M4 6l-3 7h6zm16 0-3 7h6z',
  spark: 'M12 2c.8 6 3.2 8.3 9 9-5.8.7-8.2 3-9 9-.8-6-3.2-8.3-9-9 5.8-.7 8.2-3 9-9Z',
  clock: 'M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  play: 'm8 5 12 7-12 7z',
  map: 'M12 22S5 15 5 9a7 7 0 0 1 14 0c0 6-7 13-7 13Zm2.5-13a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
} as const;
export type IconName = keyof typeof path;
export function UiIcon({
  name,
  size = 18,
  ...props
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d={path[name]} />
    </svg>
  );
}
