import { codeLanguageName, highlightCode } from './codeHighlighter';
import { emptyParagraph, node } from './core';
import {
  DEFAULT_CODE_THEME,
  SAFE_CODE_OPTION,
  SPOILER_TYPES,
  blockWidth,
  mediaAlignment,
  type LinkKind,
  type VideoSource,
  videoSource,
  type MediaAlignment,
} from './format/rules';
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
export interface MediaLayout {
  /** Largura em % (10 a 100); null = tamanho natural. */
  width?: number | null | undefined;
  align?: MediaAlignment | null | undefined;
  /** Tipo do conteúdo oculto; null = imagem à mostra. */
  spoiler?: string | null | undefined;
}

/** Largura da imagem: guarda em data-width e aplica pela variável --media-width. */
export function setMediaWidth(card: HTMLElement, width: number | null) {
  const value = blockWidth(width);
  if (value) {
    card.dataset['width'] = String(value);
    card.style.setProperty('--media-width', `${value}%`);
  } else {
    delete card.dataset['width'];
    card.style.removeProperty('--media-width');
  }
}

/** Alinhamento da imagem (numa linha de imagens, vale para a linha toda). */
export function setMediaAlign(card: HTMLElement, align: MediaAlignment | null) {
  if (align) card.dataset['mediaAlign'] = align;
  else delete card.dataset['mediaAlign'];
}

export function setMediaSpoiler(t: Translate, card: HTMLElement, type: string | null) {
  const button = card.querySelector<HTMLElement>('[data-media-action="spoiler"]');
  if (type) {
    card.dataset['spoiler'] = 'true';
    card.dataset['spoilerType'] = SPOILER_TYPES.has(type) ? type : 'spoiler';
  } else {
    delete card.dataset['spoiler'];
    delete card.dataset['spoilerType'];
  }
  const label = type ? t('Mostrar imagem') : t('Ocultar imagem (spoiler)');
  button?.setAttribute('aria-label', label);
  button?.setAttribute('data-tooltip', label);
  button?.setAttribute('aria-pressed', String(Boolean(type)));
}

export function mediaCard({ t, mediaUrl }: BlockContext, id: string, layout: MediaLayout = {}): HTMLElement {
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
    tool({ 'data-media-action': 'align' }, t('Alinhar imagem'), iconMarkup('center')),
    tool({ 'data-media-action': 'spoiler' }, t('Ocultar imagem (spoiler)'), iconMarkup('spoiler')),
    tool({ 'data-media-action': 'view' }, t('Ampliar imagem'), iconMarkup('zoom')),
    tool({ 'data-media-action': 'delete' }, t('Remover imagem'), iconMarkup('close')),
  );
  const failed = node('span', { class: 'media-failed', 'data-editor-ui': '' }, t('Imagem indisponível.'));
  // Alças laterais para mudar a largura (clique duplo volta ao tamanho natural).
  const handle = (side: 'left' | 'right') =>
    node('span', {
      class: `media-resize media-resize--${side}`,
      'data-editor-ui': '',
      'data-media-resize': side,
      role: 'separator',
      'aria-orientation': 'vertical',
      'aria-label': t('Arraste para mudar a largura da imagem'),
    });
  const veil = node('span', { class: 'media-spoiler', 'data-editor-ui': '', 'aria-hidden': 'true' });
  card.append(image, veil, tools, failed, handle('left'), handle('right'));
  setMediaWidth(card, layout.width ?? null);
  setMediaAlign(card, layout.align ?? null);
  setMediaSpoiler(t, card, layout.spoiler ?? null);
  return card;
}

/** Imagens lado a lado: uma linha que agrupa dois ou mais cartões vizinhos. */
export function mediaRow(rowId: string = crypto.randomUUID()): HTMLElement {
  return node('div', { class: 'media-row', contenteditable: 'false', 'data-row': rowId });
}

/**
 * Arruma as linhas de imagens de um contêiner: linha com uma imagem só se desfaz, linha
 * vazia some, e o alinhamento da primeira imagem vale para a linha toda.
 */
export function normalizeMediaRows(container: ParentNode) {
  container.querySelectorAll<HTMLElement>('.media-row').forEach((row) => {
    const cards = Array.from(row.children).filter((child): child is HTMLElement => child.matches('.media-card'));
    Array.from(row.children).forEach((child) => {
      if (!cards.includes(child as HTMLElement)) child.remove();
    });
    if (cards.length < 2) {
      row.replaceWith(...cards);
      return;
    }
    const align = mediaAlignment(cards[0]?.dataset['mediaAlign']);
    if (align) row.dataset['mediaAlign'] = align;
    else delete row.dataset['mediaAlign'];
    cards.forEach((card) => setMediaAlign(card, align));
  });
}

/** Rótulo de um link de vídeo ou arquivo: o serviço ou o nome do arquivo, e o site. */
function linkLabel(t: Translate, url: URL, kind: LinkKind): { title: string; site: string } {
  const host = url.hostname.replace(/^www\.|^m\./, '');
  const file = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '');
  if (host === 'youtu.be' || host === 'youtube.com') return { title: t('Vídeo do YouTube'), site: host };
  if (host === 'vimeo.com') return { title: t('Vídeo do Vimeo'), site: host };
  return { title: file || (kind === 'video' ? t('Vídeo') : t('Arquivo')), site: host };
}

/**
 * Vídeo ou arquivo por link. É gravado como um link comum (`<p><a href>`), sem player
 * nem download: o editor não carrega nada do site de origem.
 */
