import {
  codeCard,
  ensureEditableEdges,
  foldBlock,
  parseCodeMarkdown,
  setCodeCopyState,
  setFoldOpen,
  videoCard,
  type BlockContext,
} from './blocks';
import { setupCodeDialog } from './codeDialog';
import { FloatingColorPicker } from './colorPicker';
import { setupContextMenu } from './contextMenu';
import {
  EditorHistory,
  bookmarkOf,
  closeDialog,
  copyText,
  elementOf,
  emptyParagraph,
  hasContent,
  liftNestedBlocks,
  moveMenuFocus,
  node,
  rangeOf,
  removeBlock,
  selectRange,
  showDialog,
  type EditorCore,
} from './core';
import { defaultMediaUrl, documentHtml, hydrateDocument, serializeDocument } from './format/document';
import { DEFAULT_CODE_THEME, SAFE_COLOR, blockWidth, mediaAlignment, videoSource } from './format/rules';
import { defaultTranslate, type Translate } from './i18n';
import { iconMarkup, setIcon, type ForumIconName } from './icons';
import { setupImageViewer } from './imageViewer';
import { linkify, toggleSpoiler } from './inlineTools';
import { readUrl, setupMedia } from './media';
import { DEFAULT_TEXT_COLORS, PICKER_FALLBACK_COLOR, RESET_MARKER_COLOR, RESET_MARKER_RGB, hexToRgbString, type TextColor } from './palette';
import { setupSlashMenu } from './slashMenu';
import { setupSpoilerDust } from './spoiler';
import { setupTables } from './tables';
import { setupTasks } from './tasks';
import { setupToc } from './toc';

export interface ForumEditorStats {
  words: number;
  characters: number;
}

export interface CodeRequest {
  language: string;
  theme: string;
}

export interface ForumEditorOptions {
  /** Id da área editável (para um <label for>). */
  id: string;
  ariaLabel: string;
  placeholder: string;
  /** Chamado a cada mudança com o texto gravável e as contagens. */
  onChange(serialized: string, stats: ForumEditorStats): void;
  /** Idioma do texto (ortografia do navegador). Padrão: pt-BR. */
  lang?: string | undefined;
  /** Texto gravado para começar (texto simples ou `::tottem-rich::` + HTML). */
  initialValue?: string | undefined;
  /** Quantas imagens cabem numa publicação. Padrão: 10. */
  maxMedia?: number | undefined;
  /** Amostras de cor do texto; o rótulo passa por `translate`. */
  textColors?: ReadonlyArray<TextColor> | undefined;
  /** Tradução: recebe o texto em português e os parâmetros `{nome}`. */
  translate?: Translate | undefined;
  /**
   * Abre a janela de código do app; `existing` traz a linguagem e o tema de um bloco
   * em edição. O app responde com `insertCode(markdown)` ou `cancelCode()`. Sem ela,
   * o editor usa uma janela simples embutida.
   */
  onRequestCode?: ((seed: string, existing: CodeRequest | null) => void) | undefined;
  /** Abre o seletor de emoji do app. Sem ela, o botão de emoji não aparece. */
  onRequestEmoji?: ((button: HTMLButtonElement) => void) | undefined;
  /**
   * Prepara e analisa a imagem de um link; devolve o id da cópia aprovada ou lança
   * um erro com a mensagem para o usuário. Sem ela, "Adicionar mídia" não aparece.
   */
  onPrepareMedia?: ((url: string, signal: AbortSignal) => Promise<string>) | undefined;
  /** Endereço da cópia aprovada de uma imagem. Padrão: `/api/v1/link-cards/{id}/media`. */
  mediaUrl?: ((id: string) => string) | undefined;
  /**
   * Recebe a imagem com a marcação e devolve o id da nova cópia aprovada.
   * Sem ela, a marcação de imagens fica desligada.
   */
  onAnnotatedImage?: ((blob: Blob) => Promise<string>) | undefined;
}

export interface ForumEditorController {
  /** A área editável. */
  editor: HTMLDivElement;
  /** Botão de emoji (null sem `onRequestEmoji`). */
  emojiButton: HTMLButtonElement | null;
  /** Texto gravável do documento. */
  getValue(): string;
  /** Troca o documento (o texto é limpo pela lista de elementos permitidos). */
  setValue(serialized: string): void;
  getStats(): ForumEditorStats;
  focus(): void;
  /** Recebe o resultado da janela de código (novo bloco ou o bloco em edição). */
  insertCode(markdown: string): void;
  cancelCode(): void;
  insertLink(url: string, text?: string): void;
  /** Depois de inserir algo por fora (emoji), registra no histórico. */
  changedExternally(): void;
  /** Última seleção dentro do editor. */
  saved(): Range | null;
  /** Remove o editor e todos os ouvintes. */
  destroy(): void;
}

const BLOCK_TAGS = new Set(['P', 'DIV', 'SECTION', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'PRE', 'TABLE', 'FIGURE']);
const TEXT_EXCLUDED = '.toc-block,.fold-toggle,.fold-delete,.task-check,.code-bar,[data-editor-ui],script,style';
const TRANSIENT_CLASSES = ['table-focus', 'table-range', 'table-drop', 'is-selected', 'is-dragging', 'is-resizing', 'is-revealed'];

/** Texto visível do documento, para contar palavras e caracteres. */
function documentText(root: HTMLElement): string {
  const read = (current: Node): string => {
    if (current.nodeType === Node.TEXT_NODE)
      return (current.textContent ?? '').replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ');
    if (!(current instanceof HTMLElement) || current.matches(TEXT_EXCLUDED)) return '';
    if (current instanceof HTMLImageElement) return current.dataset['emoji'] ?? '';
    if (current.tagName === 'BR') return '\n';
    if (current.tagName === 'PRE') return (current.textContent ?? '').replace(/\r\n?/g, '\n');
    if (current instanceof HTMLTableElement)
      return Array.from(current.rows, (row) => Array.from(row.cells, (cell) => read(cell)).join('\t')).join('\n');
    if (current === root && current.childNodes.length === 1 && current.firstChild?.nodeName === 'BR') return '';
    let value = '';
    let previousBlock = false;
    let had = false;
    for (const child of Array.from(current.childNodes)) {
      if (child instanceof HTMLElement && child.matches(TEXT_EXCLUDED)) continue;
      if (child.nodeType === Node.TEXT_NODE && !(child.textContent ?? '').trim() && /[\n\r]/.test(child.textContent ?? ''))
        continue;
      const isBlock = child instanceof HTMLElement && BLOCK_TAGS.has(child.tagName);
      if (had && (previousBlock || isBlock) && !value.endsWith('\n')) value += '\n';
      else if (had && previousBlock && isBlock) value += '\n';
      value += read(child);
      had = true;
      previousBlock = isBlock;
    }
    if (value === '\n' && ['P', 'DIV', 'LI'].includes(current.tagName)) return '';
    return value;
  };
  return read(root).replace(/\r\n?/g, '\n');
}

