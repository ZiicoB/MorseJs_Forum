import { afterEach, describe, expect, it, vi } from 'vitest';
import { RICH_PREFIX } from '../src/index';
import { liftNestedBlocks } from '../src/core';
import { findUrls, linkify } from '../src/inlineTools';
import { observers } from './setup';
import { caretAt, mount, press, textNode } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('blocos dentro de parágrafo (Chrome)', () => {
  it('sobe listas e blocos de dentro do <p>, do mais interno para o mais externo', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>antes<ul><li>item</li></ul>depois</p><p><p><blockquote>q</blockquote></p></p>';
    // O parser do HTML já corrige <p><ul>; monta o aninhamento como o execCommand deixa.
    root.replaceChildren();
    const outer = document.createElement('p');
    const list = document.createElement('ul');
    list.innerHTML = '<li>item</li>';
    outer.append('antes', list, 'depois');
    const deep = document.createElement('p');
    const inner = document.createElement('p');
    const quote = document.createElement('blockquote');
    quote.textContent = 'q';
    inner.append(quote);
    deep.append(inner);
    root.append(outer, deep);
    document.body.append(root);
    caretAt(textNode(root, 'item'), 2);

    liftNestedBlocks(root);

    expect(root.innerHTML).toBe('<p>antes</p><ul><li>item</li></ul><p>depois</p><blockquote>q</blockquote>');
    const selection = document.getSelection();
    expect(selection?.anchorNode).toBe(textNode(root, 'item'));
    expect(selection?.anchorOffset).toBe(2);
  });
});

describe('Tab e Shift+Tab nas listas', () => {
  it('Tab aninha o item no anterior e Shift+Tab desfaz', () => {
    const { controller } = mount({ initialValue: `${RICH_PREFIX}<ul><li>um</li><li>dois</li><li>três</li></ul>` });
    const editor = controller.editor;
    caretAt(textNode(editor, 'dois'), 1);

    expect(press(editor, 'Tab').defaultPrevented).toBe(true);
    expect(controller.getValue()).toBe(`${RICH_PREFIX}<ul><li>um<ul><li>dois</li></ul></li><li>três</li></ul>`);
    // O cursor continua no mesmo ponto do texto.
    expect(document.getSelection()?.anchorNode).toBe(textNode(editor, 'dois'));
    expect(document.getSelection()?.anchorOffset).toBe(1);

    press(editor, 'Tab', { shiftKey: true });
    expect(controller.getValue()).toBe(`${RICH_PREFIX}<ul><li>um</li><li>dois</li><li>três</li></ul>`);
  });

  it('Shift+Tab no primeiro nível vira parágrafo e divide a lista', () => {
    const { controller } = mount({ initialValue: `${RICH_PREFIX}<ol><li>um</li><li>dois</li><li>três</li></ol>` });
    caretAt(textNode(controller.editor, 'dois'), 0);
    press(controller.editor, 'Tab', { shiftKey: true });
    expect(controller.getValue()).toBe(`${RICH_PREFIX}<ol><li>um</li></ol><p>dois</p><ol><li>três</li></ol>`);
  });

  it('Tab no primeiro item não sai do editor nem muda a lista', () => {
    const { controller } = mount({ initialValue: `${RICH_PREFIX}<ul><li>um</li></ul>` });
    caretAt(textNode(controller.editor, 'um'), 0);
    expect(press(controller.editor, 'Tab').defaultPrevented).toBe(true);
    expect(controller.getValue()).toBe(`${RICH_PREFIX}<ul><li>um</li></ul>`);
  });
});

