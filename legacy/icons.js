const iconPaths = {
  heading: '<path stroke-width="3" d="M6 4v16M18 4v16M6 12h12"/>',
  bullets: '<path d="M9 6h12M9 12h12M9 18h12"/><path stroke-width="3" d="M3 6h.01M3 12h.01M3 18h.01"/>',
  numbered: '<path d="M10 6h11M10 12h11M10 18h11M3 3h1v5M3 8h3M3 11c3-2 4 1 1 3l-1 1h3M3 18h2l-1 1c3 0 2 3-1 2"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  color: '<path d="m6 16 6-13 6 13M8 12h8"/><path class="color-indicator" stroke-width="4" d="M4 21h16"/>',
  left: '<path d="M3 5h18M3 10h12M3 15h18M3 20h12"/>',
  center: '<path d="M3 5h18M6 10h12M3 15h18M6 20h12"/>',
  right: '<path d="M3 5h18M9 10h12M3 15h18M9 20h12"/>',
  fold: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m6 8 2 2 2-2m3 1h5M6 15h12M6 18h8"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/>',
  image: '<path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8M17 3h6M20 0v6M3 17l5-5 4 4 3-3 6 6"/><circle cx="8" cy="8" r="1"/>',
  brush: '<path d="m10 14 9-11 3 3-11 9M10 14c-5-2-3 5-8 6 7 3 12-2 8-6Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  select: '<path d="m4 3 15 9-7 1-3 7Z"/>',
  pen: '<path d="M3 17c4-12 8-13 7-7s-5 12-1 10 10-13 10-10-5 9 2 8"/>',
  text: '<path d="M4 5h16M12 5v15M8 20h8"/>',
  shapes: '<rect x="3" y="3" width="12" height="12" rx="2"/><circle cx="16" cy="16" r="6"/>',
  rect: '<rect x="3" y="5" width="18" height="14" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  line: '<path d="m4 20 16-16"/>',
  arrow: '<path d="m4 20 16-16M9 4h11v11"/>',
  erase: '<path d="m3 14 9-10a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-7 8H9Zm4-4 10 10M14 21h8"/>',
  undo: '<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12"/>',
  redo: '<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  quote: '<path stroke-width="2.5" d="M4 4v16"/><path d="M9 7h11M9 12h11M9 17h8"/>',
  theme: '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>'
};
function icon(name) { return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || ''}</svg>`; }
function setIcon(button, name) { if (button && button.dataset.icon !== name) { button.innerHTML = icon(name); button.dataset.icon = name; } }
function prepareTooltips(root = document) {
  root.querySelectorAll('button[title]').forEach(button => {
    button.dataset.tooltip = button.title;
    button.setAttribute('aria-label', button.title);
    button.removeAttribute('title');
  });
}
for (const [id, name] of Object.entries({heading:'heading',lists:'bullets','code-block':'code',color:'color',align:'left',collapse:'fold',link:'link',media:'image','custom-color':'brush','default-color':'close',theme:'theme'})) setIcon(document.getElementById(id), name);
document.querySelectorAll('[data-align]').forEach(button => { const label = button.textContent.trim().replace(/^[^A-Za-zÀ-ÿ]+/, ''); button.innerHTML = icon(button.dataset.align) + `<span>${label}</span>`; });
document.querySelectorAll('[data-cmd="insertUnorderedList"],[data-cmd="insertOrderedList"]').forEach(button => { button.innerHTML = icon(button.dataset.cmd === 'insertOrderedList' ? 'numbered' : 'bullets') + `<span>${button.dataset.cmd === 'insertOrderedList' ? 'Lista numerada' : 'Lista com marcadores'}</span>`; });
const spacer = document.createElement('span'); spacer.className = 'toolbar-spacer'; spacer.setAttribute('aria-hidden','true'); document.querySelector('#theme').before(spacer);
prepareTooltips();
document.querySelector('#default-color').setAttribute('aria-label','Cor padrão');
document.querySelector('#default-color').dataset.tooltip='Cor padrão';
const colorMenu = document.querySelector('.color-menu');
const colorRow = document.createElement('div');colorRow.className='color-row';
const divider = document.createElement('span');divider.className='color-divider';divider.setAttribute('aria-hidden','true');
colorRow.append(document.querySelector('#swatches'),divider,document.querySelector('#custom-color'),document.querySelector('#default-color'));
colorMenu.prepend(colorRow);
new MutationObserver(() => prepareTooltips()).observe(document.body,{childList:true,subtree:true});
