/**
 * Regras do formato gravado das publicações do fórum (`::tottem-rich::` + HTML).
 * Cada atributo gravado tem um valor validado aqui; nada gera estilo livre.
 * Estas regras são as mesmas do TottemCamp (apps/web/src/features/emoji/richDocument.ts).
 */

export const RICH_PREFIX = '::tottem-rich::' as const;

export const DOCUMENT_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;
export type DocumentAlignment = (typeof DOCUMENT_ALIGNMENTS)[number];

export interface TocConfig {
  title: string;
  levels: number[];
  excluded: string[];
  hierarchy: boolean;
  numbered: boolean;
}

export const SAFE_COLOR = /^#[0-9a-f]{6}$/i;
export const SAFE_CODE_OPTION = /^[a-z0-9_+-]{1,64}$/i;
/** Id de título (o editor gera `section-<uuid>`; aceita o padrão mais largo do app). */
export const SAFE_ID = /^[a-z]{1,16}-[0-9a-z-]{4,48}$/i;
export const SPOILER_TYPES = new Set(['spoiler', 'sensivel', '18plus']);
/** Id da cópia de uma imagem aprovada pela moderação. */
export const SAFE_CARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Controles do editor que nunca fazem parte do conteúdo. */
export const EDITOR_UI =
  '[data-editor-ui], .task-check, .fold-toggle, .fold-delete, .code-bar, .toc-edit';

export const DEFAULT_CODE_THEME = 'vitesse-dark';

/** Largura de coluna em porcentagem da tabela (3 a 100, arredondada a 0,1), ou null. */
export function columnWidth(value: string | null | undefined): number | null {
  const width = Number.parseFloat(value ?? '');
  return Number.isFinite(width) && width >= 3 && width <= 100 ? Math.round(width * 10) / 10 : null;
}

/** Altura de linha em pixels (24 a 800), ou null. */
export function rowHeight(value: string | null | undefined): number | null {
  const height = Number.parseFloat(value ?? '');
  return Number.isFinite(height) && height >= 24 && height <= 800 ? Math.round(height) : null;
}

/**
 * Extensão do formato: largura de uma imagem (`figure[data-width]`) ou da tabela inteira
 * (`table[data-width]`), em porcentagem de 10 a 100, arredondada a 0,1. 100 é o padrão e
 * não é gravado, então volta null.
 */
export function blockWidth(value: string | number | null | undefined): number | null {
  const width = typeof value === 'number' ? value : Number.parseFloat(value ?? '');
  if (!Number.isFinite(width) || width < 10) return null;
  const rounded = Math.round(Math.min(width, 100) * 10) / 10;
  return rounded >= 100 ? null : rounded;
}

/** Extensão do formato: alinhamento de uma imagem (`figure[data-align]`); esquerda não é gravada. */
export type MediaAlignment = 'center' | 'right';
export function mediaAlignment(value: string | null | undefined): MediaAlignment | null {
  return value === 'center' || value === 'right' ? value : null;
}

/** Tipo de um link que entra como cartão (vídeo ou arquivo), ou null para os outros. */
export type LinkKind = 'video' | 'file';
const VIDEO_FILE = /\.(mp4|webm|mov|m4v|ogv|mkv|avi)$/i;
const DOCUMENT_FILE = /\.(pdf|zip|rar|7z|tar|gz|docx?|xlsx?|pptx?|odt|ods|odp|txt|csv|rtf|epub|mp3|wav|ogg|flac|m4a)$/i;
export function linkKind(href: string): LinkKind | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtu.be' || (host === 'youtube.com' && /^\/(watch|shorts|live)\b/.test(url.pathname)))
    return 'video';
  if (host === 'vimeo.com' && /^\/\d+/.test(url.pathname)) return 'video';
  if (VIDEO_FILE.test(url.pathname)) return 'video';
  if (DOCUMENT_FILE.test(url.pathname)) return 'file';
  return null;
}

/** De onde vem um vídeo e o id dele no serviço (para a capa e o player). */
export type VideoSource =
  | { provider: 'youtube'; id: string }
  | { provider: 'vimeo'; id: string }
  | { provider: 'file'; href: string };
const YOUTUBE_ID = /^[\w-]{11}$/;

