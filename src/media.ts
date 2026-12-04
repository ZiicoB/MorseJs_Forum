import {
  ensureEditableEdges,
  linkCard,
  mediaCard,
  mediaRow,
  normalizeMediaRows,
  playVideo,
  setMediaAlign,
  setMediaSpoiler,
  setMediaWidth,
  videoCard,
} from './blocks';
import { closeDialog, elementOf, node, removeBlock, showDialog, type EditorCore } from './core';
import { linkKind, mediaAlignment, videoSource, type MediaAlignment } from './format/rules';

export interface MediaOptions {
  maxMedia: number;
  onPrepareMedia?: ((url: string, signal: AbortSignal) => Promise<string>) | undefined;
  /** Abre o visualizador da imagem. */
  view(card: HTMLElement): void;
}

/** Contêineres de blocos onde uma imagem pode ficar (o documento e o corpo de um retrátil). */
const BLOCK_PARENTS = '.forum-doc__body, .fold-body';
const ALIGN_ORDER: (MediaAlignment | null)[] = [null, 'center', 'right'];
/** Menor largura de uma imagem, em % do espaço disponível. */
const MIN_WIDTH = 10;
/** Espaço entre as imagens de uma linha (o mesmo `gap` do CSS de .media-row). */
const ROW_GAP = 8;

/** Lê um endereço digitado; aceita sem "https://". Devolve a mensagem de erro ou a URL. */
export function readUrl(raw: string): URL | 'invalid' | 'protocol' {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : 'https://' + raw);
  } catch {
    return 'invalid';
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return 'protocol';
  return url;
}

/**
 * "Adicionar mídia": a janela pede só o link. Vídeos e arquivos entram como cartão de
 * link; imagens são analisadas pelo app (`onPrepareMedia`) e o editor insere a cópia
 * aprovada na linha do cursor. Também cuida das ferramentas da imagem: remover, mover,
 * alinhar, ocultar (spoiler), mudar a largura e arrastar, inclusive para o lado de outra
 * imagem (lado a lado).
 */
