const svg = (body, { size = 18, stroke = 2, view = '0 0 24 24', color = 'currentColor', cls = '' } = {}) =>
  `<svg class="${cls}" width="${size}" height="${size}" viewBox="${view}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// Category tiles: white glyph on a solid color, iOS-style. The name is always shown next to it.
export const TILE = { Food: '#FF9500', Bills: '#5E5CE6', Shopping: '#FF375F', Transfer: '#30B158', Travel: '#0A84FF', Other: '#8E8E93', Uncategorized: '#AEAEB2' };
export const CAT_PATH = {
  Food: 'M4 11h16a8 8 0 0 1-16 0zM8 7c0-1 1-1 1-2M12 7c0-1 1-1 1-2M16 7c0-1 1-1 1-2',
  Bills: 'M13 2 4 14h7l-1 8 9-12h-7z',
  Shopping: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  Transfer: 'M4 8h14l-3-3M20 16H6l3 3',
  Travel: 'M3 12.5 21 4l-6 17-3.5-7.5z',
  Other: 'M5 12h.01M12 12h.01M19 12h.01',
  Uncategorized: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01',
};
export const catGlyph = (c, size = 20, stroke = 2) => svg(`<path d="${CAT_PATH[c]}"/>`, { size, stroke, color: '#FFFFFF' });

export const I = {
  sliders: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', { stroke: 2.4 }),
  photos: svg('<rect x="3" y="5" width="15" height="14" rx="2.5"/><path d="M7 2.5h12.5A2 2 0 0 1 21.5 4.5V16"/><path d="m3.5 16 4-4 3 3 2-2 5 5"/><circle cx="13.5" cy="9.5" r="1.3"/>', { stroke: 2 }),
  cash: svg('<rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/>'),
  warn: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>', { size: 20 }),
  chevRight: svg('<path d="M1 1l6 6-6 6"/>', { size: 14, view: '0 0 8 14', cls: 'chev' }),
  chevLeft: svg('<path d="M10 2 2 10l8 8"/>', { size: 20, stroke: 2.5, view: '0 0 12 20' }),
  chevDown: svg('<path d="M1 1l6 6 6-6"/>', { size: 14, view: '0 0 14 8', cls: 'chev-down' }),
  check: (color = '#30D158', size = 18) => svg('<path d="M5 12l5 5 9-10"/>', { size, stroke: 3, color }),
  up: svg('<path d="M12 19V5M5 12l7-7 7 7"/>', { size: 13, stroke: 3 }),
  down: svg('<path d="M12 5v14M5 12l7 7 7-7"/>', { size: 13, stroke: 3 }),
  same: svg('<path d="M5 12h14"/>', { size: 13, stroke: 3 }),
  list: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h10M7 17h6"/>', { size: 25, stroke: 1.9 }),
  chart: svg('<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>', { size: 25, stroke: 1.9 }),
  share: svg('<path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>', { size: 16, stroke: 2.2 }),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', { size: 14, stroke: 2.6 }),
};
