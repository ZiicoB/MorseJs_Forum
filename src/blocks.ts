import { codeLanguageName, highlightCode } from './codeHighlighter';
import { emptyParagraph, node } from './core';
import { DEFAULT_CODE_THEME, SAFE_CODE_OPTION } from './format/rules';
import type { Translate } from './i18n';
import { iconMarkup } from './icons';

/** O que os blocos precisam saber da instância: tradução e endereço das imagens. */
export interface BlockContext {
  t: Translate;
  mediaUrl(id: string): string;
}

/** Bloco retrátil do editor: título e corpo editáveis, recolher e remover. */
export function foldBlock(
  { t }: BlockContext,
  open = true,
): { fold: HTMLElement; title: HTMLElement; body: HTMLElement } {
  const fold = node('section', { class: 'fold', contenteditable: 'false' });
  const head = node('div', { class: 'fold-head' });
  const toggle = node('button', {
    type: 'button',
    class: 'fold-toggle',
    'aria-expanded': String(open),
    'aria-label': open ? t('Recolher bloco') : t('Expandir bloco'),
  });
  toggle.innerHTML = iconMarkup('chevron');
  const title = node('div', {
    class: 'fold-title',
    contenteditable: 'true',
    role: 'textbox',
    'aria-label': t('Título do bloco'),
    'data-placeholder': t('Título do bloco'),
  });
  const remove = node('button', { type: 'button', class: 'fold-delete', 'aria-label': t('Remover bloco retrátil') });
  remove.innerHTML = iconMarkup('close');
  head.append(toggle, title, remove);
  const body = node('div', {
    class: 'fold-body',
    contenteditable: 'true',
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': t('Texto do bloco'),
    'data-placeholder': t('Escreva o conteúdo…'),
  });
  body.hidden = !open;
  fold.append(head, body);
  return { fold, title, body };
}

export function setFoldOpen(t: Translate, fold: HTMLElement, open: boolean) {
  const body = fold.querySelector<HTMLElement>(':scope > .fold-body');
  const toggle = fold.querySelector<HTMLElement>(':scope > .fold-head > .fold-toggle');
  if (body) body.hidden = !open;
  toggle?.setAttribute('aria-expanded', String(open));
  toggle?.setAttribute('aria-label', open ? t('Recolher bloco') : t('Expandir bloco'));
}

/** Rótulo e ícone do botão de copiar do bloco de código: "Copiar" ou "Copiado!". */
export function setCodeCopyState(t: Translate, button: HTMLElement, copied: boolean) {
  button.classList.toggle('is-copied', copied);
  button.innerHTML = iconMarkup(copied ? 'check' : 'copy');
  button.append(node('span', {}, copied ? t('Copiado!') : t('Copiar')));
}

/**
 * Bloco de código do editor, com a mesma cara do bloco do chat: "Linguagem: X", copiar
 * e o código realçado pelo Shiki. O texto fica fixo e muda pela janela de código.
 *
 * O `<pre>` de origem guarda o código e é o que a gravação lê; o realce é só exibição
 * (`data-editor-ui`) e, enquanto não chega, o `<pre>` de origem fica à mostra.
 */
export function codeCard({ t }: BlockContext, language: string, theme: string, code: string): HTMLElement {
  const name = codeLanguageName(t, language);
  const card = node('div', {
    class: 'code-card',
    contenteditable: 'false',
    role: 'group',
    'aria-label': t('Bloco de código {linguagem}', { linguagem: name }),
    'data-language': language,
    'data-theme': theme,
  });
  const bar = node('div', { class: 'code-bar', 'data-editor-ui': '' });
  const label = node('span', { class: 'code-language' }, `${t('Linguagem:')} `);
  label.append(node('strong', {}, name));
  const actions = node('span', { class: 'code-actions' });
  const copy = node('button', { type: 'button', class: 'code-copy', 'data-code-action': 'copy', title: t('Copiar código') });
  setCodeCopyState(t, copy, false);
  actions.append(
    node('button', { type: 'button', 'data-code-action': 'edit' }, t('Editar')),
    copy,
    node('button', { type: 'button', 'data-code-action': 'delete' }, t('Remover')),
  );
  bar.append(label, actions);
  const pre = node('pre', { class: 'code-source' });
  pre.append(node('code', {}, code));
  const view = node('div', { class: 'code-view', 'data-editor-ui': '' });
  view.hidden = true;
  card.append(bar, pre, view);
  void highlightCode(code, language, theme).then((html) => {
    view.innerHTML = html;
    view.hidden = false;
    pre.hidden = true;
  });
  return card;
}

