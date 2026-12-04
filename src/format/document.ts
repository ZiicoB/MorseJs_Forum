/**
 * Formato de documento das publicações do fórum.
 *
 * - `serializeDocument`: desenho do editor → texto gravado (texto simples ou
 *   `::tottem-rich::` + HTML da lista de permissões).
 * - `sanitizeDocumentHtml`: HTML gravado → só o HTML permitido.
 * - `hydrateDocument`: HTML permitido → desenho do editor (controles, alças).
 *
 * O editor desenha blocos com controles próprios (botões de recolher, alças de
 * tabela, barra do código); a gravação lê esse desenho e guarda só o conteúdo.
 */
import {
  codeCard,
  ensureEditableEdges,
  foldBlock,
  linkCard,
  mediaCard,
  mediaRow,
  normalizeMediaRows,
  videoCard,
  wrapLooseText,
  type BlockContext,
} from '../blocks';
import { defaultTranslate, type Translate } from '../i18n';
import { setTableWidth, tableBlock } from '../tables';
import { taskCheckbox } from '../tasks';
import { emptyParagraph } from '../core';
import {
  DEFAULT_CODE_THEME,
  EDITOR_UI,
  RICH_PREFIX,
  SAFE_CARD_ID,
  SAFE_CODE_OPTION,
  SAFE_COLOR,
  SAFE_ID,
  SPOILER_TYPES,
  blockWidth,
  columnWidth,
  escapeDocumentHtml,
  linkKind,
  mediaAlignment,
  normalizeAlignment,
  normalizeDocumentColor,
  parseTocConfig,
  rowHeight,
  safeDocumentHref,
  videoSource,
} from './rules';

/**
 * Endereço do vídeo de um `<p>` que é só o link (texto igual ao endereço), ou null.
 * Só esse parágrafo pode ter `data-width` (extensão do formato).
 */
function videoParagraphHref(paragraph: HTMLElement): string | null {
  const anchor = paragraph.firstChild;
  if (paragraph.childNodes.length !== 1 || !(anchor instanceof HTMLAnchorElement) || anchor.children.length) return null;
  const href = safeDocumentHref(anchor.getAttribute('href'));
  return href && anchor.textContent === href && videoSource(href) ? href : null;
}

function videoParagraph(href: string, width: number | null, align: string | null): string {
  const safe = escapeDocumentHtml(href);
  return `<p${align ? ` data-align="${align}"` : ''}${width ? ` data-width="${width}"` : ''}><a href="${safe}">${safe}</a></p>`;
}

/* ------------------------------------------------------------------ */
/* Gravação: desenho do editor → HTML do documento                    */
/* ------------------------------------------------------------------ */

const INLINE_TAGS = new Set([
  'A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'SUP', 'SUB', 'SPAN', 'FONT', 'CODE', 'BR', 'IMG',
]);

function isInlineNode(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return true;
  return node instanceof HTMLElement && INLINE_TAGS.has(node.tagName);
}

function alignAttribute(element: HTMLElement): string {
  const align = normalizeAlignment(
    element.dataset['align'] ?? (element.style.textAlign || element.getAttribute('align')),
  );
  return align && align !== 'left' ? ` data-align="${align}"` : '';
}

function idAttribute(element: HTMLElement): string {
  return element.id && SAFE_ID.test(element.id) ? ` id="${element.id}"` : '';
}

function codeAttributes(element: HTMLElement): string {
  return (['language', 'theme'] as const)
    .map((key) => {
      const value = element.dataset[key];
      return value && SAFE_CODE_OPTION.test(value) ? ` data-${key}="${value}"` : '';
    })
    .join('');
}

/**
 * Atributos de uma imagem gravada, sempre nesta ordem: data-card, data-width, data-align,
 * data-row, data-spoiler e data-spoiler-type. Todos menos data-card são extensões do
 * formato (veja o README).
 */
function figureHtml(
  id: string,
  width: number | null,
  align: string | null,
  row: string | null,
  spoiler: string | null,
): string {
  return `<figure data-card="${id}"${width ? ` data-width="${width}"` : ''}${align ? ` data-align="${align}"` : ''}${
    row ? ` data-row="${row}"` : ''
  }${spoiler ? ` data-spoiler="true" data-spoiler-type="${spoiler}"` : ''}></figure>`;
}

