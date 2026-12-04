import { elementOf, node, selectRange, type EditorCore } from './core';
import type { Translate } from './i18n';

/** Caixa de marcação de um item da lista de tarefas (controle do editor, não gravado). */
export function taskCheckbox(t: Translate, checked = false): HTMLButtonElement {
  const button = node('button', {
    type: 'button',
    contenteditable: 'false',
    role: 'checkbox',
    'aria-label': t('Concluir tarefa'),
    'aria-checked': String(checked),
    class: 'task-check',
  });
  button.textContent = checked ? '✓' : '';
  return button;
}

/** Lista de tarefas (porte do inline-tools.js do MorseJs). */
export function setupTasks(core: EditorCore) {
  const { editor, signal, t } = core;

  function refresh() {
    editor.querySelectorAll<HTMLLIElement>('.task-list > li').forEach((li) => {
      const checks = Array.from(li.querySelectorAll(':scope > .task-check'));
      if (checks.length === 1 && li.firstChild === checks[0]) return;
      const checked = checks.some((check) => check.getAttribute('aria-checked') === 'true');
      checks.forEach((check) => check.remove());
      li.prepend(taskCheckbox(t, checked));
    });
  }

  function insertTaskList() {
    core.command('insertUnorderedList');
    const list = elementOf(core.currentRange()?.startContainer)?.closest('ul');
    if (!list) return;
    core.beforeChange();
    list.classList.add('task-list');
    Array.from(list.children).forEach((li) => {
      if (!li.querySelector(':scope > .task-check')) li.prepend(taskCheckbox(t));
    });
    const li = elementOf(core.currentRange()?.startContainer)?.closest('li') ?? list.firstElementChild;
    if (li) {
      const range = document.createRange();
      range.setStart(li, Math.min(1, li.childNodes.length));
      range.collapse(true);
      selectRange(range);
    }
    core.remember();
    core.commit();
  }

  editor.addEventListener(
    'click',
    (event) => {
      const box = elementOf(event.target as Node)?.closest('.task-check');
      if (!box) return;
      event.preventDefault();
      core.beforeChange();
      const checked = box.getAttribute('aria-checked') !== 'true';
      box.setAttribute('aria-checked', String(checked));
      box.textContent = checked ? '✓' : '';
      core.commit();
    },
    { signal },
  );
  editor.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || core.slashOpen()) return;
      const range = core.currentRange();
      const li = elementOf(range?.startContainer)?.closest<HTMLLIElement>('.task-list > li');
      if (!range || !li || elementOf(event.target as Node)?.closest('.task-check')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      core.beforeChange();
      range.deleteContents();
      const rest = document.createRange();
      rest.selectNodeContents(li);
      rest.setStart(range.startContainer, range.startOffset);
      const tail = rest.extractContents();
      tail.querySelectorAll('.task-check').forEach((check) => check.remove());
      if (!li.querySelector(':scope > .task-check')) li.prepend(taskCheckbox(t));
      const next = node('li');
      next.append(taskCheckbox(t), tail);
      if (!next.textContent?.trim() && !next.querySelector('br')) next.append(node('br'));
      const content = li.cloneNode(true) as HTMLElement;
      content.querySelectorAll('.task-check').forEach((check) => check.remove());
      const list = li.parentElement;
      if (!content.textContent?.trim() && !next.textContent?.trim() && list) {
        // Enter num item vazio sai da lista.
        const after = node('p');
        after.append(node('br'));
        list.after(after);
        li.remove();
        if (!list.children.length) list.remove();
        core.caret(after);
      } else {
        li.after(next);
        const caret = document.createRange();
        caret.setStart(next, 1);
        caret.collapse(true);
        selectRange(caret);
        core.remember();
      }
      core.commit();
    },
    { capture: true, signal },
  );

  return { refresh, insertTaskList };
}