/**
 * Imagem no editor. Ela vem do endereço da cópia aprovada (`mediaUrl`), nunca do site
 * de origem; a gravação guarda só o id. As ferramentas (arrastar, mover, remover) são
 * controles do editor e nunca são gravadas.
 */
export function mediaCard({ t, mediaUrl }: BlockContext, id: string): HTMLElement {
  const card = node('figure', {
    class: 'media-card',
    contenteditable: 'false',
    'data-card': id,
    tabindex: '-1',
  });
  const image = node('img', {
    src: mediaUrl(id),
    alt: t('Imagem da publicação'),
    loading: 'lazy',
    draggable: 'false',
  });
  image.addEventListener('error', () => card.classList.add('is-failed'), { once: true });
  const tools = node('span', { class: 'media-tools', 'data-editor-ui': '' });
  const tool = (attributes: Record<string, string>, label: string, markup: string) => {
    const button = node('button', { type: 'button', 'aria-label': label, 'data-tooltip': label, ...attributes });
    button.innerHTML = markup;
    return button;
  };
  tools.append(
    tool({ class: 'media-grip', 'data-media-action': 'drag' }, t('Arrastar imagem'), iconMarkup('grip')),
    tool({ 'data-media-action': 'up' }, t('Mover para cima'), iconMarkup('up')),
    tool({ 'data-media-action': 'down' }, t('Mover para baixo'), iconMarkup('down')),
    tool({ 'data-media-action': 'view' }, t('Ampliar imagem'), iconMarkup('zoom')),
    tool({ 'data-media-action': 'delete' }, t('Remover imagem'), iconMarkup('close')),
  );
  const failed = node('span', { class: 'media-failed', 'data-editor-ui': '' }, t('Imagem indisponível.'));
  card.append(image, tools, failed);
  return card;
}

/**
 * Lê o texto devolvido pela janela de código: "```linguagem:tema\ncódigo\n```".
 * Sem ":tema", vale o tema padrão (a janela do TottemCamp omite o padrão).
 */
export function parseCodeMarkdown(markdown: string) {
  const match = /^```([^\n]*)\n([\s\S]*?)\n?```\s*$/.exec(markdown);
  const [language = 'text', theme = DEFAULT_CODE_THEME] = (match?.[1]?.trim() || 'text').split(':');
  const safe = (value: string, fallback: string) => (SAFE_CODE_OPTION.test(value) ? value : fallback);
  return {
    language: safe(language, 'text'),
    theme: safe(theme, DEFAULT_CODE_THEME),
    code: match?.[2] ?? markdown,
  };
}

const INLINE = /^(A|B|STRONG|I|EM|U|S|STRIKE|DEL|SUP|SUB|SPAN|FONT|CODE|BR|IMG)$/;
const NON_EDITABLE = '.table-block, .fold, .code-card, .toc-block, .media-card, hr';

function isInline(child: Node) {
  return child.nodeType === Node.TEXT_NODE || (child instanceof HTMLElement && INLINE.test(child.tagName));
}

/** Texto solto num contêiner de blocos vira parágrafos, um por linha. */
export function wrapLooseText(container: HTMLElement) {
  let run: ChildNode[] = [];
  const flush = (before: Node | null) => {
    if (!run.length) return;
    const meaningful = run.some(
      (child) => !(child.nodeType === Node.TEXT_NODE && !(child.textContent ?? '').trim()),
    );
    if (!meaningful) {
      run.forEach((child) => child.remove());
      run = [];
      return;
    }
    let paragraph = document.createElement('p');
    const paragraphs = [paragraph];
    for (const child of run) {
      if (child instanceof HTMLElement && child.tagName === 'BR') {
        child.remove();
        paragraph = document.createElement('p');
        paragraphs.push(paragraph);
      } else paragraph.append(child);
    }
    if (paragraphs.length > 1 && !paragraphs.at(-1)?.childNodes.length) paragraphs.pop();
    for (const created of paragraphs) {
      if (!created.childNodes.length) created.append(document.createElement('br'));
      container.insertBefore(created, before);
    }
    run = [];
  };
  for (const child of Array.from(container.childNodes)) {
    if (isInline(child)) run.push(child);
    else flush(child);
  }
  flush(null);
}

/** Garante uma linha editável antes e depois de um bloco fixo (e um parágrafo se vazio). */
export function ensureEditableEdges(container: HTMLElement) {
  if (!container.firstChild) container.append(emptyParagraph());
  const last = container.lastElementChild;
  if (last?.matches(NON_EDITABLE)) container.append(emptyParagraph());
  const first = container.firstElementChild;
  if (first?.matches(NON_EDITABLE)) container.prepend(emptyParagraph());
}
