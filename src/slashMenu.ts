import { elementOf, hasContent, hidePopup, isPopoverOpen, node, selectRange, showPopup, type EditorCore } from './core';
import { iconMarkup, type ForumIconName } from './icons';

interface SlashCommand {
  group: string;
  label: string;
  symbol: string | ForumIconName;
  keywords: string;
  /** Bloco que não pode ficar dentro de uma célula de tabela. */
  block: boolean;
  run(): void;
}

const ICONS = new Set<string>([
  'bullets',
  'numbered',
  'tasks',
  'quote',
  'code',
  'table',
  'separator',
  'toc',
  'image',
]);

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Menu rápido aberto ao digitar "/" (porte do commands.js do MorseJs). */
export function setupSlashMenu(
  core: EditorCore,
  actions: {
    insertTaskList(): void;
    openTable(): void;
    openToc(): void;
    insertSeparator(): void;
    /** Mostra "Adicionar mídia" (só quando o app sabe preparar imagens). */
    media: boolean;
  },
) {
  const { editor, root, signal, t } = core;
  const options = { signal };
  const popup = node('div', {
    class: 'forum-doc__menu forum-doc__slash',
    popover: 'manual',
    role: 'menu',
    'aria-label': t('Comandos do editor'),
  });
  const filter = node('div', {
    class: 'forum-doc__slash-filter',
    'aria-hidden': 'true',
    popover: 'manual',
  });
  root.append(popup, filter);

  const style = t('Estilo');
  const insertGroup = t('Inserir');
  const upload = t('Enviar');
  const commands: SlashCommand[] = [
    ...[1, 2, 3].map((level) => ({
      group: style,
      label: t('Título {nivel}', { nivel: level }),
      symbol: `H${level}`,
      keywords: `titulo heading ${level}`,
      block: false,
      run: () => core.command('formatBlock', `h${level}`),
    })),
    {
      group: style,
      label: t('Lista com marcadores'),
      symbol: 'bullets',
      keywords: 'lista marcadores bullet',
      block: false,
      run: () => core.command('insertUnorderedList'),
    },
    {
      group: style,
      label: t('Lista numerada'),
      symbol: 'numbered',
      keywords: 'lista numerada numbered',
      block: false,
      run: () => core.command('insertOrderedList'),
    },
    {
      group: style,
      label: t('Lista de tarefas'),
      symbol: 'tasks',
      keywords: 'tarefas todo checklist',
      block: false,
      run: actions.insertTaskList,
    },
    {
      group: style,
      label: t('Citação'),
      symbol: 'quote',
      keywords: 'citacao quote',
      block: false,
      run: core.toggleQuote,
    },
    {
      group: style,
      label: t('Bloco de código'),
      symbol: 'code',
      keywords: 'codigo code',
      block: true,
      run: () => core.requestCode('', null),
    },
    {
      group: insertGroup,
      label: t('Tabela'),
      symbol: 'table',
      keywords: 'tabela table',
      block: true,
      run: actions.openTable,
    },
    {
      group: insertGroup,
      label: t('Separador'),
      symbol: 'separator',
      keywords: 'separador linha divisoria',
      block: true,
      run: actions.insertSeparator,
    },
    {
      group: insertGroup,
      label: t('Sumário'),
      symbol: 'toc',
      keywords: 'sumario indice toc',
      block: true,
      run: actions.openToc,
    },
    {
      group: upload,
      label: t('Adicionar mídia'),
      symbol: 'image',
      keywords: 'imagem midia foto link',
      block: true,
      run: core.requestMedia,
    },
  ].filter((command) => command.group !== upload || actions.media);

  let trigger: Range | null = null;
  let selected = 0;
  let shown: SlashCommand[] = [];

  function close() {
    hidePopup(popup);
    hidePopup(filter);
    trigger = null;
  }
  function execute(item: SlashCommand) {
    if (!trigger?.startContainer.isConnected) return close();
    const range = core.currentRange();
    if (!range) return close();
    const removal = trigger.cloneRange();
    removal.setEnd(range.startContainer, range.startOffset);
    core.beforeChange();
    removal.deleteContents();
    removal.collapse(true);
    // Linha que ficou vazia: sem o <br>, o Chrome aninha o novo bloco dentro do <p>.
    const line = elementOf(removal.startContainer)?.closest<HTMLElement>(
      'p,h1,h2,h3,h4,li,blockquote,td,th,.fold-body',
    );
    if (line && editor.contains(line) && !hasContent(line)) {
      line.replaceChildren(document.createElement('br'));
      removal.setStart(line, 0);
      removal.collapse(true);
    }
    selectRange(removal);
    core.remember();
    close();
    core.commit();
    item.run();
  }
  function position() {
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const box = popup.getBoundingClientRect();
    filter.style.left = `${Math.max(8, rect.left - 4)}px`;
    filter.style.top = `${Math.max(8, Math.min(rect.top - 3, innerHeight - 30))}px`;
    popup.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - box.width - 8))}px`;
    popup.style.top = `${
      rect.bottom + box.height + 14 < innerHeight
        ? rect.bottom + 12
        : Math.max(8, rect.top - box.height - 12)
    }px`;
  }
  function render(query: string) {
    const inCell = elementOf(core.currentRange()?.startContainer)?.closest('td,th');
    shown = commands.filter((command) =>
      normalize(`${command.label} ${command.keywords}`).includes(normalize(query)),
    );
    selected = Math.min(selected, Math.max(0, shown.length - 1));
    popup.replaceChildren();
    for (const group of [style, insertGroup, upload]) {
      const items = shown.filter((command) => command.group === group);
      if (!items.length) continue;
      popup.append(node('strong', {}, group));
      for (const item of items) {
        const index = shown.indexOf(item);
        const button = node('button', {
          type: 'button',
          role: 'menuitem',
          'data-index': String(index),
        });
        const badge = node('span', { class: 'forum-doc__slash-icon', 'aria-hidden': 'true' });
        if (ICONS.has(item.symbol)) badge.innerHTML = iconMarkup(item.symbol as ForumIconName);
        else badge.textContent = item.symbol;
        button.append(badge, node('span', {}, item.label));
        button.disabled = Boolean(item.block && inCell);
        if (button.disabled) button.dataset.tooltip = t('Insira este bloco fora da tabela');
        button.classList.toggle('is-current', index === selected);
        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', () => execute(item));
        popup.append(button);
      }
    }
    if (!shown.length) popup.append(node('p', {}, t('Nenhum comando encontrado.')));
    showPopup(popup);
    filter.replaceChildren(document.createTextNode('/' + query));
    if (!query) filter.append(node('span', {}, t('Filtrar…')));
    showPopup(filter);
    position();
  }

  editor.addEventListener(
    'input',
    (event) => {
      const input = event as InputEvent;
      if (input.isComposing) return;
      const range = core.currentRange();
      if (!range?.collapsed || elementOf(range.startContainer)?.closest('pre,code,.fold-title'))
        return close();
      // O texto pode chegar de uma vez (corretor, ditado), então a "/" pode não ser o último caractere.
      const slash = input.data?.lastIndexOf('/') ?? -1;
      if (!trigger && slash >= 0 && input.data) {
        if (range.startContainer.nodeType !== Node.TEXT_NODE) return;
        const start = range.startOffset - input.data.length + slash;
        if (input.inputType === 'insertFromPaste' || start < 0) return;
        // Só no começo da linha ou depois de um espaço: "site.com/pagina" não abre o menu.
        const before = (range.startContainer.textContent ?? '').charAt(start - 1);
        if (start > 0 && before.trim()) return;
        trigger = range.cloneRange();
        trigger.setStart(range.startContainer, start);
        trigger.collapse(true);
        selected = 0;
      }
      if (!trigger) return;
      if (
        !trigger.startContainer.isConnected ||
        range.startContainer !== trigger.startContainer ||
        range.startOffset <= trigger.startOffset
      )
        return close();
      const text = (range.startContainer.textContent ?? '').slice(
        trigger.startOffset,
        range.startOffset,
      );
      if (!text.startsWith('/') || text.includes('\n') || text.length > 70) return close();
      render(text.slice(1));
    },
    options,
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      if (!trigger || event.isComposing) return;
      if (event.key === ' ') {
        const range = core.currentRange();
        if (
          range &&
          range.startContainer === trigger.startContainer &&
          range.startOffset === trigger.startOffset + 1
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
          close();
          return;
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        return;
      }
      if (event.key === 'Enter' && !shown.length) {
        close();
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key === 'Enter') {
          const button = popup.querySelector<HTMLButtonElement>(`[data-index="${selected}"]`);
          const item = shown[selected];
          if (button && !button.disabled && item) execute(item);
          return;
        }
        const enabled = Array.from(popup.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        if (!enabled.length) return;
        const old = enabled.findIndex((button) => Number(button.dataset.index) === selected);
        const next = (old + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
        selected = Number(enabled[next]?.dataset.index ?? 0);
        popup
          .querySelectorAll<HTMLButtonElement>('button')
          .forEach((button) =>
            button.classList.toggle('is-current', Number(button.dataset.index) === selected),
          );
        enabled[next]?.scrollIntoView({ block: 'nearest' });
      } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(event.key)) close();
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!popup.contains(event.target as Node)) close();
    },
    { capture: true, signal },
  );
  window.addEventListener('resize', close, options);
  document.addEventListener(
    'scroll',
    (event) => {
      if (!popup.contains(event.target as Node)) position();
    },
    { capture: true, signal },
  );
  signal.addEventListener('abort', close);

  return { isOpen: () => Boolean(trigger) && isPopoverOpen(popup) };
}
