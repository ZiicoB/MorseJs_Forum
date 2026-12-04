import { afterEach, describe, expect, it } from 'vitest';
import { RICH_PREFIX, sanitizeDocumentHtml } from '../src/index';
import { blockWidth, linkKind, mediaAlignment, videoSource } from '../src/format/rules';
import { markHit } from '../src/imageViewer';
import { mount } from './helpers';

const A = '123e4567-e89b-42d3-a456-426614174000';
const B = '223e4567-e89b-42d3-a456-426614174000';
const C = '323e4567-e89b-42d3-a456-426614174000';
const ROW = '423e4567-e89b-42d3-a456-426614174000';

/** Documento com todas as extensões do formato, já na forma gravada (numa linha, todas as imagens gravam o alinhamento da linha). */
const EXTENSIONS =
  RICH_PREFIX +
  [
    `<figure data-card="${A}" data-width="60" data-align="center" data-spoiler="true" data-spoiler-type="sensivel"></figure>`,
    `<figure data-card="${B}" data-width="45" data-align="right" data-row="${ROW}"></figure>`,
    `<figure data-card="${C}" data-width="45" data-align="right" data-row="${ROW}"></figure>`,
    '<p><a href="https://youtu.be/abc123">https://youtu.be/abc123</a></p>',
    '<p><a href="https://example.com/manual.pdf">https://example.com/manual.pdf</a></p>',
    '<table data-width="70"><tbody><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table>',
    '<p>fim</p>',
  ].join('');

afterEach(() => {
  document.body.replaceChildren();
});

describe('extensões do formato', () => {
  it('largura, alinhamento, linha, spoiler da imagem e largura da tabela voltam iguais', () => {
    const { controller } = mount({ initialValue: EXTENSIONS });
    expect(controller.getValue()).toBe(EXTENSIONS);
    controller.setValue(controller.getValue());
    expect(controller.getValue()).toBe(EXTENSIONS);
  });

  it('no editor, imagens da mesma linha ficam juntas e os links de vídeo e arquivo viram cartões', () => {
    const { host } = mount({ initialValue: EXTENSIONS, mediaUrl: (id) => `/copias/${id}` });
    const row = host.querySelector('.media-row');
    expect(row?.querySelectorAll('.media-card')).toHaveLength(2);
    const cards = Array.from(host.querySelectorAll<HTMLElement>('.link-card'));
    expect(cards.map((card) => card.dataset['href'])).toEqual([
      'https://youtu.be/abc123',
      'https://example.com/manual.pdf',
    ]);
    expect(cards[0]?.classList.contains('link-card--video')).toBe(true);
    expect(cards[1]?.classList.contains('link-card--file')).toBe(true);
    // Nada é carregado de fora: sem iframe, vídeo ou imagem de origem.
    expect(host.querySelector('iframe, video, audio, object, embed')).toBeNull();
    const images = Array.from(host.querySelectorAll('.forum-doc__body img'), (image) => image.getAttribute('src'));
    expect(images).toEqual([`/copias/${A}`, `/copias/${B}`, `/copias/${C}`]);
  });

  it('um link com texto próprio continua link comum', () => {
    const value = `${RICH_PREFIX}<p><a href="https://youtu.be/abc123">assista</a></p>`;
    const { controller, host } = mount({ initialValue: value });
    expect(host.querySelector('.link-card')).toBeNull();
    expect(controller.getValue()).toBe(value);
  });

  it('o sanitizador descarta valores fora da regra e linha com uma imagem só', () => {
    const clean = sanitizeDocumentHtml(
      [
        `<figure data-card="${A}" data-width="5" data-align="justify" data-row="nao-e-uuid"></figure>`,
        `<figure data-card="${B}" data-width="500" data-align="left" data-row="${ROW}"></figure>`,
        `<p>texto</p><figure data-card="${C}" data-row="${ROW}" data-spoiler="true" data-spoiler-type="outro"></figure>`,
        '<table data-width="3"><tbody><tr><td>x</td></tr></tbody></table>',
      ].join(''),
    );
    for (const forbidden of ['data-width', 'data-align', 'data-row', 'nao-e-uuid', 'outro'])
      expect(clean, forbidden).not.toContain(forbidden);
    expect(clean).toContain(`<figure data-card="${C}" data-spoiler="true" data-spoiler-type="spoiler">`);
  });

  it('apagar uma das duas imagens da linha desfaz a linha', () => {
    const { controller, host } = mount({ initialValue: EXTENSIONS });
    const remove = host.querySelector<HTMLButtonElement>('.media-row [data-media-action="delete"]');
    expect(remove).not.toBeNull();
    remove?.click();
    expect(host.querySelector('.media-row')).toBeNull();
    expect(controller.getValue()).not.toContain('data-row');
    expect(controller.getValue()).toContain(`<figure data-card="${C}" data-width="45" data-align="right"></figure>`);
  });
});