describe('várias instâncias', () => {
  it('duas instâncias na mesma página não se misturam', () => {
    const first = mount({ initialValue: 'primeiro' });
    const second = mount({ initialValue: 'segundo', onPrepareMedia: () => Promise.resolve(crypto.randomUUID()) });

    expect(first.controller.getValue()).toBe('primeiro');
    expect(second.controller.getValue()).toBe('segundo');
    second.controller.setValue('mudou');
    expect(first.controller.getValue()).toBe('primeiro');
    expect(first.changes.at(-1)).toBe('primeiro');

    // Janelas e menus ficam dentro da raiz de cada editor.
    const firstRoot = first.host.querySelector('.forum-doc');
    const secondRoot = second.host.querySelector('.forum-doc');
    expect(firstRoot?.querySelectorAll('dialog').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('dialog').length).toBe(
      (firstRoot?.querySelectorAll('dialog').length ?? 0) + (secondRoot?.querySelectorAll('dialog').length ?? 0),
    );
    expect(document.body.children).toHaveLength(2);

    // Nenhum id repetido.
    const ids = Array.from(document.querySelectorAll('[id]'), (element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);

    // "Adicionar mídia" só aparece onde há onPrepareMedia.
    expect(first.host.querySelector('.forum-doc__toolbar [aria-label="Adicionar mídia"]')).toBeNull();
    expect(second.host.querySelector('.forum-doc__toolbar [aria-label="Adicionar mídia"]')).not.toBeNull();
  });

  it('sem onRequestEmoji não há botão de emoji', () => {
    const plain = mount();
    expect(plain.controller.emojiButton).toBeNull();
    const withEmoji = mount({ onRequestEmoji: () => {} });
    expect(withEmoji.controller.emojiButton).toBeInstanceOf(HTMLButtonElement);
  });

  it('usa a tradução da instância', () => {
    const { host } = mount({ translate: (text) => `[${text}]` });
    expect(host.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe('[Formatação do texto]');
  });
});

describe('destroy()', () => {
  it('remove o editor e todos os ouvintes', () => {
    const signals: AbortSignal[] = [];
    const missing: string[] = [];
    const original = EventTarget.prototype.addEventListener;
    vi.spyOn(EventTarget.prototype, 'addEventListener').mockImplementation(function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) {
      // Ouvintes do próprio AbortSignal (abort) e do <img> (error, once) não precisam de signal.
      if (!(this instanceof AbortSignal) && !(this instanceof HTMLImageElement)) {
        const signal = typeof options === 'object' ? options.signal : undefined;
        if (signal) signals.push(signal);
        else missing.push(`${(this as Node).nodeName ?? 'window'}:${type}`);
      }
      original.call(this, type, listener, options);
    });
    const resizeBefore = observers.resize.length;

    const { controller, host, changes } = mount({ initialValue: 'texto' });
    vi.restoreAllMocks();

    expect(missing).toEqual([]);
    expect(signals.length).toBeGreaterThan(20);
    const created = observers.resize.slice(resizeBefore);
    expect(created.length).toBeGreaterThan(0);

    controller.destroy();

    expect(host.childElementCount).toBe(0);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(created.every((observer) => observer.disconnected)).toBe(true);
    const count = changes.length;
    document.dispatchEvent(new Event('selectionchange'));
    document.body.click();
    expect(changes).toHaveLength(count);
    // Chamar de novo não quebra.
    expect(() => controller.destroy()).not.toThrow();
  });
});

describe('links automáticos', () => {
  it('reconhece http(s):// e www. e deixa a pontuação final de fora', () => {
    expect(findUrls('veja https://exemplo.com/a?b=1, e www.site.org.').map((match) => match.value)).toEqual([
      'https://exemplo.com/a?b=1',
      'www.site.org',
    ]);
    expect(findUrls('(https://pt.wikipedia.org/wiki/Teste_(desambiguação))')[0]?.value).toBe(
      'https://pt.wikipedia.org/wiki/Teste_(desambiguação)',
    );
    expect(findUrls('javascript:alert(1) ftp://x.com site.com/pagina')).toEqual([]);
  });

  it('não mexe no endereço que ainda está sendo digitado', () => {
    const root = document.createElement('p');
    root.textContent = 'abra https://exemplo.com';
    document.body.append(root);
    const text = root.firstChild as Text;
    caretAt(text, text.length);
    expect(linkify(root)).toBe(false);
    expect(linkify(root, false)).toBe(true);
    expect(root.innerHTML).toBe('abra <a href="https://exemplo.com/">https://exemplo.com</a>');
  });

  it('funciona no corpo do retrátil e nas células, mas não nas áreas fixas', () => {
    const { controller } = mount({
      initialValue:
        `${RICH_PREFIX}<details data-fold open><summary>Veja www.fixo.com aqui</summary><div><p>leia https://dentro.com/a hoje</p></div></details>` +
        '<table><tbody><tr><td><p>site www.celula.org fim</p></td></tr></tbody></table>',
    });
    linkify(controller.editor, false);
    const links = Array.from(controller.editor.querySelectorAll('a'), (anchor) => anchor.getAttribute('href'));
    expect(links).toContain('https://dentro.com/a');
    expect(links).toContain('https://www.celula.org/');
  });
});

describe('menu do botão direito', () => {
  it('abre com as ações de edição dentro do retrátil e da tabela', () => {
    const { controller, host } = mount({
      initialValue:
        `${RICH_PREFIX}<details data-fold open><summary>Mais</summary><div><p>dentro</p></div></details>` +
        '<table><tbody><tr><td><p>célula</p></td></tr></tbody></table>',
    });
    const menu = host.querySelector('.forum-doc__context-menu');
    for (const text of ['dentro', 'célula']) {
      const target = textNode(controller.editor, text).parentElement as HTMLElement;
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
      target.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(menu?.textContent).toContain('Selecionar tudo');
    }
  });

  it('Shift + botão direito deixa o menu do navegador', () => {
    const { controller } = mount({ initialValue: 'texto' });
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: true });
    textNode(controller.editor, 'texto').parentElement?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('blocos removidos pelos botões', () => {
  it('devolvem o cursor ao editor no lugar do bloco', () => {
    const card = crypto.randomUUID();
    const { controller } = mount({
      initialValue: `${RICH_PREFIX}<p>antes</p><figure data-card="${card}"></figure><p>depois</p>`,
      onPrepareMedia: () => Promise.resolve(crypto.randomUUID()),
    });
    const remove = controller.editor.querySelector<HTMLElement>('.media-card [data-media-action="delete"]');
    expect(remove).not.toBeNull();
    remove?.click();
    expect(controller.editor.querySelector('.media-card')).toBeNull();
    expect(document.activeElement).toBe(controller.editor);
    expect(document.getSelection()?.anchorNode).toBe(textNode(controller.editor, 'depois').parentElement);
    expect(document.getSelection()?.anchorOffset).toBe(0);
    // Sem formatação nenhuma, o valor volta a ser texto simples.
    expect(controller.getValue()).toBe('antes\ndepois');
  });
});

describe('cópia', () => {
  it('usa o comando antigo quando o navegador nega a área de transferência', async () => {
    const { copyText } = await import('../src/core');
    const host = document.createElement('div');
    document.body.append(host);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException('negado', 'NotAllowedError')) },
    });
    let copied = '';
    vi.spyOn(document, 'execCommand').mockImplementation((command) => {
      if (command === 'copy') copied = host.querySelector('textarea')?.value ?? '';
      return command === 'copy';
    });
    const controller = new AbortController();
    expect(await copyText(host, controller.signal, 'https://exemplo.com/a.png')).toBe(true);
    expect(copied).toBe('https://exemplo.com/a.png');
    expect(host.querySelector('textarea')).toBeNull();
    controller.abort();
  });
});

