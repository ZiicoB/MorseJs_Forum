import type { HighlighterCore } from 'shiki/core';
import { DEFAULT_CODE_THEME } from './format/rules';
import type { Translate } from './i18n';

/**
 * Realce de sintaxe do bloco de código, igual ao do chat do TottemCamp: as mesmas
 * linguagens, os mesmos dois temas do Shiki e o mesmo HTML. O Shiki e cada linguagem só
 * são baixados quando o primeiro bloco aparece.
 */
const LANGUAGE_LOADERS = {
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  bash: () => import('shiki/langs/bash.mjs'),
} as const;

export interface CodeOption {
  id: string;
  name: string;
}

export const CODE_THEMES: readonly CodeOption[] = Object.freeze([
  { id: 'vitesse-dark', name: 'Vitesse Dark' },
  { id: 'one-dark-pro', name: 'One Dark Pro' },
]);

/** As linguagens da janela, na ordem do chat. "Texto Puro" passa pela tradução. */
export function codeLanguages(t: Translate): CodeOption[] {
  return [
    { id: 'text', name: t('Texto Puro') },
    { id: 'javascript', name: 'JavaScript' },
    { id: 'typescript', name: 'TypeScript' },
    { id: 'html', name: 'HTML' },
    { id: 'css', name: 'CSS' },
    { id: 'json', name: 'JSON' },
    { id: 'python', name: 'Python' },
    { id: 'sql', name: 'SQL' },
    { id: 'csharp', name: 'C#' },
    { id: 'java', name: 'Java' },
    { id: 'cpp', name: 'C++' },
    { id: 'rust', name: 'Rust' },
    { id: 'go', name: 'Go' },
    { id: 'markdown', name: 'Markdown' },
    { id: 'bash', name: 'Bash / Shell' },
  ];
}

const ALIASES: Readonly<Record<string, string>> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  cs: 'csharp',
  'c#': 'csharp',
  'c++': 'cpp',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  md: 'markdown',
  txt: 'text',
  plaintext: 'text',
};

export function normalizeCodeLanguage(language?: string): string {
  if (!language) return 'text';
  const clean = language.trim().toLowerCase();
  return ALIASES[clean] ?? clean;
}

/** Nome mostrado no cabeçalho do bloco ("JavaScript"); fora da lista, o id em maiúsculas. */
export function codeLanguageName(t: Translate, language?: string): string {
  const normalized = normalizeCodeLanguage(language);
  const found = codeLanguages(t).find((option) => option.id === normalized);
  return found ? found.name : language ? language.toUpperCase() : t('Texto');
}

export function isCodeTheme(theme: string): boolean {
  return CODE_THEMES.some((option) => option.id === theme);
}

let highlighterPromise: Promise<HighlighterCore> | null = null;
const htmlCache = new Map<string, string>();

function getHighlighter(): Promise<HighlighterCore> {
  highlighterPromise ??= Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
    import('shiki/themes/vitesse-dark.mjs'),
    import('shiki/themes/one-dark-pro.mjs'),
  ])
    .then(([core, engine, vitesse, oneDark]) =>
      core.createHighlighterCore({
        themes: [vitesse.default, oneDark.default],
        langs: [],
        engine: engine.createJavaScriptRegexEngine(),
      }),
    )
    .catch((error: unknown) => {
      highlighterPromise = null;
      throw error;
    });
  return highlighterPromise;
}

function plainHtml(code: string, theme: string): string {
  const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<pre class="shiki ${theme}"><code>${escaped}</code></pre>`;
}

/**
 * HTML realçado do código. Texto puro, linguagem fora da lista ou falha do Shiki dão o
 * código escapado num `<pre class="shiki …">`, sem cores.
 */
export async function highlightCode(code: string, language = 'text', theme = DEFAULT_CODE_THEME): Promise<string> {
  const lang = normalizeCodeLanguage(language);
  const finalTheme = isCodeTheme(theme) ? theme : DEFAULT_CODE_THEME;
  const key = `${finalTheme}:${lang}:${code}`;
  const cached = htmlCache.get(key);
  if (cached !== undefined) return cached;

  if (lang === 'text' || !Object.hasOwn(LANGUAGE_LOADERS, lang)) {
    const html = plainHtml(code, finalTheme);
    htmlCache.set(key, html);
    return html;
  }
  try {
    const highlighter = await getHighlighter();
    if (!highlighter.getLoadedLanguages().includes(lang)) {
      const loader = LANGUAGE_LOADERS[lang as keyof typeof LANGUAGE_LOADERS];
      await highlighter.loadLanguage((await loader()).default);
    }
    const html = highlighter.codeToHtml(code, { lang, theme: finalTheme });
    htmlCache.set(key, html);
    return html;
  } catch (error) {
    console.warn('Erro ao destacar sintaxe com Shiki:', error);
    return plainHtml(code, finalTheme);
  }
}