function spoilerType(element: HTMLElement): string | null {
  if (element.dataset['spoiler'] !== 'true') return null;
  const type = element.dataset['spoilerType'] ?? '';
  return SPOILER_TYPES.has(type) ? type : 'spoiler';
}

class DocumentWriter {
  formatted = false;

  write(root: HTMLElement): string {
    return this.blocks(root);
  }

  /** Conteúdo de um contêiner de blocos: texto solto vira parágrafo, linha a linha. */
  private blocks(container: Node): string {
    let html = '';
    let run: Node[] = [];
    const flush = () => {
      if (!run.length) return;
      const lines: string[] = [''];
      for (const node of run) {
        if (node instanceof HTMLElement && node.tagName === 'BR') lines.push('');
        else lines[lines.length - 1] += this.node(node);
      }
      // Um <br> final só marca o fim da linha, não abre outra.
      if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
      html += lines.map((line) => `<p>${line || '<br>'}</p>`).join('');
      run = [];
    };
    for (const child of Array.from(container.childNodes)) {
      if (child instanceof HTMLElement && child.matches(EDITOR_UI)) continue;
      if (
        child.nodeType === Node.TEXT_NODE &&
        !(child.textContent ?? '').replace(/[\u200b\n\r\t]/g, '').length &&
        !run.length
      )
        continue;
      if (isInlineNode(child)) run.push(child);
      else {
        flush();
        html += this.node(child);
      }
    }
    flush();
    return html;
  }

  /** Conteúdo de um bloco de texto (parágrafo, título, célula, item). */
  private inline(container: Node): string {
    return Array.from(container.childNodes, (child) => this.node(child)).join('');
  }

  private node(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE)
      return escapeDocumentHtml((node.textContent ?? '').replace(/\u200b/g, ''));
    if (!(node instanceof HTMLElement)) return '';
    if (node.matches(EDITOR_UI)) return '';
    if (node instanceof HTMLImageElement)
      return node.dataset['emoji'] ? escapeDocumentHtml(node.dataset['emoji']) : '';
    if (node.dataset['mentionToken']) {
      this.formatted = true;
      return escapeDocumentHtml(node.dataset['mentionToken']);
    }
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') return '<br>';

    if (node.classList.contains('code-card') || tag === 'pre') {
      this.formatted = true;
      const pre = tag === 'pre' ? node : node.querySelector('pre');
      const source = node.classList.contains('code-card') ? node : pre;
      const code = (pre?.textContent ?? '').replace(/\u200b/g, '');
      return `<pre${source ? codeAttributes(source) : ''}><code>${escapeDocumentHtml(code)}</code></pre>`;
    }
    if (node.classList.contains('media-card') || tag === 'figure') {
      const id = node.dataset['card'];
      if (!id || !SAFE_CARD_ID.test(id)) return '';
      this.formatted = true;
      // A linha vale só com duas ou mais imagens; a primeira dita o alinhamento.
      const row = node.parentElement?.closest<HTMLElement>('.media-row');
      const rowId =
        row && row.querySelectorAll(':scope > .media-card').length > 1 && SAFE_CARD_ID.test(row.dataset['row'] ?? '')
          ? (row.dataset['row'] ?? null)
          : null;
      const align = mediaAlignment(
        (rowId ? row?.querySelector<HTMLElement>(':scope > .media-card')?.dataset['mediaAlign'] : undefined) ??
          node.dataset['mediaAlign'] ??
          node.dataset['align'],
      );
      return figureHtml(id, blockWidth(node.dataset['width']), align, rowId, spoilerType(node));
    }
    if (node.classList.contains('video-card')) {
      const href = safeDocumentHref(node.dataset['href']);
      if (!href) return '';
      this.formatted = true;
      return videoParagraph(href, blockWidth(node.dataset['width']), mediaAlignment(node.dataset['mediaAlign']));
    }
    if (node.classList.contains('link-card')) {
      const href = safeDocumentHref(node.dataset['href']);
      if (!href) return '';
      this.formatted = true;
      const safe = escapeDocumentHtml(href);
      return `<p><a href="${safe}">${safe}</a></p>`;
    }
    if (node.classList.contains('fold')) {
      this.formatted = true;
      const title = node.querySelector<HTMLElement>(':scope > .fold-head > .fold-title');
      const body = node.querySelector<HTMLElement>(':scope > .fold-body');
      return `<details data-fold${body?.hidden ? '' : ' open'}><summary>${
        title ? this.inline(title) : ''
      }</summary><div>${body ? this.blocks(body) : ''}</div></details>`;
    }
    if (node.classList.contains('table-block') || tag === 'table') {
      this.formatted = true;
      const table = node instanceof HTMLTableElement ? node : node.querySelector('table');
      if (!table) return '';
      const rows = Array.from(table.rows, (row, index) => {
        const cells = Array.from(row.cells, (cell) => {
          const cellTag = cell.tagName === 'TH' ? 'th' : 'td';
          const color = normalizeDocumentColor(cell.dataset['color'] ?? cell.style.color);
          const colorAttribute = color ? ` data-color="${color}"` : '';
          // A largura das colunas vai só na primeira linha (tabela de layout fixo).
          const width =
            index === 0
              ? columnWidth(cell.dataset['width'] ?? (cell.style.width.endsWith('%') ? cell.style.width : ''))
              : null;
          const widthAttribute = width ? ` data-width="${width}"` : '';
          return `<${cellTag}${alignAttribute(cell)}${colorAttribute}${widthAttribute}>${this.blocks(cell)}</${cellTag}>`;
        }).join('');
        const height = rowHeight(row.dataset['height'] ?? row.style.height);
        return `<tr${height ? ` data-height="${height}"` : ''}>${cells}</tr>`;
      }).join('');
      const width = blockWidth(node.dataset['width'] ?? table.dataset['width']);
      return `<table${width ? ` data-width="${width}"` : ''}><tbody>${rows}</tbody></table>`;
    }
    if (node.classList.contains('toc-block') || (tag === 'nav' && node.dataset['toc'])) {
      const config = parseTocConfig(node.dataset['toc']);
      if (!config) return '';
      this.formatted = true;
      return `<nav data-toc="${escapeDocumentHtml(JSON.stringify(config))}"></nav>`;
    }

