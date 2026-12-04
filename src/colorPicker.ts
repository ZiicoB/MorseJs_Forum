import { hidePopup, required, showPopup } from './core';
import type { Translate } from './i18n';
import { HUE_GRADIENT, PICKER_FALLBACK_COLOR, pureHue } from './palette';

interface EyeDropperResult {
  sRGBHex: string;
}
type EyeDropperConstructor = new () => { open(): Promise<EyeDropperResult> };

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/**
 * Seletor de cor completo do MorseJs (saturação/brilho, matiz, hexadecimal e
 * conta-gotas), como popover dentro do editor. Uma instância por editor.
 */
export class FloatingColorPicker {
  readonly panel: HTMLDivElement;
  private readonly sv: HTMLDivElement;
  private readonly hue: HTMLInputElement;
  private readonly hex: HTMLInputElement;
  private readonly apply: HTMLButtonElement;
  private readonly error: HTMLParagraphElement;
  private readonly eye: HTMLButtonElement;
  private anchor: HTMLElement | null = null;
  private callback: ((color: string) => void) | null = null;
  private h = 0;
  private s = 1;
  private v = 1;
  private value: string = PICKER_FALLBACK_COLOR;

  private readonly t: Translate;

  constructor(container: HTMLElement, signal: AbortSignal, t: Translate) {
    this.t = t;
    const panel = document.createElement('div');
    panel.className = 'forum-doc__picker';
    panel.id = `forum-doc-picker-${crypto.randomUUID()}`;
    panel.popover = 'manual';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', t('Escolher cor'));
    panel.innerHTML =
      '<div class="forum-doc__picker-sv" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
      '<input class="forum-doc__picker-hue" type="range" min="0" max="360" step="1">' +
      '<div class="forum-doc__picker-hex-row"><span>#</span><input class="forum-doc__picker-hex" maxlength="7" spellcheck="false">' +
      '<button type="button" class="forum-doc__picker-eye"><svg class="forum-doc__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m14 3 7 7m-6-6L4 15v5h5L20 9M3 21l2-2m6-11 5 5"/></svg></button></div>' +
      '<p class="forum-doc__picker-error" role="alert"></p>' +
      '<button type="button" class="forum-doc__picker-apply"></button>';
    container.append(panel);
    this.panel = panel;
    this.sv = required(panel.querySelector<HTMLDivElement>('.forum-doc__picker-sv'), '.forum-doc__picker-sv');
    this.hue = required(panel.querySelector<HTMLInputElement>('.forum-doc__picker-hue'), '.forum-doc__picker-hue');
    this.hex = required(panel.querySelector<HTMLInputElement>('.forum-doc__picker-hex'), '.forum-doc__picker-hex');
    this.apply = required(panel.querySelector<HTMLButtonElement>('.forum-doc__picker-apply'), '.forum-doc__picker-apply');
    this.error = required(panel.querySelector<HTMLParagraphElement>('.forum-doc__picker-error'), '.forum-doc__picker-error');
    this.eye = required(panel.querySelector<HTMLButtonElement>('.forum-doc__picker-eye'), '.forum-doc__picker-eye');
    this.sv.setAttribute('aria-label', t('Saturação e brilho'));
    this.hue.setAttribute('aria-label', t('Matiz'));
    this.hex.setAttribute('aria-label', t('Cor hexadecimal'));
    this.hue.style.background = HUE_GRADIENT;
    this.apply.textContent = t('Aplicar');

    const options = { signal };
    this.sv.addEventListener(
      'pointerdown',
      (event) => {
        event.preventDefault();
        this.sv.focus();
        this.sv.setPointerCapture(event.pointerId);
        this.point(event);
      },
      options,
    );
    this.sv.addEventListener(
      'pointermove',
      (event) => {
        if (this.sv.hasPointerCapture(event.pointerId)) this.point(event);
      },
      options,
    );
    this.sv.addEventListener(
      'keydown',
      (event) => {
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        this.s = clamp(
          this.s +
            (event.key === 'ArrowRight' ? 0.01 : event.key === 'ArrowLeft' ? -0.01 : 0),
        );
        this.v = clamp(
          this.v +
            (event.key === 'ArrowUp' ? 0.01 : event.key === 'ArrowDown' ? -0.01 : 0),
        );
        this.changed();
      },
      options,
    );
    this.hue.addEventListener(
      'input',
      () => {
        this.h = Number(this.hue.value);
        this.changed();
      },
      options,
    );
    this.hex.addEventListener('input', () => this.validate(), options);
    this.apply.addEventListener(
      'click',
      () => {
        if (!this.validate()) return;
        const action = this.callback;
        const color = this.value;
        this.close();
        action?.(color);
      },
      options,
    );
    const EyeDropper = (window as unknown as { EyeDropper?: EyeDropperConstructor })
      .EyeDropper;
    const eyeLabel = EyeDropper
      ? t('Capturar cor da tela')
      : t('Conta-gotas indisponível neste navegador');
    this.eye.setAttribute('aria-label', eyeLabel);
    this.eye.dataset.tooltip = eyeLabel;
    if (!EyeDropper) this.eye.disabled = true;
    else
      this.eye.addEventListener(
        'click',
        async () => {
          try {
            const result = await new EyeDropper().open();
            if (this.anchor && this.parse(result.sRGBHex)) this.changed(false);
          } catch {
            /* A pessoa cancelou a captura. */
          }
        },
        options,
      );
    document.addEventListener(
      'pointerdown',
      (event) => {
        const target = event.target as Node;
        if (this.anchor && !panel.contains(target) && !this.anchor.contains(target))
          this.close(false);
      },
      { capture: true, signal },
    );
    document.addEventListener(
      'keydown',
      (event) => {
        if (!this.anchor) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.close();
        } else if (event.key === 'Tab') {
          const stops = ([this.sv, this.hue, this.hex, this.eye, this.apply] as HTMLElement[]).filter(
            (stop) => !(stop instanceof HTMLButtonElement && stop.disabled),
          );
          const index = stops.indexOf(document.activeElement as HTMLElement);
          if (event.shiftKey && index <= 0) {
            event.preventDefault();
            stops.at(-1)?.focus();
          } else if (!event.shiftKey && index === stops.length - 1) {
            event.preventDefault();
            stops[0]?.focus();
          }
        }
      },
      { capture: true, signal },
    );
    window.addEventListener('resize', () => this.position(), options);
    document.addEventListener('scroll', () => this.position(), {
      capture: true,
      signal,
    });
  }

  get isOpen() {
    return Boolean(this.anchor);
  }

  open(source: HTMLElement, color: string, onApply: (color: string) => void) {
    this.close(false);
    this.anchor = source;
    this.callback = onApply;
    if (!this.parse(color)) this.parse(PICKER_FALLBACK_COLOR);
    this.error.textContent = '';
    this.apply.disabled = false;
    source.setAttribute('aria-expanded', 'true');
    source.setAttribute('aria-controls', this.panel.id);
    showPopup(this.panel);
    this.position();
    this.sv.focus();
  }

  close(focus = true) {
    if (!this.anchor) return;
    const source = this.anchor;
    this.anchor = null;
    hidePopup(this.panel);
    source.setAttribute('aria-expanded', 'false');
    if (focus && source.isConnected) source.focus();
  }

  private changed(updateHex = true) {
    this.paint(updateHex);
    this.error.textContent = '';
    this.apply.disabled = false;
  }

  private paint(updateHex = true) {
    const sector = this.h / 60;
    const chroma = this.v * this.s;
    const x = chroma * (1 - Math.abs((sector % 2) - 1));
    const m = this.v - chroma;
    const table: Array<[number, number, number]> = [
      [chroma, x, 0],
      [x, chroma, 0],
      [0, chroma, x],
      [0, x, chroma],
      [x, 0, chroma],
      [chroma, 0, x],
    ];
    const rgb = table[Math.floor(sector) % 6] ?? [chroma, x, 0];
    this.value =
      '#' +
      rgb
        .map((part) =>
          Math.round((part + m) * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
        .toUpperCase();
    if (updateHex) this.hex.value = this.value.slice(1);
    this.hue.value = String(this.h);
    this.sv.style.setProperty('--forum-doc-picker-hue', pureHue(this.h));
    const handle = this.sv.querySelector('i');
    if (handle) {
      handle.style.left = `${this.s * 100}%`;
      handle.style.top = `${(1 - this.v) * 100}%`;
    }
    this.sv.setAttribute(
      'aria-valuetext',
      this.t('{saturacao}% saturação, {brilho}% brilho, {cor}', {
        saturacao: Math.round(this.s * 100),
        brilho: Math.round(this.v * 100),
        cor: this.value,
      }),
    );
  }

  private parse(input: string): boolean {
    const match = input.trim().match(/^#?([\da-f]{6})$/i);
    if (!match?.[1]) return false;
    const rgb = (match[1].match(/../g) ?? []).map((part) => parseInt(part, 16) / 255);
    const [r = 0, g = 0, b = 0] = rgb;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    this.h =
      delta === 0
        ? 0
        : 60 *
          (max === r
            ? ((g - b) / delta + 6) % 6
            : max === g
              ? (b - r) / delta + 2
              : (r - g) / delta + 4);
    this.s = max ? delta / max : 0;
    this.v = max;
    this.paint();
    return true;
  }

  private validate(): boolean {
    const valid = this.parse(this.hex.value);
    this.error.textContent = valid ? '' : this.t('Use seis dígitos, como 5865F2.');
    this.apply.disabled = !valid;
    return valid;
  }

  private point(event: PointerEvent) {
    const rect = this.sv.getBoundingClientRect();
    this.s = clamp((event.clientX - rect.left) / rect.width);
    this.v = 1 - clamp((event.clientY - rect.top) / rect.height);
    this.changed();
  }

  private position() {
    if (!this.anchor) return;
    const rect = this.anchor.getBoundingClientRect();
    const box = this.panel.getBoundingClientRect();
    const gap = 7;
    const top =
      rect.bottom + gap + box.height <= innerHeight - 8
        ? rect.bottom + gap
        : Math.max(8, rect.top - box.height - gap);
    this.panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - box.width - 8))}px`;
    this.panel.style.top = `${top}px`;
  }
}
