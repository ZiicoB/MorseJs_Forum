import { afterEach, describe, expect, it } from 'vitest';
import { RICH_PREFIX, sanitizeDocumentHtml, serializeDocument } from '../src/index';
import { mount } from './helpers';

const CARD = '123e4567-e89b-42d3-a456-426614174000';
const TOC = escape(JSON.stringify({ title: 'Sumário', levels: [1, 2], excluded: [], hierarchy: true, numbered: false }));

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

/** Um documento com todos os blocos do formato, já na forma gravada. */
const ALL_BLOCKS =
  RICH_PREFIX +
  [
    '<h1 id="section-aaaa1111">Título</h1>',
    `<nav data-toc="${TOC}"></nav>`,
    '<p data-align="center">Texto <strong>negrito</strong> <em>itálico</em> <u>sublinhado</u> <s>tachado</s> ' +
      'x<sup>2</sup> H<sub>2</sub>O <span data-color="#e06464">vermelho</span> ' +
      '<span data-spoiler="true" data-spoiler-type="sensivel">oculto</span> ' +
      '<a href="https://example.com/">link</a> <code>codigo</code></p>',
    '<h2 id="section-bbbb2222" data-align="right">Seção</h2>',
    '<h3 id="section-cccc3333">Três</h3>',
    '<h4 id="section-dddd4444">Quatro</h4>',
    '<blockquote><p>Citação</p><p>Segunda linha</p></blockquote>',
    '<ul><li>um<ul><li>dois</li></ul></li><li>três</li></ul>',
    '<ol><li>primeiro</li><li>segundo</li></ol>',
    '<ul data-task><li data-checked="true">feito</li><li>pendente</li></ul>',
    '<pre data-language="ts" data-theme="github-dark"><code>const a = 1 &lt; 2;\n  return a;</code></pre>',
    `<figure data-card="${CARD}"></figure>`,
    '<details data-fold open><summary>Mais</summary><div><p>Dentro</p></div></details>',
    '<details data-fold><summary>Fechado</summary><div><p>Escondido</p></div></details>',
    '<table><tbody>' +
      '<tr data-height="60"><th data-width="40"><p>A</p></th><th data-width="60"><p>B</p></th></tr>' +
      '<tr><td data-align="center" data-color="#4caf78"><p>1</p></td><td><p>2</p></td></tr>' +
      '</tbody></table>',
    '<hr>',
    '<p>fim</p>',
  ].join('');

afterEach(() => {
  document.body.replaceChildren();
});

describe('formato gravado', () => {
  it('setValue → getValue devolve o mesmo texto com todos os blocos', () => {
    const { controller } = mount({ initialValue: ALL_BLOCKS });
    expect(controller.getValue()).toBe(ALL_BLOCKS);
    controller.setValue(controller.getValue());
    expect(controller.getValue()).toBe(ALL_BLOCKS);
  });

  it('o desenho do editor não vaza para o texto gravado', () => {
    const { controller } = mount({ initialValue: ALL_BLOCKS });
    const value = controller.getValue();
    expect(value).not.toMatch(/\sstyle=|\sclass=|contenteditable|aria-|data-editor-ui|<button|<img|<svg/);
  });

  it('texto simples continua texto simples', () => {
    const { controller } = mount();
    controller.setValue('primeira linha\n\nterceira <b>não é tag</b>');
    expect(controller.getValue()).toBe('primeira linha\n\nterceira <b>não é tag</b>');
  });

  it('corta linhas vazias no começo e no fim', () => {
    const { controller } = mount();
    controller.setValue(`${RICH_PREFIX}<p><br></p><p><br></p><h2 id="section-eeee5555">Oi</h2><p><br></p>`);
    expect(controller.getValue()).toBe(`${RICH_PREFIX}<h2 id="section-eeee5555">Oi</h2>`);
    controller.setValue('\n\nmeio\n\n');
    expect(controller.getValue()).toBe('meio');
  });

  it('documento vazio grava texto vazio', () => {
    const { controller } = mount();
    expect(controller.getValue()).toBe('');
    controller.setValue(`${RICH_PREFIX}<p><br></p>`);
    expect(controller.getValue()).toBe('');
  });

  it('serializeDocument lê um contêiner qualquer', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>só texto</p>';
    expect(serializeDocument(root)).toBe('só texto');
  });
});

