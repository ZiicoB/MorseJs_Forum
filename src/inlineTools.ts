import { elementOf, isEditableArea, selectRange } from './core';
import type { Translate } from './i18n';

export type SpoilerType = 'spoiler' | 'sensivel' | '18plus';

const SPOILER = '[data-spoiler="true"]';

function rangeIn(root: HTMLElement): Range | null {
  const selection = document.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return root.contains(range.commonAncestorContainer) ? range : null;
}

/**
 * Liga e desliga o conteúdo oculto na seleção (mesmo comportamento do
 * `toggleComposerSpoiler` do TottemCamp). Sem seleção, insere o rótulo do tipo.
 */
export function toggleSpoiler(root: HTMLElement, t: Translate, type: SpoilerType = 'spoiler'): boolean {
  const range = rangeIn(root);
  if (!range) return false;
  const existing = elementOf(range.commonAncestorContainer)?.closest<HTMLElement>(SPOILER);
  if (existing && root.contains(existing)) {
    if ((existing.dataset['spoilerType'] ?? 'spoiler') === type) {
      existing.replaceWith(...Array.from(existing.childNodes));
      return false;
    }
    existing.dataset['spoilerType'] = type;
    return true;
  }
  const wrapper = document.createElement('span');
  wrapper.dataset['spoiler'] = 'true';
  wrapper.dataset['spoilerType'] = type;
  if (range.collapsed) {
    wrapper.textContent = type === 'sensivel' ? t('Conteúdo sensível') : type === '18plus' ? t('Conteúdo +18') : t('Spoiler');
  } else {
    const fragment = range.extractContents();
    fragment.querySelectorAll(SPOILER).forEach((inner) => inner.replaceWith(...Array.from(inner.childNodes)));
    wrapper.append(fragment);
  }
  range.insertNode(wrapper);
  range.selectNodeContents(wrapper);
  selectRange(range);
  return true;
}

/** Endereços http(s):// e www. no texto; a pontuação final fica fora do link. */
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const TRAILING = /[.,;:!?)\]}»”’]+$/;

export function safeHref(href: string): string | null {
  try {
    const url = new URL(href);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.hostname.includes('.')
      ? url.href
      : null;
  } catch {
    return null;
  }
}

interface Match {
  start: number;
  end: number;
  value: string;
  href: string;
}

export function findUrls(text: string): Match[] {
  const found: Match[] = [];
  for (const match of text.matchAll(URL_PATTERN)) {
    let value = match[0];
    // Mantém um parêntese de fechamento que tem par dentro do endereço (Wikipédia).
    while (TRAILING.test(value)) {
      const last = value.at(-1);
      if (last === ')' && (value.match(/\(/g)?.length ?? 0) >= (value.match(/\)/g)?.length ?? 0)) break;
      value = value.slice(0, -1);
    }
    const href = safeHref(/^www\./i.test(value) ? `https://${value}` : value);
    if (!href || match.index === undefined) continue;
    found.push({ start: match.index, end: match.index + value.length, value, href });
  }
  return found;
}

/**
 * Transforma endereços digitados ou colados em links de verdade (substitui o
 * `linkifyComposer` do TottemCamp, que usa linkifyjs; aqui sem dependências, só
 * http(s):// e www.). Ignora texto dentro de link, código ou conteúdo oculto e mantém
 * o cursor. Com `onlyFinished`, o endereço que ainda está sendo digitado fica como está.
 */
export function linkify(root: HTMLElement, onlyFinished = true): boolean {
  const selection = document.getSelection();
  const inside = Boolean(selection?.rangeCount && root.contains(selection.anchorNode));
  const caret = inside && selection ? { node: selection.anchorNode, offset: selection.anchorOffset } : null;
  const endpoints =
    inside && selection?.anchorNode && selection.focusNode
      ? [
          { node: selection.anchorNode, offset: selection.anchorOffset },
          { node: selection.focusNode, offset: selection.focusOffset },
        ]
      : [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (current) => {
      const parent = current.parentElement;
      return !parent || !isEditableArea(parent) || parent.closest(`a, code, pre, ${SPOILER}`)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let changed = false;
  for (const text of nodes) {
    const data = text.data;
    const matches = findUrls(data).filter(
      (match) => !onlyFinished || caret?.node !== text || match.end < caret.offset,
    );
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    const mapSelection = (target: Node, start: number, end: number) => {
      for (const point of endpoints) {
        if (point.node === text && point.offset >= start && point.offset <= end) {
          point.node = target;
          point.offset -= start;
        }
      }
    };
    for (const match of matches) {
      const before = document.createTextNode(data.slice(offset, match.start));
      fragment.append(before);
      mapSelection(before, offset, match.start);
      const anchor = document.createElement('a');
      anchor.href = match.href;
      const label = document.createTextNode(match.value);
      anchor.append(label);
      mapSelection(label, match.start, match.end);
      fragment.append(anchor);
      offset = match.end;
    }
    const rest = document.createTextNode(data.slice(offset));
    fragment.append(rest);
    mapSelection(rest, offset, data.length);
    text.replaceWith(fragment);
    changed = true;
  }
  const [anchor, focus] = endpoints;
  if (changed && selection && anchor && focus) {
    try {
      selection.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
    } catch {
      /* O ponto deixou de existir. */
    }
  }
  return changed;
}
