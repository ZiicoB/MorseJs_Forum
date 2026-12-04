/**
 * Cores que são dados, não tema: as amostras de cor do texto ficam gravadas no
 * documento (`<span data-color>`), por isso são valores fixos e trocáveis por
 * `textColors`. As cores do editor em si vêm só de variáveis `--tc-*`.
 */

export interface TextColor {
  label: string;
  value: string;
}

/** As oito amostras do MorseJs: branco, cinza, verde, azul, amarelo, laranja, vermelho e roxo. */
export const DEFAULT_TEXT_COLORS: ReadonlyArray<TextColor> = Object.freeze([
  { label: 'Branco', value: '#ffffff' },
  { label: 'Cinza', value: '#9ca3af' },
  { label: 'Verde', value: '#4caf78' },
  { label: 'Azul', value: '#529cca' },
  { label: 'Amarelo', value: '#e5c84b' },
  { label: 'Laranja', value: '#f29d49' },
  { label: 'Vermelho', value: '#e06464' },
  { label: 'Roxo', value: '#7a52ff' },
]);

/** Cor inicial do seletor livre quando a cor atual não pode ser lida. */
export const PICKER_FALLBACK_COLOR = '#7a52ff';

/**
 * Cor provisória para achar o trecho que deve voltar à cor padrão; nunca é gravada.
 * O navegador devolve a mesma cor em hexadecimal ou em rgb().
 */
export const RESET_MARKER_COLOR = '#010203';
export const RESET_MARKER_RGB = 'rgb(1, 2, 3)';

/** Faixa de matizes do seletor de cor (função do controle, não do tema). */
export const HUE_GRADIENT =
  'linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)';

/** "#rrggbb" escrito como "rgb(r, g, b)", como o navegador devolve em style.color. */
export function hexToRgbString(hex: string): string {
  const parts = (hex.replace('#', '').match(/../g) ?? []).map((part) => parseInt(part, 16));
  return 'rgb(' + parts.join(', ') + ')';
}

/** Matiz pura (saturação e brilho máximos), para o fundo do seletor de cor. */
export function pureHue(hue: number): string {
  return 'hsl(' + hue + ' 100% 50%)';
}

/** Cor de marcação inicial do visualizador de imagem. */
export const ANNOTATION_DEFAULT_COLOR = '#ef4444';
