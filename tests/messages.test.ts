/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT_COLORS, MESSAGES } from '../src/index';

// Código-fonte da biblioteca como texto (o Vite lê os arquivos na hora do teste).
const raw = import.meta.glob<string>(['../src/**/*.ts', '../src/**/*.tsx', '!../src/messages.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const sources = Object.entries(raw).map(([file, text]) => ({ file: file.replace('../src/', ''), text }));

describe('MESSAGES', () => {
  it('tem todas as frases da interface e nenhuma sobrando', () => {
    expect(sources.length).toBeGreaterThan(15);
    const used = new Set<string>(DEFAULT_TEXT_COLORS.map((color) => color.label));
    for (const { text } of sources) for (const match of text.matchAll(/\bt\(\s*'([^']+)'/g)) if (match[1]) used.add(match[1]);

    const known = new Set(MESSAGES);
    const missing = [...used].filter((text) => !known.has(text));
    const stale = MESSAGES.filter((text) => !used.has(text));
    expect(missing, 'frases fora de MESSAGES (rode npm run messages)').toEqual([]);
    expect(stale, 'frases que não são mais usadas (rode npm run messages)').toEqual([]);
    expect(known.size, 'frases repetidas').toBe(MESSAGES.length);
    expect(Object.isFrozen(MESSAGES)).toBe(true);
  });

  it('toda chamada de tradução usa um texto fixo (exceto os rótulos de cor)', () => {
    const dynamic = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/\bt\(\s*([^'\s)][^)]*)\)/g)].map((match) => `${file}: t(${match[1] ?? ''})`),
    );
    expect(dynamic).toEqual([expect.stringMatching(/engine\.ts: t\(color\.label\)$/)]);
  });

  it('nenhum texto visível escapa da tradução', async () => {
    const { createForumDocumentEditor } = await import('../src/index');
    const host = document.createElement('div');
    document.body.append(host);
    const seen: string[] = [];
    const controller = createForumDocumentEditor(host, {
      id: 'mensagens',
      ariaLabel: 'Conteúdo',
      placeholder: 'Escreva…',
      onChange: () => {},
      onPrepareMedia: () => Promise.resolve(crypto.randomUUID()),
      onRequestEmoji: () => {},
      onAnnotatedImage: () => Promise.resolve(crypto.randomUUID()),
      translate: (text, params) => {
        seen.push(text);
        return `«${text.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))}»`;
      },
    });
    const root = host.querySelector('.forum-doc');
    expect(root).not.toBeNull();
    const untranslated: string[] = [];
    const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const value = (walker.currentNode.textContent ?? '').trim();
      // Nomes de linguagem e de tema (JavaScript, One Dark Pro…) são nomes próprios, como no chat.
      const option = walker.currentNode.parentElement?.closest('.forum-doc__code-dialog option');
      if (option && option.getAttribute('value') !== 'text') continue;
      if (value && !/^«[\s\S]*»$/.test(value) && !/^[\d%#.,/:\s+-]*$|^H\d$|^[^\p{L}]+$/u.test(value)) untranslated.push(value);
    }
    root?.querySelectorAll('[aria-label],[data-tooltip],[placeholder]').forEach((element) => {
      for (const name of ['aria-label', 'data-tooltip', 'placeholder']) {
        const value = element.getAttribute(name);
        if (!value || value === 'Conteúdo' || value === 'Escreva…' || value === 'https://') continue;
        if (!/^«[\s\S]*»$/.test(value)) untranslated.push(`${name}=${value}`);
      }
    });
    expect(untranslated).toEqual([]);
    expect(seen.every((text) => MESSAGES.includes(text))).toBe(true);
    controller.destroy();
  });
});
