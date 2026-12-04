import '../src/styles/editor.css';
import './demo.css';
import { createForumDocumentEditor, documentHtml } from '../src/index';
import { documentHeadings, parseTocConfig, tocEntries } from '../src/format/rules';

/*
 * Página de demonstração. Tudo o que é da página (tema, modos de página, rascunho,
 * exportação, cabeçalho) mora aqui, fora da biblioteca.
 */

const STORAGE = 'morsejs-forum:rascunho';
const THEME = 'morsejs-forum:tema';
const SAMPLE_IMAGE = new URL('/morsejs.png', location.href).href;

type PageMode = 'default' | 'abnt' | 'full';
interface Draft {
  title: string;
  value: string;
  mode: PageMode;
}

const $ = <T extends HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Elemento da demonstração ausente: ${selector}`);
  return element;
};

const host = $<HTMLDivElement>('#demo-editor');
const titleInput = $<HTMLInputElement>('#demo-title');
const modeSelect = $<HTMLSelectElement>('#demo-page-mode');
const words = $<HTMLSpanElement>('#demo-words');
const characters = $<HTMLSpanElement>('#demo-characters');
const saveStatus = $<HTMLSpanElement>('#demo-save');
const notice = $<HTMLSpanElement>('#demo-notice');

function readDraft(): Draft {
  const empty: Draft = { title: '', value: '', mode: 'default' };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? 'null');
    if (!raw || typeof raw !== 'object') return empty;
    const data = raw as Record<string, unknown>;
    const mode = data['mode'];
    return {
      title: typeof data['title'] === 'string' ? data['title'] : '',
      value: typeof data['value'] === 'string' ? data['value'] : '',
      mode: mode === 'abnt' || mode === 'full' ? mode : 'default',
    };
  } catch {
    return empty;
  }
}

const draft = readDraft();
let current = draft.value;
let saveTimer = 0;
let noticeTimer = 0;

function say(text: string) {
  notice.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (notice.textContent = ''), 4000);
}

function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const data: Draft = { title: titleInput.value, value: current, mode: modeSelect.value as PageMode };
    try {
      localStorage.setItem(STORAGE, JSON.stringify(data));
      saveStatus.textContent = `Rascunho salvo às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      saveStatus.textContent = 'Não foi possível salvar o rascunho neste navegador.';
    }
  }, 400);
}

/* Imagens de exemplo ------------------------------------------------------ */
// No app, o servidor baixa a imagem, analisa e guarda uma cópia; o editor só recebe o id.
// Aqui todo link vira a imagem de exemplo e a marcação fica num endereço local (blob:).
const images = new Map<string, string>();
const mediaUrl = (id: string) => images.get(id) ?? SAMPLE_IMAGE;

function prepareMedia(url: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      if (/erro/i.test(url)) reject(new Error('A imagem não pôde ser analisada. Tente outro link.'));
      else resolve(crypto.randomUUID());
    }, 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Cancelado', 'AbortError'));
    });
  });
}

function annotatedImage(blob: Blob): Promise<string> {
  const id = crypto.randomUUID();
  images.set(id, URL.createObjectURL(blob));
  return new Promise((resolve) => window.setTimeout(() => resolve(id), 500));
}

/* Emoji (o app tem o seu seletor; aqui um menu simples) ----------------------- */
const EMOJI = ['😀', '😂', '😍', '🤔', '👍', '👏', '🎉', '🔥', '❤️', '✅', '⚠️', '🚀'];
const emojiMenu = document.createElement('div');
emojiMenu.className = 'demo-emoji';
emojiMenu.setAttribute('popover', 'auto');
emojiMenu.setAttribute('role', 'menu');
emojiMenu.setAttribute('aria-label', 'Emojis');
for (const emoji of EMOJI) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('role', 'menuitem');
  button.textContent = emoji;
  emojiMenu.append(button);
}
document.body.append(emojiMenu);


