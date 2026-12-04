# MorseJs_Forum — editor de documentos do fórum TottemCamp

Biblioteca em TypeScript com o editor das publicações do fórum do **TottemCamp**, mais uma
página de demonstração que funciona sozinha.

- Uma dependência em tempo de execução: o Shiki (`shiki` ^4.5, a mesma versão do TottemCamp), que realça o bloco de código e só é baixado quando o primeiro bloco aparece. React é opcional, só para o componente em `./react`.
- Várias instâncias funcionam na mesma página: não há IDs fixos nem variáveis em `window`.
- Grava sempre no formato do TottemCamp: texto simples ou `::tottem-rich::` seguido de HTML de uma lista fechada (veja [Formato gravado](#formato-gravado)), mais as [extensões](#extensões-do-formato) de largura, alinhamento, linha e spoiler das imagens e de largura da tabela.

---

## Instalação

O pacote é privado (`@tottem/forum-editor`). Para instalar no app a partir de uma cópia local
do repositório:

```bash
npm install ../MorseJs_Forum
```

Ou direto do repositório git:

```bash
npm install git+<endereço-do-repositório>#<branch>
```

O pacote publica só a pasta `dist/`. Se a instalação vier do código-fonte, rode `npm run build` antes.

### Desenvolvimento

Requer Node.js 20 ou mais novo.

| Comando | O que faz |
|---|---|
| `npm install` | instala as ferramentas de desenvolvimento |
| `npm run dev` | abre a demonstração em <http://localhost:5173> |
| `npm run build` | gera `dist/` (ESM, tipos `.d.ts` e `styles.css`) |
| `npm run build:demo` | gera a demonstração estática em `demo-dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` / `npm run lint:css` | ESLint (`strict`) e Stylelint (proíbe cores fixas) |
| `npm test` | testes com Vitest + jsdom |
| `npm run messages` | regenera `src/messages.ts` depois de mudar algum texto da interface |
| `npm run check` | tudo acima em sequência |

---

## Uso da biblioteca

```ts
import { createForumDocumentEditor } from '@tottem/forum-editor';
import '@tottem/forum-editor/styles.css';

const editor = createForumDocumentEditor(document.querySelector('#corpo')!, {
  id: 'corpo-da-publicacao',          // id da área editável (para <label for>)
  ariaLabel: 'Conteúdo da publicação',
  placeholder: 'Escreva sua publicação…',
  initialValue: rascunho,            // texto simples ou ::tottem-rich::…
  onChange(serialized, { words, characters }) {
    salvar(serialized);
  },
  // Opcionais
  lang: 'pt-BR',
  maxMedia: 10,
  translate: (text, params) => i18n.t(text, params),
  onPrepareMedia: async (url, signal) => (await analisarImagem(url, signal)).id,
  mediaUrl: (id) => `/api/v1/link-cards/${id}/media`,
  onRequestEmoji: (button) => abrirSeletorDeEmoji(button),
  onRequestCode: (seed, existing) => abrirJanelaDeCodigo(seed, existing),
  onAnnotatedImage: async (blob) => (await enviarImagemMarcada(blob)).id,
});

editor.getValue();      // texto gravável
editor.setValue(texto); // limpa pela lista de permissões e hidrata
editor.destroy();       // remove o editor, ouvintes, popovers, diálogos e observadores
```

### Opções

| Opção | Obrigatória | Descrição |
|---|---|---|
| `id`, `ariaLabel`, `placeholder` | sim | id, rótulo acessível e texto de espera da área editável |
| `onChange(serialized, stats)` | sim | chamada a cada mudança com o texto gravável e `{ words, characters }` |
| `lang` | não | idioma da ortografia do navegador (`lang` e `spellcheck`). Padrão: `pt-BR` |
| `initialValue` | não | texto inicial no formato gravado |
| `maxMedia` | não | limite de imagens. Padrão: 10 |
| `textColors` | não | amostras de cor do texto. Padrão: `DEFAULT_TEXT_COLORS` (8 cores) |
| `translate` | não | tradução; recebe o texto em português e os parâmetros `{nome}` |
| `onRequestCode` | não | abre a janela de código do app, que responde com `insertCode(markdown)` ou `cancelCode()`. Sem ela, o editor usa a janela embutida "Inserir Bloco de Código", igual à do chat |
| `onRequestEmoji` | não | abre o seletor de emoji do app, que insere o emoji e chama `changedExternally()`. Sem ela, o botão não aparece |
| `onPrepareMedia` | não | recebe o link de uma imagem e devolve o UUID da cópia aprovada pela moderação, ou lança `Error` com a mensagem para o usuário. Links de vídeo e de arquivo não passam por aqui: entram direto como cartão. Sem ela, "Adicionar mídia" não aparece |
| `mediaUrl` | não | endereço da cópia aprovada. Padrão: `/api/v1/link-cards/${id}/media` |
| `onAnnotatedImage` | não | recebe a imagem marcada (`Blob`) e devolve o UUID da nova cópia aprovada. Sem ela, a marcação fica desligada |

### Controle

`createForumDocumentEditor` devolve `{ editor, emojiButton, getValue, setValue, getStats, focus,
insertCode, cancelCode, insertLink, changedExternally, saved, destroy }`.

### Funções do formato

Também exportadas para o app exibir e validar o texto fora do editor:

| Exportação | Uso |
|---|---|
| `serializeDocument(root)` | desenho do editor → texto gravado |
| `sanitizeDocumentHtml(html)` | limpa um HTML pela lista de permissões |
| `documentHtml(serialized)` | texto gravado → HTML permitido (texto simples vira um `<p>` por linha) |
| `hydrateDocument(editor, { translate, mediaUrl })` | põe os controles do editor no HTML limpo |
| `RICH_PREFIX` | `'::tottem-rich::'` |
| `MESSAGES` | todas as frases da interface (`readonly string[]`), para o catálogo de tradução |
| `DEFAULT_TEXT_COLORS`, `defaultTranslate` | valores padrão |

### Componente React

```tsx
import { useRef } from 'react';
import { ForumDocumentEditor } from '@tottem/forum-editor/react';
import type { ForumEditorController } from '@tottem/forum-editor';
import '@tottem/forum-editor/styles.css';

function Corpo({ rascunho, onSalvar }: Props) {
  const ref = useRef<ForumEditorController>(null);
  return (
    <ForumDocumentEditor
      ref={ref}
      className="corpo-da-publicacao"
      id="corpo"
      ariaLabel="Conteúdo da publicação"
      placeholder="Escreva sua publicação…"
      initialValue={rascunho}
      onChange={(value) => onSalvar(value)}
    />
  );
}
```

O componente recebe as mesmas opções por props. Ele cria o editor uma única vez e chama
`destroy()` ao desmontar. As funções mais recentes (`onChange`, `onPrepareMedia`…) são lidas
por `useRef`, então trocar uma função não recria o editor. Mudar `initialValue` depois de montar
não troca o texto; para isso use `ref.current.setValue(...)`.

### Visual

Todo o CSS fica sob `.forum-doc` e usa só as variáveis `--tc-*` do TottemCamp (`--tc-text`,
`--tc-border`, `--tc-accent`, `--tc-menu-bg`, `--tc-shadow-md`…). Os valores dessas variáveis
**não** vêm na biblioteca: o app (ou a demonstração, em `demo/demo.css`) os define.

A altura da área de texto é ajustável por `--forum-doc-min-height` (padrão 220px) e
`--forum-doc-max-height` (padrão 560px), com rolagem interna.

---

## Bloco de código

Funciona como o bloco de código do chat do TottemCamp.

**Janela "Inserir Bloco de Código"** (botão da barra, `/` ou **Editar** num bloco):

| Campo | Opções |
|---|---|
| Linguagem de Programação | Texto Puro, JavaScript, TypeScript, HTML, CSS, JSON, Python, SQL, C#, Java, C++, Rust, Go, Markdown, Bash / Shell. Padrão: JavaScript |
| Tema Visual (Shiki) | Vitesse Dark (padrão) e One Dark Pro |
| Código ou Texto | o código; **Inserir Código** fica desligado enquanto estiver vazio |

- Tab escreve dois espaços, Ctrl+Enter (⌘+Enter) insere, Esc, **Cancelar** e o **X** fecham sem inserir.
- O código é gravado sem os espaços e linhas vazias das pontas.
- Um bloco novo abre com a linguagem e o tema da última vez. **Editar** abre com os do bloco; um bloco antigo com linguagem fora da lista mantém a dela.
- A janela devolve o mesmo texto da janela do chat: `` ```python `` + quebra + código + quebra + `` ``` ``, com `:tema` depois da linguagem quando o tema não é o Vitesse Dark (`` ```python:one-dark-pro ``). Um app que passa `onRequestCode` responde no mesmo formato.

**No editor**, o bloco mostra "Linguagem: Python", os botões **Editar**, **Copiar** (vira "Copiado!" por 2 segundos) e **Remover**, e o código realçado pelo Shiki. O fundo do tema não entra, só as cores do texto, como no chat. Até o realce chegar, aparece o código sem cores. O realce é só exibição: o que é gravado é o `<pre>` do formato abaixo.

## Formato gravado

`getValue()` devolve:

- **Texto simples:** linhas separadas por `\n`, quando não há nenhuma formatação.
- **Documento formatado:** `::tottem-rich::` seguido de HTML com **apenas** os elementos e atributos abaixo.

Os controles do editor nunca são gravados. Não há atributo `style`, classes, nem nenhum atributo
fora desta lista. Linhas vazias no começo e no fim são removidas. `setValue(x)` seguido de
`getValue()` devolve exatamente `x` para qualquer texto válido.

### Blocos

| Bloco | HTML gravado |
|---|---|
| Parágrafo | `<p>…</p>`; linha vazia: `<p><br></p>` |
| Títulos | `<h1>`…`<h4>` com `id="section-<uuid>"`. H5/H6 viram `<h4>` |
| Citação | `<blockquote>` com blocos dentro (`<p>`, listas, títulos) |
| Listas | `<ul>`, `<ol>`, `<li>`; subníveis como `<ul>`/`<ol>` dentro do `<li>` |
| Lista de tarefas | `<ul data-task><li data-checked="true">feito</li><li>pendente</li></ul>` |
| Separador | `<hr>` |
| Código | `<pre data-language="ts" data-theme="vitesse-dark"><code>texto escapado</code></pre>` |
| Tabela | `<table><tbody><tr><th>…</th><td>…</td></tr></tbody></table>` |
| Bloco retrátil | `<details data-fold open><summary>título</summary><div>blocos</div></details>` (sem `open` quando recolhido) |
| Sumário | `<nav data-toc="{json}"></nav>` |
| Imagem | `<figure data-card="<uuid>"></figure>` |

- **Células da tabela:** contêm blocos (normalmente `<p>`).
- **Código:** `language` e `theme` seguem `/^[a-z0-9_+-]{1,64}$/i`.
- **Sumário:** JSON escapado com `&quot;`, no formato `{"title":"","levels":[1,2,3,4],"excluded":[],"hierarchy":true,"numbered":false}`. `title` com até 120 caracteres; `levels` só de 1 a 4; `excluded` com até 200 ids de títulos.
- **Imagem:** o `uuid` segue `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/`.

### Dentro das linhas

| Recurso | HTML gravado |
|---|---|
| Estilos | `<strong>`, `<em>`, `<u>`, `<s>`, `<sup>`, `<sub>`, `<code>`, `<br>` |
| Link | `<a href="…">`, só `http:`/`https:`, sem usuário e senha |
| Cor do texto | `<span data-color="#rrggbb">` (hex de 6 dígitos, minúsculo); a cor padrão não é gravada |
| Conteúdo oculto | `<span data-spoiler="true" data-spoiler-type="spoiler\|sensivel\|18plus">` |
| Emoji do app | `<img data-emoji="…">` é gravado como o texto de `data-emoji` |

### Medida e posição

| Atributo | Onde | Valores |
|---|---|---|
| `data-align` | `p`, `h1`–`h4`, `li`, `td`, `th` | `center`, `right`, `justify` (`left` não é gravado) |
| `data-color` | `td`, `th` | `#rrggbb` |
| `data-width` | `td`, `th`, **só na primeira linha** | porcentagem de 3 a 100, arredondada a 0,1; as larguras somam 100 |
| `data-height` | `tr` | px de 24 a 800 |

---

## Extensões do formato

**Estas extensões estão em uso.** O editor grava os atributos abaixo além dos da lista acima. O
TottemCamp precisa aceitá-los no `sanitize` do servidor e na exibição; enquanto não aceitar, o
servidor os descarta e a imagem volta ao tamanho cheio, à esquerda e sem spoiler.

| Recurso | Atributo | Elemento | Valores válidos |
|---|---|---|---|
| Largura da imagem | `data-width` | `figure[data-card]` | porcentagem da linha, de 10 a 100, arredondada a 0,1 (sem o atributo = 100) |
| Alinhamento da imagem | `data-align` | `figure[data-card]` | `center`, `right` (sem o atributo = esquerda). Numa linha de imagens, todas gravam o alinhamento da linha |
| Imagens lado a lado | `data-row` | `figure[data-card]` | o mesmo UUID (regex da imagem) em **duas ou mais** figuras **vizinhas**; um `data-row` sem vizinha igual é descartado. Se as larguras somarem mais de 100, as imagens encolhem para caber |
| Imagem oculta | `data-spoiler="true"` e `data-spoiler-type` | `figure[data-card]` | os mesmos tipos do texto oculto (`spoiler`, `sensivel`, `18plus`) |
| Largura da tabela | `data-width` | `table` | porcentagem de 10 a 100, arredondada a 0,1 (sem o atributo = 100) |
| Largura do vídeo | `data-width` | `p` que é só um link de vídeo (veja abaixo) | porcentagem de 10 a 100, arredondada a 0,1 (sem o atributo = 640px no máximo). Em qualquer outro `p`, é descartado |

Ordem dos atributos na figura: `data-card`, `data-width`, `data-align`, `data-row`,
`data-spoiler`, `data-spoiler-type`. Exemplo:

```html
<figure data-card="<uuid>" data-width="48" data-row="<uuid-da-linha>"></figure>
<figure data-card="<uuid>" data-width="48" data-row="<uuid-da-linha>" data-spoiler="true" data-spoiler-type="sensivel"></figure>
```

**Vídeo e arquivo** são gravados como um parágrafo só com o link, `<p><a href="…">…</a></p>`,
com o texto igual ao endereço. O vídeo pode ter também o alinhamento (`data-align`, que já faz
parte do formato) e a largura (`data-width`, a extensão acima):

```html
<p data-align="center" data-width="60"><a href="https://youtu.be/dQw4w9WgXcQ">https://youtu.be/dQw4w9WgXcQ</a></p>
```

- **Vídeo** (YouTube, Vimeo ou arquivo `.mp4`, `.webm`…): no editor vira um quadro 16:9 com a capa
  (só no YouTube, `i.ytimg.com`), o botão de play e "Assista no YouTube". **O player só é carregado
  no clique**, dentro do quadro: `iframe` do `youtube-nocookie.com` ou do `player.vimeo.com`, com
  `sandbox`, ou `<video>` para arquivo. O player nunca é gravado nem entra no histórico de
  desfazer. A cor do play vem de `--tc-video-play` (sem ela, `--tc-danger-text`).
- **Arquivo** (`.pdf`, `.zip`, `.docx`…): cartão com ícone, nome do arquivo, site e "Abrir arquivo";
  nada é baixado.
- **No TottemCamp:** até ele desenhar o quadro e liberar o `iframe` desses dois endereços (no
  `sanitize` da exibição e no `frame-src` da CSP), o vídeo aparece como link comum. Isso muda a
  regra "`iframe` proibido" do `prompt-morsejs-forum.md`: o `iframe` não é gravado, mas aparece no
  clique.

### Edição de mídia e tabela

- **Imagem:** alças nas laterais mudam a largura (clique duplo volta a 100%); o botão de
  alinhamento alterna esquerda, centro e direita; o botão de spoiler esconde a imagem sob
  partículas animadas. Arrastar uma imagem pela alça até o lado de outra põe as duas na mesma
  linha; arrastar para cima ou para baixo da linha tira a imagem dela. "Mover para cima" ou
  "para baixo" junta a imagem à imagem (ou linha) vizinha quando as duas cabem lado a lado do
  tamanho que estão; se não cabem, troca a imagem de lugar com a vizinha.
- **Vídeo:** a mesma barra da imagem (arrastar, mover para cima e para baixo, alinhar e remover) e as mesmas alças de largura; o play abre o player no quadro. O vídeo não entra em linha de imagens: mover só troca de lugar com o bloco vizinho.
- **Separador:** botão na barra, ao lado do bloco retrátil (também no menu "/").
- **Marcação:** a borracha apaga só a marcação em que você clica, e cada apagada pode ser desfeita.
- **Tabela:** a alça no canto inferior direito muda a largura e a altura da tabela inteira (as
  linhas crescem na mesma proporção); clique duplo volta ao tamanho padrão.
- **Spoiler:** como no Telegram, o texto some e a imagem fica bem borrada, cobertos de pontinhos
  que se mexem e piscam cada um no seu ritmo (um `canvas` fora da área editável, que não entra
  no texto gravado). Aparecem ao passar o mouse ou ao pôr o cursor dentro. Com "reduzir
  movimento" ligado no sistema, os pontos ficam parados.

---

## O que foi movido para a demonstração

Estes recursos saíram da biblioteca e ficam só em `demo/`:

- **Exportar HTML** (com o sumário montado, as imagens como `<img>` e um estilo de leitura);
- **tema claro e escuro** (os valores das variáveis `--tc-*` estão em `demo/demo.css`);
- **"Área de edição"**: modos Padrão e Área Total;
- **rascunho salvo no `localStorage`** (título, texto e modo da página);
- **logotipo e cabeçalho da página**;
- **dicas de botão** (`data-tooltip`): na biblioteca são só o atributo; a demonstração as desenha por CSS e o TottemCamp usa o seu `SharedTooltip`;
- **painel de emoji vazio**: o botão abre um painel sem emojis, só com o aviso de onde eles vão aparecer. Os emojis são os do TottemCamp, que entram pelo seletor dele (`onRequestEmoji`);
- **análise de mídia simulada**: `onPrepareMedia` confere se o link abre como imagem, devolve um id novo e guarda no `localStorage` o link de cada id; `mediaUrl` mostra a imagem original desse link (sem link guardado, uma imagem local de exemplo). A biblioteca continua sem carregar a imagem de origem: quem decide o endereço é o `mediaUrl` do app.

Também saíram, sem substituto na biblioteca: a ponte de ortografia nativa (agora só `spellcheck` e `lang`), a busca de
mídia por `fetch`/`HEAD` (agora é o app que analisa, por `onPrepareMedia`) e as imagens em base64.
Os vídeos voltaram de outro jeito: capa primeiro, player só no clique.

---

## Estrutura

```
src/
  index.ts              exportações públicas
  engine.ts             createForumDocumentEditor (barra, histórico, colar, atalhos)
  core.ts               peças comuns da instância (seleção, popovers, diálogos)
  blocks.ts             código, retrátil, imagem
  codeHighlighter.ts    realce do Shiki (linguagens, temas e HTML iguais aos do chat)
  tables.ts  tasks.ts  toc.ts  slashMenu.ts  media.ts  imageViewer.ts
  contextMenu.ts  codeDialog.ts  colorPicker.ts  inlineTools.ts  icons.ts
  format/document.ts    serializar, ler (lista de permissões) e hidratar
  format/rules.ts       regras do formato (regex, limites, RICH_PREFIX)
  messages.ts           MESSAGES (gerado por npm run messages)
  palette.ts  i18n.ts
  react/                componente ForumDocumentEditor
  styles/editor.css     CSS sob .forum-doc
demo/                   página independente (index.html, demo.ts, demo.css)
tests/                  Vitest + jsdom
```
