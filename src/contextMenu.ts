import { hidePopup, isPopoverOpen, node, selectRange, showPopup, type EditorCore } from './core';

export interface ContextMenuOptions {
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Link da imagem sob o ponteiro (cartão ou visualizador), ou null. */
  mediaLink(target: Element): string | null;
}

interface Context {
  range: Range | null;
  text: string;
  editable: boolean;
}

/**
 * Menu do botão direito (porte do context-menu.js do MorseJs): desfazer, refazer,
 * recortar, copiar, colar, selecionar tudo e copiar o link da imagem. Shift + botão
 * direito abre o menu do navegador, que traz as sugestões de ortografia.
 */
export function setupContextMenu(core: EditorCore, options: ContextMenuOptions) {
  const { root, editor, signal, t } = core;
  const on = { signal };
  const menu = node('div', {
    class: 'forum-doc__menu forum-doc__context-menu',
    popover: 'manual',
    role: 'menu',
    'aria-label': t('Opções de edição'),
    'data-editor-ui': '',
  });
  root.append(menu);
  let context: Context | null = null;

  const close = () => hidePopup(menu);
  const restoreContext = (current: Context) => {
    editor.focus({ preventScroll: true });
    if (current.range?.startContainer.isConnected) selectRange(current.range);
    core.remember();
  };
  const action = (label: string, run: () => void, disabled = false, shortcut = '') => {
    const button = node('button', { type: 'button', role: 'menuitem' });
    button.append(node('span', {}, label));
    if (shortcut) button.append(node('kbd', { 'aria-hidden': 'true' }, shortcut));
    button.disabled = disabled;
    button.addEventListener('mousedown', (event) => event.preventDefault(), on);
    button.addEventListener(
      'click',
      () => {
        close();
        run();
      },
      on,
    );
    menu.append(button);
  };

  async function copy(current: Context, cut: boolean) {
    try {
      await navigator.clipboard.writeText(current.text);
      if (!cut) return;
      restoreContext(current);
      core.beforeChange();
      document.execCommand('delete');
      core.remember();
      core.commit();
    } catch {
      core.announce(t('A cópia foi bloqueada pelo navegador. Use Ctrl+C ou Ctrl+X.'));
    }
  }
  async function paste(current: Context) {
    try {
      const text = await navigator.clipboard.readText();
      restoreContext(current);
      core.beforeChange();
      document.execCommand('insertText', false, text);
      core.remember();
      core.commit();
    } catch {
      core.announce(t('A colagem foi bloqueada pelo navegador. Use Ctrl+V.'));
    }
  }
  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      core.announce(t('Link copiado para a área de transferência.'));
    } catch {
      core.announce(t('Não foi possível copiar o link.'));
    }
  }

  function position(x: number, y: number) {
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - box.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - box.height - 8))}px`;
  }

  function open(target: Element, x: number, y: number) {
    close();
    core.closeMenus();
    const selection = document.getSelection();
    const range =
      selection?.rangeCount && editor.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
    const inEditor = editor.contains(target) && !target.closest('[data-editor-ui],[contenteditable="false"]');
    const current: Context = { range, text: range?.toString() ?? '', editable: inEditor };
    context = current;
    if (inEditor) core.commit();
    menu.replaceChildren();
    // Dentro de uma janela modal, o menu precisa estar nela para receber cliques.
    (target.closest('dialog[open]') ?? root).append(menu);
    if (inEditor) {
      action(t('Desfazer'), options.undo, !options.canUndo(), 'Ctrl+Z');
      action(t('Refazer'), options.redo, !options.canRedo(), 'Ctrl+Y');
      menu.append(node('hr'));
      action(t('Recortar'), () => void copy(current, true), !current.text, 'Ctrl+X');
      action(t('Copiar'), () => void copy(current, false), !current.text, 'Ctrl+C');
      action(t('Colar'), () => void paste(current), typeof navigator.clipboard?.readText !== 'function', 'Ctrl+V');
      action(
        t('Selecionar tudo'),
        () => {
          editor.focus({ preventScroll: true });
          const all = document.createRange();
          all.selectNodeContents(editor);
          selectRange(all);
          core.remember();
        },
        false,
        'Ctrl+A',
      );
    }
    const link = options.mediaLink(target);
    if (link) {
      if (menu.children.length) menu.append(node('hr'));
      action(t('Copiar link da imagem'), () => void copyLink(link));
    }
    if (!menu.children.length) return false;
    if (inEditor) menu.append(node('p', { class: 'forum-doc__menu-hint' }, t('Shift + botão direito: menu do navegador e ortografia')));
    showPopup(menu);
    position(x, y);
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return true;
  }

  root.addEventListener(
    'contextmenu',
    (event) => {
      const target = event.target as Element;
      if (menu.contains(target)) {
        event.preventDefault();
        return;
      }
      // Controles da tabela e menus têm suas próprias ações.
      if (target.closest('.forum-doc__table-controls, .forum-doc__menu, .forum-doc__popup')) {
        event.preventDefault();
        close();
        return;
      }
      if (event.shiftKey) {
        close();
        return;
      }
      if (open(target, event.clientX, event.clientY)) event.preventDefault();
    },
    on,
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
      const target = elementTarget(event.target) ?? editor;
      const selection = document.getSelection();
      const rect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : target.getBoundingClientRect();
      if (open(target, rect.left, rect.bottom)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    on,
  );
  menu.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        if (context) restoreContext(context);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      let index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = items.length - 1;
      else index = (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[index]?.focus();
    },
    on,
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (isPopoverOpen(menu) && !menu.contains(event.target as Node)) close();
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'scroll',
    (event) => {
      if (isPopoverOpen(menu) && !menu.contains(event.target as Node)) close();
    },
    { capture: true, signal },
  );
  window.addEventListener('resize', close, on);

  return { open, close };
}

function elementTarget(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : null;
}
