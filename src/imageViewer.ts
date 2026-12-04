import { mediaCard } from './blocks';
import { closeDialog, copyText, node, showDialog, type EditorCore } from './core';
import { iconMarkup, type ForumIconName } from './icons';
import { blockWidth, mediaAlignment } from './format/rules';
import { ANNOTATION_DEFAULT_COLOR } from './palette';

type Shape = 'pen' | 'line' | 'arrow' | 'rect' | 'ellipse';
/** A borracha apaga só a marcação tocada pelo ponteiro. */
type Tool = Shape | 'eraser';
interface Point {
  x: number;
  y: number;
}
interface Mark {
  tool: Shape;
  color: string;
  size: number;
  points: Point[];
}

export interface ImageViewerOptions {
  /**
   * Recebe a imagem com a marcação desenhada e devolve o id da nova cópia aprovada.
   * Sem ela, a marcação fica desativada (a imagem nova teria que passar pela moderação).
   */
  onAnnotatedImage?: ((blob: Blob) => Promise<string>) | undefined;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Distância de um ponto a um segmento. */
function segmentDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const step = length ? clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(point.x - (a.x + step * dx), point.y - (a.y + step * dy));
}

/** Diz se o ponto toca o traço da marcação (com uma folga de `reach`). */
export function markHit(mark: Mark, point: Point, reach: number): boolean {
  const first = mark.points[0];
  const last = mark.points.at(-1);
  if (!first || !last) return false;
  const near = reach + mark.size / 2;
  if (mark.tool === 'pen') {
    if (mark.points.length === 1) return Math.hypot(point.x - first.x, point.y - first.y) <= near;
    return mark.points.slice(1).some((current, index) => {
      const previous = mark.points[index];
      return previous ? segmentDistance(point, previous, current) <= near : false;
    });
  }
  if (mark.tool === 'line' || mark.tool === 'arrow') return segmentDistance(point, first, last) <= near;
  const left = Math.min(first.x, last.x);
  const right = Math.max(first.x, last.x);
  const top = Math.min(first.y, last.y);
  const bottom = Math.max(first.y, last.y);
  if (mark.tool === 'rect') {
    const corners: Point[] = [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
    ];
    return corners.some((corner, index) => {
      const next = corners[(index + 1) % 4];
      return next ? segmentDistance(point, corner, next) <= near : false;
    });
  }
  // Elipse: distância aproximada até o contorno.
  const rx = (right - left) / 2;
  const ry = (bottom - top) / 2;
  if (rx < 1 || ry < 1) return segmentDistance(point, first, last) <= near;
  const cx = left + rx;
  const cy = top + ry;
  const scale = Math.hypot((point.x - cx) / rx, (point.y - cy) / ry);
  return Math.abs(scale - 1) * Math.min(rx, ry) <= near;
}

/**
 * Visualizador de imagem (porte do image-viewer.js do MorseJs): zoom, deslocar,
 * ajustar à janela e copiar o link. A marcação só aparece com `onAnnotatedImage`.
 */