const graphemes =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

function statsOf(root: HTMLElement): ForumEditorStats {
  const value = documentText(root);
  return {
    words: value.trim().split(/\s+/).filter(Boolean).length,
    characters: graphemes ? Array.from(graphemes.segment(value)).length : Array.from(value.normalize('NFC')).length,
  };
}

/**
 * Editor de documentos do fórum (porte em TypeScript do MorseJs_Forum). Monta barra de
 * ferramentas, área de texto, menus e janelas dentro de `host`; tudo o que ele cria e
 * escuta some em `destroy()`. Pode haver várias instâncias na mesma página.
 */
export function createForumDocumentEditor(host: HTMLElement, options: ForumEditorOptions): ForumEditorController {
  const controller = new AbortController();
  const { signal } = controller;
  const on = { signal };
  const t = options.translate ?? defaultTranslate;
  const mediaUrl = options.mediaUrl ?? defaultMediaUrl;
  const blocks: BlockContext = { t, mediaUrl };
  const maxMedia = Math.max(0, Math.floor(options.maxMedia ?? 10));
  const textColors: TextColor[] = (options.textColors ?? DEFAULT_TEXT_COLORS)
    .filter((color) => SAFE_COLOR.test(color.value))
    .map((color) => ({ label: t(color.label), value: color.value.toLowerCase() }));

  /* Estrutura --------------------------------------------------------- */
  const root = node('div', { class: 'forum-doc', lang: options.lang ?? 'pt-BR' });
  const toolbar = node('div', { class: 'forum-doc__toolbar', role: 'toolbar', 'aria-label': t('Formatação do texto') });
  const editor = node('div', {
    id: options.id,
    class: 'forum-doc__body',
    contenteditable: 'true',
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': options.ariaLabel,
    'data-placeholder': options.placeholder,
    'data-rich-document': 'true',
    spellcheck: 'true',
  });
  const notice = node('p', { class: 'forum-doc__notice', role: 'status', 'aria-live': 'polite' });
  root.append(toolbar, editor, notice);
  host.append(root);
  editor.append(emptyParagraph());

  /* Seleção e histórico -------------------------------------------------- */
  let selection: Range | null = null;
  const history = new EditorHistory();
  let historyTimer = 0;
  let noticeTimer = 0;
  let codeTarget: HTMLElement | null = null;

  const currentRange = (): Range | null => {
    const value = document.getSelection();
    return value?.rangeCount && editor.contains(value.anchorNode) && editor.contains(value.focusNode)
      ? value.getRangeAt(0)
      : null;
  };
  const remember = () => {
    const range = currentRange();
    if (range) selection = range.cloneRange();
  };
  const restore = () => {
    editor.focus({ preventScroll: true });
    let range = selection && editor.contains(selection.startContainer) ? selection : null;
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(editor.lastElementChild ?? editor);
      range.collapse(false);
    }
    selectRange(range);
  };
  const announce = (text: string) => {
    notice.textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => (notice.textContent = ''), 4000);
  };
  const cleanHTML = () => {
    const clone = editor.cloneNode(true) as HTMLElement;
    for (const name of TRANSIENT_CLASSES) clone.querySelectorAll(`.${name}`).forEach((element) => element.classList.remove(name));
    // Vídeo tocando volta à capa: desfazer não pode reabrir o player sozinho.
    clone.querySelectorAll<HTMLElement>('.video-card.is-playing').forEach((card) => {
      const href = card.dataset['href'];
      const source = href ? videoSource(href) : null;
      if (href && source)
        card.replaceWith(
          videoCard(blocks, href, source, {
            width: blockWidth(card.dataset['width']),
            align: mediaAlignment(card.dataset['mediaAlign']),
          }),
        );
    });
    return clone.innerHTML;
  };

  const emit = () => {
    editor.classList.toggle(
      'is-empty',
      editor.children.length <= 1 &&
        !hasContent(editor) &&
        !editor.querySelector('table,.fold,.code-card,.media-card,.toc-block,hr,ul,ol,blockquote,h1,h2,h3,h4'),
    );
    options.onChange(serializeDocument(editor), statsOf(editor));
  };

  // Os módulos são criados abaixo; até lá estas funções não fazem nada.
  let refreshModules = () => {};
  let syncToolbar = () => {};

  function commit() {
    clearTimeout(historyTimer);
    refreshModules();
    history.record(cleanHTML(), bookmarkOf(editor, currentRange()));
    emit();
    syncToolbar();
  }
  function beforeChange() {
    commit();
    history.setCaret(bookmarkOf(editor, currentRange()));
  }
  function travel(delta: number) {
    commit();
    const next = history.travel(delta);
    if (!next) return;
    editor.innerHTML = next.html;
    refreshModules();
    selection = rangeOf(editor, next.caret);
    if (selection) restore();
    emit();
    syncToolbar();
  }
  function resetHistory() {
    history.clear();
    commit();
  }

  /* Comandos -------------------------------------------------------------- */
  function closeMenus() {
    toolbar.querySelectorAll<HTMLElement>('.forum-doc__dropdown').forEach((dropdown) => {
      const menu = dropdown.querySelector<HTMLElement>('.forum-doc__dropdown-menu');
      if (menu) menu.hidden = true;
      dropdown.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false');
    });
  }
  function command(name: string, value?: string) {
    closeMenus();
    restore();
    beforeChange();
    if (name === 'undo' || name === 'redo') {
      travel(name === 'undo' ? -1 : 1);
      return;
    }
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(name, false, value);
    liftNestedBlocks(editor);
    remember();
    commit();
  }
  function caret(target: Node, end = false) {
    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(!end);
    selectRange(range);
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    remember();
  }

  function selectedElements(): HTMLElement[] {
    const range = currentRange();
    if (!range) return [];
    if (range.collapsed) {
      const element = elementOf(range.startContainer);
      if (!element || element.closest('.code-card,.fold-head')) return [];
      return [element];
    }
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const found: HTMLElement[] = [];
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      if (!text.length || !range.intersectsNode(text)) continue;
      if (text === range.endContainer && range.endOffset === 0) continue;
      if (text === range.startContainer && range.startOffset === text.length) continue;
      const parent = text.parentElement;
      if (!parent || parent.closest('.code-card,.fold-head,[data-editor-ui]')) continue;
      found.push(parent);
    }
    return found;
  }

  function toggleQuote() {
    closeMenus();
    restore();
    beforeChange();
    const range = currentRange();
    const elements = selectedElements();
    if (!range) return;
    const quoted = elements.length > 0 && elements.every((element) => element.closest('blockquote'));
    const { startContainer, startOffset, endContainer, endOffset } = range;
    if (quoted) {
      const quotes = [
        ...new Set(elements.map((element) => element.closest('blockquote')).filter((quote) => quote !== null)),
      ];
      for (const quote of quotes) {
        const selected = new Set<Node>(
          elements.map((element) => {
            let child: HTMLElement = element;
            while (child.parentElement && child.parentElement !== quote && child !== quote) child = child.parentElement;
            return child;
          }),
        );
        const output = document.createDocumentFragment();
        let remaining: HTMLElement | null = null;
        for (const child of Array.from(quote.childNodes)) {
          const include =
            selected.has(quote) || selected.has(child) || (child.nodeType === Node.TEXT_NODE && range.intersectsNode(child));
          if (include) {
            remaining = null;
            if (child.nodeType === Node.TEXT_NODE) {
              const paragraph = document.createElement('p');
              paragraph.append(child);
              output.append(paragraph);
            } else output.append(child);
          } else {
            if (!remaining) {
              remaining = quote.cloneNode(false) as HTMLElement;
              output.append(remaining);
            }
            remaining.append(child);
          }
        }
        quote.replaceWith(output);
      }
    } else {
      const lines = [...new Set(elements.map((element) => element.closest<HTMLElement>('p,h1,h2,h3,h4,h5,h6,li') ?? element))];
      for (const line of lines) {
        if (line.closest('blockquote')) continue;
        if (line === editor || line.classList.contains('fold-body') || line.matches('td,th')) {
          document.execCommand('formatBlock', false, 'blockquote');
        } else {
          const quote = document.createElement('blockquote');
          if (!hasContent(line)) line.replaceChildren(document.createElement('br'));
          line.before(quote);
          quote.append(line);
        }
      }
    }
    const target = elements
      .map((element) => element.closest<HTMLElement>('blockquote,p,li,h1,h2,h3,h4,h5,h6') ?? element)
      .find((element) => editor.contains(element));
    const restored = document.createRange();
    if (target && !hasContent(target)) {
      restored.selectNodeContents(target);
      restored.collapse(false);
    } else if (editor.contains(startContainer) && editor.contains(endContainer)) {
      const length = (current: Node) =>
        current.nodeType === Node.TEXT_NODE ? (current as Text).length : current.childNodes.length;
      restored.setStart(startContainer, Math.min(startOffset, length(startContainer)));
      restored.setEnd(endContainer, Math.min(endOffset, length(endContainer)));
    } else {
      restored.selectNodeContents(editor.lastElementChild ?? editor);
      restored.collapse(false);
    }
    selectRange(restored);
    remember();
    commit();
  }

  /**
   * Insere um bloco na linha atual, quebrando o parágrafo ou a lista. A seleção é
   * apagada primeiro e só depois se procura a linha (o Chrome muda os nós ao apagar).
   */
  function insert<T extends HTMLElement>(block: T): T {
    restore();
    beforeChange();
    currentRange()?.deleteContents();
    liftNestedBlocks(editor);
    const range = currentRange();
    if (!range) {
      editor.append(block, emptyParagraph());
      commit();
      return block;
    }
    const line = elementOf(range.startContainer)?.closest<HTMLElement>('p,h1,h2,h3,h4,li');
    const after = node('p');
    if (line && editor.contains(line) && !line.closest('td,th')) {
      const tailRange = document.createRange();
      tailRange.selectNodeContents(line);
      tailRange.setStart(range.startContainer, range.startOffset);
      after.append(tailRange.extractContents());
      if (!hasContent(after)) after.replaceChildren(document.createElement('br'));
      const list = line.tagName === 'LI' ? line.parentElement : null;
      if (list) {
        const remaining = list.cloneNode(false) as HTMLElement;
        while (line.nextSibling) remaining.append(line.nextSibling);
        list.after(block, after);
        if (remaining.children.length) after.after(remaining);
        if (!hasContent(line)) line.remove();
        if (!list.children.length) list.remove();
      } else {
        line.after(block, after);
        if (!hasContent(line)) line.remove();
      }
    } else {
      range.insertNode(block);
      after.replaceChildren(document.createElement('br'));
      block.after(after);
    }
    caret(after);
    commit();
    return block;
  }

  /* Citação: Enter, Shift+Enter e Backspace --------------------------------- */
  const lineOf = (range: Range, quote: HTMLElement) => {
    const line = elementOf(range.startContainer)?.closest<HTMLElement>('p,div,li,h1,h2,h3,h4,h5,h6');
    return line && quote.contains(line) && line !== quote ? line : null;
  };
  function quoteLineBreak(event: Event) {
    const range = currentRange();
    const quote = range ? elementOf(range.startContainer)?.closest('blockquote') : null;
    if (!range || !quote || !quote.contains(range.endContainer)) return false;
    event.preventDefault();
    beforeChange();
    range.deleteContents();
    let line = lineOf(range, quote);
    if (!line) {
      const paragraph = document.createElement('p');
      const container = range.startContainer;
      const offset = range.startOffset;
      while (quote.firstChild) paragraph.append(quote.firstChild);
      quote.append(paragraph);
      line = paragraph;
      if (container === quote) range.setStart(paragraph, Math.min(offset, paragraph.childNodes.length));
      else range.setStart(container, offset);
      range.collapse(true);
    }
    const tailRange = document.createRange();
    tailRange.selectNodeContents(line);
    tailRange.setStart(range.startContainer, range.startOffset);
    const tail = tailRange.extractContents();
    const next = document.createElement(line.tagName === 'LI' ? 'li' : 'p');
    next.append(tail);
    if (!hasContent(next)) next.replaceChildren(document.createElement('br'));
    if (!hasContent(line)) line.replaceChildren(document.createElement('br'));
    line.after(next);
    range.setStart(next, 0);
    range.collapse(true);
    selectRange(range);
    remember();
    commit();
    return true;
  }
  function quoteExit(event: Event) {
    const range = currentRange();
    const quote = range ? elementOf(range.startContainer)?.closest('blockquote') : null;
    if (!range || !quote || !quote.contains(range.endContainer)) return false;
    event.preventDefault();
    beforeChange();
    range.deleteContents();
    const line = lineOf(range, quote) ?? (quote.firstElementChild as HTMLElement | null) ?? quote;
    const tailRange = document.createRange();
    tailRange.selectNodeContents(line);
    tailRange.setStart(range.startContainer, range.startOffset);
    const tail = tailRange.extractContents();
    const following: ChildNode[] = [];
    while (line !== quote && line.nextSibling) {
      following.push(line.nextSibling);
      line.nextSibling.remove();
    }
    const afterParagraph = document.createElement('p');
    afterParagraph.append(tail);
    if (!hasContent(afterParagraph)) afterParagraph.replaceChildren(document.createElement('br'));
    if (line !== quote) {
      if (!hasContent(line) && !following.length) line.remove();
      else if (!hasContent(line)) line.replaceChildren(document.createElement('br'));
    }
    quote.after(afterParagraph);
    if (following.length) {
      const afterQuote = quote.cloneNode(false) as HTMLElement;
      following.forEach((child) => afterQuote.append(child));
      afterParagraph.after(afterQuote);
    }
    if (!hasContent(quote)) quote.remove();
    const next = document.createRange();
    next.setStart(afterParagraph, 0);
    next.collapse(true);
    selectRange(next);
    remember();
    commit();
    return true;
  }
  /**
   * Tab e Shift+Tab num item de lista: Tab aninha o item no anterior; Shift+Tab sobe um
   * nível e, no primeiro nível, transforma o item num parágrafo fora da lista.
   */
  function listIndent(event: KeyboardEvent) {
    const range = currentRange();
    const item = range ? elementOf(range.startContainer)?.closest<HTMLLIElement>('li') : null;
    const list = item?.parentElement;
    if (!range || !item || !list || !editor.contains(item) || !/^(UL|OL)$/.test(list.tagName)) return false;
    if (item.closest('td,th') !== null) return false;
    event.preventDefault();
    // Mover nós derruba a seleção; o nó de texto e o deslocamento continuam válidos.
    const { startContainer, startOffset } = range;
    const place = (fallback: HTMLElement) => {
      const next = document.createRange();
      if (fallback.contains(startContainer)) next.setStart(startContainer, startOffset);
      else next.setStart(fallback, 0);
      next.collapse(true);
      selectRange(next);
      remember();
      commit();
    };
    if (!event.shiftKey) {
      const previous = item.previousElementSibling;
      if (!(previous instanceof HTMLLIElement)) return true;
      beforeChange();
      const last = previous.lastElementChild;
      const sublist = last?.tagName === list.tagName ? last : previous.appendChild(list.cloneNode(false) as HTMLElement);
      sublist.append(item);
      place(item);
      return true;
    }
    beforeChange();
    // Os itens seguintes viram uma nova lista logo depois do ponto de saída.
    const following = list.cloneNode(false) as HTMLElement;
    while (item.nextSibling) following.append(item.nextSibling);
    const parentItem = list.parentElement?.closest('li');
    if (parentItem && editor.contains(parentItem)) {
      if (following.childNodes.length) item.append(following);
      parentItem.after(item);
      if (!list.children.length) list.remove();
      place(item);
      return true;
    }
    const paragraph = document.createElement('p');
    const nested: Element[] = [];
    Array.from(item.childNodes).forEach((child) => {
      if (child instanceof Element && child.matches('.task-check')) child.remove();
      else if (child instanceof Element && /^(UL|OL)$/.test(child.tagName)) nested.push(child);
      else paragraph.append(child);
    });
    if (!hasContent(paragraph)) paragraph.replaceChildren(document.createElement('br'));
    // Subitens do item que saiu sobem para o começo da lista seguinte.
    nested
      .reverse()
      .forEach((sub) => following.prepend(...Array.from(sub.children).filter((child) => child.tagName === 'LI')));
    item.remove();
    list.after(paragraph);
    if (following.children.length) paragraph.after(following);
    if (!list.children.length) list.remove();
    place(paragraph);
    return true;
  }
  let backspaceArmed: HTMLElement | null = null;
  function quoteBackspace(event: KeyboardEvent) {
    const range = currentRange();
    if (!range?.collapsed) {
      backspaceArmed = null;
      return false;
    }
    const quote = elementOf(range.startContainer)?.closest<HTMLElement>('blockquote');
    if (!quote) {
      backspaceArmed = null;
      return false;
    }
    const line = lineOf(range, quote) ?? (quote.firstElementChild as HTMLElement | null) ?? quote;
    const preceding = document.createRange();
    preceding.selectNodeContents(line);
    preceding.setEnd(range.startContainer, range.startOffset);
    if (preceding.toString() || preceding.cloneContents().querySelector('img')) {
      backspaceArmed = null;
      return false;
    }
    event.preventDefault();
    // O primeiro Backspace no começo da linha só "arma"; o segundo tira a linha da citação.
    if (backspaceArmed !== line) {
      backspaceArmed = line;
      return true;
    }
    backspaceArmed = null;
    beforeChange();
    const before: ChildNode[] = [];
    while (quote.firstChild && quote.firstChild !== line) {
      before.push(quote.firstChild);
      quote.firstChild.remove();
    }
    const after: ChildNode[] = [];
    while (line !== quote && line.nextSibling) {
      after.push(line.nextSibling);
      line.nextSibling.remove();
    }
    const paragraph = document.createElement('p');
    while (line.firstChild) paragraph.append(line.firstChild);
    if (!hasContent(paragraph)) paragraph.replaceChildren(document.createElement('br'));
    quote.replaceWith(paragraph);
    if (before.length) {
      const previousQuote = quote.cloneNode(false) as HTMLElement;
      before.forEach((child) => previousQuote.append(child));
      paragraph.before(previousQuote);
    }
    if (after.length) {
      const nextQuote = quote.cloneNode(false) as HTMLElement;
      after.forEach((child) => nextQuote.append(child));
      paragraph.after(nextQuote);
    }
    const next = document.createRange();
    next.setStart(paragraph, 0);
    next.collapse(true);
    selectRange(next);
    remember();
    commit();
    return true;
  }

  /* Barra de ferramentas -------------------------------------------------- */
  const button = (label: string, icon: ForumIconName | null, attributes: Record<string, string> = {}) => {
    const element = node('button', {
      type: 'button',
      class: 'forum-doc__btn',
      'aria-label': label,
      'data-tooltip': label,
      ...attributes,
    });
    if (icon) setIcon(element, icon);
    return element;
  };
  const separator = () => node('span', { class: 'forum-doc__sep', 'aria-hidden': 'true' });
  const dropdown = (label: string, icon: ForumIconName, menuLabel: string) => {
    const wrapper = node('div', { class: 'forum-doc__dropdown' });
    const trigger = button(label, icon, { 'aria-haspopup': 'true', 'aria-expanded': 'false' });
    const menu = node('div', { class: 'forum-doc__dropdown-menu', role: 'menu', 'aria-label': menuLabel });
    menu.hidden = true;
    wrapper.append(trigger, menu);
    return { wrapper, trigger, menu };
  };
  const menuItem = (label: string, icon: ForumIconName | null, attributes: Record<string, string>) => {
    const item = node('button', { type: 'button', role: 'menuitem', ...attributes });
    if (icon) item.innerHTML = iconMarkup(icon);
    item.append(node('span', {}, label));
    return item;
  };

  const headings = dropdown(t('Cabeçalho'), 'heading', t('Cabeçalhos'));
  const headingButton = headings.trigger;
  for (let level = 1; level <= 4; level++) {
    const item = menuItem(t('Título {nivel}', { nivel: level }), null, { 'data-block': `h${level}` });
    item.classList.add(`forum-doc__menu-h${level}`);
    headings.menu.append(item);
  }
  headings.menu.append(menuItem(t('Texto normal'), null, { 'data-paragraph': '' }));

  const lists = dropdown(t('Listas'), 'bullets', t('Listas'));
  const listButton = lists.trigger;
  lists.menu.append(
    menuItem(t('Lista com marcadores'), 'bullets', { 'data-cmd': 'insertUnorderedList' }),
    menuItem(t('Lista numerada'), 'numbered', { 'data-cmd': 'insertOrderedList' }),
    menuItem(t('Lista de tarefas'), 'tasks', { 'data-task-list': '' }),
  );

  const quoteButton = button(t('Citação'), 'quote', { 'data-block': 'blockquote' });
  const codeButton = button(t('Bloco de código'), 'code');
  const formatButtons = [
    button(t('Negrito (Ctrl+B)'), 'bold', { 'data-cmd': 'bold' }),
    button(t('Itálico (Ctrl+I)'), 'italic', { 'data-cmd': 'italic' }),
    button(t('Tachado'), 'strike', { 'data-cmd': 'strikeThrough' }),
    button(t('Sublinhado (Ctrl+U)'), 'underline', { 'data-cmd': 'underline' }),
  ];

  const color = dropdown(t('Cor do texto'), 'color', t('Cor do texto'));
  const colorButton = color.trigger;
  color.menu.classList.add('forum-doc__color-menu');
  const swatches = node('div', { class: 'forum-doc__swatches' });
  for (const { label, value } of textColors) {
    const swatch = node('button', {
      type: 'button',
      'aria-label': label,
      'data-tooltip': label,
      'data-color': value,
      'data-rgb': hexToRgbString(value),
    });
    swatch.style.background = value;
    swatches.append(swatch);
  }
  const customColor = button(t('Cor personalizada'), 'brush');
  const defaultColor = button(t('Cor padrão'), 'close');
  const colorRow = node('div', { class: 'forum-doc__color-row' });
  colorRow.append(swatches, node('span', { class: 'forum-doc__color-divider', 'aria-hidden': 'true' }), customColor, defaultColor);
  color.menu.append(colorRow);

  const superButton = button(t('Sobrescrito'), 'superscript', { 'data-cmd': 'superscript' });
  const subButton = button(t('Subscrito'), 'subscript', { 'data-cmd': 'subscript' });

  const align = dropdown(t('Alinhamento'), 'left', t('Alinhamento'));
  const alignButton = align.trigger;
  align.menu.append(
    menuItem(t('Alinhar à esquerda'), 'left', { 'data-align': 'left' }),
    menuItem(t('Centralizar'), 'center', { 'data-align': 'center' }),
    menuItem(t('Alinhar à direita'), 'right', { 'data-align': 'right' }),
    menuItem(t('Justificar'), 'justify', { 'data-align': 'justify' }),
  );
  const tableButton = button(t('Tabela'), 'table');
  const foldButton = button(t('Bloco retrátil'), 'fold');
  const separatorButton = button(t('Separador'), 'separator');
  const linkButton = button(t('Inserir link'), 'link');
  const mediaButton = options.onPrepareMedia ? button(t('Adicionar mídia'), 'image') : null;
  const spoilerButton = button(t('Conteúdo oculto'), 'spoiler');
  const emojiButton = options.onRequestEmoji ? button(t('Inserir emoji'), 'smile', { 'aria-haspopup': 'dialog' }) : null;

  toolbar.append(
    headings.wrapper,
    lists.wrapper,
    quoteButton,
    codeButton,
    separator(),
    ...formatButtons,
    color.wrapper,
    superButton,
    subButton,
    separator(),
    align.wrapper,
    tableButton,
    foldButton,
    separatorButton,
    separator(),
    linkButton,
    ...(mediaButton ? [mediaButton] : []),
    spoilerButton,
    ...(emojiButton ? [emojiButton] : []),
  );

  /* Estado da barra ------------------------------------------------------ */
  function decorated(element: HTMLElement | null, value: string) {
    for (let current = element; current && current !== editor; current = current.parentElement)
      if (getComputedStyle(current).textDecorationLine.includes(value)) return true;
    return false;
  }
  function formatValue(element: HTMLElement, name: string): boolean {
    const style = getComputedStyle(element);
    if (name === 'bold') return Number(style.fontWeight) >= 600 || Boolean(element.closest('b,strong'));
    if (name === 'italic') return style.fontStyle === 'italic' || Boolean(element.closest('i,em'));
    if (name === 'underline') return decorated(element, 'underline') || Boolean(element.closest('u'));
    if (name === 'strikeThrough') return decorated(element, 'line-through') || Boolean(element.closest('s,strike,del'));
    if (name === 'superscript' || name === 'subscript') {
      const tag = name === 'superscript' ? 'SUP' : 'SUB';
      const verticalAlign = name === 'superscript' ? 'super' : 'sub';
      for (let current: HTMLElement | null = element; current && current !== editor; current = current.parentElement)
        if (current.tagName === tag || getComputedStyle(current).verticalAlign === verticalAlign) return true;
      return false;
    }
    return false;
  }
  function setState(target: HTMLElement | null, values: boolean[]) {
    if (!target) return;
    const all = values.length > 0 && values.every(Boolean);
    const mixed = values.some(Boolean) && !all;
    target.classList.toggle('is-active', all);
    target.classList.toggle('is-mixed', mixed);
    target.setAttribute('aria-pressed', mixed ? 'mixed' : String(all));
  }
  function explicitColor(element: HTMLElement | null) {
    for (let current = element; current && current !== editor; current = current.parentElement) {
      if (current.dataset['defaultColor'] !== undefined) return false;
      if (current.style.color || current.getAttribute('color')) return true;
    }
    return false;
  }
  syncToolbar = () => {
    const elements = selectedElements();
    toolbar.querySelectorAll<HTMLElement>('[data-cmd]').forEach((target) =>
      setState(target, elements.map((element) => formatValue(element, target.dataset['cmd'] ?? ''))),
    );
    toolbar.querySelectorAll<HTMLElement>('[data-block]').forEach((target) =>
      setState(target, elements.map((element) => Boolean(element.closest(target.dataset['block'] ?? 'x')))),
    );
    setState(headingButton, elements.map((element) => Boolean(element.closest('h1,h2,h3,h4'))));
    const listTypes = elements.map((element) => {
      const list = element.closest('ol,ul');
      return list ? (list.classList.contains('task-list') ? 'TASK' : list.tagName) : '';
    });
    const listType = listTypes.length && listTypes.every((value) => value === listTypes[0]) ? listTypes[0] : '';
    setIcon(listButton, listType === 'OL' ? 'numbered' : listType === 'TASK' ? 'tasks' : 'bullets');
    setState(listButton, listTypes.map(Boolean));
    const aligns = elements.map((element) => getComputedStyle(element).textAlign.replace('start', 'left').replace('end', 'right'));
    toolbar
      .querySelectorAll<HTMLElement>('[data-align]')
      .forEach((target) => setState(target, aligns.map((value) => value === target.dataset['align'])));
    const uniform = aligns.length && aligns.every((value) => value === aligns[0]) ? aligns[0] : undefined;
    const alignIcon: ForumIconName =
      uniform === 'center' || uniform === 'right' || uniform === 'justify' ? uniform : 'left';
    setIcon(alignButton, alignIcon);
    alignButton.classList.toggle('is-mixed', aligns.length > 0 && !uniform);
    const colors = elements.map((element) => getComputedStyle(element).color);
    const sameColor = colors.length > 0 && colors.every((value) => value === colors[0]);
    const custom = elements.map(explicitColor);
    const mixedColor = colors.length > 0 && (!sameColor || (custom.some(Boolean) && !custom.every(Boolean)));
    colorButton.classList.toggle('is-active', custom.some(Boolean) && !mixedColor);
    colorButton.classList.toggle('is-mixed', mixedColor);
    colorButton.style.setProperty('--forum-doc-indicator', sameColor && colors[0] ? colors[0] : 'currentcolor');
    swatches.querySelectorAll<HTMLElement>('[data-rgb]').forEach((swatch) =>
      swatch.classList.toggle(
        'is-active',
        elements.length > 0 && custom.every(Boolean) && colors.every((value) => value === swatch.dataset['rgb']),
      ),
    );
  };

  /* Módulos ---------------------------------------------------------------- */
  const colorPicker = new FloatingColorPicker(root, signal, t);
  let slashOpen = () => false;
  let openMedia = () => {};
  const core: EditorCore = {
    root,
    editor,
    signal,
    t,
    blocks,
    textColors,
    slashOpen: () => slashOpen(),
    currentRange,
    saved: () => selection,
    setSaved: (range) => (selection = range),
    remember,
    restore,
    beforeChange,
    commit,
    command,
    toggleQuote,
    insert,
    caret,
    closeMenus,
    announce,
    colorPicker,
    requestCode: (seed, card) => {
      codeTarget = card;
      const existing = card
        ? { language: card.dataset['language'] ?? 'text', theme: card.dataset['theme'] ?? DEFAULT_CODE_THEME }
        : null;
      if (options.onRequestCode) options.onRequestCode(seed, existing);
      else codeDialog.open(seed, existing);
    },
    requestMedia: () => openMedia(),
  };
  const codeDialog = setupCodeDialog(core, (markdown) => insertCode(markdown), () => cancelCode());
  const tables = setupTables(core);
  const tasks = setupTasks(core);
  const toc = setupToc(core);
  const viewer = setupImageViewer(core, { onAnnotatedImage: options.onAnnotatedImage });
  setupSpoilerDust(core);
  const media = setupMedia(core, { maxMedia, onPrepareMedia: options.onPrepareMedia, view: (card) => viewer.open(card) });
  openMedia = media.open;
  const slash = setupSlashMenu(core, {
    insertTaskList: tasks.insertTaskList,
    openTable: tables.openTable,
    openToc: () => toc.open(),
    insertSeparator: () => insert(node('hr')),
    media: Boolean(options.onPrepareMedia),
  });
  slashOpen = slash.isOpen;
  setupContextMenu(core, {
    undo: () => travel(-1),
    redo: () => travel(1),
    canUndo: () => history.canUndo(),
    canRedo: () => history.canRedo(),
    mediaLink: (target) => {
      if (viewer.dialog.contains(target)) return viewer.link();
      const card = target.closest('.media-card');
      return card && editor.contains(card) ? (card.querySelector('img')?.src ?? null) : null;
    },
  });
  refreshModules = () => {
    tables.refresh();
    tasks.refresh();
    toc.refresh();
  };

  /* Ações da barra ----------------------------------------------------------- */
  toolbar.addEventListener(
    'mousedown',
    (event) => {
      if (elementOf(event.target as Node)?.closest('button')) event.preventDefault();
    },
    on,
  );
  toolbar.querySelectorAll<HTMLElement>('[data-cmd]').forEach((element) =>
    element.addEventListener('click', () => command(element.dataset['cmd'] ?? ''), on),
  );
  toolbar.querySelectorAll<HTMLElement>('[data-block]').forEach((element) =>
    element.addEventListener(
      'click',
      () => {
        const block = element.dataset['block'] ?? 'p';
        if (block === 'blockquote') toggleQuote();
        else command('formatBlock', element.classList.contains('is-active') ? 'p' : block);
      },
      on,
    ),
  );
  headings.menu.querySelector('[data-paragraph]')?.addEventListener('click', () => command('formatBlock', 'p'), on);
  lists.menu.querySelector('[data-task-list]')?.addEventListener(
    'click',
    () => {
      closeMenus();
      restore();
      tasks.insertTaskList();
    },
    on,
  );
  const ALIGN_COMMANDS: Record<string, string> = {
    left: 'justifyLeft',
    center: 'justifyCenter',
    right: 'justifyRight',
    justify: 'justifyFull',
  };
  align.menu.querySelectorAll<HTMLElement>('[data-align]').forEach((element) =>
    element.addEventListener('click', () => command(ALIGN_COMMANDS[element.dataset['align'] ?? ''] ?? 'justifyLeft'), on),
  );
  for (const { wrapper, trigger, menu } of [headings, lists, color, align]) {
    trigger.addEventListener(
      'click',
      () => {
        remember();
        const open = menu.hidden;
        closeMenus();
        menu.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
        // Menu perto da borda direita abre para a esquerda, sem sair da tela.
        menu.classList.remove('is-end');
        if (open && menu.getBoundingClientRect().right > document.documentElement.clientWidth - 8)
          menu.classList.add('is-end');
        syncToolbar();
      },
      on,
    );
    wrapper.addEventListener(
      'keydown',
      (event) => {
        if ((event.target as HTMLElement).matches('input')) return;
        if (event.key === 'Escape') {
          closeMenus();
          restore();
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          menu.hidden = false;
          trigger.setAttribute('aria-expanded', 'true');
          moveMenuFocus(menu, event);
        }
      },
      on,
    );
  }
  swatches.addEventListener(
    'click',
    (event) => {
      const swatch = elementOf(event.target as Node)?.closest<HTMLElement>('[data-color]');
      if (swatch?.dataset['color']) command('foreColor', swatch.dataset['color']);
    },
    on,
  );
  customColor.addEventListener(
    'click',
    () => {
      remember();
      const base = selectedElements()[0] ?? editor;
      const rgb = getComputedStyle(base).color.match(/\d+/g)?.slice(0, 3);
      const hex =
        rgb?.length === 3 ? '#' + rgb.map((part) => Number(part).toString(16).padStart(2, '0')).join('') : PICKER_FALLBACK_COLOR;
      colorPicker.open(customColor, hex, (value) => command('foreColor', value));
    },
    on,
  );
  defaultColor.addEventListener(
    'click',
    () => {
      closeMenus();
      restore();
      beforeChange();
      const range = currentRange();
      if (!range) return;
      if (range.collapsed) {
        // Marca o ponto para o próximo texto voltar à cor do tema.
        const span = document.createElement('span');
        span.dataset['defaultColor'] = '';
        span.style.color = 'var(--forum-doc-text)';
        const text = document.createTextNode('\u200b');
        span.append(text);
        range.insertNode(span);
        range.setStart(text, 1);
        range.collapse(true);
        selectRange(range);
      } else {
        document.execCommand('styleWithCSS', false, 'false');
        document.execCommand('foreColor', false, RESET_MARKER_COLOR);
        const recolored = currentRange();
        editor.querySelectorAll<HTMLElement>('[style],[color]').forEach((element) => {
          if (
            recolored?.intersectsNode(element) &&
            (element.style.color === RESET_MARKER_RGB || element.getAttribute('color') === RESET_MARKER_COLOR)
          ) {
            element.style.removeProperty('color');
            element.removeAttribute('color');
            element.removeAttribute('data-default-color');
          }
        });
      }
      remember();
      commit();
    },
    on,
  );
  codeButton.addEventListener(
    'click',
    () => {
      remember();
      closeMenus();
      core.requestCode(selection?.toString() ?? '', null);
    },
    on,
  );
  tableButton.addEventListener('click', () => tables.openTable(), on);
  foldButton.addEventListener(
    'click',
    () => {
      closeMenus();
      const { fold, title, body } = foldBlock(blocks, true);
      body.append(emptyParagraph());
      insert(fold);
      caret(title);
    },
    on,
  );
  separatorButton.addEventListener(
    'click',
    () => {
      closeMenus();
      insert(node('hr'));
    },
    on,
  );
  mediaButton?.addEventListener('click', () => media.open(), on);
  spoilerButton.addEventListener(
    'click',
    () => {
      closeMenus();
      // Com uma imagem selecionada, o spoiler vale para a imagem.
      if (media.toggleSelectedSpoiler()) return;
      restore();
      beforeChange();
      toggleSpoiler(editor, t);
      remember();
      commit();
    },
    on,
  );
  emojiButton?.addEventListener(
    'click',
    () => {
      remember();
      closeMenus();
      options.onRequestEmoji?.(emojiButton);
    },
    on,
  );

  /* Janela de link ------------------------------------------------------------ */
  const linkDialog = node('dialog', { class: 'forum-doc__dialog', 'aria-label': t('Inserir link') });
  // A validação é a nossa (aceita endereço sem "https://"); a do navegador bloquearia.
  const linkForm = node('form', { novalidate: '' });
  const urlInput = node('input', { type: 'url', spellcheck: 'false', required: '', placeholder: 'https://' });
  const textInput = node('input', { required: '' });
  const urlLabel = node('label', {}, t('Endereço do link'));
  urlLabel.append(urlInput);
  const textLabel = node('label', {}, t('Texto exibido'));
  textLabel.append(textInput);
  const linkError = node('p', { class: 'forum-doc__error', role: 'alert' });
  const linkActions = node('div', { class: 'forum-doc__dialog-actions' });
  const linkCancel = node('button', { type: 'button' }, t('Cancelar'));
  linkActions.append(linkCancel, node('button', { type: 'submit', class: 'forum-doc__primary' }, t('Inserir')));
  linkForm.append(node('h2', {}, t('Inserir link')), urlLabel, textLabel, linkError, linkActions);
  linkDialog.append(linkForm);
  root.append(linkDialog);
  let editingLink: HTMLAnchorElement | null = null;
  linkButton.addEventListener(
    'click',
    () => {
      remember();
      closeMenus();
      editingLink = elementOf(selection?.startContainer)?.closest('a') ?? null;
      if (editingLink && !editor.contains(editingLink)) editingLink = null;
      urlInput.value = editingLink?.href ?? '';
      textInput.value = editingLink?.textContent ?? selection?.toString() ?? '';
      linkError.textContent = '';
      showDialog(linkDialog);
      urlInput.focus();
    },
    on,
  );
  const closeLink = () => {
    closeDialog(linkDialog);
    restore();
  };
  linkCancel.addEventListener('click', closeLink, on);
  linkDialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      closeLink();
    },
    on,
  );
  function insertLink(url: string, text?: string) {
    restore();
    beforeChange();
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.textContent = text?.trim() || url;
    if (editingLink && editor.contains(editingLink)) editingLink.replaceWith(anchor);
    else {
      const range = currentRange();
      if (range) {
        range.deleteContents();
        range.insertNode(anchor);
        const space = document.createTextNode(' ');
        anchor.after(space);
        range.setStartAfter(space);
        range.collapse(true);
        selectRange(range);
      } else (editor.lastElementChild ?? editor).append(anchor, ' ');
    }
    editingLink = null;
    remember();
    commit();
  }
  linkForm.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const url = readUrl(urlInput.value.trim());
      if (url === 'invalid') {
        linkError.textContent = t('Informe um endereço válido.');
        return;
      }
      if (url === 'protocol') {
        linkError.textContent = t('Use um endereço http ou https.');
        return;
      }
      closeDialog(linkDialog);
      insertLink(url.href, textInput.value);
    },
    on,
  );

  /* Eventos da área de texto ----------------------------------------------------- */
  const fileWarning = () =>
    announce(
      options.onPrepareMedia
        ? t('Para adicionar uma imagem, use o botão Adicionar mídia com o link dela.')
        : t('Arquivos não podem ser colados nem soltos aqui.'),
    );
  editor.addEventListener(
    'beforeinput',
    (event) => {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        travel(event.inputType === 'historyUndo' ? -1 : 1);
      }
      if (event.inputType === 'insertReplacementText') beforeChange();
      if (event.inputType === 'insertParagraph' && !event.defaultPrevented) quoteLineBreak(event);
    },
    on,
  );
  editor.addEventListener(
    'input',
    () => {
      if (!editor.firstChild) editor.append(emptyParagraph());
      liftNestedBlocks(editor);
      linkify(editor);
      remember();
      emit();
      syncToolbar();
      clearTimeout(historyTimer);
      historyTimer = window.setTimeout(commit, 450);
    },
    on,
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
        event.preventDefault();
        travel(key === 'y' || event.shiftKey ? 1 : -1);
        return;
      }
      const marks: Record<string, string> = { b: 'bold', i: 'italic', u: 'underline' };
      const mark = marks[key];
      if ((event.ctrlKey || event.metaKey) && !event.altKey && mark) {
        event.preventDefault();
        command(mark);
        return;
      }
      if (event.key !== 'Backspace') backspaceArmed = null;
      const target = elementOf(event.target as Node);
      if (target?.closest('.fold-title') && event.key === 'Enter') {
        event.preventDefault();
        const body = target.closest('.fold')?.querySelector<HTMLElement>('.fold-body');
        if (body) {
          if (body.hidden) setFoldOpen(t, body.closest<HTMLElement>('.fold') ?? body, true);
          caret(body);
        }
        return;
      }
      if (event.defaultPrevented) return;
      // Dentro da tabela, Tab passa de célula (tables.ts).
      if (
        event.key === 'Tab' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !elementOf(currentRange()?.startContainer)?.closest('td,th')
      ) {
        if (listIndent(event)) return;
        if (event.shiftKey && quoteExit(event)) return;
      }
      if (event.key === 'Enter') {
        if (event.shiftKey) {
          if (quoteExit(event)) return;
        } else if (quoteLineBreak(event)) return;
      }
      if (event.key === 'Backspace') quoteBackspace(event);
    },
    on,
  );
  editor.addEventListener(
    'keyup',
    (event) => {
      if ((event.key === ' ' || event.key === 'Enter') && linkify(editor)) commit();
    },
    on,
  );
  editor.addEventListener('mousedown', () => (backspaceArmed = null), on);
  editor.addEventListener(
    'focusout',
    () => {
      if (linkify(editor, false)) commit();
    },
    on,
  );
  editor.addEventListener(
    'paste',
    (event) => {
      event.preventDefault();
      // Só texto: HTML colado de fora nunca entra (nem imagens em base64).
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!text) {
        if (event.clipboardData?.files.length) fileWarning();
        return;
      }
      beforeChange();
      document.execCommand('insertText', false, text);
      liftNestedBlocks(editor);
      linkify(editor, false);
      remember();
      commit();
    },
    on,
  );
  editor.addEventListener('dragstart', (event) => event.preventDefault(), on);
  editor.addEventListener(
    'dragover',
    (event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    },
    on,
  );
  editor.addEventListener(
    'drop',
    (event) => {
      event.preventDefault();
      if (event.dataTransfer?.files.length) fileWarning();
    },
    on,
  );
  editor.addEventListener(
    'click',
    (event) => {
      const target = elementOf(event.target as Node);
      if (!target) return;
      const fold = target.closest<HTMLElement>('.fold');
      if (fold && target.closest('.fold-toggle')) {
        beforeChange();
        setFoldOpen(t, fold, fold.querySelector<HTMLElement>(':scope > .fold-body')?.hidden ?? false);
        commit();
      }
      if (fold && target.closest('.fold-delete')) {
        beforeChange();
        const parent = fold.parentElement;
        fold.remove();
        if (parent) ensureEditableEdges(parent);
        commit();
      }
      const action = target.closest<HTMLElement>('[data-code-action]')?.dataset['codeAction'];
      const card = target.closest<HTMLElement>('.code-card');
      if (!action || !card) return;
      const code = card.querySelector('pre')?.textContent ?? '';
      if (action === 'edit') core.requestCode(code, card);
      else if (action === 'copy') {
        const copyButton = target.closest<HTMLElement>('[data-code-action]');
        void copyText(root, signal, code).then((copied) => {
          announce(copied ? t('Código copiado.') : t('A cópia foi bloqueada pelo navegador. Use Ctrl+C ou Ctrl+X.'));
          if (!copied || !copyButton) return;
          // Como no chat: "Copiado!" com o ícone de confirmação por 2 segundos.
          setCodeCopyState(t, copyButton, true);
          window.setTimeout(() => setCodeCopyState(t, copyButton, false), 2000);
        });
      } else if (action === 'delete') {
        beforeChange();
        removeBlock(editor, card, ensureEditableEdges);
        remember();
        commit();
      }
    },
    on,
  );
  // Compatibilidade: a tela pode trocar o HTML e avisar com este evento.
  editor.addEventListener(
    'rich-document:restore',
    () => {
      hydrateDocument(editor, { translate: t, mediaUrl });
      selection = null;
      resetHistory();
    },
    on,
  );
  // A tela limpa o editor com innerText = '' depois de publicar.
  const emptiness = new MutationObserver(() => {
    if (editor.firstChild) return;
    editor.append(emptyParagraph());
    selection = null;
    resetHistory();
  });
  emptiness.observe(editor, { childList: true });
  signal.addEventListener('abort', () => emptiness.disconnect());

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const inside = target?.closest('.forum-doc__dropdown');
      if (!inside || !toolbar.contains(inside)) closeMenus();
    },
    on,
  );
  document.addEventListener(
    'selectionchange',
    () => {
      // O spoiler onde está o cursor fica à mostra para quem escreve.
      const range = currentRange();
      const inside = range ? elementOf(range.startContainer)?.closest('[data-spoiler="true"]') : null;
      editor.querySelectorAll('.is-revealed').forEach((element) => {
        if (element !== inside) element.classList.remove('is-revealed');
      });
      inside?.classList.add('is-revealed');
      if (!range) return;
      remember();
      syncToolbar();
    },
    on,
  );

  document.execCommand('defaultParagraphSeparator', false, 'p');

  function setValue(serialized: string) {
    editor.innerHTML = documentHtml(serialized);
    hydrateDocument(editor, { translate: t, mediaUrl });
    if (!editor.firstChild) editor.append(emptyParagraph());
    selection = null;
    codeTarget = null;
    resetHistory();
  }
  function insertCode(markdown: string) {
    const { language, theme, code } = parseCodeMarkdown(markdown);
    const card = codeCard(blocks, language, theme, code);
    if (codeTarget?.isConnected) {
      beforeChange();
      codeTarget.replaceWith(card);
      commit();
    } else insert(card);
    codeTarget = null;
  }
  function cancelCode() {
    codeTarget = null;
    restore();
  }

  if (options.initialValue) setValue(options.initialValue);
  else resetHistory();

  return {
    editor,
    emojiButton,
    getValue: () => serializeDocument(editor),
    setValue,
    getStats: () => statsOf(editor),
    focus: () => restore(),
    insertCode,
    cancelCode,
    insertLink(url, text) {
      editingLink = null;
      insertLink(url, text);
    },
    changedExternally() {
      remember();
      commit();
    },
    saved: () => selection,
    destroy() {
      if (signal.aborted) return;
      controller.abort();
      clearTimeout(historyTimer);
      clearTimeout(noticeTimer);
      colorPicker.close(false);
      root.remove();
    },
  };
}
