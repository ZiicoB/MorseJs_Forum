import { createHighlighter, bundledLanguagesInfo } from 'shiki';

const dialog = document.querySelector('#code-dialog');
const form = document.querySelector('#code-form');
const language = document.querySelector('#code-language');
const theme = document.querySelector('#code-theme');
const input = document.querySelector('#code-input');
const submit = document.querySelector('#code-submit');
const error = document.querySelector('#code-error');
const editor = document.querySelector('#editor');
let target = null;
let insertionRange = null;
let highlighterPromise;
let busy = false;

for (const item of [{id: 'text', name: 'Texto simples'}, ...bundledLanguagesInfo].sort((a,b) => a.name.localeCompare(b.name))) {
  language.add(new Option(item.name, item.id));
}
language.value = 'javascript';

function openDialog(card = null) {
  target = card;
  const selection = getSelection();
  insertionRange = selection.rangeCount && editor.contains(selection.anchorNode)
    ? selection.getRangeAt(0).cloneRange() : null;
  input.value = card ? card.querySelector('code').textContent : '';
  if (card) {
    language.value = card.dataset.language;
    theme.value = card.dataset.theme;
  }
  submit.textContent = card ? 'Salvar Código' : 'Inserir Código';
  document.querySelector('#code-dialog-title').textContent = card ? '〈 〉 Editar Bloco de Código' : '〈 〉 Inserir Bloco de Código';
  error.textContent = '';
  dialog.showModal();
  input.focus();
}
function closeDialog() {
  if (busy) return;
  dialog.close();
  editor.focus();
  if (insertionRange) {
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(insertionRange);
  }
}
document.querySelector('#code-block').addEventListener('click', () => openDialog());
document.querySelector('#code-close').onclick = closeDialog;
document.querySelector('#code-cancel').onclick = closeDialog;
dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
input.addEventListener('keydown', event => {
  if (event.key === 'Tab') {
    event.preventDefault();
    input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end');
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !input.value.trim()) return;
  busy = true;
  submit.disabled = true;
  submit.textContent = 'Formatando…';
  error.textContent = '';
  const code = input.value;
  const lang = language.value;
  const selectedTheme = theme.value;
  try {
    highlighterPromise ||= createHighlighter({ themes: ['one-dark-pro', 'vitesse-dark'], langs: [] })
      .catch(reason => { highlighterPromise = null; throw reason; });
    const highlighter = await highlighterPromise;
    if (lang !== 'text') await highlighter.loadLanguage(lang);
    const card = document.createElement('div');
    card.className = 'code-card';
    card.contentEditable = 'false';
    card.dataset.language = lang;
    card.dataset.theme = selectedTheme;
    const bar = document.createElement('div');
    bar.className = 'code-bar';
    const label = document.createElement('span');
    label.textContent = 'Linguagem: ';
    const name = document.createElement('strong');
    name.textContent = language.selectedOptions[0].textContent;
    label.append(name);
    const actions = document.createElement('div');
    actions.className = 'code-actions';
    for (const [action, text] of [['edit','Editar'], ['copy','▢ Copiar']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.codeAction = action;
      button.textContent = text;
      actions.append(button);
    }
    bar.append(label, actions);
    card.append(bar);
    card.insertAdjacentHTML('beforeend', highlighter.codeToHtml(code, {lang, theme: selectedTheme}));
    dialog.close();
    editor.focus();
    window.editorAPI.beforeChange();
    if (target && editor.contains(target)) {
      target.replaceWith(card);
    } else {
      const range = insertionRange || document.createRange();
      if (!insertionRange) { range.selectNodeContents(editor); range.collapse(false); }
      editor.focus();
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      document.execCommand('insertHTML', false, card.outerHTML + '<p><br></p>');
    }
    window.editorAPI.commit();
    editor.dispatchEvent(new Event('input', {bubbles: true}));
    dialog.close();
    editor.focus();
  } catch (reason) {
    console.error(reason);
    error.textContent = 'Não foi possível formatar o código. Seu texto foi preservado. Tente novamente.';
  } finally {
    busy = false;
    submit.disabled = false;
    submit.textContent = target ? 'Salvar Código' : 'Inserir Código';
  }
});
editor.addEventListener('click', async event => {
  const button = event.target.closest('[data-code-action]');
  if (!button) return;
  const card = button.closest('.code-card');
  if (button.dataset.codeAction === 'edit') { openDialog(card); return; }
  try {
    await navigator.clipboard.writeText(card.querySelector('code').textContent);
    button.textContent = 'Copiado!';
  } catch {
    button.textContent = 'Falha ao copiar';
  }
  setTimeout(() => { button.textContent = '▢ Copiar'; }, 1800);
});