describe('lista de elementos permitidos', () => {
  const hostile = [
    '<p onclick="alert(1)" style="color:red" class="x" title="t">texto</p>',
    '<script>alert("script")</script>',
    '<style>p{color:red}</style>',
    '<iframe src="https://example.com"></iframe>',
    '<img src="https://example.com/a.png" onerror="alert(1)">',
    '<img src="data:image/png;base64,iVBORw0KGgo=">',
    '<p><a href="javascript:alert(1)">js</a> <a href="data:text/html,oi">data</a> <a href="https://u:p@example.com">senha</a> <a href="https://example.com/">ok</a></p>',
    '<nav data-toc="{quebrado"></nav>',
    '<nav data-toc="{&quot;levels&quot;:[9]}"></nav>',
    '<figure data-card="../../etc/passwd"></figure>',
    '<figure data-card="nao-e-uuid"><img src="https://example.com/x.png"></figure>',
    '<table><tbody><tr data-height="99999"><td data-width="500" data-color="red">c</td></tr></tbody></table>',
    '<pre data-language="js&quot; onload=&quot;x" data-theme="&lt;b&gt;"><code>x</code></pre>',
    '<h2 id="javascript:alert(1)">t</h2>',
    '<span data-color="url(x)">cor</span>',
    '<span data-spoiler="true" data-spoiler-type="outro">s</span>',
    '<svg><script>alert(2)</script></svg>',
    '<object data="x"></object><embed src="x">',
  ].join('');

  it('sanitizeDocumentHtml descarta tudo o que não está na lista', () => {
    const clean = sanitizeDocumentHtml(hostile);
    for (const forbidden of [
      'onclick', 'onerror', 'style=', 'class=', 'title=', '<script', 'alert', '<style', '<iframe', '<img',
      'base64', 'javascript:', 'data:text', 'u:p@', 'data-toc', '<figure', 'passwd', '99999', '500',
      'data-color="red"', 'onload', '&lt;b&gt;', 'url(x)', '<svg', '<object', '<embed',
    ])
      expect(clean, forbidden).not.toContain(forbidden);
    expect(clean).toContain('<p>texto</p>');
    expect(clean).toContain('<a href="https://example.com/">');
    expect(clean).toContain('data-spoiler-type="spoiler"');
    expect(clean).toContain('<h2>t</h2>');
  });

  it('o editor limpa o texto recebido por setValue', () => {
    const { controller, host } = mount();
    controller.setValue(RICH_PREFIX + hostile);
    const value = controller.getValue();
    for (const forbidden of ['onclick', 'style=', 'script', 'alert', 'iframe', '<img', 'javascript:', 'data-toc', '<figure', '99999'])
      expect(value, forbidden).not.toContain(forbidden);
    expect(host.querySelector('script, iframe, object, embed, img[src^="data:"]')).toBeNull();
    expect(host.querySelectorAll('[onclick], [onerror]')).toHaveLength(0);
  });

  it('nunca carrega a imagem de origem, só o endereço da cópia aprovada', () => {
    const { host } = mount({
      initialValue: `${RICH_PREFIX}<figure data-card="${CARD}"><img src="https://origem.example/foto.png"></figure>`,
      mediaUrl: (id) => `/copias/${id}`,
    });
    const images = Array.from(host.querySelectorAll('.forum-doc__body img'), (image) => image.getAttribute('src'));
    expect(images).toEqual([`/copias/${CARD}`]);
  });
});