/** Vídeo que o editor sabe mostrar com capa e player, ou null (aí vira cartão de link). */
export function videoSource(href: string): VideoSource | null {
  if (linkKind(href) !== 'video') return null;
  const url = new URL(href);
  const host = url.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id =
      host === 'youtu.be'
        ? url.pathname.split('/')[1]
        : url.pathname === '/watch'
          ? url.searchParams.get('v')
          : url.pathname.split('/')[2];
    return id && YOUTUBE_ID.test(id) ? { provider: 'youtube', id } : null;
  }
  if (host === 'vimeo.com') {
    const id = /^\/(\d{1,12})(?:\/|$)/.exec(url.pathname)?.[1];
    return id ? { provider: 'vimeo', id } : null;
  }
  return { provider: 'file', href: url.href };
}

export function escapeDocumentHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Só http e https, sem usuário e senha. Devolve o endereço normalizado ou null. */
export function safeDocumentHref(value: string | null | undefined): string | null {
  try {
    const url = new URL(value ?? '');
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** "#RRGGBB" ou "rgb(r, g, b)" → "#rrggbb" minúsculo; qualquer outra coisa → null. */
export function normalizeDocumentColor(value: string | null | undefined): string | null {
  if (!value) return null;
  if (SAFE_COLOR.test(value)) return value.toLowerCase();
  const match = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*1\s*)?\)$/i);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part < 0 || part > 255)) return null;
  return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

export function normalizeAlignment(value: string | null | undefined): DocumentAlignment | null {
  const normalized = (value ?? '')
    .trim()
    .toLowerCase()
    .replace('start', 'left')
    .replace('end', 'right');
  return (DOCUMENT_ALIGNMENTS as readonly string[]).includes(normalized)
    ? (normalized as DocumentAlignment)
    : null;
}

export function defaultTocConfig(): TocConfig {
  return { title: '', levels: [1, 2, 3, 4], excluded: [], hierarchy: true, numbered: false };
}

/** Lê a configuração gravada do sumário; qualquer valor fora do formato é descartado. */
export function parseTocConfig(raw: string | null | undefined): TocConfig | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const levels = Array.isArray(data['levels'])
    ? [...new Set(data['levels'] as unknown[])].filter(
        (level): level is number => typeof level === 'number' && [1, 2, 3, 4].includes(level),
      )
    : [];
  if (!levels.length) return null;
  const excluded = Array.isArray(data['excluded'])
    ? (data['excluded'] as unknown[])
        .filter((id): id is string => typeof id === 'string' && SAFE_ID.test(id))
        .slice(0, 200)
    : [];
  return {
    title: typeof data['title'] === 'string' ? data['title'].slice(0, 120) : '',
    levels: levels.sort(),
    excluded,
    hierarchy: data['hierarchy'] !== false,
    numbered: data['numbered'] === true,
  };
}

export interface DocumentHeading {
  id: string;
  level: number;
  text: string;
}

export interface TocEntry {
  id: string;
  label: string;
  depth: number;
}

/** Itens do sumário a partir dos títulos do documento (editor e leitura usam a mesma regra). */
export function tocEntries(headings: DocumentHeading[], config: TocConfig): TocEntry[] {
  const items = headings.filter(
    (heading) =>
      heading.text && config.levels.includes(heading.level) && !config.excluded.includes(heading.id),
  );
  if (!items.length) return [];
  const base = Math.min(...items.map((heading) => heading.level));
  const counters: number[] = [];
  return items.map((heading) => {
    const depth = config.hierarchy ? heading.level - base : 0;
    counters.length = depth + 1;
    for (let index = 0; index < depth; index++) if (!counters[index]) counters[index] = 1;
    counters[depth] = (counters[depth] ?? 0) + 1;
    return {
      id: heading.id,
      depth,
      label: (config.numbered ? counters.join('.') + '. ' : '') + heading.text,
    };
  });
}

export function documentHeadings(root: ParentNode): DocumentHeading[] {
  return Array.from(root.querySelectorAll<HTMLElement>('h1, h2, h3, h4'))
    .filter((heading) => !heading.closest('nav, pre, .toc-block, .code-card'))
    .map((heading) => ({
      id: heading.id,
      level: Number(heading.tagName.slice(1)),
      text: (heading.textContent ?? '').replace(/\u200b/g, '').trim(),
    }))
    .filter((heading) => heading.id && SAFE_ID.test(heading.id));
}