    if (tag === 'p' || tag === 'div') {
      const align = alignAttribute(node);
      if (align) this.formatted = true;
      // Um <div> pode ser contêiner de blocos (vindo do navegador); sem blocos, é linha.
      if (Array.from(node.childNodes).some((child) => !isInlineNode(child))) return this.blocks(node);
      const inner = this.inline(node);
      return `<p${align}>${inner || '<br>'}</p>`;
    }
    if (/^h[1-4]$/.test(tag)) {
      this.formatted = true;
      return `<${tag}${idAttribute(node)}${alignAttribute(node)}>${this.inline(node)}</${tag}>`;
    }
    if (/^h[5-6]$/.test(tag)) {
      this.formatted = true;
      return `<h4${idAttribute(node)}${alignAttribute(node)}>${this.inline(node)}</h4>`;
    }
    if (tag === 'hr') {
      this.formatted = true;
      return '<hr>';
    }
    if (tag === 'blockquote') {
      this.formatted = true;
      return `<blockquote>${this.blocks(node)}</blockquote>`;
    }
    if (tag === 'ul' || tag === 'ol') {
      this.formatted = true;
      const task = tag === 'ul' && (node.classList.contains('task-list') || node.hasAttribute('data-task'));
      const items = Array.from(node.children, (item) => {
        if (item.tagName !== 'LI' || !(item instanceof HTMLElement)) return this.node(item);
        const checked =
          task &&
          (item.querySelector(':scope > .task-check')?.getAttribute('aria-checked') === 'true' ||
            item.dataset['checked'] === 'true');
        const listInside = Array.from(item.childNodes).some(
          (child) => child instanceof HTMLElement && /^(UL|OL)$/.test(child.tagName),
        );
        const inner = listInside
          ? Array.from(item.childNodes, (child) => this.node(child)).join('')
          : this.inline(item);
        return `<li${checked ? ' data-checked="true"' : ''}${alignAttribute(item)}>${inner}</li>`;
      }).join('');
      return `<${tag}${task ? ' data-task' : ''}>${items}</${tag}>`;
    }
    if (tag === 'li') {
      this.formatted = true;
      return `<li>${this.inline(node)}</li>`;
    }
    return this.inlineElement(node, tag);
  }

  private inlineElement(node: HTMLElement, tag: string): string {
    let html = this.inline(node);
    if (tag === 'a') {
      const href = safeDocumentHref(node.getAttribute('href'));
      if (!href) return html;
      this.formatted = true;
      return `<a href="${escapeDocumentHtml(href)}">${html}</a>`;
    }
    if (node.dataset['spoiler'] === 'true') {
      this.formatted = true;
      const type = SPOILER_TYPES.has(node.dataset['spoilerType'] ?? '') ? node.dataset['spoilerType'] : 'spoiler';
      return `<span data-spoiler="true" data-spoiler-type="${type ?? 'spoiler'}">${html}</span>`;
    }
    if (tag === 'code') {
      this.formatted = true;
      return `<code>${html}</code>`;
    }
    const wrap = (name: string) => {
      this.formatted = true;
      html = `<${name}>${html}</${name}>`;
    };
    const style = node.style;
    const weight = style.fontWeight;
    const decoration = `${style.textDecorationLine} ${style.textDecoration}`;
    if (tag === 'b' || tag === 'strong' || weight === 'bold' || Number(weight) >= 600) wrap('strong');
    if (tag === 'i' || tag === 'em' || style.fontStyle === 'italic') wrap('em');
    if (tag === 'u' || decoration.includes('underline')) wrap('u');
    if (['s', 'strike', 'del'].includes(tag) || decoration.includes('line-through')) wrap('s');
    if (tag === 'sup' || style.verticalAlign === 'super') wrap('sup');
    if (tag === 'sub' || style.verticalAlign === 'sub') wrap('sub');
    // A cor "padrão" do editor (var(--…)) não é uma cor gravável e fica de fora.
    const color = normalizeDocumentColor(
      tag === 'font' ? node.getAttribute('color') : (node.dataset['color'] ?? style.color),
    );
    if (color) {
      this.formatted = true;
      html = `<span data-color="${color}">${html}</span>`;
    }
    return html;
  }
}

