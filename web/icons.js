const shapes = {
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  plus: 'M12 4v16M4 12h16',
  search: 'M17 17l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  pin: 'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  target:
    'M12 1v5m0 12v5M1 12h5m12 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  refresh: 'M20 10a8 8 0 0 0-14-4l-3 4m0-6v6h6m-5 4a8 8 0 0 0 14 4l3-4m0 6v-6h-6',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  balance: 'M3 6h18M3 12h12m-12 6h18m-4-9 3 3-3 3',
  rain: 'M6 15a4 4 0 0 1 0-8 6 6 0 0 1 11 1 4 4 0 1 1 1 7M9 13l-2 6m6-5-2 7m6-8-2 6',
  leaf: 'M5 18C0 6 16 8 21 3c1 14-8 20-16 15M3 21l12-10',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  field: 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l18 9M9 5l12 7M3 13l14 7',
};
export function icon(key) {
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({
    width: 17,
    height: 17,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'stroke-width': 1.7,
    'aria-hidden': true,
  }))
    svg.setAttribute(k, v);
  p.setAttribute('d', shapes[key]);
  svg.append(p);
  return svg;
}
