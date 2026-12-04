import type { BlockContext } from './blocks';
import type { FloatingColorPicker } from './colorPicker';
import type { Translate } from './i18n';
import type { TextColor } from './palette';

/**
 * Peças compartilhadas pelos módulos do editor de publicações (porte do MorseJs_Forum).
 * No original cada script usava variáveis globais (`editor`, `selection`, `commit`…);
 * aqui elas viram este contrato, criado uma vez por instância do editor.
 */
export interface EditorCore {
  /** Elemento raiz do editor: menus, janelas e popovers ficam dentro dele. */
  root: HTMLElement;
  /** A área editável. */
  editor: HTMLElement;
  /** Encerra todos os ouvintes quando o editor sai da tela. */
  signal: AbortSignal;
  /** Tradução da instância. */
  t: Translate;
  /** Tradução e endereço das imagens, para criar blocos. */
  blocks: BlockContext;
  /** Amostras de cor do texto (já traduzidas). */
  textColors: ReadonlyArray<TextColor>;
  /** O menu "/" está aberto. */
  slashOpen(): boolean;
  currentRange(): Range | null;
  saved(): Range | null;
  setSaved(range: Range | null): void;
  remember(): void;
  restore(): void;
  beforeChange(): void;
  commit(): void;
  command(name: string, value?: string): void;
  toggleQuote(): void;
  insert<T extends HTMLElement>(node: T): T;
  caret(target: Node, end?: boolean): void;
  closeMenus(): void;
  announce(text: string): void;
  colorPicker: FloatingColorPicker;
  requestCode(seed: string, card: HTMLElement | null): void;
  /** Abre a janela Adicionar mídia (imagem por link). */
  requestMedia(): void;
}

export function elementOf(node: Node | null | undefined): HTMLElement | null {
  if (!node) return null;
  return node instanceof HTMLElement ? node : node.parentElement;
}

/**
 * Diz se o elemento fica numa área de texto editável: o corpo de um retrátil ou de
 * uma célula é editável mesmo dentro de um bloco com contenteditable="false"; os
 * controles (data-editor-ui) e as áreas fixas ficam de fora.
 */
export function isEditableArea(element: Element): boolean {
  if (element.closest('[data-editor-ui]')) return false;
  return element.closest('[contenteditable]')?.getAttribute('contenteditable') !== 'false';
}

/**
 * Copia texto (e, se houver, HTML) para a área de transferência. Quando o navegador
 * nega a API (alguns navegadores embutidos), usa o comando antigo num campo oculto
 * dentro de `host` (que deve estar dentro da janela modal aberta, se houver).
 */
export async function copyText(host: HTMLElement, signal: AbortSignal, plain: string, html?: string): Promise<boolean> {
  try {
    if (html && 'ClipboardItem' in window) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
    } else await navigator.clipboard.writeText(plain);
    return true;
  } catch {
    const active = document.activeElement;
    const selection = document.getSelection();
    const saved = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const field = node('textarea', { readonly: '', tabindex: '-1', 'aria-hidden': 'true' });
    field.value = plain;
    field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
    field.addEventListener(
      'copy',
      (event) => {
        if (!html || !event.clipboardData) return;
        event.clipboardData.setData('text/html', html);
        event.clipboardData.setData('text/plain', plain);
        event.preventDefault();
      },
      { once: true, signal },
    );
    host.append(field);
    field.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    field.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
    if (saved) selectRange(saved);
    return copied;
  }
}

/**
 * Remove um bloco (imagem, código) e devolve o cursor ao editor no lugar dele, para
 * que o foco não fique no <body> e os atalhos (Ctrl+Z) continuem funcionando.
 */
export function removeBlock(editor: HTMLElement, block: HTMLElement, fixEdges: (parent: HTMLElement) => void) {
  const parent = block.parentElement;
  const next = block.nextSibling;
  const previous = block.previousSibling;
  block.remove();
  if (parent) fixEdges(parent);
  editor.focus({ preventScroll: true });
  const range = document.createRange();
  if (next?.isConnected) range.setStart(next, 0);
  else if (previous?.isConnected) {
    range.selectNodeContents(previous);
    range.collapse(false);
  } else if (parent?.isConnected) range.setStart(parent, 0);
  else return;
  range.collapse(true);
  selectRange(range);
}

export function hasContent(node: Node): boolean {
  if (node.textContent?.replace(/\u200b/g, '').trim()) return true;
  return node instanceof Element && Boolean(node.querySelector('img,hr'));
}

export function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Cria um elemento com atributos e texto, como o `node()` do original. */
export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes))
    element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