/** Texto simples de um documento sem nenhuma formatação, linha por linha. */
function plainText(html: string): string {
  const template = document.createElement('template');
  template.innerHTML = html;
  return Array.from(template.content.childNodes, (node) => {
    const clone = node.cloneNode(true);
    if (clone instanceof Element) clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    return (clone.textContent ?? '').replace(/^\n$/, '');
  })
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

/**
 * Desenho do editor → texto gravado. Sem nenhuma formatação, devolve as linhas
 * separadas por "\n"; com formatação, `::tottem-rich::` seguido do HTML permitido.
 */
export function serializeDocument(root: HTMLElement): string {
  const writer = new DocumentWriter();
  const html = writer
    .write(root)
    .replace(/(?:<p><br><\/p>)+$/, '')
    .replace(/^(?:<p><br><\/p>)+/, '');
  if (!html) return '';
  return writer.formatted ? RICH_PREFIX + html : plainText(html);
}

/** Mesmo que `serializeDocument`, com o nome usado no TottemCamp. */
export function serializeRichDocument(root: HTMLElement | null): string {
  return root ? serializeDocument(root) : '';
}

/* ------------------------------------------------------------------ */
/* Leitura: HTML gravado → HTML permitido                             */
/* ------------------------------------------------------------------ */

const DOCUMENT_BLOCKS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'hr', 'table', 'tbody', 'tr', 'td', 'th', 'details', 'summary', 'nav',
]);
const SHARED_TAGS = new Set(['strong', 'em', 'u', 's', 'blockquote', 'code', 'pre', 'ul', 'ol', 'li', 'sup', 'sub']);
/** Elementos descartados com todo o conteúdo (não viram texto). */
const DROPPED_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'textarea', 'select',
]);

/**
 * Lista de permissões do HTML gravado. Com `document` (padrão), mantém os blocos do
 * documento; sem ela, cada bloco vira uma linha (para prévias e telas de chat).
 *
 * Para exibir a cor fora do editor, `span[data-color]` sai também com
 * `style="color:#rrggbb"` (valor já validado). Esse `style` nunca é gravado.
 */
