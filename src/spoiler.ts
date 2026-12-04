import { node, type EditorCore } from './core';

/*
 * Partículas do conteúdo oculto, como no Telegram: pontinhos soltos que se mexem e piscam
 * cada um no seu ritmo, por cima do texto escondido e da imagem borrada. Um único canvas,
 * fora da área editável (não entra no texto gravado nem no histórico), cobre a área de texto.
 * Só anima enquanto há conteúdo oculto; com "reduzir movimento", os pontos ficam parados.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
}

interface Dust {
  width: number;
  height: number;
  particles: Particle[];
  /** 1 = coberto; vai a 0 quando o conteúdo é revelado, para as partículas sumirem aos poucos. */
  cover: number;
}

/** Área (px²) por partícula: o texto é coberto mais denso que a imagem. */
const TEXT_DENSITY = 10;
const IMAGE_DENSITY = 90;
const MAX_PARTICLES = 2500;

const TARGETS = '[data-spoiler="true"]:not(.media-card), .media-card[data-spoiler="true"] img';

export function setupSpoilerDust(core: EditorCore) {
  const { root, editor, signal } = core;
  const canvas = node('canvas', { class: 'forum-doc__dust', 'aria-hidden': 'true' });
  const found = typeof requestAnimationFrame === 'function' ? canvas.getContext('2d') : null;
  if (!found) return;
  const context: CanvasRenderingContext2D = found;
  root.append(canvas);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dust = new WeakMap<Element, Dust>();
  let frame = 0;
  let last = 0;

  function spawn(item: Particle, width: number, height: number, fresh: boolean) {
    const speed = 4 + Math.random() * 10;
    const angle = Math.random() * Math.PI * 2;
    item.x = Math.random() * width;
    item.y = Math.random() * height;
    item.vx = Math.cos(angle) * speed;
    item.vy = Math.sin(angle) * speed;
    item.life = 0.8 + Math.random() * 2.2;
    item.age = fresh ? Math.random() * item.life : 0;
    item.size = 0.6 + Math.random() * 0.8;
  }

  function dustOf(element: Element, width: number, height: number, image: boolean): Dust {
    const current = dust.get(element);
    if (current && Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1) return current;
    const count = Math.min(MAX_PARTICLES, Math.round((width * height) / (image ? IMAGE_DENSITY : TEXT_DENSITY)));
    const particles = Array.from({ length: count }, () => {
      const item: Particle = { x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1 };
      spawn(item, width, height, true);
      return item;
    });
    const next: Dust = { width, height, particles, cover: current?.cover ?? 1 };
    dust.set(element, next);
    return next;
  }

  /** Revelado: passando o mouse, com o cursor dentro (texto) ou com o mouse sobre a imagem. */
  function revealed(element: Element, image: boolean): boolean {
    if (image) return element.closest('.media-card')?.matches(':hover') ?? false;
    return element.matches(':hover') || element.classList.contains('is-revealed');
  }

  function draw(now: number) {
    frame = 0;
    if (signal.aborted) return;
    const targets = Array.from(editor.querySelectorAll(TARGETS));
    const still = reduced.matches;
    const elapsed = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;

    const box = editor.getBoundingClientRect();
    const left = box.left + editor.clientLeft;
    const top = box.top + editor.clientTop;
    const width = editor.clientWidth;
    const height = editor.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    Object.assign(canvas.style, {
      left: `${editor.offsetLeft + editor.clientLeft}px`,
      top: `${editor.offsetTop + editor.clientTop}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    for (const element of targets) {
      const image = element instanceof HTMLImageElement;
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) continue;
      if (bounds.bottom < top || bounds.top > top + height) continue;
      const state = dustOf(element, bounds.width, bounds.height, image);
      // Some aos poucos ao revelar e volta aos poucos ao esconder de novo.
      // A imagem com o mouse em cima mantém boa parte das partículas (continua difícil de ver).
      const goal = revealed(element, image) ? (image ? 0.65 : 0) : 1;
      state.cover += (goal - state.cover) * (still ? 1 : Math.min(1, elapsed * 8));
      if (state.cover < 0.02) continue;

      // Na imagem, a cor vem do véu (--forum-doc-dust no CSS); no texto, é a cor do texto.
      const veil = image ? element.closest('.media-card')?.querySelector('.media-spoiler') : null;
      const style = getComputedStyle(veil ?? element);
      const color = (veil && style.getPropertyValue('--forum-doc-dust').trim()) || style.color;
      context.fillStyle = color;
      // Texto em várias linhas: só as partes de cada linha.
      const rects = image ? [bounds] : Array.from(element.getClientRects());
      context.save();
      context.beginPath();
      for (const rect of rects) context.rect(rect.left - left, rect.top - top, rect.width, rect.height);
      context.clip();
      for (const item of state.particles) {
        if (!still) {
          item.age += elapsed;
          item.x += item.vx * elapsed;
          item.y += item.vy * elapsed;
          if (item.age >= item.life || item.x < 0 || item.y < 0 || item.x > state.width || item.y > state.height)
            spawn(item, state.width, state.height, false);
        }
        // Acende e apaga ao longo da vida de cada ponto.
        const glow = still ? 0.8 : Math.sin((item.age / item.life) * Math.PI);
        context.globalAlpha = glow * state.cover;
        context.fillRect(bounds.left - left + item.x, bounds.top - top + item.y, item.size, item.size);
      }
      context.restore();
    }
    context.globalAlpha = 1;
    if (targets.length) schedule(still ? 250 : 0);
    else last = 0;
  }

  let timer = 0;
  function schedule(delay = 0) {
    if (frame || timer || signal.aborted) return;
    if (delay) {
      timer = window.setTimeout(() => {
        timer = 0;
        schedule();
      }, delay);
      return;
    }
    frame = requestAnimationFrame(draw);
  }

  // Volta a animar quando aparece um conteúdo oculto novo.
  const watcher = new MutationObserver(() => schedule());
  watcher.observe(editor, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-spoiler'] });
  editor.addEventListener('scroll', () => schedule(), { signal, passive: true });
  reduced.addEventListener('change', () => schedule(), { signal });
  signal.addEventListener('abort', () => {
    watcher.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    canvas.remove();
  });
  schedule();
}
