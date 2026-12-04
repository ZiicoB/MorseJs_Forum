import { closeDialog, node, showDialog, type EditorCore } from './core';
import { DEFAULT_CODE_THEME, SAFE_CODE_OPTION } from './format/rules';

const LANGUAGES = ['text', 'javascript', 'typescript', 'html', 'css', 'json', 'python', 'java', 'csharp', 'cpp', 'go', 'rust', 'php', 'sql', 'bash'];

/**
 * Janela de código embutida, usada quando o app não passa `onRequestCode`: linguagem
 * e texto. Devolve o mesmo formato da janela do TottemCamp ("```linguagem\ncódigo\n```").
 */
export function setupCodeDialog(core: EditorCore, submit: (markdown: string) => void, cancel: () => void) {
  const { root, signal, t } = core;
  const on = { signal };
  const dialog = node('dialog', { class: 'forum-doc__dialog forum-doc__code-dialog', 'aria-label': t('Bloco de código') });
  const form = node('form');
  const listId = `forum-doc-languages-${crypto.randomUUID()}`;
  const language = node('input', { list: listId, spellcheck: 'false', autocomplete: 'off', maxlength: '64' });
  const list = node('datalist', { id: listId });
  for (const value of LANGUAGES) list.append(node('option', { value }));
  const languageLabel = node('label', {}, t('Linguagem'));
  languageLabel.append(language, list);
  const code = node('textarea', { rows: '10', spellcheck: 'false', required: '' });
  const codeLabel = node('label', {}, t('Código'));
  codeLabel.append(code);
  const error = node('p', { class: 'forum-doc__error', role: 'alert' });
  const actions = node('div', { class: 'forum-doc__dialog-actions' });
  const cancelButton = node('button', { type: 'button' }, t('Cancelar'));
  actions.append(cancelButton, node('button', { type: 'submit', class: 'forum-doc__primary' }, t('Inserir')));
  form.append(node('h2', {}, t('Bloco de código')), languageLabel, codeLabel, error, actions);
  dialog.append(form);
  root.append(dialog);

  let theme = DEFAULT_CODE_THEME;

  function open(seed: string, existing: { language: string; theme: string } | null) {
    language.value = existing?.language ?? 'text';
    theme = existing?.theme ?? DEFAULT_CODE_THEME;
    code.value = seed;
    error.textContent = '';
    showDialog(dialog);
    code.focus();
  }
  const close = () => {
    closeDialog(dialog);
    cancel();
  };
  cancelButton.addEventListener('click', close, on);
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      close();
    },
    on,
  );
  code.addEventListener(
    'keydown',
    (event) => {
      // Tab escreve recuo dentro do código; Esc continua fechando a janela.
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end');
    },
    on,
  );
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const name = language.value.trim().toLowerCase() || 'text';
      if (!SAFE_CODE_OPTION.test(name)) {
        error.textContent = t('Use só letras, números, +, - ou _ no nome da linguagem.');
        return;
      }
      if (!code.value.trim()) {
        error.textContent = t('Escreva o código.');
        return;
      }
      closeDialog(dialog);
      const header = theme === DEFAULT_CODE_THEME ? name : `${name}:${theme}`;
      submit('```' + header + '\n' + code.value.replace(/\r\n?/g, '\n') + '\n```');
    },
    on,
  );
  return { open, isOpen: () => dialog.open };
}