export function sanitizeDocumentHtml(html: string, document = true): string {
  const template = globalThis.document.createElement('template');
  template.innerHTML = html;
  const sanitize = (node: Node, insideTable = false): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeDocumentHtml(node.textContent ?? '');
    if (!(node instanceof HTMLElement)) return '';
    const tag = node.tagName.toLowerCase();
    if (DROPPED_TAGS.has(tag)) return '';
    const isTable = insideTable || tag === 'table';
    const inner = Array.from(node.childNodes, (child) => sanitize(child, isTable)).join('');
    if (tag === 'br') return '<br>';
    if (tag === 'a') {
      const href = safeDocumentHref(node.getAttribute('href'));
      return href ? `<a href="${escapeDocumentHtml(href)}">${inner}</a>` : inner;
    }
    if (tag === 'span') {
      if (node.dataset['spoiler'] === 'true') {
        const type = SPOILER_TYPES.has(node.dataset['spoilerType'] ?? '') ? node.dataset['spoilerType'] : 'spoiler';
        return `<span data-spoiler="true" data-spoiler-type="${type ?? 'spoiler'}">${inner}</span>`;
      }
      const color = node.dataset['color'];
      if (color && SAFE_COLOR.test(color)) {
        const safe = color.toLowerCase();
        return `<span data-color="${safe}" style="color:${safe}">${inner}</span>`;
      }
      return inner;
    }
    if (SHARED_TAGS.has(tag) && !(!document && (tag === 'sup' || tag === 'sub'))) {
      if (tag === 'pre') return `<pre${codeAttributes(node)}>${inner}</pre>`;
      if (tag === 'ul' && document && node.hasAttribute('data-task')) return `<ul data-task>${inner}</ul>`;
      if (tag === 'li' && document) {
        const checked = node.dataset['checked'] === 'true' ? ' data-checked="true"' : '';
        return `<li${checked}${alignAttribute(node)}>${inner}</li>`;
      }
      return `<${tag}>${inner}</${tag}>`;
    }
    if (tag === 'figure') {
      const id = node.dataset['card'];
      if (!document || !id || !SAFE_CARD_ID.test(id)) return '';
      // data-row só vale entre figuras vizinhas com o mesmo valor.
      const row = node.dataset['row'] ?? '';
      const sameRow = (other: Element | null) =>
        other instanceof HTMLElement && other.tagName === 'FIGURE' && other.dataset['row'] === row;
      const rowId =
        SAFE_CARD_ID.test(row) && (sameRow(node.previousElementSibling) || sameRow(node.nextElementSibling)) ? row : null;
      return figureHtml(id, blockWidth(node.dataset['width']), mediaAlignment(node.dataset['align']), rowId, spoilerType(node));
    }
    if (!document) {
      if (tag === 'sup' || tag === 'sub') return inner;
      if (tag === 'td' || tag === 'th') return inner + ' ';
      if (tag === 'hr' || tag === 'nav') return '';
      if (DOCUMENT_BLOCKS.has(tag) && tag !== 'table' && tag !== 'tbody') return inner ? `${inner}<br>` : '';
      return inner;
    }
    if (!DOCUMENT_BLOCKS.has(tag)) return inner;
    if (tag === 'hr') return '<hr>';
    if (tag === 'nav') {
      const config = parseTocConfig(node.dataset['toc']);
      return config ? `<nav data-toc="${escapeDocumentHtml(JSON.stringify(config))}"></nav>` : '';
    }
    if (tag === 'details') {
      // Só o formato do bloco retrátil: um título e um corpo.
      const summary = node.querySelector(':scope > summary');
      const body = node.querySelector(':scope > div');
      return `<details data-fold${node.hasAttribute('open') ? ' open' : ''}><summary>${
        summary ? Array.from(summary.childNodes, (child) => sanitize(child)).join('') : ''
      }</summary><div>${body ? Array.from(body.childNodes, (child) => sanitize(child)).join('') : ''}</div></details>`;
    }
    if (tag === 'summary') return inner;
    if (['table', 'tbody', 'tr'].includes(tag)) {
      if (tag === 'tr' && !insideTable) return inner;
      const height = tag === 'tr' ? rowHeight(node.dataset['height']) : null;
      const width = tag === 'table' ? blockWidth(node.dataset['width']) : null;
      return `<${tag}${height ? ` data-height="${height}"` : ''}${width ? ` data-width="${width}"` : ''}>${inner}</${tag}>`;
    }
    if (tag === 'td' || tag === 'th') {
      if (!insideTable) return inner;
      const color = normalizeDocumentColor(node.dataset['color']);
      const width = columnWidth(node.dataset['width']);
      return `<${tag}${alignAttribute(node)}${color ? ` data-color="${color}"` : ''}${
        width ? ` data-width="${width}"` : ''
      }>${inner}</${tag}>`;
    }
    // Parágrafo de vídeo: o único que guarda largura.
    if (tag === 'p' && document) {
      const href = videoParagraphHref(node);
      const width = href ? blockWidth(node.dataset['width']) : null;
      if (href && width) return `<p${alignAttribute(node)} data-width="${width}">${inner}</p>`;
    }
    // p, h1–h4
    return `<${tag}${/^h/.test(tag) ? idAttribute(node) : ''}${alignAttribute(node)}>${inner}</${tag}>`;
  };
  return Array.from(template.content.childNodes, (node) => sanitize(node)).join('');
}

