import { createForumDocumentEditor, type ForumEditorController, type ForumEditorOptions } from '../src/index';

export interface Mounted {
  host: HTMLDivElement;
  controller: ForumEditorController;
  changes: string[];
}

/** Cria um editor num elemento novo do documento. */
export function mount(options: Partial<ForumEditorOptions> = {}): Mounted {
  const host = document.createElement('div');
  document.body.append(host);
  const changes: string[] = [];
  const controller = createForumDocumentEditor(host, {
    id: `editor-${crypto.randomUUID()}`,
    ariaLabel: 'Conteúdo',
    placeholder: 'Escreva…',
    onChange: (value) => changes.push(value),
    ...options,
  });
  return { host, controller, changes };
}

/** Põe o cursor num ponto de um nó de texto. */
export function caretAt(node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function textNode(root: ParentNode, text: string): Text {
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const current = walker.currentNode as Text;
    if (current.data === text) return current;
  }
  throw new Error(`texto não encontrado: ${text}`);
}

export function press(target: Element, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}
