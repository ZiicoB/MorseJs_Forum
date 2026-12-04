import { StrictMode, createRef } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ForumDocumentEditor } from '../src/react';
import type { ForumEditorController } from '../src/index';

afterEach(() => {
  document.body.replaceChildren();
});

describe('ForumDocumentEditor', () => {
  it('cria um editor só, expõe o controlador e chama sempre o onChange mais recente', () => {
    const ref = createRef<ForumEditorController>();
    const calls: string[] = [];
    const view = render(
      <StrictMode>
        <ForumDocumentEditor
          ref={ref}
          id="corpo"
          ariaLabel="Conteúdo"
          placeholder="Escreva…"
          initialValue="olá"
          onChange={(value) => calls.push(`a:${value}`)}
        />
      </StrictMode>,
    );
    // No modo estrito o React monta, desmonta e monta de novo: sobra um editor.
    expect(view.container.querySelectorAll('.forum-doc')).toHaveLength(1);
    expect(ref.current?.getValue()).toBe('olá');

    view.rerender(
      <StrictMode>
        <ForumDocumentEditor
          ref={ref}
          id="corpo"
          ariaLabel="Conteúdo"
          placeholder="Escreva…"
          initialValue="olá"
          onChange={(value) => calls.push(`b:${value}`)}
        />
      </StrictMode>,
    );
    act(() => ref.current?.setValue('novo'));
    expect(calls.at(-1)).toBe('b:novo');
    expect(view.container.querySelectorAll('.forum-doc')).toHaveLength(1);

    view.unmount();
    expect(document.querySelector('.forum-doc')).toBeNull();
  });
});