describe('vídeo', () => {
  const VIDEO = 'https://youtu.be/dQw4w9WgXcQ';
  const VALUE =
    RICH_PREFIX +
    [
      `<p data-align="center" data-width="60"><a href="${VIDEO}">${VIDEO}</a></p>`,
      '<p><a href="https://vimeo.com/76979871">https://vimeo.com/76979871</a></p>',
      '<p>fim</p>',
    ].join('');

  it('volta igual, com largura e alinhamento no parágrafo do link', () => {
    const { controller } = mount({ initialValue: VALUE });
    expect(controller.getValue()).toBe(VALUE);
    controller.setValue(controller.getValue());
    expect(controller.getValue()).toBe(VALUE);
  });

  it('mostra a capa e o play, e só carrega o player no clique', () => {
    const { host, controller } = mount({ initialValue: VALUE });
    const card = host.querySelector<HTMLElement>('.video-card--youtube');
    expect(card?.dataset['width']).toBe('60');
    expect(card?.querySelector('.video-thumb')?.getAttribute('src')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(host.querySelector('iframe')).toBeNull();
    card?.querySelector<HTMLButtonElement>('[data-video-action="play"]')?.click();
    const player = card?.querySelector('iframe');
    expect(player?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0');
    expect(player?.getAttribute('sandbox')).toContain('allow-scripts');
    // O player nunca é gravado.
    expect(controller.getValue()).toBe(VALUE);
  });

  it('o sanitizador só deixa data-width no parágrafo que é só um link de vídeo', () => {
    const clean = sanitizeDocumentHtml(
      [
        `<p data-width="50"><a href="${VIDEO}">assista</a></p>`,
        '<p data-width="50">texto</p>',
        '<p data-width="50"><a href="https://example.com/a.pdf">https://example.com/a.pdf</a></p>',
        `<p data-width="5"><a href="${VIDEO}">${VIDEO}</a></p>`,
      ].join(''),
    );
    expect(clean).not.toContain('data-width');
  });

  it('link do YouTube sem id de vídeo vira cartão de link', () => {
    const { host } = mount({ initialValue: `${RICH_PREFIX}<p><a href="https://youtu.be/abc">https://youtu.be/abc</a></p>` });
    expect(host.querySelector('.video-card')).toBeNull();
    expect(host.querySelector('.link-card--video')).not.toBeNull();
  });

  it('videoSource lê o id do YouTube e do Vimeo', () => {
    expect(videoSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' });
    expect(videoSource('https://youtube.com/shorts/dQw4w9WgXcQ')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' });
    expect(videoSource('https://vimeo.com/76979871')).toEqual({ provider: 'vimeo', id: '76979871' });
    expect(videoSource('https://example.com/filme.mp4')).toEqual({ provider: 'file', href: 'https://example.com/filme.mp4' });
    expect(videoSource('https://youtu.be/curto')).toBeNull();
    expect(videoSource('https://example.com/manual.pdf')).toBeNull();
  });
});

describe('regras das extensões', () => {
  it('blockWidth aceita de 10 a 100 e não grava 100', () => {
    expect(blockWidth('45.26')).toBe(45.3);
    expect(blockWidth(10)).toBe(10);
    expect(blockWidth('9.9')).toBeNull();
    expect(blockWidth('100')).toBeNull();
    expect(blockWidth(140)).toBeNull();
    expect(blockWidth('abc')).toBeNull();
  });

  it('mediaAlignment só aceita centro e direita', () => {
    expect(mediaAlignment('center')).toBe('center');
    expect(mediaAlignment('right')).toBe('right');
    expect(mediaAlignment('left')).toBeNull();
    expect(mediaAlignment(null)).toBeNull();
  });

  it('linkKind reconhece vídeos e arquivos', () => {
    expect(linkKind('https://www.youtube.com/watch?v=abc')).toBe('video');
    expect(linkKind('https://youtu.be/abc')).toBe('video');
    expect(linkKind('https://vimeo.com/12345')).toBe('video');
    expect(linkKind('https://example.com/filme.MP4')).toBe('video');
    expect(linkKind('https://example.com/a/manual.pdf?v=2')).toBe('file');
    expect(linkKind('https://example.com/pacote.zip')).toBe('file');
    expect(linkKind('https://example.com/foto.png')).toBeNull();
    expect(linkKind('https://www.youtube.com/@canal')).toBeNull();
    expect(linkKind('não é link')).toBeNull();
  });
});

describe('borracha da marcação', () => {
  type Mark = Parameters<typeof markHit>[0];
  const mark = (tool: Mark['tool'], points: [number, number][]): Mark => ({
    tool,
    color: '#ff0000',
    size: 4,
    points: points.map(([x, y]) => ({ x, y })),
  });

  it('acerta só a marcação que está perto do clique', () => {
    const line = mark('line', [[0, 0], [100, 0]]);
    expect(markHit(line, { x: 50, y: 3 }, 2)).toBe(true);
    expect(markHit(line, { x: 50, y: 20 }, 2)).toBe(false);

    const pen = mark('pen', [[0, 0], [10, 10], [20, 0]]);
    expect(markHit(pen, { x: 15, y: 5 }, 2)).toBe(true);
    expect(markHit(pen, { x: 10, y: 0 }, 2)).toBe(false);

    // Retângulo e elipse: só a borda conta, o meio fica livre.
    const rect = mark('rect', [[0, 0], [100, 60]]);
    expect(markHit(rect, { x: 100, y: 30 }, 2)).toBe(true);
    expect(markHit(rect, { x: 50, y: 30 }, 2)).toBe(false);

    const ellipse = mark('ellipse', [[0, 0], [100, 60]]);
    expect(markHit(ellipse, { x: 50, y: 0 }, 2)).toBe(true);
    expect(markHit(ellipse, { x: 50, y: 30 }, 2)).toBe(false);
  });
});