export function linkCard({ t }: BlockContext, href: string, kind: LinkKind): HTMLElement {
  const url = new URL(href);
  const { title, site } = linkLabel(t, url, kind);
  const card = node('div', {
    class: `link-card link-card--${kind}`,
    contenteditable: 'false',
    tabindex: '-1',
    role: 'group',
    'data-link-card': kind,
    'data-href': url.href,
    'aria-label': kind === 'video' ? t('Vídeo: {nome}', { nome: title }) : t('Arquivo: {nome}', { nome: title }),
  });
  const icon = node('span', { class: 'link-card__icon', 'data-editor-ui': '', 'aria-hidden': 'true' });
  icon.innerHTML = iconMarkup(kind === 'video' ? 'play' : 'file');
  const text = node('span', { class: 'link-card__text', 'data-editor-ui': '' });
  text.append(node('strong', {}, title), node('span', {}, site));
  const anchor = node('a', {
    class: 'link-card__open',
    'data-editor-ui': '',
    href: url.href,
    target: '_blank',
    rel: 'noopener noreferrer',
  }, kind === 'video' ? t('Abrir vídeo') : t('Abrir arquivo'));
  const remove = node('button', {
    type: 'button',
    class: 'link-card__remove',
    'data-editor-ui': '',
    'data-link-action': 'delete',
    'aria-label': t('Remover link'),
    'data-tooltip': t('Remover link'),
  });
  remove.innerHTML = iconMarkup('close');
  card.append(icon, text, anchor, remove);
  return card;
}

/** Largura e alinhamento de um vídeo (gravados no `<p>` do link). */
export interface VideoLayout {
  width?: number | null | undefined;
  align?: MediaAlignment | null | undefined;
}

const VIDEO_SITE = { youtube: 'YouTube', vimeo: 'Vimeo' } as const;

/**
 * Vídeo do YouTube, do Vimeo ou de arquivo: um quadro com a capa e o botão de play. O player
 * só é carregado no clique (`playVideo`), dentro do quadro. É gravado como o link
 * (`<p><a href>`), com largura e alinhamento; o player nunca é gravado.
 */
export function videoCard({ t }: BlockContext, href: string, source: VideoSource, layout: VideoLayout = {}): HTMLElement {
  const site = source.provider === 'file' ? null : VIDEO_SITE[source.provider];
  const card = node('div', {
    class: `video-card video-card--${source.provider}`,
    contenteditable: 'false',
    tabindex: '-1',
    role: 'group',
    'data-video-card': source.provider,
    'data-href': href,
    'aria-label': site ? t('Vídeo do {site}', { site }) : t('Vídeo'),
  });
  const frame = node('div', { class: 'video-frame', 'data-editor-ui': '' });
  if (source.provider === 'youtube') {
    // Só a capa (uma imagem do próprio YouTube); o player e os scripts vêm depois do clique.
    frame.append(
      node('img', {
        class: 'video-thumb',
        src: `https://i.ytimg.com/vi/${source.id}/hqdefault.jpg`,
        alt: '',
        loading: 'lazy',
        draggable: 'false',
        referrerpolicy: 'no-referrer',
      }),
    );
  }
  const play = node('button', {
    type: 'button',
    class: 'video-play',
    'data-video-action': 'play',
    'aria-label': t('Reproduzir vídeo'),
    'data-tooltip': t('Reproduzir vídeo'),
  });
  play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const watch = node(
    'a',
    { class: 'video-watch', href, target: '_blank', rel: 'noopener noreferrer' },
    site ? t('Assista no {site}', { site }) : t('Abrir vídeo'),
  );
  frame.append(play, watch);

  const tools = node('span', { class: 'media-tools', 'data-editor-ui': '' });
  const tool = (action: string, label: string, icon: Parameters<typeof iconMarkup>[0]) => {
    const button = node('button', { type: 'button', 'data-video-action': action, 'aria-label': label, 'data-tooltip': label });
    button.innerHTML = iconMarkup(icon);
    return button;
  };
  const grip = tool('drag', t('Arrastar vídeo'), 'grip');
  grip.classList.add('media-grip');
  tools.append(
    grip,
    tool('up', t('Mover para cima'), 'up'),
    tool('down', t('Mover para baixo'), 'down'),
    tool('align', t('Alinhar vídeo'), 'center'),
    tool('delete', t('Remover vídeo'), 'close'),
  );
  const handle = (side: 'left' | 'right') =>
    node('span', {
      class: `media-resize media-resize--${side}`,
      'data-editor-ui': '',
      'data-media-resize': side,
      role: 'separator',
      'aria-orientation': 'vertical',
      'aria-label': t('Arraste para mudar a largura do vídeo'),
    });
  card.append(frame, tools, handle('left'), handle('right'));
  setMediaWidth(card, layout.width ?? null);
  setMediaAlign(card, layout.align ?? null);
  return card;
}

/** Troca a capa pelo player, que começa a tocar dentro do quadro. */
export function playVideo({ t }: BlockContext, card: HTMLElement) {
  const frame = card.querySelector<HTMLElement>(':scope > .video-frame');
  const href = card.dataset['href'];
  const source = href ? videoSource(href) : null;
  if (!frame || !source || card.classList.contains('is-playing')) return;
  let player: HTMLElement;
  if (source.provider === 'file') {
    player = node('video', { src: source.href, controls: '', autoplay: '', playsinline: '', preload: 'auto' });
  } else {
    const src =
      source.provider === 'youtube'
        ? `https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1&rel=0`
        : `https://player.vimeo.com/video/${source.id}?autoplay=1&dnt=1`;
    player = node('iframe', {
      src,
      title: t('Player de vídeo'),
      allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
      referrerpolicy: 'strict-origin-when-cross-origin',
      sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox',
    });
  }
  frame.replaceChildren(player);
  card.classList.add('is-playing');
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
const NON_EDITABLE = '.table-block, .fold, .code-card, .toc-block, .media-card, .media-row, .link-card, .video-card, hr';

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