describe('bloco de código (igual ao do chat)', () => {
  const openDialog = (host: HTMLElement) => {
    host.querySelector<HTMLButtonElement>('.forum-doc__toolbar [aria-label="Bloco de código"]')?.click();
    const dialog = host.querySelector<HTMLDialogElement>('.forum-doc__code-dialog');
    if (!dialog) throw new Error('janela de código não encontrada');
    const [language, theme] = dialog.querySelectorAll('select');
    const code = dialog.querySelector('textarea');
    const confirm = dialog.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!language || !theme || !code || !confirm) throw new Error('campos da janela não encontrados');
    return { dialog, language, theme, code, confirm };
  };
  const type = (code: HTMLTextAreaElement, text: string) => {
    code.value = text;
    code.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('pede linguagem, tema e código, e só insere com código', () => {
    const { host, controller } = mount();
    const { dialog, language, theme, code, confirm } = openDialog(host);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')?.textContent).toBe('Inserir Bloco de Código');
    expect([...language.options].map((option) => option.value)).toEqual([
      'text', 'javascript', 'typescript', 'html', 'css', 'json', 'python', 'sql',
      'csharp', 'java', 'cpp', 'rust', 'go', 'markdown', 'bash',
    ]);
    expect([...theme.options].map((option) => option.textContent)).toEqual(['Vitesse Dark', 'One Dark Pro']);
    expect(language.value).toBe('javascript');
    expect(theme.value).toBe('vitesse-dark');
    expect(confirm.disabled).toBe(true);

    language.value = 'python';
    theme.value = 'one-dark-pro';
    type(code, '\n  print(1)\n\n');
    expect(confirm.disabled).toBe(false);
    press(code, 'Enter', { ctrlKey: true });

    expect(dialog.open).toBe(false);
    expect(controller.getValue()).toContain(
      '<pre data-language="python" data-theme="one-dark-pro"><code>print(1)</code></pre>',
    );
    const card = host.querySelector('.code-card');
    expect(card?.querySelector('.code-language')?.textContent).toBe('Linguagem: Python');
    expect(card?.getAttribute('aria-label')).toBe('Bloco de código Python');
  });

  it('Tab escreve recuo, Esc e o X fecham sem inserir', () => {
    const { host, controller } = mount();
    const { dialog, code } = openDialog(host);
    type(code, 'a');
    code.setSelectionRange(1, 1);
    press(code, 'Tab');
    expect(code.value).toBe('a  ');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(false);

    openDialog(host);
    dialog.querySelector<HTMLButtonElement>('.forum-doc__code-close')?.click();
    expect(dialog.open).toBe(false);
    expect(host.querySelector('.code-card')).toBeNull();
    expect(controller.getValue()).not.toContain('<pre');
  });

  it('Editar reabre com a linguagem e o tema do bloco; o próximo bloco lembra a última escolha', () => {
    const { host, controller } = mount();
    controller.setValue(
      RICH_PREFIX + '<pre data-language="ts" data-theme="one-dark-pro"><code>const a = 1;</code></pre>',
    );
    host.querySelector<HTMLButtonElement>('.code-card [data-code-action="edit"]')?.click();
    const dialog = host.querySelector<HTMLDialogElement>('.forum-doc__code-dialog');
    const [language, theme] = dialog?.querySelectorAll('select') ?? [];
    const code = dialog?.querySelector('textarea');
    expect(language?.value).toBe('typescript');
    expect(theme?.value).toBe('one-dark-pro');
    expect(code?.value).toBe('const a = 1;');
    if (code) type(code, 'const a = 2;');
    dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(host.querySelectorAll('.code-card')).toHaveLength(1);
    expect(controller.getValue()).toContain(
      '<pre data-language="typescript" data-theme="one-dark-pro"><code>const a = 2;</code></pre>',
    );

    const next = openDialog(host);
    expect(next.language.value).toBe('typescript');
    expect(next.theme.value).toBe('one-dark-pro');
  });

  it('mostra o código realçado pelo Shiki sem mudar o que é gravado', async () => {
    const { host, controller } = mount();
    const stored = RICH_PREFIX + '<pre data-language="javascript" data-theme="vitesse-dark"><code>const a = 1;</code></pre>';
    controller.setValue(stored);
    const card = host.querySelector<HTMLElement>('.code-card');
    await vi.waitFor(() => expect(card?.querySelector('.code-view pre.shiki span[style]')).not.toBeNull(), {
      timeout: 10000,
    });
    expect(card?.querySelector<HTMLElement>('.code-source')?.hidden).toBe(true);
    expect(card?.querySelector<HTMLElement>('.code-view')?.hidden).toBe(false);
    expect(controller.getValue()).toBe(stored);
  });

  it('Copiar troca para "Copiado!" por 2 segundos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      const { host, controller } = mount();
      controller.setValue(RICH_PREFIX + '<pre data-language="text"><code>x</code></pre>');
      const copy = host.querySelector<HTMLButtonElement>('.code-card [data-code-action="copy"]');
      copy?.click();
      await vi.waitFor(() => expect(copy?.textContent).toBe('Copiado!'));
      expect(writeText).toHaveBeenCalledWith('x');
      vi.advanceTimersByTime(2000);
      expect(copy?.textContent).toBe('Copiar');
    } finally {
      vi.useRealTimers();
    }
  });
});
