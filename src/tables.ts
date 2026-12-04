import {
  closeDialog,
  copyText,
  elementOf,
  hidePopup,
  isPopoverOpen,
  moveMenuFocus,
  node,
  placePopup,
  required,
  showDialog,
  showPopup,
  uid,
  type EditorCore,
} from './core';
import type { Translate } from './i18n';
import { blockWidth } from './format/rules';
import { PICKER_FALLBACK_COLOR } from './palette';
import { iconMarkup } from './icons';

type Scope = 'table' | 'row' | 'col';
type HandleKind = Scope | 'addRow' | 'addCol';

interface DragState {
  button: HTMLButtonElement;
  kind: HandleKind;
  x: number;
  y: number;
  started: boolean;
  from: number;
  target: HTMLElement | number | null;
  after: boolean;
}

/** Células, alças, menus e arrastar de tabelas (porte do blocks.js do MorseJs). */
export function setupTables(core: EditorCore) {
  const { editor, root, signal, t } = core;
  const options = { signal };

  /* Janela de inserção ------------------------------------------------ */
  const chooser = node('dialog', {
    class: 'forum-doc__dialog',
    'aria-label': t('Inserir tabela'),
  });
  const form = node('form');
  const rowsInput = node('input', {
    name: 'rows',
    type: 'number',
    min: '1',
    max: '50',
    value: '3',
    required: '',
  });
  const colsInput = node('input', {
    name: 'cols',
    type: 'number',
    min: '1',
    max: '20',
    value: '3',
    required: '',
  });
  const rowsLabel = node('label', {}, t('Linhas'));
  rowsLabel.append(rowsInput);
  const colsLabel = node('label', {}, t('Colunas'));
  colsLabel.append(colsInput);
  const actions = node('div', { class: 'forum-doc__dialog-actions' });
  const cancel = node('button', { type: 'button' }, t('Cancelar'));
  const submit = node(
    'button',
    { type: 'submit', class: 'forum-doc__primary' },
    t('Inserir tabela'),
  );
  actions.append(cancel, submit);
  form.append(
    node('h2', {}, t('Inserir tabela')),
    rowsLabel,
    colsLabel,
    node(
      'p',
      {},
      t('Escolha as dimensões iniciais. Você poderá adicionar linhas e colunas depois.'),
    ),
    actions,
  );
  chooser.append(form);
  root.append(chooser);

  function openTable() {
    core.remember();
    core.closeMenus();
    if (elementOf(core.saved()?.startContainer)?.closest('td,th')) {
      core.announce(t('Insira tabelas fora de outra tabela.'));
      return;
    }
    showDialog(chooser);
    rowsInput.focus();
  }
  cancel.addEventListener(
    'click',
    () => {
      closeDialog(chooser);
      core.restore();
    },
    options,
  );
  chooser.addEventListener('cancel', () => core.restore(), options);

  function cell(header = false) {
    const element = node(header ? 'th' : 'td', { contenteditable: 'true' });
    element.innerHTML = '<p><br></p>';
    return element;
  }

  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const rowCount = Math.max(1, Math.min(50, Number(rowsInput.value) || 1));
      const colCount = Math.max(1, Math.min(20, Number(colsInput.value) || 1));
      const block = tableBlock(t);
      const table = required(block.querySelector('table'), 'table');
      const body = node('tbody');
      for (let y = 0; y < rowCount; y++) {
        const row = node('tr');
        for (let x = 0; x < colCount; x++) row.append(cell());
        body.append(row);
      }
      table.append(body);
      closeDialog(chooser);
      core.insert(block);
      const first = table.rows[0]?.cells[0];
      if (first) {
        core.caret(first);
        activate(first);
      }
    },
    options,
  );

  /* Alças e menus ------------------------------------------------------- */
  let active: HTMLElement | null = null;
  let rowIndex = 0;
  let colIndex = 0;
  let context: { scope: Scope; row: number; col: number } | null = null;
  let drag: DragState | null = null;
  let suppressClick = false;
  let leaveTimer = 0;

  const controls = node('div', {
    class: 'forum-doc__table-controls',
    'data-editor-ui': '',
    popover: 'manual',
  });
  const labels: Record<HandleKind, string> = {
    table: t('Mover tabela / opções'),
    row: t('Mover linha / opções'),
    col: t('Mover coluna / opções'),
    addCol: t('Adicionar coluna'),
    addRow: t('Adicionar linha'),
  };
  const glyphs: Record<HandleKind, string> = {
    table: '⠿',
    row: '⋮',
    col: '⋯',
    addCol: '+',
    addRow: '+',
  };
  for (const kind of Object.keys(labels) as HandleKind[]) {
    controls.append(
      node(
        'button',
        {
          type: 'button',
          'data-table-handle': kind,
          'aria-label': labels[kind],
          'data-tooltip': labels[kind],
        },
        glyphs[kind],
      ),
    );
  }
  root.append(controls);
  const menu = node('div', {
    class: 'forum-doc__menu',
    popover: 'manual',
    role: 'menu',
    'aria-label': t('Opções de tabela'),
  });
  const sub = node('div', {
    class: 'forum-doc__menu',
    popover: 'manual',
    role: 'menu',
  });
  root.append(menu, sub);

  const showControls = (show: boolean) => {
    if (show) showPopup(controls);
    else hidePopup(controls);
  };
  const rows = () =>
    active ? Array.from(active.querySelector('table')?.rows ?? []) : [];
  const firstRowCells = () => Array.from(rows()[0]?.cells ?? []);
  const scopeCells = (): HTMLTableCellElement[] => {
    if (!context) return [];
    if (context.scope === 'table') return rows().flatMap((row) => Array.from(row.cells));
    if (context.scope === 'row') return Array.from(rows()[context.row]?.cells ?? []);
    const column = context.col;
    return rows().flatMap((row) => (row.cells[column] ? [row.cells[column]] : []));
  };
  function closeTableMenus() {
    hidePopup(sub);
    hidePopup(menu);
  }
  function clearPaint() {
    editor
      .querySelectorAll('.table-focus,.table-range,.table-drop')
      .forEach((element) =>
        element.classList.remove('table-focus', 'table-range', 'table-drop'),
      );
  }
  function activate(target: HTMLTableCellElement) {
    active = target.closest('.table-block');
    rowIndex = (target.parentElement as HTMLTableRowElement).rowIndex;
    colIndex = target.cellIndex;
    clearPaint();
    target.classList.add('table-focus');
    layout();
  }
  function handle(kind: HandleKind) {
    return required(controls.querySelector<HTMLButtonElement>(`[data-table-handle="${kind}"]`), kind);
  }
  function layout() {
    if (!active?.isConnected) {
      showControls(false);
      active = null;
      return;
    }
    const allRows = rows();
    if (!allRows.length) return;
    rowIndex = Math.min(rowIndex, allRows.length - 1);
    colIndex = Math.min(colIndex, firstRowCells().length - 1);
    const table = required(active.querySelector('table'), 'table');
    const box = table.getBoundingClientRect();
    const clip = required(active.querySelector('.table-scroll'), 'table-scroll').getBoundingClientRect();
    const currentRow = allRows[rowIndex];
    if (!currentRow) return;
    const row = currentRow.getBoundingClientRect();
    const col = (currentRow.cells[colIndex] ?? currentRow.cells[0] ?? currentRow).getBoundingClientRect();
    const hidden = box.bottom < 50 || box.top > innerHeight;
    showControls(!hidden);
    if (hidden) return;
    const set = (kind: HandleKind, x: number, y: number, w: number, h: number) =>
      Object.assign(handle(kind).style, {
        left: `${Math.max(2, x)}px`,
        top: `${y}px`,
        width: `${Math.max(12, w)}px`,
        height: `${Math.max(12, h)}px`,
      });
    set('table', box.left - 48, box.top, 14, 28);
    const rowHeight = Math.min(36, Math.max(14, row.height));
    set('row', box.left - 20, row.top + (row.height - rowHeight) / 2, 14, rowHeight);
    const colLeft = Math.max(clip.left, col.left);
    const colRight = Math.min(col.right, clip.right);
    const colWidth = Math.min(60, Math.max(14, colRight - colLeft));
    set('col', colLeft + (colRight - colLeft - colWidth) / 2, box.top - 20, colWidth, 14);
    const addColHeight = Math.min(134, Math.max(14, box.height));
    set('addCol', box.right + 5, box.top + (box.height - addColHeight) / 2, 14, addColHeight);
    const addRowWidth = Math.min(134, Math.max(14, box.width));
    set('addRow', box.left + (box.width - addRowWidth) / 2, box.bottom + 5, addRowWidth, 14);
    handle('addRow').hidden = rowIndex !== allRows.length - 1;
    handle('addCol').hidden = colIndex !== firstRowCells().length - 1;
    handle('col').hidden = col.right <= clip.left || col.left >= clip.right;
  }
  function transaction(action: () => void) {
    core.beforeChange();
    action();
    const table = active?.querySelector('table');
    if (table) normalizeWidths(table);
    clearPaint();
    if (active?.isConnected) {
      const allRows = rows();
      const target =
        allRows[Math.min(rowIndex, allRows.length - 1)]?.cells[
          Math.min(colIndex, firstRowCells().length - 1)
        ];
      if (target) {
        core.caret(target);
        activate(target);
      }
    } else {
      showControls(false);
      core.caret(editor, true);
    }
    core.commit();
    closeTableMenus();
    layout();
  }
  function addRow(at: number) {
    const allRows = rows();
    const row = node('tr');
    firstRowCells().forEach((existing) => row.append(cell(existing.tagName === 'TH')));
    const before = allRows[at];
    if (before) before.before(row);
    else active?.querySelector('tbody')?.append(row);
    rowIndex = at;
  }
  function addCol(at: number) {
    rows().forEach((row) => {
      const added = cell();
      const before = row.cells[at];
      if (before) before.before(added);
      else row.append(added);
    });
    colIndex = at;
  }
  function reorderRow(from: number, to: number) {
    const allRows = rows();
    const moving = allRows[from];
    const target = allRows[to];
    if (!moving || !target || from === to) return;
    if (from < to) target.after(moving);
    else target.before(moving);
    rowIndex = to;
  }
  function reorderCol(from: number, to: number) {
    if (from === to) return;
    rows().forEach((row) => {
      const moving = row.cells[from];
      const target = row.cells[to];
      if (!moving || !target) return;
      if (from < to) target.after(moving);
      else target.before(moving);
    });
    colIndex = to;
  }
  function cloneFresh<T extends HTMLElement>(source: T): T {
    const clone = source.cloneNode(true) as T;
    clone.querySelectorAll('[id]').forEach((element) => (element.id = uid('section')));
    clone.classList.remove('table-focus', 'table-range', 'table-drop');
    return clone;
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  function compare(a: Element | undefined, b: Element | undefined, direction: number) {
    const left = a?.textContent?.trim() ?? '';
    const right = b?.textContent?.trim() ?? '';
    if (!left && !right) return 0;
    if (!left) return 1;
    if (!right) return -1;
    return direction * collator.compare(left, right);
  }
  async function copyTable() {
    const table = active?.querySelector('table')?.cloneNode(true) as HTMLTableElement | undefined;
    if (table) {
      table
        .querySelectorAll('[contenteditable]')
        .forEach((element) => element.removeAttribute('contenteditable'));
      const plain = rows()
        .map((row) => Array.from(row.cells, (c) => c.innerText).join('\t'))
        .join('\n');
      core.announce(
        (await copyText(root, signal, plain, table.outerHTML))
          ? t('Tabela copiada.')
          : t('O navegador bloqueou a cópia. Permita o acesso à área de transferência.'),
      );
    }
    closeTableMenus();
  }
  function action(name: string) {
    if (!context) return;
    const { scope, row: r, col: c } = context;
    if (name === 'copy') {
      void copyTable();
      return;
    }
    transaction(() => {
      if (name === 'duplicate') {
        if (scope === 'table' && active) {
          const duplicate = cloneFresh(active);
          active.after(duplicate);
          active = duplicate;
        } else if (scope === 'row') {
          const original = rows()[r];
          if (original) {
            original.after(cloneFresh(original));
            rowIndex = r + 1;
          }
        } else {
          rows().forEach((row) => {
            const original = row.cells[c];
            if (original) original.after(cloneFresh(original));
          });
          colIndex = c + 1;
        }
      }
      if (name === 'clear') scopeCells().forEach((target) => (target.innerHTML = '<p><br></p>'));
      if (name === 'delete') {
        if (scope === 'table') {
          active?.remove();
          active = null;
        } else if (scope === 'row') {
          if (rows().length === 1)
            rows()[0]
              ?.querySelectorAll('td,th')
              .forEach((target) => (target.innerHTML = '<p><br></p>'));
          else rows()[r]?.remove();
        } else if (firstRowCells().length === 1)
          rows().forEach((row) => {
            if (row.cells[0]) row.cells[0].innerHTML = '<p><br></p>';
          });
        else rows().forEach((row) => row.cells[c]?.remove());
      }
      if (name === 'before') {
        if (scope === 'row') addRow(r);
        else addCol(c);
      }
      if (name === 'after') {
        if (scope === 'row') addRow(r + 1);
        else addCol(c + 1);
      }
      if (name === 'previous') {
        if (scope === 'row') reorderRow(r, r - 1);
        else reorderCol(c, c - 1);
      }
      if (name === 'next') {
        if (scope === 'row') reorderRow(r, r + 1);
        else reorderCol(c, c + 1);
      }
      if (name === 'header') {
        const turnOn = scopeCells().some((target) => target.tagName !== 'TH');
        scopeCells().forEach((old) => {
          const replacement = node(turnOn ? 'th' : 'td');
          Array.from(old.attributes).forEach((attribute) =>
            replacement.setAttribute(attribute.name, attribute.value),
          );
          replacement.innerHTML = old.innerHTML;
          old.replaceWith(replacement);
        });
      }
      if (name === 'asc' || name === 'desc') {
        const direction = name === 'asc' ? 1 : -1;
        if (scope === 'col') {
          const body = active?.querySelector('tbody');
          rows()
            .sort((a, b) => compare(a.cells[c], b.cells[c], direction))
            .forEach((row) => body?.append(row));
        } else {
          const order = Array.from(rows()[r]?.cells ?? [])
            .map((target, index) => ({ target, index }))
            .sort((a, b) => compare(a.target, b.target, direction))
            .map((entry) => entry.index);
          rows().forEach((row) => {
            const cells = Array.from(row.cells);
            order.forEach((index) => {
              const moving = cells[index];
              if (moving) row.append(moving);
            });
          });
        }
      }
    });
  }
  function applyColor(value: string | null) {
    transaction(() =>
      scopeCells().forEach((target) => {
        target.style.removeProperty('color');
        target.removeAttribute('data-color');
        target.querySelectorAll<HTMLElement>('[style],[color]').forEach((inner) => {
          inner.style.removeProperty('color');
          inner.removeAttribute('color');
        });
        if (value) target.style.color = value;
      }),
    );
  }
  function submenu(kind: 'color' | 'align', anchor: HTMLElement) {
    sub.replaceChildren();
    sub.setAttribute('aria-label', kind === 'color' ? t('Cor da tabela') : t('Alinhamento da tabela'));
    if (kind === 'color') {
      const swatches = node('div', { class: 'forum-doc__table-swatches' });
      core.textColors.forEach(({ label, value: color }) => {
        const button = node('button', { type: 'button', 'aria-label': label, role: 'menuitem' });
        button.style.background = color;
        button.addEventListener('click', () => applyColor(color));
        swatches.append(button);
      });
      sub.append(swatches);
      const custom = node('button', { type: 'button', role: 'menuitem' }, t('Cor personalizada'));
      custom.addEventListener('click', () =>
        core.colorPicker.open(custom, PICKER_FALLBACK_COLOR, (color) => applyColor(color)),
      );
      const reset = node('button', { type: 'button', role: 'menuitem' }, t('Cor padrão'));
      reset.addEventListener('click', () => applyColor(null));
      sub.append(custom, reset);
    } else {
      const values = scopeCells().map((target) =>
        getComputedStyle(target).textAlign.replace('start', 'left'),
      );
      const choices: Array<[string, string]> = [
        ['left', t('Alinhar à esquerda')],
        ['center', t('Centralizar')],
        ['right', t('Alinhar à direita')],
      ];
      for (const [value, label] of choices) {
        const button = node(
          'button',
          {
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': String(values.every((current) => current === value)),
          },
          label,
        );
        button.addEventListener('click', () =>
          transaction(() =>
            scopeCells().forEach((target) => {
              target.style.textAlign = value;
              target
                .querySelectorAll<HTMLElement>('[style]')
                .forEach((inner) => inner.style.removeProperty('text-align'));
            }),
          ),
        );
        sub.append(button);
      }
    }
    showPopup(sub);
    const rect = anchor.getBoundingClientRect();
    placePopup(sub, {
      left: Math.min(rect.right + 6, innerWidth - 230),
      top: rect.top,
      bottom: rect.top,
    });
    sub.querySelector('button')?.focus();
  }
  function openMenu(scope: Scope, anchor: HTMLElement) {
    if (!active) return;
    closeTableMenus();
    context = { scope, row: rowIndex, col: colIndex };
    clearPaint();
    scopeCells().forEach((target) => target.classList.add('table-range'));
    const names: Record<Scope, string> = {
      table: t('Tabela'),
      row: t('Linha'),
      col: t('Coluna'),
    };
    menu.replaceChildren(node('strong', {}, names[scope]));
    const glyph: Record<string, string> = {
      header: '▥',
      previous: scope === 'row' ? '↑' : '←',
      next: scope === 'row' ? '↓' : '→',
      before: '⊕',
      after: '⊕',
      asc: '↓',
      desc: '↑',
      duplicate: '▣',
      copy: '▢',
      clear: '⊠',
      delete: '×',
    };
    const add = (label: string, key: string, disabled = false) => {
      const button = node('button', { type: 'button', role: 'menuitem' });
      const mark = node('span', { 'aria-hidden': 'true', class: 'forum-doc__menu-icon' });
      if (key === 'color') mark.innerHTML = iconMarkup('color');
      else if (key === 'align') mark.innerHTML = iconMarkup('center');
      else mark.textContent = glyph[key] ?? '•';
      button.append(mark, node('span', {}, label));
      button.disabled = disabled;
      button.addEventListener('click', () => {
        if (key === 'color' || key === 'align') submenu(key, button);
        else action(key);
      });
      menu.append(button);
    };
    const separator = () => menu.append(node('hr'));
    if (scope === 'col') {
      add(t('Coluna de cabeçalho'), 'header');
      separator();
    }
    if (scope === 'row') {
      add(t('Linha de cabeçalho'), 'header');
      separator();
    }
    if (scope !== 'table') {
      const position = scope === 'row' ? rowIndex : colIndex;
      const count = scope === 'row' ? rows().length : firstRowCells().length;
      add(scope === 'row' ? t('Mover linha para cima') : t('Mover coluna para a esquerda'), 'previous', position === 0);
      add(scope === 'row' ? t('Mover linha para baixo') : t('Mover coluna para a direita'), 'next', position === count - 1);
      separator();
      add(scope === 'row' ? t('Inserir linha acima') : t('Inserir coluna à esquerda'), 'before');
      add(scope === 'row' ? t('Inserir linha abaixo') : t('Inserir coluna à direita'), 'after');
      separator();
      add(scope === 'row' ? t('Ordenar linha A–Z') : t('Ordenar coluna A–Z'), 'asc');
      add(scope === 'row' ? t('Ordenar linha Z–A') : t('Ordenar coluna Z–A'), 'desc');
      separator();
    }
    add(t('Cor ›'), 'color');
    add(t('Alinhamento ›'), 'align');
    if (scope !== 'table')
      add(scope === 'row' ? t('Limpar conteúdo da linha') : t('Limpar conteúdo da coluna'), 'clear');
    separator();
    add(
      scope === 'table' ? t('Duplicar tabela') : scope === 'row' ? t('Duplicar linha') : t('Duplicar coluna'),
      'duplicate',
    );
    if (scope === 'table') add(t('Copiar tabela'), 'copy');
    add(
      scope === 'table' ? t('Excluir tabela') : scope === 'row' ? t('Excluir linha') : t('Excluir coluna'),
      'delete',
    );
    showPopup(menu);
    placePopup(menu, anchor.getBoundingClientRect());
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }

  controls.addEventListener(
    'click',
    (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button) return;
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      const kind = button.dataset.tableHandle as HandleKind;
      if (kind === 'addRow') transaction(() => addRow(rows().length));
      else if (kind === 'addCol') transaction(() => addCol(firstRowCells().length));
      else openMenu(kind, button);
    },
    options,
  );
  controls.addEventListener(
    'contextmenu',
    (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button) return;
      event.preventDefault();
      const kind = button.dataset.tableHandle as HandleKind;
      if (!kind.startsWith('add')) openMenu(kind as Scope, button);
    },
    options,
  );
  controls.addEventListener(
    'pointerdown',
    (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      const kind = button?.dataset.tableHandle as HandleKind | undefined;
      if (!button || !kind || kind.startsWith('add') || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      drag = {
        button,
        kind,
        x: event.clientX,
        y: event.clientY,
        started: false,
        from: kind === 'row' ? rowIndex : colIndex,
        target: null,
        after: false,
      };
    },
    options,
  );
  controls.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || !active) return;
      if (!drag.started && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      if (!drag.started) {
        closeTableMenus();
        core.beforeChange();
        drag.started = true;
      }
      clearPaint();
      const below = document
        .elementsFromPoint(event.clientX, event.clientY)
        .find((element) => editor.contains(element));
      if (drag.kind === 'table') {
        let target = below as HTMLElement | null | undefined;
        while (target && target.parentElement !== active.parentElement) target = target.parentElement;
        drag.target = target && target !== active && !active.contains(target) ? target : null;
        if (drag.target instanceof HTMLElement) {
          const rect = drag.target.getBoundingClientRect();
          drag.after = event.clientY > rect.top + rect.height / 2;
          drag.target.classList.add('table-drop');
        }
      } else {
        const table = required(active.querySelector('table'), 'table');
        const allRows = rows();
        const targets: HTMLElement[] = drag.kind === 'row' ? allRows : firstRowCells();
        const kind = drag.kind;
        const coordinate = kind === 'row' ? event.clientY : event.clientX;
        let index = targets.findIndex((target) => {
          const rect = target.getBoundingClientRect();
          return kind === 'row'
            ? coordinate >= rect.top && coordinate <= rect.bottom
            : coordinate >= rect.left && coordinate <= rect.right;
        });
        if (index < 0) {
          const box = table.getBoundingClientRect();
          index = coordinate < (drag.kind === 'row' ? box.top : box.left) ? 0 : targets.length - 1;
        }
        drag.target = index;
        if (drag.kind === 'row') allRows[index]?.classList.add('table-drop');
        else allRows.forEach((row) => row.cells[index]?.classList.add('table-drop'));
      }
      if (event.clientY < 70) window.scrollBy(0, -12);
      else if (event.clientY > innerHeight - 45) window.scrollBy(0, 12);
    },
    options,
  );
  function endDrag(event: PointerEvent) {
    if (!drag) return;
    const state = drag;
    drag = null;
    if (!state.started) return;
    suppressClick = true;
    if (event.type !== 'pointercancel' && active) {
      if (state.kind === 'table' && state.target instanceof HTMLElement) {
        if (state.after) state.target.after(active);
        else state.target.before(active);
      } else if (state.kind === 'row' && typeof state.target === 'number')
        reorderRow(state.from, state.target);
      else if (state.kind === 'col' && typeof state.target === 'number')
        reorderCol(state.from, state.target);
    }
    clearPaint();
    core.commit();
    layout();
  }
  controls.addEventListener('pointerup', endDrag, options);
  controls.addEventListener('pointercancel', endDrag, options);

  document.addEventListener(
    'pointermove',
    (event) => {
      if (drag || isPopoverOpen(menu)) return;
      window.clearTimeout(leaveTimer);
      const target = event.target as HTMLElement;
      const hovered = target.closest?.<HTMLTableCellElement>('td,th');
      if (hovered && editor.contains(hovered) && hovered.closest('.table-block')) {
        active = hovered.closest('.table-block');
        rowIndex = (hovered.parentElement as HTMLTableRowElement).rowIndex;
        colIndex = hovered.cellIndex;
        layout();
      } else if (!controls.contains(target) && !target.closest?.('.table-block')) {
        leaveTimer = window.setTimeout(() => {
          if (!drag && !isPopoverOpen(menu) && !editor.contains(document.activeElement)) {
            active = null;
            showControls(false);
          }
        }, 220);
      }
    },
    options,
  );
  editor.addEventListener(
    'focusin',
    (event) => {
      const target = (event.target as HTMLElement).closest<HTMLTableCellElement>('td,th');
      if (target?.closest('.table-block')) activate(target);
    },
    options,
  );
  editor.addEventListener(
    'focusout',
    () => {
      window.setTimeout(() => {
        if (!editor.contains(document.activeElement) && !isPopoverOpen(menu) && !drag) {
          active = null;
          clearPaint();
          showControls(false);
        }
      }, 150);
    },
    options,
  );
  editor.addEventListener(
    'click',
    (event) => {
      const target = (event.target as HTMLElement).closest<HTMLTableCellElement>('td,th');
      if (target?.closest('.table-block')) activate(target);
      else {
        active = null;
        showControls(false);
        clearPaint();
      }
    },
    options,
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      const target = elementOf(window.getSelection()?.anchorNode)?.closest<HTMLTableCellElement>('td,th');
      if (!target?.closest('.table-block') || event.key !== 'Tab') return;
      event.preventDefault();
      activate(target);
      const all = rows().flatMap((row) => Array.from(row.cells));
      const index = all.indexOf(target) + (event.shiftKey ? -1 : 1);
      if (index === all.length) {
        transaction(() => addRow(rows().length));
        const created = rows().at(-1)?.cells[0];
        if (created) core.caret(created);
      } else if (index >= 0 && all[index]) {
        core.caret(all[index]);
        activate(all[index]);
      } else {
        const previous = active?.previousElementSibling;
        if (previous) {
          core.caret(previous, true);
          active = null;
          showControls(false);
        }
      }
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target as Node;
      if (
        !menu.contains(target) &&
        !sub.contains(target) &&
        !controls.contains(target) &&
        !core.colorPicker.panel.contains(target)
      )
        closeTableMenus();
    },
    { capture: true, signal },
  );
  for (const popup of [menu, sub]) {
    popup.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeTableMenus();
          layout();
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          moveMenuFocus(popup, event);
        }
      },
      options,
    );
  }
  /* Largura das colunas e altura das linhas ------------------------------ */
  const EDGE = 6;
  const MIN_ROW = 44;
  /** Menor altura de linha aceita no formato. */
  const MIN_TABLE_ROW = 24;
  type Border = { kind: 'col'; table: HTMLTableElement; index: number } | { kind: 'row'; row: HTMLTableRowElement };
  let resize:
    | { kind: 'col'; table: HTMLTableElement; index: number; x: number; widths: number[]; total: number; changed: boolean }
    | { kind: 'row'; row: HTMLTableRowElement; y: number; height: number; changed: boolean }
    | {
        kind: 'table';
        block: HTMLElement;
        table: HTMLTableElement;
        space: number;
        heights: number[];
        changed: boolean;
      }
    | null = null;

  /** Borda de coluna (entre duas colunas) ou de linha sob o ponteiro, se houver. */
  function borderAt(event: PointerEvent | MouseEvent): Border | null {
    const target = elementOf(event.target as Node)?.closest<HTMLTableCellElement>('td,th');
    const table = target?.closest('table');
    if (!target || !table || !editor.contains(target) || !target.closest('.table-block')) return null;
    const box = target.getBoundingClientRect();
    const count = table.rows[0]?.cells.length ?? 0;
    if (box.right - event.clientX <= EDGE && target.cellIndex < count - 1)
      return { kind: 'col', table, index: target.cellIndex };
    if (event.clientX - box.left <= EDGE && target.cellIndex > 0)
      return { kind: 'col', table, index: target.cellIndex - 1 };
    if (box.bottom - event.clientY <= EDGE)
      return { kind: 'row', row: target.parentElement as HTMLTableRowElement };
    return null;
  }
  function applyWidths(table: HTMLTableElement, percents: (number | null)[]) {
    for (const row of Array.from(table.rows))
      Array.from(row.cells).forEach((target, index) => {
        const width = percents[index];
        if (width) target.style.width = `${width}%`;
        else target.style.removeProperty('width');
      });
  }
  /**
   * Depois de incluir, apagar ou mover colunas e linhas: cada coluna fica com a
   * largura de uma das suas células, as novas recebem a média e o total volta a 100%.
   */
  function normalizeWidths(table: HTMLTableElement) {
    const allRows = Array.from(table.rows);
    const count = allRows[0]?.cells.length ?? 0;
    const found = Array.from({ length: count }, (_, index) => {
      for (const row of allRows) {
        const width = row.cells[index]?.style.width;
        if (width?.endsWith('%')) return Number.parseFloat(width) || null;
      }
      return null;
    });
    if (!found.some(Boolean)) return;
    const known = found.filter((width): width is number => width !== null);
    const average = known.reduce((sum, width) => sum + width, 0) / known.length;
    const filled = found.map((width) => width ?? average);
    const total = filled.reduce((sum, width) => sum + width, 0);
    applyWidths(
      table,
      filled.map((width) => Math.max(3, Math.round((width / total) * 1000) / 10)),
    );
  }
  editor.addEventListener(
    'pointermove',
    (event) => {
      if (resize) return;
      const border = borderAt(event);
      editor.classList.toggle('is-col-resize', border?.kind === 'col');
      editor.classList.toggle('is-row-resize', border?.kind === 'row');
    },
    options,
  );
  editor.addEventListener(
    'pointerleave',
    () => {
      if (!resize) editor.classList.remove('is-col-resize', 'is-row-resize');
    },
    options,
  );
  editor.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) return;
      // Alça do canto: largura e altura da tabela inteira.
      const corner = elementOf(event.target as Node)?.closest<HTMLElement>('[data-table-resize]');
      const cornerBlock = corner?.closest<HTMLElement>('.table-block');
      const cornerTable = cornerBlock?.querySelector('table');
      if (corner && cornerBlock && cornerTable) {
        event.preventDefault();
        event.stopPropagation();
        core.beforeChange();
        if (event.detail >= 2) {
          setTableWidth(cornerBlock, null);
          Array.from(cornerTable.rows).forEach((row) => row.style.removeProperty('height'));
          core.commit();
          layout();
          return;
        }
        resize = {
          kind: 'table',
          block: cornerBlock,
          table: cornerTable,
          space: cornerBlock.parentElement?.getBoundingClientRect().width ?? 0,
          heights: Array.from(cornerTable.rows, (row) => row.getBoundingClientRect().height),
          changed: false,
        };
        editor.classList.add('is-resizing');
        return;
      }
      const border = borderAt(event);
      if (!border) return;
      event.preventDefault();
      event.stopPropagation();
      core.beforeChange();
      // Duplo clique na borda devolve o tamanho automático.
      if (event.detail >= 2) {
        if (border.kind === 'col') applyWidths(border.table, []);
        else border.row.style.removeProperty('height');
        core.commit();
        layout();
        return;
      }
      if (border.kind === 'col') {
        const widths = Array.from(
          border.table.rows[0]?.cells ?? [],
          (target) => target.getBoundingClientRect().width,
        );
        resize = {
          kind: 'col',
          table: border.table,
          index: border.index,
          x: event.clientX,
          widths,
          total: widths.reduce((sum, width) => sum + width, 0),
          changed: false,
        };
      } else
        resize = {
          kind: 'row',
          row: border.row,
          y: event.clientY,
          height: border.row.getBoundingClientRect().height,
          changed: false,
        };
      editor.classList.add('is-resizing');
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointermove',
    (event) => {
      if (!resize) return;
      event.preventDefault();
      if (resize.kind === 'table') {
        const { block, table, space, heights } = resize;
        const box = block.getBoundingClientRect();
        if (space) setTableWidth(block, Math.max(10, Math.min(100, ((event.clientX - box.left) / space) * 100)));
        // A altura nova se divide entre as linhas na mesma proporção de antes.
        const total = heights.reduce((sum, height) => sum + height, 0);
        const wanted = event.clientY - table.getBoundingClientRect().top;
        if (total > 0 && wanted > 0) {
          const factor = wanted / total;
          Array.from(table.rows).forEach((row, index) => {
            const height = Math.round(Math.min(800, Math.max(MIN_TABLE_ROW, (heights[index] ?? 0) * factor)));
            row.style.height = `${height}px`;
          });
        }
      } else if (resize.kind === 'row') {
        const height = Math.round(Math.min(800, Math.max(MIN_ROW, resize.height + event.clientY - resize.y)));
        resize.row.style.height = `${height}px`;
      } else {
        const { widths, index, total } = resize;
        const left = widths[index] ?? 0;
        const right = widths[index + 1] ?? 0;
        const minimum = Math.max(40, total * 0.03);
        const moved = Math.min(left + right - minimum, Math.max(minimum, left + event.clientX - resize.x));
        const next = widths.map((width, column) =>
          column === index ? moved : column === index + 1 ? left + right - moved : width,
        );
        applyWidths(
          resize.table,
          next.map((width) => Math.round((width / total) * 1000) / 10),
        );
      }
      resize.changed = true;
      layout();
    },
    options,
  );
  function endResize() {
    if (!resize) return;
    const { changed } = resize;
    resize = null;
    editor.classList.remove('is-resizing', 'is-col-resize', 'is-row-resize');
    if (changed) core.commit();
    layout();
  }
  document.addEventListener('pointerup', endResize, options);
  document.addEventListener('pointercancel', endResize, options);

  document.addEventListener('scroll', layout, { capture: true, signal });
  window.addEventListener('resize', layout, options);
  const observer = new ResizeObserver(() => layout());
  observer.observe(editor);
  signal.addEventListener('abort', () => observer.disconnect());

  return {
    openTable,
    refresh() {
      editor.querySelectorAll<HTMLTableElement>('.table-block table').forEach((table) => {
        table.style.minWidth = `${Math.max(220, (table.rows[0]?.cells.length ?? 1) * 80)}px`;
      });
      if (active && !active.isConnected) {
        active = null;
        showControls(false);
      }
    },
  };
}

