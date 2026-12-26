/** Small original line-icon set on a 16px grid. */
export const iconPaths = {
  'arrow-out': 'M4 12 12 4M5.5 4H12v6.5',
  'arrow-right': 'M2 8h12M9 3l5 5-5 5',
  'arrow-left': 'M14 8H2M7 3 2 8l5 5',
  'arrow-down': 'M8 2v12M3 9l5 5 5-5',
  check: 'm2.5 8.5 3.5 3.5 7.5-8',
  close: 'm3 3 10 10M13 3 3 13',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM10.6 10.6 14 14',
  calendar: 'M2 4h12v10H2ZM2 7h12M5 2v3M11 2v3',
  menu: 'M2 5h12M2 11h12',
} as const;
export type IconName = keyof typeof iconPaths;