/**
 * Texto gravado → HTML permitido, pronto para entrar no editor. Texto simples
 * vira um parágrafo por linha (escapado); documento formatado passa pela lista.
 */
export function documentHtml(serialized: string): string {
  if (serialized.startsWith(RICH_PREFIX)) return sanitizeDocumentHtml(serialized.slice(RICH_PREFIX.length));
  if (!serialized) return '';
  return serialized
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => (line ? `<p>${escapeDocumentHtml(line)}</p>` : '<p><br></p>'))
    .join('');
}

/* ------------------------------------------------------------------ */
/* Hidratação: HTML permitido → desenho do editor                      */
/* ------------------------------------------------------------------ */

export interface HydrateOptions {
  translate?: Translate | undefined;
  /** Endereço da imagem aprovada. Padrão: id => `/api/v1/link-cards/${id}/media`. */
  mediaUrl?: ((id: string) => string) | undefined;
}

export const defaultMediaUrl = (id: string) => `/api/v1/link-cards/${id}/media`;

/**
 * HTML gravado (já filtrado por `sanitizeDocumentHtml`) → desenho do editor. Pode rodar
 * de novo sobre um editor já preparado sem mudar nada.
 */
export function hydrateDocument(editor: HTMLElement, options: HydrateOptions = {}): void {
  const context: BlockContext = {
    t: options.translate ?? defaultTranslate,
    mediaUrl: options.mediaUrl ?? defaultMediaUrl,
  };
  const { t } = context;
  editor.querySelectorAll<HTMLElement>('pre').forEach((pre) => {
    if (pre.closest('.code-card')) return;
    pre.replaceWith(
      codeCard(context, pre.dataset['language'] || 'text', pre.dataset['theme'] || DEFAULT_CODE_THEME, pre.textContent ?? ''),
    );
  });
  editor.querySelectorAll<HTMLElement>('figure').forEach((figure) => {
    if (figure.classList.contains('media-card')) return;
    const id = figure.dataset['card'];
    if (!id || !SAFE_CARD_ID.test(id)) {
      figure.remove();
      return;
    }
    const card = mediaCard(context, id, {
      width: blockWidth(figure.dataset['width']),
      align: mediaAlignment(figure.dataset['align']),
      spoiler: spoilerType(figure),
    });
    // Figuras vizinhas com o mesmo data-row ficam lado a lado.
    const row = figure.dataset['row'];
    const previous = figure.previousElementSibling;
    if (row && SAFE_CARD_ID.test(row)) {
      if (previous instanceof HTMLElement && previous.matches('.media-row') && previous.dataset['row'] === row) {
        previous.append(card);
        figure.remove();
        return;
      }
      const wrapper = mediaRow(row);
      figure.replaceWith(wrapper);
      wrapper.append(card);
      return;
    }
    figure.replaceWith(card);
  });
  normalizeMediaRows(editor);
  // Um parágrafo que é só um link de vídeo vira o quadro do vídeo (com largura e alinhamento).
  editor.querySelectorAll<HTMLParagraphElement>('p').forEach((paragraph) => {
    if (paragraph.closest('td, th, li, blockquote, summary')) return;
    const href = videoParagraphHref(paragraph);
    const source = href ? videoSource(href) : null;
    if (!href || !source) return;
    paragraph.replaceWith(
      videoCard(context, href, source, {
        width: blockWidth(paragraph.dataset['width']),
        align: mediaAlignment(paragraph.dataset['align']),
      }),
    );
  });
  // Um parágrafo que é só um link de arquivo (texto igual ao endereço) vira cartão.
  editor.querySelectorAll<HTMLParagraphElement>('p').forEach((paragraph) => {
    if (paragraph.closest('td, th, li, blockquote, summary') || paragraph.hasAttribute('data-align')) return;
    const anchor = paragraph.firstChild;
    if (paragraph.childNodes.length !== 1 || !(anchor instanceof HTMLAnchorElement)) return;
    const href = safeDocumentHref(anchor.getAttribute('href'));
    const kind = href ? linkKind(href) : null;
    if (!href || !kind || anchor.textContent !== href || anchor.children.length) return;
    paragraph.replaceWith(linkCard(context, href, kind));
  });
  editor.querySelectorAll('details').forEach((details) => {
    const { fold, title, body } = foldBlock(context, details.hasAttribute('open'));
    const summary = details.querySelector(':scope > summary');
    const content = details.querySelector(':scope > div');
    if (summary) title.append(...Array.from(summary.childNodes));
    if (content) body.append(...Array.from(content.childNodes));
    details.replaceWith(fold);
  });
  editor.querySelectorAll('table').forEach((table) => {
    if (table.closest('.table-block')) return;
    const block = tableBlock(t);
    const frame = block.querySelector('table');
    if (!frame) return;
    setTableWidth(block, blockWidth(table.dataset['width']));
    frame.append(...Array.from(table.childNodes));
    table.replaceWith(block);
  });
  editor.querySelectorAll<HTMLTableRowElement>('.table-block tr').forEach((row) => {
    const height = rowHeight(row.dataset['height']);
    if (height) row.style.height = `${height}px`;
    row.removeAttribute('data-height');
  });
  editor.querySelectorAll<HTMLTableElement>('.table-block table').forEach((table) => {
    // A largura gravada na primeira linha vale para a coluna inteira.
    const widths = Array.from(table.rows[0]?.cells ?? [], (cell) => columnWidth(cell.dataset['width']));
    for (const row of Array.from(table.rows)) Array.from(row.cells).forEach((cell) => cell.removeAttribute('data-width'));
    if (!widths.some(Boolean)) return;
    for (const row of Array.from(table.rows)) {
      Array.from(row.cells).forEach((cell, index) => {
        const width = widths[index];
        if (width) cell.style.width = `${width}%`;
      });
    }
  });
  editor.querySelectorAll<HTMLTableCellElement>('.table-block td, .table-block th').forEach((cell) => {
    cell.setAttribute('contenteditable', 'true');
    const color = normalizeDocumentColor(cell.dataset['color']);
    if (color) cell.style.color = color;
    cell.removeAttribute('data-color');
    wrapLooseText(cell);
    if (!cell.firstChild) cell.append(emptyParagraph());
  });
  editor.querySelectorAll<HTMLElement>('nav[data-toc]').forEach((nav) => {
    nav.classList.add('toc-block');
    nav.setAttribute('contenteditable', 'false');
    nav.setAttribute('aria-label', t('Sumário do documento'));
  });
  editor.querySelectorAll<HTMLElement>('ul[data-task]').forEach((list) => {
    list.removeAttribute('data-task');
    list.classList.add('task-list');
    Array.from(list.children).forEach((item) => {
      if (!(item instanceof HTMLElement) || item.querySelector(':scope > .task-check')) return;
      item.prepend(taskCheckbox(t, item.dataset['checked'] === 'true'));
      item.removeAttribute('data-checked');
    });
  });
  editor.querySelectorAll<HTMLElement>('span[data-color]').forEach((span) => {
    const color = normalizeDocumentColor(span.dataset['color']);
    if (color) span.style.color = color;
  });
  editor.querySelectorAll<HTMLElement>('[data-align]').forEach((element) => {
    const align = normalizeAlignment(element.dataset['align']);
    if (align) element.style.textAlign = align;
    element.removeAttribute('data-align');
  });
  editor.querySelectorAll<HTMLElement>('.fold-body').forEach((body) => {
    wrapLooseText(body);
    if (!body.firstChild) body.append(emptyParagraph());
  });
  wrapLooseText(editor);
  ensureEditableEdges(editor);
}