emojiMenu.addEventListener('mousedown', (event) => event.preventDefault());
emojiMenu.addEventListener('click', (event) => {
  const button = (event.target as Element).closest('button');
  if (!button?.textContent) return;
  emojiMenu.hidePopover();
  controller.focus();
  const range = controller.saved();
  if (range) {
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  document.execCommand('insertText', false, button.textContent);
  controller.changedExternally();
});

function openEmoji(button: HTMLButtonElement) {
  emojiMenu.showPopover();
  const rect = button.getBoundingClientRect();
  const box = emojiMenu.getBoundingClientRect();
  emojiMenu.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - box.width - 8))}px`;
  emojiMenu.style.top = `${rect.bottom + 6}px`;
}

/* Editor ------------------------------------------------------------------ */
const controller = createForumDocumentEditor(host, {
  id: 'demo-editor-body',
  ariaLabel: 'Conteúdo da publicação',
  placeholder: 'Escreva sua publicação… Digite / para ver os comandos.',
  initialValue: draft.value,
  onChange(serialized, stats) {
    current = serialized;
    words.textContent = `${stats.words} ${stats.words === 1 ? 'palavra' : 'palavras'}`;
    characters.textContent = `${stats.characters} ${stats.characters === 1 ? 'caractere' : 'caracteres'}`;
    saveDraft();
  },
  onRequestEmoji: openEmoji,
  onPrepareMedia: prepareMedia,
  mediaUrl,
  onAnnotatedImage: annotatedImage,
});
// O primeiro onChange veio antes do rascunho ser lido de novo: não precisa gravar.
clearTimeout(saveTimer);
saveStatus.textContent = draft.value ? 'Rascunho recuperado' : '';

titleInput.value = draft.title;
titleInput.addEventListener('input', saveDraft);
titleInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    controller.focus();
  }
});

/* Tema -------------------------------------------------------------------- */
const themeButton = $<HTMLButtonElement>('#demo-theme');
const syncTheme = () => (themeButton.textContent = document.documentElement.classList.contains('light') ? '☀' : '☾');
syncTheme();
themeButton.addEventListener('click', () => {
  const light = document.documentElement.classList.toggle('light');
  localStorage.setItem(THEME, light ? 'claro' : 'escuro');
  syncTheme();
});

/* Modos de página ------------------------------------------------------------ */
const printStyle = document.createElement('style');
document.head.append(printStyle);
function applyMode(mode: PageMode) {
  document.body.dataset['pageMode'] = mode;
  modeSelect.value = mode;
  printStyle.textContent = mode === 'abnt' ? '@page { size: A4; margin: 30mm 20mm 20mm 30mm; }' : '';
}
applyMode(draft.mode);
modeSelect.addEventListener('change', () => {
  applyMode(modeSelect.value as PageMode);
  saveDraft();
});

/* Limpar ------------------------------------------------------------------- */
$<HTMLButtonElement>('#demo-clear').addEventListener('click', () => {
  if (!confirm('Apagar o título e o texto deste rascunho?')) return;
  titleInput.value = '';
  controller.setValue('');
  localStorage.removeItem(STORAGE);
  saveStatus.textContent = '';
  say('Rascunho apagado.');
});

/* Exportar HTML ------------------------------------------------------------- */
const escapeHtml = (value: string) =>
  value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);

/** Texto gravado → HTML de leitura (o mesmo caminho que o app usaria para exibir). */
function readingHtml(serialized: string): string {
  const body = document.createElement('div');
  body.innerHTML = documentHtml(serialized);
  body.querySelectorAll<HTMLElement>('figure[data-card]').forEach((figure) => {
    const image = document.createElement('img');
    image.src = new URL(mediaUrl(figure.dataset['card'] ?? ''), location.href).href;
    image.alt = 'Imagem da publicação';
    figure.removeAttribute('data-card');
    figure.replaceChildren(image);
  });
  body.querySelectorAll<HTMLElement>('nav[data-toc]').forEach((nav) => {
    const config = parseTocConfig(nav.dataset['toc']);
    nav.removeAttribute('data-toc');
    if (!config) return nav.remove();
    if (config.title) nav.append(Object.assign(document.createElement('strong'), { textContent: config.title }));
    const list = document.createElement('ul');
    for (const entry of tocEntries(documentHeadings(body), config)) {
      const item = document.createElement('li');
      item.style.marginInlineStart = `${entry.depth * 18}px`;
      const link = document.createElement('a');
      link.href = `#${entry.id}`;
      link.textContent = entry.label;
      item.append(link);
      list.append(item);
    }
    nav.append(list);
  });
  body.querySelectorAll<HTMLElement>('[data-align]').forEach((element) => {
    element.style.textAlign = element.dataset['align'] ?? '';
    element.removeAttribute('data-align');
  });
  body.querySelectorAll<HTMLElement>('td[data-color], th[data-color]').forEach((cell) => {
    cell.style.color = cell.dataset['color'] ?? '';
    cell.removeAttribute('data-color');
  });
  body.querySelectorAll<HTMLTableElement>('table').forEach((table) => {
    Array.from(table.rows[0]?.cells ?? []).forEach((cell) => {
      if (cell.dataset['width']) cell.style.width = `${cell.dataset['width']}%`;
    });
    Array.from(table.rows).forEach((row) => {
      if (row.dataset['height']) row.style.height = `${row.dataset['height']}px`;
    });
  });
  return body.innerHTML;
}

const EXPORT_STYLE = `
body { max-width: 860px; margin: 40px auto; padding: 0 24px; font: 15px/1.6 Arial, sans-serif; color: #1f1f24; }
h1.title { font-size: 30px; }
blockquote { margin: 12px 0; padding: 2px 14px; color: #555; border-left: 3px solid #7a52ff; }
pre { padding: 12px 14px; overflow: auto; background: #f3f3f6; border-radius: 8px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td, th { padding: 8px 10px; border: 1px solid #c9c9d2; vertical-align: top; text-align: left; }
th { background: #7a52ff1f; }
figure { margin: 16px 0; } figure img { max-width: 100%; border-radius: 8px; }
details { margin: 14px 0; border: 1px solid #d5d5de; border-radius: 8px; }
details > summary { padding: 8px 12px; font-weight: 600; background: #f3f3f6; cursor: pointer; }
details > div { padding: 10px 14px; }
nav { margin: 16px 0; padding: 14px 18px; border: 1px solid #c9c9d2; border-radius: 10px; }
nav ul { margin: 10px 0 0; padding: 0; list-style: none; }
ul[data-task] { list-style: none; padding-left: 26px; }
ul[data-task] > li::before { content: '☐'; margin: 0 8px 0 -24px; }
ul[data-task] > li[data-checked="true"]::before { content: '☑'; }
ul[data-task] > li[data-checked="true"] { text-decoration: line-through; opacity: .7; }
[data-spoiler] { background: #2b2b31; color: transparent; border-radius: 4px; cursor: pointer; }
[data-spoiler]:hover, [data-spoiler]:focus { color: inherit; background: #ececf1; }
`;

$<HTMLButtonElement>('#demo-export').addEventListener('click', () => {
  const title = titleInput.value.trim() || 'Publicação';
  const page = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${EXPORT_STYLE}</style></head>
<body>
<h1 class="title">${escapeHtml(title)}</h1>
${readingHtml(controller.getValue())}
</body>
</html>
`;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
  link.download = `${title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'publicacao'}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  say('HTML exportado.');
});
