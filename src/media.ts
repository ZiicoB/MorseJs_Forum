import { ensureEditableEdges, mediaCard } from './blocks';
import { closeDialog, elementOf, node, showDialog, type EditorCore } from './core';

export interface MediaOptions {
  maxMedia: number;
  onPrepareMedia?: ((url: string, signal: AbortSignal) => Promise<string>) | undefined;
  /** Abre o visualizador da imagem. */
  view(card: HTMLElement): void;
}

/** Contêineres de blocos onde uma imagem pode ficar (o documento e o corpo de um retrátil). */
const BLOCK_PARENTS = '.forum-doc__body, .fold-body';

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
 * "Adicionar mídia": a janela pede só o link, o app analisa a imagem por
 * `onPrepareMedia` e o editor insere a cópia aprovada na linha do cursor. Também
 * cuida das ferramentas da imagem: remover, mover para cima e para baixo e arrastar.
 */
export function setupMedia(core: EditorCore, options: MediaOptions) {
  const { editor, root, signal, t } = core;
  const on = { signal };

  /* Janela -------------------------------------------------------------- */
  const dialog = node('dialog', { class: 'forum-doc__dialog', 'aria-label': t('Adicionar mídia') });
  const form = node('form');
  const input = node('input', { type: 'url', spellcheck: 'false', required: '', placeholder: 'https://' });
  const label = node('label', {}, t('Link da imagem'));
  label.append(input);
  const hint = node(
    'p',
    { class: 'forum-doc__hint' },
    t('Por enquanto, só imagens por link. A imagem é analisada antes de entrar na publicação.'),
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
  function move(card: HTMLElement, direction: 'up' | 'down') {
    const sibling = direction === 'up' ? card.previousElementSibling : card.nextElementSibling;
    if (!sibling) return;
    core.beforeChange();
    if (direction === 'up') sibling.before(card);
    else sibling.after(card);
    const parent = card.parentElement;
    if (parent) ensureEditableEdges(parent);
    core.commit();
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }

  editor.addEventListener(
    'click',
    (event) => {
      const target = elementOf(event.target as Node);
      const card = target?.closest<HTMLElement>('.media-card');
      editor.querySelectorAll('.media-card.is-selected').forEach((other) => {
        if (other !== card) other.classList.remove('is-selected');
      });
      if (!card) return;
      card.classList.add('is-selected');
      const action = target?.closest<HTMLElement>('[data-media-action]')?.dataset['mediaAction'];
      if (action === 'delete') {
        core.beforeChange();
        const parent = card.parentElement;
        card.remove();
        if (parent) ensureEditableEdges(parent);
        core.commit();
      } else if (action === 'up' || action === 'down') move(card, action);
      else if (action === 'view') options.view(card);
    },
    on,
  );
  editor.addEventListener(
    'dblclick',
    (event) => {
      const card = elementOf(event.target as Node)?.closest<HTMLElement>('.media-card');
      if (!card || elementOf(event.target as Node)?.closest('.media-tools')) return;
      event.preventDefault();
      options.view(card);
    },
    on,
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      const card = elementOf(event.target as Node)?.closest<HTMLElement>('.media-card');
      if (!card || event.target !== card) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        core.beforeChange();
        const parent = card.parentElement;
        card.remove();
        if (parent) ensureEditableEdges(parent);
        core.commit();
      } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        move(card, event.key === 'ArrowUp' ? 'up' : 'down');
      } else if (event.key === 'Enter') {
        event.preventDefault();
        options.view(card);
      }
    },
    on,
  );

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
  } | null = null;

  /** Bloco de primeiro nível (do documento ou de um retrátil) sob o ponteiro. */
  function blockAt(x: number, y: number, card: HTMLElement): Element | null {
    const hit = document.elementsFromPoint(x, y).find((element) => editor.contains(element) && !card.contains(element));
    let target: Element | null = hit ?? null;
    while (target && target.parentElement && !target.parentElement.matches(BLOCK_PARENTS)) target = target.parentElement;
    if (!target?.parentElement?.matches(BLOCK_PARENTS) || target === card || target.contains(card)) return null;
    return target;
  }
  function clearMarker() {
    marker.hidden = true;
  }
  editor.addEventListener(
    'pointerdown',
    (event) => {
      const grip = elementOf(event.target as Node)?.closest<HTMLElement>('.media-grip');
      const card = grip?.closest<HTMLElement>('.media-card');
      if (!grip || !card || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        grip.setPointerCapture(event.pointerId);
      } catch {
        /* O ponteiro já foi solto. */
      }
      drag = { card, pointerId: event.pointerId, x: event.clientX, y: event.clientY, started: false, target: null, after: false };
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.started && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      if (!drag.started) {
        drag.started = true;
        drag.card.classList.add('is-dragging');
      }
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
      });
      if (event.clientY < 60) window.scrollBy(0, -12);
      else if (event.clientY > innerHeight - 40) window.scrollBy(0, 12);
    },
    on,
  );
  function endDrag(event: PointerEvent | { type: 'pointercancel' }) {
    if (!drag) return;
    const state = drag;
    drag = null;
    clearMarker();
    state.card.classList.remove('is-dragging');
    if (!state.started || event.type === 'pointercancel' || !state.target?.isConnected) return;
    core.beforeChange();
    const from = state.card.parentElement;
    if (state.after) state.target.after(state.card);
    else state.target.before(state.card);
    if (from) ensureEditableEdges(from);
    if (state.card.parentElement) ensureEditableEdges(state.card.parentElement);
    core.commit();
  }
  document.addEventListener('pointerup', endDrag, on);
  document.addEventListener('pointercancel', endDrag, on);
  document.addEventListener(
    'keydown',
    (event) => {
      if (drag && event.key === 'Escape') {
        event.preventDefault();
        endDrag({ type: 'pointercancel' });
      }
    },
    { capture: true, signal },
  );

  return { open, insertCard, isOpen: () => dialog.open };
}
