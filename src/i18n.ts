/** Tradução: o texto em português é a chave; `params` troca os trechos `{nome}`. */
export type Translate = (text: string, params?: Record<string, string | number>) => string;

/** Sem catálogo: devolve o próprio texto com os parâmetros trocados. */
export const defaultTranslate: Translate = (text, params) =>
  params
    ? text.replace(/\{(\w+)\}/g, (match, key: string) =>
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
      )
    : text;