export function selectRange(range: Range) {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function emptyParagraph(): HTMLParagraphElement {
  const paragraph = document.createElement('p');
  paragraph.append(document.createElement('br'));
  return paragraph;
}

/** Posiciona um popover junto de um retângulo, sem sair da janela. */
export function placePopup(popup: HTMLElement, rect: DOMRect | { left: number; top: number; bottom: number }) {
  const box = popup.getBoundingClientRect();
  popup.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - box.width - 8))}px`;
  popup.style.top = `${
    rect.bottom + box.height + 6 < innerHeight
      ? rect.bottom + 6
      : Math.max(8, rect.top - box.height - 6)
  }px`;
}

/** Abre um popover (sem erro se o navegador não tiver a API ou ele já estiver aberto). */
export function showPopup(element: HTMLElement) {
  try {
    if (!isPopoverOpen(element)) element.showPopover();
  } catch {
    /* Sem suporte a popover: o elemento continua no lugar. */
  }
}

export function hidePopup(element: HTMLElement) {
  try {
    if (isPopoverOpen(element)) element.hidePopover();
  } catch {
    /* Já estava fechado. */
  }
}

/** Abre um <dialog> modal (o jsdom não tem showModal; aí só marca como aberto). */
export function showDialog(dialog: HTMLDialogElement) {
  if (dialog.open) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

export function closeDialog(dialog: HTMLDialogElement) {
  if (!dialog.open) return;
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}

export function isPopoverOpen(element: HTMLElement): boolean {
  try {
    return element.matches(':popover-open');
  } catch {
    return false;
  }
}

/** Navegação por setas entre os botões de um menu. */
export function moveMenuFocus(menu: HTMLElement, event: KeyboardEvent) {
  const buttons = Array.from(
    menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
  ).filter((button) => button.offsetParent !== null || isPopoverOpen(menu));
  if (!buttons.length) return;
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
    buttons.length;
  buttons[next]?.focus();
}

const BLOCKS_IN_PARAGRAPH = 'p,ul,ol,blockquote,h1,h2,h3,h4,nav,hr,pre,section,div,table,figure';

/**
 * O Chrome cria listas dentro do parágrafo (<p><ul>…</ul></p>), o que não é HTML
 * válido e quebra os blocos seguintes. Tira os blocos de dentro dos parágrafos
 * e mantém o cursor onde estava.
 */
export function liftNestedBlocks(root: HTMLElement) {
  const paragraphs = Array.from(root.querySelectorAll('p')).filter((paragraph) =>
    Array.from(paragraph.children).some((child) => child.matches(BLOCKS_IN_PARAGRAPH)),
  );
  if (!paragraphs.length) return;
  const selection = document.getSelection();
  const saved =
    selection?.rangeCount && root.contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange()
      : null;
  const bounds = saved && {
    start: [saved.startContainer, saved.startOffset] as const,
    end: [saved.endContainer, saved.endOffset] as const,
  };
  // Do mais interno para o mais externo: um <p> aninhado sai antes do que o contém.
  for (const paragraph of paragraphs.reverse()) {
    const parent = paragraph.parentNode;
    if (!parent) continue;
    let run: HTMLParagraphElement | null = null;
    for (const child of Array.from(paragraph.childNodes)) {
      if (child instanceof HTMLElement && child.matches(BLOCKS_IN_PARAGRAPH)) {
        parent.insertBefore(child, paragraph);
        run = null;
      } else if (child.nodeType === Node.TEXT_NODE && !(child.textContent ?? '').trim()) {
        if (run) run.append(child);
        else child.remove();
      } else {
        if (!run) {
          run = document.createElement('p');
          parent.insertBefore(run, paragraph);
        }
        run.append(child);
      }
    }
    paragraph.remove();
  }
  if (!bounds || !bounds.start[0].isConnected || !bounds.end[0].isConnected) return;
  try {
    const range = document.createRange();
    range.setStart(...bounds.start);
    range.setEnd(...bounds.end);
    selectRange(range);
  } catch {
    // O ponto salvo deixou de existir; o navegador mantém o cursor que tiver.
  }
}

/* Histórico (desfazer e refazer) ------------------------------------------ */

/** Posição do cursor como caminho de índices a partir da área editável. */
export interface Bookmark {
  start: number[];
  end: number[];
  startOffset: number;
  endOffset: number;
}

interface Snapshot {
  html: string;
  caret: Bookmark | null;
}

function pathOf(editor: HTMLElement, start: Node): number[] {
  const result: number[] = [];
  let current: Node = start;
  while (current !== editor && current.parentNode) {
    result.unshift(Array.prototype.indexOf.call(current.parentNode.childNodes, current) as number);
    current = current.parentNode;
  }
  return result;
}

export function bookmarkOf(editor: HTMLElement, range: Range | null): Bookmark | null {
  if (!range) return null;
  return {
    start: pathOf(editor, range.startContainer),
    end: pathOf(editor, range.endContainer),
    startOffset: range.startOffset,
    endOffset: range.endOffset,
  };
}

/** Reconstrói o intervalo de um marcador; null se o caminho deixou de existir. */
export function rangeOf(editor: HTMLElement, saved: Bookmark | null): Range | null {
  if (!saved) return null;
  try {
    const find = (path: number[]) =>
      path.reduce<Node>((current, index) => {
        const next = current.childNodes[index];
        if (!next) throw new Error('caminho');
        return next;
      }, editor);
    const range = document.createRange();
    range.setStart(find(saved.start), saved.startOffset);
    range.setEnd(find(saved.end), saved.endOffset);
    return range;
  } catch {
    return null;
  }
}

/** Pilha de fotos do documento (até 100), como no editor.js do MorseJs. */
export class EditorHistory {
  private entries: Snapshot[] = [];
  private index = -1;

  /** Grava uma foto se o HTML mudou. Devolve true quando gravou. */
  record(html: string, caret: Bookmark | null): boolean {
    if (this.entries[this.index]?.html === html) return false;
    this.entries.splice(this.index + 1);
    this.entries.push({ html, caret });
    if (this.entries.length > 100) this.entries.shift();
    this.index = this.entries.length - 1;
    return true;
  }

  /** Atualiza o cursor da foto atual (o ponto para onde desfazer volta). */
  setCaret(caret: Bookmark | null) {
    const current = this.entries[this.index];
    if (current) current.caret = caret;
  }

  /** Anda no histórico; devolve a foto de destino ou null. */
  travel(delta: number): Snapshot | null {
    const next = this.entries[this.index + delta];
    if (!next) return null;
    this.index += delta;
    return next;
  }

  canUndo() {
    return this.index > 0;
  }

  canRedo() {
    return this.index < this.entries.length - 1;
  }

  clear() {
    this.entries = [];
    this.index = -1;
  }
}

/** Elemento que o próprio editor criou; a falta dele é um erro de programação. */
export function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`forum-doc: ${what} ausente`);
  return value;
}
