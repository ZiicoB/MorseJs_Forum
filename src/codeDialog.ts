import { CODE_THEMES, codeLanguages, isCodeTheme, normalizeCodeLanguage } from './codeHighlighter';
import { closeDialog, node, showDialog, type EditorCore } from './core';
import { DEFAULT_CODE_THEME } from './format/rules';
import { iconMarkup } from './icons';

/**
 * Janela "Inserir Bloco de Código", igual à do chat do TottemCamp: linguagem de
 * programação, tema visual (Shiki) e o código. Usada quando o app não passa
 * `onRequestCode`. Devolve o mesmo formato da janela do chat: "```linguagem\ncódigo\n```",
 * ou "```linguagem:tema\n…" quando o tema não é o padrão.
 *
 * Teclas: Tab escreve dois espaços, Ctrl+Enter (⌘+Enter) insere e Esc fecha.
 */
export function setupCodeDialog(core: EditorCore, submit: (markdown: string) => void, cancel: () => void) {
  const { root, signal, t } = core;
  const on = { signal };
  const id = crypto.randomUUID();
  const dialog = node('dialog', {
    class: 'forum-doc__dialog forum-doc__code-dialog',
    'aria-labelledby': `forum-doc-code-title-${id}`,
  });
  const form = node('form');

  const header = node('header', { class: 'forum-doc__code-head' });
  const title = node('span', { class: 'forum-doc__code-title' });
  title.innerHTML = iconMarkup('code');
  title.append(node('h2', { id: `forum-doc-code-title-${id}` }, t('Inserir Bloco de Código')));
  const closeButton = node('button', { type: 'button', class: 'forum-doc__code-close', 'aria-label': t('Fechar') });
  closeButton.innerHTML = iconMarkup('close');
  header.append(title, closeButton);

  const language = node('select', { id: `forum-doc-code-language-${id}` });
  for (const option of codeLanguages(t)) language.append(node('option', { value: option.id }, option.name));
  const theme = node('select', { id: `forum-doc-code-theme-${id}` });
  for (const option of CODE_THEMES) theme.append(node('option', { value: option.id }, option.name));
  const field = (control: HTMLElement, text: string, grow = false) => {
    const wrap = node('div', {
      class: grow ? 'forum-doc__code-field forum-doc__code-field--grow' : 'forum-doc__code-field',
    });
    wrap.append(node('label', { for: control.id, class: 'forum-doc__code-label' }, text), control);
    return wrap;
  };
  const row = node('div', { class: 'forum-doc__code-row' });
  row.append(field(language, t('Linguagem de Programação')), field(theme, t('Tema Visual (Shiki)')));

  const code = node('textarea', {
    id: `forum-doc-code-text-${id}`,
    placeholder: t('Cole ou digite seu código aqui...'),
    spellcheck: 'false',
  });

  const actions = node('div', { class: 'forum-doc__dialog-actions' });
  const cancelButton = node('button', { type: 'button' }, t('Cancelar'));
  const confirmButton = node('button', { type: 'submit', class: 'forum-doc__primary' }, t('Inserir Código'));
  actions.append(cancelButton, confirmButton);

  const body = node('div', { class: 'forum-doc__code-body' });
  body.append(row, field(code, t('Código ou Texto'), true));
  form.append(header, body, actions);
  dialog.append(form);
  root.append(dialog);

  // Como no chat: um bloco novo abre com a linguagem e o tema da última vez.
  let lastLanguage = 'javascript';
  let lastTheme = DEFAULT_CODE_THEME;

  const syncConfirm = () => {
    confirmButton.disabled = !code.value.trim();
  };
  /** Um bloco antigo com linguagem fora da lista ganha a opção dela, para não trocá-la. */
  const selectLanguage = (value: string) => {
    const normalized = normalizeCodeLanguage(value);
    language.querySelector('[data-extra]')?.remove();
    if (![...language.options].some((option) => option.value === normalized)) {
      language.append(node('option', { value: normalized, 'data-extra': '' }, normalized.toUpperCase()));
    }
    language.value = normalized;
  };

  function open(seed: string, existing: { language: string; theme: string } | null) {
    selectLanguage(existing?.language ?? lastLanguage);
    theme.value = existing && isCodeTheme(existing.theme) ? existing.theme : lastTheme;
    code.value = seed;
    syncConfirm();
    showDialog(dialog);
    code.focus();
  }
  const close = () => {
    closeDialog(dialog);
    cancel();
  };
  cancelButton.addEventListener('click', close, on);
  closeButton.addEventListener('click', close, on);
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      close();
    },
    on,
  );
  code.addEventListener('input', syncConfirm, on);
  code.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        form.requestSubmit();
        return;
      }
      // Tab escreve recuo dentro do código; Shift+Tab e Esc continuam saindo.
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
      const text = code.value.replace(/\r\n?/g, '\n').trim();
      if (!text) return;
      lastLanguage = language.value;
      lastTheme = theme.value;
      closeDialog(dialog);
      const head = theme.value === DEFAULT_CODE_THEME ? language.value : `${language.value}:${theme.value}`;
      submit('```' + head + '\n' + text + '\n```');
    },
    on,
  );
  return { open, isOpen: () => dialog.open };
}
