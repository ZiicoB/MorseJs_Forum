/** Ícones do editor MorseJs (traço de 24 px), desenhados como SVG em linha. */
const ICON_PATHS = {
  heading: '<path stroke-width="3" d="M6 4v16M18 4v16M6 12h12"/>',
  bullets:
    '<path d="M9 6h12M9 12h12M9 18h12"/><path stroke-width="3" d="M3 6h.01M3 12h.01M3 18h.01"/>',
  numbered:
    '<path d="M10 6h11M10 12h11M10 18h11M3 3h1v5M3 8h3M3 11c3-2 4 1 1 3l-1 1h3M3 18h2l-1 1c3 0 2 3-1 2"/>',
  tasks:
    '<rect x="3" y="4" width="6" height="6" rx="1"/><path d="m4.5 7 1 1 2-2M13 7h8M3 17h6M13 17h8"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  color:
    '<path d="m6 16 6-13 6 13M8 12h8"/><path class="forum-doc__color-indicator" stroke-width="4" d="M4 21h16"/>',
  left: '<path d="M3 5h18M3 10h12M3 15h18M3 20h12"/>',
  center: '<path d="M3 5h18M6 10h12M3 15h18M6 20h12"/>',
  right: '<path d="M3 5h18M9 10h12M3 15h18M9 20h12"/>',
  justify: '<path d="M3 5h18M3 10h18M3 15h18M3 20h18"/>',
  fold: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m6 8 2 2 2-2m3 1h5M6 15h12M6 18h8"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/>',
  image:
    '<path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8M17 3h6M20 0v6M3 17l5-5 4 4 3-3 6 6"/><circle cx="8" cy="8" r="1"/>',
  brush: '<path d="m10 14 9-11 3 3-11 9M10 14c-5-2-3 5-8 6 7 3 12-2 8-6Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  quote:
    '<path stroke-width="2.5" d="M4 4v16"/><path d="M9 7h11M9 12h11M9 17h8"/>',
  table:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  separator: '<path d="M3 12h18"/>',
  toc: '<path d="M4 6h.01M4 12h.01M4 18h.01M8 6h12M10 12h10M10 18h10"/>',
  smile:
    '<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9h.01M15 9h.01"/>',
  spoiler:
    '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  bold: '<path d="M6 4h7a4 4 0 0 1 0 8H6zM6 12h8a4 4 0 0 1 0 8H6z"/>',
  italic: '<path d="M19 4h-9M14 20H5M15 4 9 20"/>',
  underline: '<path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16"/>',
  strike: '<path d="M16 4H9a3 3 0 0 0-2.8 4M14 12a4 4 0 0 1 0 8H6M4 12h16"/>',
  superscript: '<path d="m4 19 8-8M12 19l-8-8M20 12h-4c0-1.5.4-2 1.5-2.7 1-.6 2.5-1.2 2.5-2.8a1.8 1.8 0 0 0-3.5-.5"/>',
  subscript: '<path d="m4 5 8 8M12 5l-8 8M20 19h-4c0-1.5.4-2 1.5-2.7 1-.6 2.5-1.2 2.5-2.8a1.8 1.8 0 0 0-3.5-.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  grip: '<path stroke-width="3" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  pen: '<path d="M3 17c4-12 8-13 7-7s-5 12-1 10 10-13 10-10-5 9 2 8"/>',
  rect: '<rect x="3" y="5" width="18" height="14" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  line: '<path d="m4 20 16-16"/>',
  arrow: '<path d="m4 20 16-16M9 4h11v11"/>',
  undo: '<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12"/>',
  redo: '<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/>',
  erase: '<path d="m3 14 9-10a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-7 8H9Zm4-4 10 10M14 21h8"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  play: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
} as const;

export type ForumIconName = keyof typeof ICON_PATHS;

export function iconMarkup(name: ForumIconName): string {
  return `<svg class="forum-doc__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

export function setIcon(button: HTMLElement | null, name: ForumIconName) {
  if (!button || button.dataset.icon === name) return;
  button.innerHTML = iconMarkup(name);
  button.dataset.icon = name;
}