export function setupMedia(core: EditorCore, options: MediaOptions) {
  const { editor, root, signal, t } = core;
  const on = { signal };

  /* Janela -------------------------------------------------------------- */
  const dialog = node('dialog', { class: 'forum-doc__dialog', 'aria-label': t('Adicionar mídia') });
  const form = node('form', { novalidate: '' });
  const input = node('input', { type: 'url', spellcheck: 'false', required: '', placeholder: 'https://' });
  const label = node('label', {}, t('Link da imagem, vídeo ou arquivo'));
  label.append(input);
  const hint = node(
    'p',
    { class: 'forum-doc__hint' },
    t('A imagem é analisada antes de entrar na publicação. Vídeos e arquivos entram como cartão com link.'),
  );
  const error = node('p', { class: 'forum-doc__error', role: 'alert' });
  const actions = node('div', { class: 'forum-doc__dialog-actions' });
  const cancel = node('button', { type: 'button' }, t('Cancelar'));
  const submit = node('button', { type: 'submit', class: 'forum-doc__primary' }, t('Inserir'));
  actions.append(cancel, submit);
  form.append(node('h2', {}, t('Adicionar mídia')), label, hint, error, actions);
  dialog.append(form);
  root.append(dialog);

  let request: AbortController | null = null;
  let insertAt: Range | null = null;

  function open() {
    if (!options.onPrepareMedia) return;
    core.remember();
    core.closeMenus();
    insertAt = core.saved()?.cloneRange() ?? null;
    input.value = '';
    error.textContent = '';
    submit.disabled = false;
    submit.textContent = t('Inserir');
    showDialog(dialog);
    input.focus();
  }
  function close() {
    request?.abort();
    request = null;
    closeDialog(dialog);
    core.setSaved(insertAt);
    core.restore();
  }
  cancel.addEventListener('click', close, on);
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      close();
    },
    on,
  );
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const prepare = options.onPrepareMedia;
      if (submit.disabled || !prepare) return;
      const url = readUrl(input.value.trim());
      if (url === 'invalid') {
        error.textContent = t('Informe um endereço válido.');
        return;
      }
      if (url === 'protocol') {
        error.textContent = t('Use um endereço http ou https.');
        return;
      }
      // Vídeo e arquivo: cartão de link, sem análise e sem carregar nada do site.
      const kind = linkKind(url.href);
      if (kind) {
        closeDialog(dialog);
        core.setSaved(insertAt);
        const source = kind === 'video' ? videoSource(url.href) : null;
        core.insert(source ? videoCard(core.blocks, url.href, source) : linkCard(core.blocks, url.href, kind));
        return;
      }
      if (editor.querySelectorAll('.media-card').length >= options.maxMedia) {
        error.textContent = t('Uma publicação aceita até {count} imagens.', { count: options.maxMedia });
        return;
      }
      error.textContent = '';
      submit.disabled = true;
      submit.textContent = t('Analisando…');
      const current = new AbortController();
      request = current;
      prepare(url.href, current.signal)
        .then((id) => {
          if (current.signal.aborted || signal.aborted) return;
          request = null;
          closeDialog(dialog);
          core.setSaved(insertAt);
          // Entra na linha onde estava o cursor (uma linha vazia dá lugar à imagem).
          const card = insertCard(id);
          if (!card) core.announce(t('O id devolvido para a imagem não é válido.'));
        })
        .catch((reason: unknown) => {
          if (current.signal.aborted || signal.aborted) return;
          request = null;
          submit.disabled = false;
          submit.textContent = t('Inserir');
          error.textContent =
            reason instanceof Error && reason.message ? reason.message : t('Não foi possível adicionar esta imagem.');
        });
    },
    on,
  );
  signal.addEventListener('abort', () => request?.abort());

  function insertCard(id: string): HTMLElement | null {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return null;
    return core.insert(mediaCard(core.blocks, id));
  }

  /* Ferramentas da imagem --------------------------------------------------- */
  /** Contêiner de blocos onde o cartão (ou a linha dele) fica. */
  const rowOf = (card: Element) => card.parentElement?.closest<HTMLElement>('.media-row') ?? null;
  const blockOf = (card: HTMLElement) => rowOf(card) ?? card;

  /** Depois de mexer em linhas de imagens: desfaz linhas de uma imagem e arruma as bordas. */
  function tidy(...containers: (HTMLElement | null | undefined)[]) {
    normalizeMediaRows(editor);
    for (const container of containers) if (container?.isConnected) ensureEditableEdges(container);
  }

  /** Largura útil do contêiner de blocos, em px (0 sem layout, como nos testes). */
  function lineWidth(container: Element): number {
    const style = getComputedStyle(container);
    return (
      container.clientWidth -
      (Number.parseFloat(style.paddingLeft) || 0) -
      (Number.parseFloat(style.paddingRight) || 0)
    );
  }
  const rowCards = (block: Element) =>
    block.matches('.media-row') ? Array.from(block.querySelectorAll<HTMLElement>(':scope > .media-card')) : [block as HTMLElement];

  /** A imagem cabe ao lado da imagem (ou da linha) `block`, do tamanho que estão agora? */
  function fits(card: HTMLElement, block: Element): boolean {
    // Vídeo não entra em linha de imagens (a linha é só de figuras).
    if (card.matches('.video-card') || !block.matches('.media-card, .media-row') || block.closest('td, th')) return false;
    const space = lineWidth(block.parentElement ?? editor);
    if (!space) return false;
    const cards = rowCards(block);
    const total = [...cards, card].reduce((sum, each) => sum + each.getBoundingClientRect().width, 0);
    return total + ROW_GAP * cards.length <= space + 1;
  }

  /**
   * Põe `card` ao lado de `target` (na linha dele ou numa linha nova). As imagens sem largura
   * gravada ficam com a largura que têm agora, para a linha não esticá-las.
   */
  function joinRow(target: HTMLElement, card: HTMLElement, after: boolean) {
    const space = lineWidth(blockOf(target).parentElement ?? editor);
    const sizes = [...rowCards(blockOf(target)), card].map((each) => [each, each.getBoundingClientRect().width] as const);
    let row = rowOf(target);
    if (!row) {
      row = mediaRow();
      target.before(row);
      row.append(target);
      if (target.dataset['mediaAlign']) row.dataset['mediaAlign'] = target.dataset['mediaAlign'];
    }
    if (after) target.after(card);
    else target.before(card);
    setMediaAlign(card, mediaAlignment(row.querySelector<HTMLElement>(':scope > .media-card')?.dataset['mediaAlign']));
    if (space)
      for (const [each, pixels] of sizes) if (!each.dataset['width']) setMediaWidth(each, (pixels / space) * 100);
  }

  function move(card: HTMLElement, direction: 'up' | 'down') {
    const block = blockOf(card);
    const container = block.parentElement;
    // Numa linha, a imagem sai da linha (para cima ou para baixo dela).
    if (block !== card) {
      core.beforeChange();
      if (direction === 'up') block.before(card);
      else block.after(card);
    } else {
      const sibling = direction === 'up' ? card.previousElementSibling : card.nextElementSibling;
      if (!sibling) return;
      core.beforeChange();
      if (fits(card, sibling)) {
        // Imagem (ou linha de imagens) logo acima ou abaixo, com espaço: as duas dividem a linha.
        const cards = rowCards(sibling);
        const target = direction === 'up' ? cards.at(-1) : cards[0];
        if (target) joinRow(target, card, direction === 'up');
      } else if (direction === 'up') sibling.before(card);
      else sibling.after(card);
    }
    tidy(container);
    core.commit();
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }

  function remove(card: HTMLElement) {
    core.beforeChange();
    const container = blockOf(card).parentElement;
    removeBlock(editor, card, ensureEditableEdges);
    tidy(container);
    core.remember();
    core.commit();
  }

  function cycleAlign(card: HTMLElement) {
    const row = rowOf(card);
    const current = mediaAlignment(card.dataset['mediaAlign']);
    const next = ALIGN_ORDER[(ALIGN_ORDER.indexOf(current) + 1) % ALIGN_ORDER.length] ?? null;
    core.beforeChange();
    const cards = row ? Array.from(row.querySelectorAll<HTMLElement>(':scope > .media-card')) : [card];
    cards.forEach((each) => setMediaAlign(each, next));
    tidy();
    core.commit();
    const labels = card.matches('.video-card')
      ? { left: t('Vídeo à esquerda.'), center: t('Vídeo centralizado.'), right: t('Vídeo à direita.') }
      : { left: t('Imagem à esquerda.'), center: t('Imagem centralizada.'), right: t('Imagem à direita.') };
    core.announce(labels[next ?? 'left']);
  }

  /** Liga e desliga o spoiler de uma imagem. */
  function toggleCardSpoiler(card: HTMLElement) {
    core.beforeChange();
    setMediaSpoiler(t, card, card.dataset['spoiler'] === 'true' ? null : 'spoiler');
    core.commit();
  }

  editor.addEventListener(
    'click',
    (event) => {
      const target = elementOf(event.target as Node);
      const video = target?.closest<HTMLElement>('.video-card');
      const videoAction = target?.closest<HTMLElement>('[data-video-action]')?.dataset['videoAction'];
      if (video && videoAction) {
        event.preventDefault();
        if (videoAction === 'play') playVideo(core.blocks, video);
        else if (videoAction === 'up' || videoAction === 'down') move(video, videoAction);
        else if (videoAction === 'align') cycleAlign(video);
        else if (videoAction === 'delete') {
          core.beforeChange();
          removeBlock(editor, video, ensureEditableEdges);
          core.remember();
          core.commit();
        }
        return;
      }
      const link = target?.closest<HTMLElement>('.link-card');
      if (link && target?.closest('[data-link-action="delete"]')) {
        core.beforeChange();
        removeBlock(editor, link, ensureEditableEdges);
        core.remember();
        core.commit();
        return;
      }
      const card = target?.closest<HTMLElement>('.media-card');
      editor.querySelectorAll('.media-card.is-selected').forEach((other) => {
        if (other !== card) other.classList.remove('is-selected');
      });
      if (!card) return;
      card.classList.add('is-selected');
      const action = target?.closest<HTMLElement>('[data-media-action]')?.dataset['mediaAction'];
      if (action === 'delete') remove(card);
      else if (action === 'up' || action === 'down') move(card, action);
      else if (action === 'align') cycleAlign(card);
      else if (action === 'spoiler') toggleCardSpoiler(card);
      else if (action === 'view') options.view(card);
    },
    on,
  );
  editor.addEventListener(
    'dblclick',
    (event) => {
      const target = elementOf(event.target as Node);
      const card = target?.closest<HTMLElement>('.media-card, .video-card');
      if (!card || target?.closest('.media-tools')) return;
      if (card.matches('.video-card') && !target?.closest('[data-media-resize]')) return;
      event.preventDefault();
      // Clique duplo numa alça volta a imagem ao tamanho natural.
      if (target?.closest('[data-media-resize]')) {
        core.beforeChange();
        setMediaWidth(card, null);
        core.commit();
        return;
      }
      options.view(card);
    },
    on,
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      const block = elementOf(event.target as Node)?.closest<HTMLElement>('.media-card, .link-card, .video-card');
      if (!block || event.target !== block) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (block.matches('.media-card')) remove(block);
        else {
          core.beforeChange();
          removeBlock(editor, block, ensureEditableEdges);
          core.remember();
          core.commit();
        }
      } else if (block.matches('.media-card, .video-card') && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        move(block, event.key === 'ArrowUp' ? 'up' : 'down');
      } else if (block.matches('.media-card') && event.key === 'Enter') {
        event.preventDefault();
        options.view(block);
      }
    },
    on,
  );

  /* Largura (alças laterais) -------------------------------------------------- */
  let resize: {
    card: HTMLElement;
    side: 'left' | 'right';
    pointerId: number;
    started: boolean;
    space: number;
    before: number | null;
  } | null = null;

  /* Arrastar --------------------------------------------------------------- */
  const marker = node('div', { class: 'forum-doc__drop-marker', 'data-editor-ui': '', 'aria-hidden': 'true' });
  marker.hidden = true;
  root.append(marker);
  let drag: {
    card: HTMLElement;
    pointerId: number;
    x: number;
    y: number;
    started: boolean;
    target: Element | null;
    after: boolean;
    /** Solta ao lado de outra imagem (lado a lado). */
    side: boolean;
  } | null = null;

  /** Bloco de primeiro nível (do documento ou de um retrátil) sob o ponteiro. */
  function blockAt(x: number, y: number, card: HTMLElement): Element | null {
    const hit = document.elementsFromPoint(x, y).find((element) => editor.contains(element) && !card.contains(element));
    let target: Element | null = hit ?? null;
    while (target && target.parentElement && !target.parentElement.matches(BLOCK_PARENTS)) target = target.parentElement;
    // A própria linha vale: soltar acima ou abaixo dela tira a imagem da linha.
    if (!target?.parentElement?.matches(BLOCK_PARENTS) || target === card) return null;
    if (target.contains(card) && !target.matches('.media-row')) return null;
    return target;
  }
  /** Outra imagem sob o ponteiro, para soltar ao lado dela. */
  function cardAt(x: number, y: number, card: HTMLElement): HTMLElement | null {
    const hit = document
      .elementsFromPoint(x, y)
      .find(
        (element) =>
          !card.matches('.video-card') && editor.contains(element) && !card.contains(element) && element.closest('.media-card'),
      );
    const other = hit?.closest<HTMLElement>('.media-card') ?? null;
    return other && other !== card && !other.closest('td, th') ? other : null;
  }
  function clearMarker() {
    marker.hidden = true;
    marker.classList.remove('is-vertical');
  }
  editor.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) return;
      const target = elementOf(event.target as Node);
      const handle = target?.closest<HTMLElement>('[data-media-resize]');
      const resized = handle?.closest<HTMLElement>('.media-card, .video-card');
      if (handle && resized) {
        event.preventDefault();
        event.stopPropagation();
        try {
          handle.setPointerCapture(event.pointerId);
        } catch {
          /* O ponteiro já foi solto. */
        }
        const space = (rowOf(resized) ?? resized.parentElement)?.getBoundingClientRect().width ?? 0;
        resize = {
          card: resized,
          side: handle.dataset['mediaResize'] === 'left' ? 'left' : 'right',
          pointerId: event.pointerId,
          started: false,
          space,
          before: Number.parseFloat(resized.dataset['width'] ?? '') || null,
        };
        resized.classList.add('is-selected');
        return;
      }
      const grip = target?.closest<HTMLElement>('.media-grip');
      const card = grip?.closest<HTMLElement>('.media-card, .video-card');
      if (!grip || !card) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        grip.setPointerCapture(event.pointerId);
      } catch {
        /* O ponteiro já foi solto. */
      }
      drag = {
        card,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        started: false,
        target: null,
        after: false,
        side: false,
      };
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointermove',
    (event) => {
      if (resize && event.pointerId === resize.pointerId) {
        const { card, side, space } = resize;
        if (!space) return;
        if (!resize.started) {
          resize.started = true;
          core.beforeChange();
          card.classList.add('is-resizing');
        }
        const box = card.getBoundingClientRect();
        const align = mediaAlignment(card.dataset['mediaAlign']);
        // Centralizada, a imagem cresce para os dois lados; senão, a partir da borda oposta.
        const pixels =
          align === 'center' && !rowOf(card)
            ? Math.abs(event.clientX - (box.left + box.width / 2)) * 2
            : side === 'right'
              ? event.clientX - box.left
              : box.right - event.clientX;
        const width = Math.max(MIN_WIDTH, Math.min(100, (pixels / space) * 100));
        setMediaWidth(card, width);
        return;
      }
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.started && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      if (!drag.started) {
        drag.started = true;
        drag.card.classList.add('is-dragging');
      }
      // Perto das bordas, rola a área de texto (que tem rolagem própria) e a página.
      const area = editor.getBoundingClientRect();
      if (event.clientY < area.top + 40) editor.scrollTop -= 14;
      else if (event.clientY > area.bottom - 40) editor.scrollTop += 14;
      if (event.clientY < 60) window.scrollBy(0, -12);
      else if (event.clientY > innerHeight - 40) window.scrollBy(0, 12);
      // Sobre outra imagem: solta ao lado dela (metade esquerda ou direita).
      const other = cardAt(event.clientX, event.clientY, drag.card);
      if (other) {
        const box = other.getBoundingClientRect();
        drag.target = other;
        drag.side = true;
        drag.after = event.clientX > box.left + box.width / 2;
        marker.hidden = false;
        marker.classList.add('is-vertical');
        Object.assign(marker.style, {
          left: `${(drag.after ? box.right : box.left) - 1}px`,
          top: `${box.top}px`,
          width: '3px',
          height: `${box.height}px`,
        });
        return;
      }
      drag.side = false;
      marker.classList.remove('is-vertical');
      const target = blockAt(event.clientX, event.clientY, drag.card);
      drag.target = target;
      if (!target) return clearMarker();
      const box = target.getBoundingClientRect();
      drag.after = event.clientY > box.top + box.height / 2;
      marker.hidden = false;
      Object.assign(marker.style, {
        left: `${box.left}px`,
        top: `${(drag.after ? box.bottom : box.top) - 1}px`,
        width: `${box.width}px`,
        height: '3px',
      });
    },
    on,
  );
  function endResize(event: PointerEvent | { type: 'pointercancel' }) {
    if (!resize) return;
    const state = resize;
    resize = null;
    state.card.classList.remove('is-resizing');
    if (!state.started) return;
    if (event.type === 'pointercancel') {
      setMediaWidth(state.card, state.before);
      return;
    }
    core.commit();
  }
  function endDrag(event: PointerEvent | { type: 'pointercancel' }) {
    endResize(event);
    if (!drag) return;
    const state = drag;
    drag = null;
    clearMarker();
    state.card.classList.remove('is-dragging');
    const target = state.target;
    if (!state.started || event.type === 'pointercancel' || !target?.isConnected) return;
    core.beforeChange();
    const from = blockOf(state.card).parentElement;
    if (state.side && target instanceof HTMLElement) {
      // Lado a lado: entra na linha da outra imagem (ou cria uma linha com as duas).
      joinRow(target, state.card, state.after);
    } else {
      const block = rowOf(target) ?? target;
      if (state.after) block.after(state.card);
      else block.before(state.card);
    }
    tidy(from, blockOf(state.card).parentElement);
    core.commit();
  }
  document.addEventListener('pointerup', endDrag, on);
  document.addEventListener('pointercancel', endDrag, on);
  document.addEventListener(
    'keydown',
    (event) => {
      if ((drag || resize) && event.key === 'Escape') {
        event.preventDefault();
        endDrag({ type: 'pointercancel' });
      }
    },
    { capture: true, signal },
  );

  /** Botão de spoiler da barra: com uma imagem selecionada, oculta a imagem. */
  function toggleSelectedSpoiler(): boolean {
    const card = editor.querySelector<HTMLElement>('.media-card.is-selected');
    if (!card) return false;
    toggleCardSpoiler(card);
    return true;
  }

  return { open, insertCard, isOpen: () => dialog.open, toggleSelectedSpoiler };
}