export function setupImageViewer(core: EditorCore, options: ImageViewerOptions) {
  const { root, signal, t, editor } = core;
  const on = { signal };
  const annotate = options.onAnnotatedImage;

  const dialog = node('dialog', { class: 'forum-doc__dialog forum-doc__viewer', 'aria-label': t('Visualizar imagem') });
  const header = node('div', { class: 'forum-doc__viewer-bar' });
  const iconButton = (label: string, icon: ForumIconName, attributes: Record<string, string> = {}) => {
    const button = node('button', { type: 'button', 'aria-label': label, 'data-tooltip': label, ...attributes });
    button.innerHTML = iconMarkup(icon);
    return button;
  };
  const zoomOut = iconButton(t('Diminuir zoom'), 'minus');
  const zoomValue = node('output', { class: 'forum-doc__viewer-zoom' }, '100%');
  const zoomIn = iconButton(t('Aumentar zoom'), 'plus');
  const fitButton = iconButton(t('Ajustar à janela'), 'fit');
  const markToggle = node('button', { type: 'button', 'aria-pressed': 'false', class: 'forum-doc__viewer-mark' });
  markToggle.innerHTML = iconMarkup('pen');
  markToggle.append(node('span', {}, t('Marcação')));
  markToggle.hidden = !annotate;
  const closeButton = iconButton(t('Fechar imagem'), 'close', { class: 'forum-doc__viewer-close' });
  header.append(node('strong', {}, t('Visualizar imagem')), zoomOut, zoomValue, zoomIn, fitButton, markToggle, closeButton);

  const viewport = node('div', {
    class: 'forum-doc__viewer-viewport',
    tabindex: '0',
    'aria-label': t('Imagem ampliada. Use os botões para zoom e arraste para deslocar.'),
  });
  const stage = node('div', { class: 'forum-doc__viewer-stage' });
  const photo = node('img', { alt: '', draggable: 'false' });
  const canvas = node('canvas', { class: 'forum-doc__viewer-canvas', 'aria-hidden': 'true' });
  stage.append(photo, canvas);
  viewport.append(stage);

  const tools = node('div', { class: 'forum-doc__viewer-tools', role: 'toolbar', 'aria-label': t('Ferramentas de marcação') });
  tools.hidden = true;
  const toolLabels: Array<[Tool, string, ForumIconName]> = [
    ['pen', t('Desenho livre'), 'pen'],
    ['line', t('Linha'), 'line'],
    ['arrow', t('Seta'), 'arrow'],
    ['rect', t('Retângulo'), 'rect'],
    ['ellipse', t('Elipse'), 'ellipse'],
    ['eraser', t('Borracha: apaga a marcação em que você clicar'), 'erase'],
  ];
  for (const [tool, label, icon] of toolLabels) tools.append(iconButton(label, icon, { 'data-tool': tool, 'aria-pressed': 'false' }));
  const swatches = node('span', { class: 'forum-doc__viewer-swatches' });
  for (const { label, value } of core.textColors) {
    const swatch = node('button', { type: 'button', 'aria-label': label, 'data-tooltip': label, 'data-mark-color': value });
    swatch.style.background = value;
    swatches.append(swatch);
  }
  const sizeInput = node('input', { type: 'range', min: '2', max: '20', step: '1', value: '4', 'aria-label': t('Espessura da marcação') });
  const undoButton = iconButton(t('Desfazer marcação'), 'undo');
  const redoButton = iconButton(t('Refazer marcação'), 'redo');
  tools.append(swatches, sizeInput, undoButton, redoButton);

  const footer = node('div', { class: 'forum-doc__viewer-foot' });
  const status = node('p', { class: 'forum-doc__viewer-status', role: 'status' });
  const copyLink = node('button', { type: 'button' });
  copyLink.innerHTML = iconMarkup('link');
  copyLink.append(node('span', {}, t('Copiar link')));
  const save = node('button', { type: 'button', class: 'forum-doc__primary' }, t('Salvar marcação'));
  save.hidden = true;
  footer.append(status, copyLink, save);
  dialog.append(header, tools, viewport, footer);
  root.append(dialog);

  let card: HTMLElement | null = null;
  let width = 1000;
  let height = 1000;
  let base = 1;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let gesture:
    | { kind: 'pan'; x: number; y: number; pan: Point }
    | { kind: 'draw'; mark: Mark }
    | { kind: 'erase'; before: Mark[] }
    | null = null;
  let marking = false;
  let tool: Tool = 'pen';
  let color = ANNOTATION_DEFAULT_COLOR;
  let marks: Mark[] = [];
  /** Estados anteriores e desfeitos (cada um é a lista inteira de marcações). */
  let past: Mark[][] = [];
  let future: Mark[][] = [];
  let saving: AbortController | null = null;

  function updateTransform() {
    const w = width * base * zoom;
    const h = height * base * zoom;
    pan.x = clamp(pan.x, -Math.max(w / 2, viewport.clientWidth / 2), Math.max(w / 2, viewport.clientWidth / 2));
    pan.y = clamp(pan.y, -Math.max(h / 2, viewport.clientHeight / 2), Math.max(h / 2, viewport.clientHeight / 2));
    stage.style.width = `${width}px`;
    stage.style.height = `${height}px`;
    stage.style.transform = `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${base * zoom})`;
    zoomValue.value = `${Math.round(zoom * 100)}%`;
    zoomOut.disabled = zoom <= 0.25;
    zoomIn.disabled = zoom >= 8;
  }
  function fit(reset = false) {
    if (!dialog.open) return;
    const availableWidth = Math.max(100, viewport.clientWidth - 40);
    const availableHeight = Math.max(100, viewport.clientHeight - 40);
    base = Math.min(availableWidth / width, availableHeight / height, 1);
    if (reset) {
      zoom = 1;
      pan = { x: 0, y: 0 };
    }
    updateTransform();
  }
  const changeZoom = (factor: number) => {
    zoom = clamp(zoom * factor, 0.25, 8);
    updateTransform();
  };

  /* Marcação ------------------------------------------------------------- */
  function drawMark(context: CanvasRenderingContext2D, mark: Mark) {
    const [first, ...rest] = mark.points;
    const last = mark.points.at(-1);
    if (!first || !last) return;
    context.strokeStyle = mark.color;
    context.lineWidth = mark.size;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    if (mark.tool === 'pen') {
      context.moveTo(first.x, first.y);
      for (const point of rest) context.lineTo(point.x, point.y);
    } else if (mark.tool === 'rect') {
      context.rect(Math.min(first.x, last.x), Math.min(first.y, last.y), Math.abs(last.x - first.x), Math.abs(last.y - first.y));
    } else if (mark.tool === 'ellipse') {
      context.ellipse(
        (first.x + last.x) / 2,
        (first.y + last.y) / 2,
        Math.abs(last.x - first.x) / 2,
        Math.abs(last.y - first.y) / 2,
        0,
        0,
        Math.PI * 2,
      );
    } else {
      context.moveTo(first.x, first.y);
      context.lineTo(last.x, last.y);
      if (mark.tool === 'arrow') {
        const angle = Math.atan2(last.y - first.y, last.x - first.x);
        const length = Math.max(12, mark.size * 4);
        context.moveTo(last.x - length * Math.cos(angle - 0.5), last.y - length * Math.sin(angle - 0.5));
        context.lineTo(last.x, last.y);
        context.lineTo(last.x - length * Math.cos(angle + 0.5), last.y - length * Math.sin(angle + 0.5));
      }
    }
    context.stroke();
  }
  function render() {
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const mark of marks) drawMark(context, mark);
    if (gesture?.kind === 'draw') drawMark(context, gesture.mark);
    undoButton.disabled = !past.length;
    redoButton.disabled = !future.length;
    save.disabled = !marks.length || Boolean(saving);
  }
  function setTool(value: Tool) {
    tool = value;
    tools.querySelectorAll<HTMLElement>('[data-tool]').forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset['tool'] === value)),
    );
    viewport.classList.toggle('is-erasing', marking && value === 'eraser');
  }
  function setColor(value: string) {
    color = value;
    swatches.querySelectorAll<HTMLElement>('[data-mark-color]').forEach((button) =>
      button.classList.toggle('is-active', button.dataset['markColor'] === value),
    );
  }
  function setMarking(value: boolean) {
    marking = value && Boolean(annotate);
    markToggle.setAttribute('aria-pressed', String(marking));
    tools.hidden = !marking;
    save.hidden = !marking;
    viewport.classList.toggle('is-marking', marking);
    viewport.classList.toggle('is-erasing', marking && tool === 'eraser');
    render();
  }
  function imagePoint(event: PointerEvent): Point {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * width, 0, width),
      y: clamp(((event.clientY - rect.top) / rect.height) * height, 0, height),
    };
  }

  viewport.addEventListener(
    'pointerdown',
    (event) => {
      if (!card || (event.button !== 0 && event.button !== 1)) return;
      event.preventDefault();
      viewport.focus();
      try {
        viewport.setPointerCapture(event.pointerId);
      } catch {
        /* O ponteiro já foi solto. */
      }
      if (!marking || event.button === 1 || event.altKey) {
        gesture = { kind: 'pan', x: event.clientX, y: event.clientY, pan: { ...pan } };
        return;
      }
      const point = imagePoint(event);
      if (tool === 'eraser') {
        gesture = { kind: 'erase', before: marks };
        erase(point);
        return;
      }
      gesture = { kind: 'draw', mark: { tool, color, size: Number(sizeInput.value), points: [point, point] } };
      render();
    },
    on,
  );
  viewport.addEventListener(
    'pointermove',
    (event) => {
      if (!gesture) return;
      if (gesture.kind === 'pan') {
        pan = { x: gesture.pan.x + event.clientX - gesture.x, y: gesture.pan.y + event.clientY - gesture.y };
        updateTransform();
        return;
      }
      const point = imagePoint(event);
      if (gesture.kind === 'erase') {
        erase(point);
        return;
      }
      if (gesture.mark.tool === 'pen') gesture.mark.points.push(point);
      else gesture.mark.points[1] = point;
      render();
    },
    on,
  );
  /** Apaga as marcações sob o ponteiro (a folga acompanha o zoom). */
  function erase(point: Point) {
    const reach = 6 / (base * zoom);
    const kept = marks.filter((mark) => !markHit(mark, point, reach));
    if (kept.length === marks.length) return;
    marks = kept;
    render();
  }
  const finishGesture = () => {
    if (gesture?.kind === 'draw') {
      past.push(marks);
      marks = [...marks, gesture.mark];
      future = [];
    } else if (gesture?.kind === 'erase' && gesture.before !== marks) {
      past.push(gesture.before);
      future = [];
    }
    gesture = null;
    render();
  };
  viewport.addEventListener('pointerup', finishGesture, on);
  viewport.addEventListener('pointercancel', finishGesture, on);
  viewport.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 1.1 : 1 / 1.1);
    },
    { passive: false, signal },
  );
  viewport.addEventListener(
    'keydown',
    (event) => {
      if (event.key === '+' || event.key === '=') changeZoom(1.25);
      else if (event.key === '-') changeZoom(1 / 1.25);
      else if (event.key === '0') fit(true);
      else return;
      event.preventDefault();
    },
    on,
  );
  zoomIn.addEventListener('click', () => changeZoom(1.25), on);
  zoomOut.addEventListener('click', () => changeZoom(1 / 1.25), on);
  fitButton.addEventListener('click', () => fit(true), on);
  markToggle.addEventListener('click', () => setMarking(!marking), on);
  tools.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element;
      const toolButton = target.closest<HTMLElement>('[data-tool]');
      if (toolButton?.dataset['tool']) setTool(toolButton.dataset['tool'] as Tool);
      const swatch = target.closest<HTMLElement>('[data-mark-color]');
      if (swatch?.dataset['markColor']) setColor(swatch.dataset['markColor']);
    },
    on,
  );
  undoButton.addEventListener(
    'click',
    () => {
      const previous = past.pop();
      if (!previous) return;
      future.push(marks);
      marks = previous;
      render();
    },
    on,
  );
  redoButton.addEventListener(
    'click',
    () => {
      const next = future.pop();
      if (!next) return;
      past.push(marks);
      marks = next;
      render();
    },
    on,
  );

  copyLink.addEventListener(
    'click',
    async () => {
      status.textContent = (await copyText(dialog, signal, photo.src))
        ? t('Link copiado para a área de transferência.')
        : t('Não foi possível copiar o link.');
    },
    on,
  );

  save.addEventListener(
    'click',
    async () => {
      if (!annotate || !card || !marks.length || saving) return;
      const target = card;
      const output = document.createElement('canvas');
      output.width = width;
      output.height = height;
      const context = output.getContext('2d');
      if (!context) return;
      let blob: Blob | null = null;
      try {
        context.drawImage(photo, 0, 0, width, height);
        for (const mark of marks) drawMark(context, mark);
        blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, 'image/png'));
      } catch {
        blob = null;
      }
      if (!blob) {
        status.textContent = t('Não foi possível gerar a imagem marcada.');
        return;
      }
      const current = new AbortController();
      saving = current;
      save.textContent = t('Enviando…');
      render();
      try {
        const id = await annotate(blob);
        if (current.signal.aborted || signal.aborted) return;
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))
          throw new Error(t('O id devolvido para a imagem não é válido.'));
        if (target.isConnected) {
          core.beforeChange();
          // A imagem nova mantém a largura, o alinhamento e o spoiler da anterior.
          target.replaceWith(
            mediaCard(core.blocks, id, {
              width: blockWidth(target.dataset['width']),
              align: mediaAlignment(target.dataset['mediaAlign']),
              spoiler: target.dataset['spoiler'] === 'true' ? (target.dataset['spoilerType'] ?? 'spoiler') : null,
            }),
          );
          core.commit();
        }
        saving = null;
        close();
      } catch (reason) {
        if (current.signal.aborted) return;
        status.textContent =
          reason instanceof Error && reason.message ? reason.message : t('Não foi possível salvar a marcação.');
      } finally {
        if (saving === current) saving = null;
        save.textContent = t('Salvar marcação');
        render();
      }
    },
    on,
  );

  function open(target: HTMLElement) {
    const image = target.querySelector('img');
    if (!image || target.classList.contains('is-failed')) return;
    card = target;
    width = image.naturalWidth || 1000;
    height = image.naturalHeight || 1000;
    canvas.width = width;
    canvas.height = height;
    marks = [];
    past = [];
    future = [];
    gesture = null;
    status.textContent = '';
    photo.src = image.src;
    photo.alt = image.alt;
    setTool('pen');
    setColor(color);
    setMarking(false);
    showDialog(dialog);
    fit(true);
    closeButton.focus();
  }
  function close() {
    saving?.abort();
    saving = null;
    gesture = null;
    closeDialog(dialog);
    const target = card;
    card = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else editor.focus({ preventScroll: true });
  }
  closeButton.addEventListener('click', close, on);
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      close();
    },
    on,
  );
  const observer = new ResizeObserver(() => fit());
  observer.observe(viewport);
  signal.addEventListener('abort', () => {
    observer.disconnect();
    saving?.abort();
  });

  return { open, close, isOpen: () => dialog.open, link: () => (dialog.open ? photo.src : null), dialog };
}