/** Moldura de uma tabela no editor (rolagem horizontal e área não editável). */
export function tableBlock(t: Translate): HTMLDivElement {
  const wrapper = node('div', { class: 'table-block', contenteditable: 'false' });
  const scroll = node('div', { class: 'table-scroll' });
  const table = node('table', { 'aria-label': t('Tabela do documento') });
  scroll.append(table);
  // Alça do canto: arraste para mudar a largura e a altura (clique duplo volta ao automático).
  const corner = node('span', {
    class: 'table-resize',
    'data-editor-ui': '',
    'data-table-resize': '',
    role: 'separator',
    'aria-label': t('Arraste para mudar a largura e a altura da tabela'),
    'data-tooltip': t('Arraste para mudar o tamanho da tabela'),
  });
  wrapper.append(scroll, corner);
  return wrapper;
}

/**
 * Largura da tabela inteira em % (10 a 100; extensão do formato, `table[data-width]`).
 * null volta à largura total.
 */
export function setTableWidth(block: HTMLElement, width: number | null) {
  const value = blockWidth(width);
  if (value) {
    block.dataset['width'] = String(value);
    block.style.setProperty('--table-width', `${value}%`);
  } else {
    delete block.dataset['width'];
    block.style.removeProperty('--table-width');
  }
}
