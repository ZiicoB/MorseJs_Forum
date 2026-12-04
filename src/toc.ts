import { closeDialog, node, showDialog, uid, type EditorCore } from './core';
import { defaultTocConfig, documentHeadings, parseTocConfig, tocEntries, type TocConfig } from './format/rules';

/** Sumário gerado a partir dos títulos H1–H4 (porte do toc.js do MorseJs). */
export function setupToc(core: EditorCore) {
  const { editor, root, signal, t } = core;
  const dialog = node('dialog', {
    class: 'forum-doc__dialog forum-doc__toc-dialog',
    'aria-label': t('Configurar sumário'),
  });
  root.append(dialog);
  let settings: TocConfig = defaultTocConfig();
  let editing: HTMLElement | null = null;
  let savedRange: Range | null = null;

  const headingElements = () =>
    Array.from(editor.querySelectorAll<HTMLElement>('h1,h2,h3,h4')).filter(
      (heading) => !heading.closest('.toc-block,.code-card') && heading.textContent?.trim(),
    );
  function identify() {
    const seen = new Set<string>();
    editor.querySelectorAll<HTMLElement>('[id]').forEach((element) => {
      if (seen.has(element.id)) element.id = uid('section');
      seen.add(element.id);
    });
    headingElements().forEach((heading) => {
      if (!heading.id) heading.id = uid('section');
    });
  }
  function content(config: TocConfig): DocumentFragment {
    const fragment = document.createDocumentFragment();
    fragment.append(node('strong', { class: 'toc-title' }, config.title || t('Sumário')));
    const list = node('ul', { class: 'toc-list' });
    const entries = tocEntries(documentHeadings(editor), config);
    for (const entry of entries) {
      const item = node('li');
      if (entry.depth) item.style.marginInlineStart = `${entry.depth * 18}px`;
      item.append(node('a', { href: `#${entry.id}` }, entry.label));
      list.append(item);
    }
    if (!entries.length)
      list.append(node('li', {}, t('Adicione títulos ao documento para preencher este sumário.')));
    fragment.append(list);
    return fragment;
  }

  function refresh() {
    identify();
    editor.querySelectorAll<HTMLElement>('.toc-block').forEach((toc) => {
      const config = parseTocConfig(toc.dataset.toc);
      if (!config) return;
      const container = node('div');
      container.append(content(config));
      container.append(
        node(
          'button',
          { type: 'button', 'data-editor-ui': '', class: 'toc-edit', 'aria-label': t('Editar sumário') },
          t('Editar sumário'),
        ),
      );
      if (toc.innerHTML !== container.innerHTML) toc.innerHTML = container.innerHTML;
    });
  }

  function actions(
    backLabel: string | null,
    back: (() => void) | null,
    nextLabel: string,
    next: () => void,
  ) {
    const bar = node('div', { class: 'forum-doc__dialog-actions' });
    const cancel = node('button', { type: 'button' }, t('Cancelar'));
    cancel.addEventListener('click', () => {
      closeDialog(dialog);
      core.setSaved(savedRange);
      core.restore();
    });
    bar.append(cancel);
    if (backLabel && back) {
      const button = node('button', { type: 'button' }, backLabel);
      button.addEventListener('click', back);
      bar.append(button);
    }
    const confirm = node('button', { type: 'button', class: 'forum-doc__primary' }, nextLabel);
    confirm.addEventListener('click', next);
    bar.append(confirm);
    dialog.append(bar);
    return confirm;
  }

  function introduction() {
    dialog.replaceChildren(
      node('h2', {}, t('Como funciona o sumário')),
      node(
        'p',
        {},
        t('O sumário reúne os títulos H1, H2, H3 e H4 do documento. Cada item é um link que leva à seção correspondente.'),
      ),
      node(
        'p',
        {},
        t('Os itens acompanham as alterações dos títulos. Na próxima etapa você escolhe os níveis, os títulos incluídos e a apresentação.'),
      ),
    );
    actions(null, null, t('Próximo'), configure).focus();
  }

  function configure() {
    dialog.replaceChildren(node('h2', {}, t('Organizar sumário')));
    const titleLabel = node('label', {}, t('Título do sumário'));
    const titleInput = node('input', { maxlength: '120' });
    titleInput.value = settings.title;
    titleLabel.append(titleInput);
    dialog.append(titleLabel);
    const levels = node('fieldset');
    levels.append(node('legend', {}, t('Níveis incluídos')));
    for (let level = 1; level <= 4; level++) {
      const label = node('label');
      const check = node('input', { type: 'checkbox' });
      check.checked = settings.levels.includes(level);
      check.addEventListener('change', () => {
        settings.levels = check.checked
          ? [...settings.levels, level].sort()
          : settings.levels.filter((value) => value !== level);
        update();
      });
      label.append(check, ` H${level}`);
      levels.append(label);
    }
    dialog.append(levels);
    const toggles: Array<['hierarchy' | 'numbered', string]> = [
      ['hierarchy', t('Mostrar hierarquia')],
      ['numbered', t('Numerar itens')],
    ];
    for (const [key, text] of toggles) {
      const label = node('label');
      const check = node('input', { type: 'checkbox' });
      check.checked = settings[key];
      check.addEventListener('change', () => {
        settings[key] = check.checked;
        update();
      });
      label.append(check, ` ${text}`);
      dialog.append(label);
    }
    const choices = node('fieldset', { class: 'forum-doc__toc-choices' });
    choices.append(node('legend', {}, t('Títulos do documento')));
    headingElements().forEach((heading) => {
      const label = node('label');
      const check = node('input', { type: 'checkbox', 'data-level': heading.tagName.slice(1) });
      check.checked = !settings.excluded.includes(heading.id);
      check.addEventListener('change', () => {
        settings.excluded = check.checked
          ? settings.excluded.filter((id) => id !== heading.id)
          : [...settings.excluded, heading.id];
        update();
      });
      label.append(check, ` ${heading.tagName} — ${heading.textContent?.trim() ?? ''}`);
      choices.append(label);
    });
    if (!headingElements().length)
      choices.append(node('p', {}, t('Crie pelo menos um título H1–H4 no editor antes de inserir o sumário.')));
    dialog.append(choices);
    dialog.append(node('h3', {}, t('Prévia')));
    const preview = node('div', { class: 'forum-doc__toc-preview' });
    dialog.append(preview);
    const hasEntries = () => tocEntries(documentHeadings(editor), settings).length > 0;
    const confirm = actions(
      t('Voltar'),
      introduction,
      editing ? t('Aplicar') : t('Inserir sumário'),
      () => {
        if (!hasEntries()) return;
        closeDialog(dialog);
        core.setSaved(savedRange);
        if (editing?.isConnected) {
          core.beforeChange();
          editing.dataset.toc = JSON.stringify(settings);
          core.commit();
          core.restore();
        } else {
          core.insert(
            node('nav', {
              class: 'toc-block',
              contenteditable: 'false',
              'aria-label': t('Sumário do documento'),
              'data-toc': JSON.stringify(settings),
            }),
          );
        }
      },
    );
    function update() {
      settings.title = titleInput.value.slice(0, 120);
      choices
        .querySelectorAll<HTMLInputElement>('input')
        .forEach((check) => (check.disabled = !settings.levels.includes(Number(check.dataset.level))));
      preview.replaceChildren(content(settings));
      confirm.disabled = !hasEntries();
    }
    titleInput.addEventListener('input', update);
    update();
    titleInput.focus();
  }

  function open(toc: HTMLElement | null = null) {
    core.remember();
    savedRange = core.saved()?.cloneRange() ?? null;
    editing = toc;
    identify();
    settings = { ...defaultTocConfig(), ...(toc ? parseTocConfig(toc.dataset.toc) : null) };
    introduction();
    showDialog(dialog);
  }

  dialog.addEventListener(
    'cancel',
    () => {
      core.setSaved(savedRange);
      core.restore();
    },
    { signal },
  );
  editor.addEventListener(
    'click',
    (event) => {
      const target = event.target as HTMLElement;
      const edit = target.closest<HTMLElement>('.toc-edit');
      if (edit) {
        event.preventDefault();
        open(edit.closest<HTMLElement>('.toc-block'));
        return;
      }
      const link = target.closest<HTMLAnchorElement>('.toc-block a');
      if (!link) return;
      event.preventDefault();
      const id = link.getAttribute('href')?.slice(1) ?? '';
      const heading = Array.from(editor.querySelectorAll<HTMLElement>('[id]')).find(
        (element) => element.id === id,
      );
      if (!heading) return;
      for (let parent = heading.parentElement; parent && parent !== editor; parent = parent.parentElement) {
        if (parent.classList.contains('fold-body')) {
          parent.hidden = false;
          const toggle = parent.parentElement?.querySelector('.fold-toggle');
          toggle?.setAttribute('aria-expanded', 'true');
        }
      }
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    { signal },
  );
  editor.addEventListener('input', () => queueMicrotask(refresh), { signal });

  return { open, refresh };
}
