# Morsejs-Editor

Morsejs-Editor é um editor de texto rico - feito para o TottemCamp

## Abrir no computador

Instale Node.js 20 ou superior. Extraia o ZIP e abra um terminal na pasta Morsejs-Editor

Execute `npm start` e abra http://localhost:3000 no navegador.

Os arquivos compilados estão incluídos. Esse comando usa apenas o Node.js, sem instalação adicional de pacotes. Use Ctrl+C para encerrar o servidor. Sirva o editor por HTTP, pois o carregamento dos módulos de código depende disso.

## Alterar o projeto

- `dist/index.html` contém a estrutura e parte dos estilos originais.
- `dist/editor.css` contém os estilos dos controles e blocos.
- `dist/editor.js` contém a lógica própria do editor. Este arquivo é fonte editável, apesar de estar dentro de dist.
- `dist/icons.js` contém os ícones SVG e a preparação das dicas dos controles.
- `dist/image-viewer.js` e `dist/image-viewer.css` contêm o visualizador e as ferramentas de marcação de imagens.
- `dist/color-picker.js` e `dist/color-picker.css` contêm o seletor flutuante compartilhado de cores.
- `src/code-block.js` contém a integração editável com Shiki.
- `dist/code-block.js` e os demais módulos JavaScript de dist são o resultado do empacotamento do Shiki, com linguagens e temas.
- `package.json` e `package-lock.json` registram as dependências e suas versões.
- `third-party-licenses` contém os avisos de licença das dependências.

Para instalar as ferramentas de desenvolvimento, execute `npm ci`. Após alterar src/code-block.js, execute `npm run build`. Alterações em index.html, editor.css e editor.js aparecem ao recarregar a página.

## Imagens e marcações

Dê dois cliques em uma imagem para ampliá-la. Use os controles de zoom ou arraste para deslocar a imagem. Ative **Marcação** para desenhar, inserir texto, criar retângulos, elipses, linhas e setas. Na ferramenta de seleção, arraste um objeto para movê-lo e use o ponto no canto para redimensionar. A cor altera o objeto selecionado ou os próximos objetos. A borracha remove objetos inteiros.

As marcações têm seu próprio desfazer/refazer. **Salvar** aplica as alterações; **Cancelar** ou fechar oferece salvar, descartar ou continuar quando há alterações pendentes. O rascunho mantém a imagem original e os objetos editáveis, e a exportação HTML inclui as marcações em SVG. Imagens hospedadas em outros sites continuam dependendo de seus endereços originais.

O botão **Formas** abre um menu com retângulo, elipse, linha e seta. O controle ao lado define de 2 a 20 px a espessura do traço ou o tamanho da fonte, e também edita a marcação selecionada. A borracha apaga objetos pelo contato com o desenho; sua ponta fica roxa quando encontra uma marcação. Arrastar a borracha conta como uma operação de desfazer.

Os seletores de cor do texto e das marcações usam o mesmo painel flutuante. Escolha a cor e confirme em **Aplicar**; clicar fora ou pressionar Esc cancela. O conta-gotas fica disponível quando o navegador oferece suporte à API EyeDropper.

## Tabelas, comandos e sumário

- O botão **Tabela**, antes do bloco retrátil, define as dimensões iniciais. Clique em uma célula para exibir as alças de tabela, linha e coluna. Arraste as alças para mover; clique com o botão esquerdo ou direito para abrir as opções. Os botões **+** à direita e abaixo acrescentam colunas e linhas.
- Os menus permitem ordenar mantendo os dados associados, inserir, duplicar, limpar, excluir, aplicar cores e alinhar na horizontal e vertical. Excluir a última linha ou coluna limpa seu conteúdo e mantém a tabela válida. Tab percorre as células e cria uma linha ao sair da última célula.
- Digite **/** no texto para abrir os grupos **Style**, **Insert** e **Upload**. Continue digitando para filtrar, use as setas e Enter para executar ou Esc para fechar. Blocos que criariam tabelas aninhadas são desabilitados dentro de células.
- **Separador** insere uma linha horizontal. **Enviar imagem** aceita PNG, JPEG, WebP e GIF de até 2 MB; imagens enviadas ficam incorporadas ao rascunho local, sujeito ao limite de armazenamento do navegador.
- **Sumário / Table of contents** sempre abre uma explicação e depois a configuração. Escolha níveis H1–H4, títulos incluídos, hierarquia e numeração. A prévia acompanha as opções. Após inserir, os links navegam para os títulos; alterações e novos títulos atualizam os itens automaticamente. Use **Editar sumário** para reconfigurar.
- `dist/blocks.js` e `dist/blocks.css` implementam tabelas e estilos dos novos blocos; `dist/commands.js` implementa o menu de comandos; `dist/toc.js` implementa o sumário. São fontes editáveis sem etapa de compilação.
- As operações usam o histórico e o rascunho existentes. A exportação HTML preserva tabelas, separadores e links do sumário, sem seus controles de edição. A opção Ask AI da referência não foi incluída porque o editor não possui integração com um serviço de IA.

### Correções de interação das tabelas e do menu

As alças de linha e coluna acompanham a célula sob o mouse. A barra superior da coluna é roxa; a alça da tabela fica separada à esquerda. Os botões de adicionar aparecem apenas na última linha/coluna e permanecem acessíveis ao passar o mouse até eles. Arraste as divisórias para ajustar as dimensões: uma divisória interna redistribui a largura entre as duas colunas adjacentes; a borda final altera a largura total. Cada arraste é uma operação de histórico.

O menu `/` agora contém somente os grupos e itens das referências: Style (Heading 1–3, Bullet List, Numbered List, To-do list, Blockquote, Code Block), Insert (Table, Separator, Table of contents) e Upload (Image). A indicação `/Filter...` é uma sobreposição fora do conteúdo. Pressionar Espaço imediatamente após `/` fecha o menu sem acrescentar o espaço. Consultas já iniciadas aceitam espaços.

`dist/inline-tools.js` implementa as listas de tarefas. Enter continua a lista; Enter no item vazio sai dela. O estado das caixas é preservado no rascunho, no histórico e no HTML exportado.
## Imagens, largura de página e contadores

Selecionar uma imagem direciona o menu Alinhamento para a sua linha de imagens. Os três alinhamentos preservam dimensões e ordem. Imagens reduzidas podem compartilhar uma linha: insira a próxima com a imagem anterior selecionada ou arraste pela alça até outra imagem; uma linha lateral indica a posição. A linha usa fluxo normal com quebra automática e 16 px de intervalo. Os espaços vazios intencionais do usuário são preservados. `dist/image-layout.js` implementa esse comportamento.

O botão Área de edição, imediatamente após Alinhamento, oferece Padrão, ABNT e Área Total. Área Total amplia a coluna interna sem mudar a largura externa do painel; ABNT respeita as cores do tema ativo. O modo e suas configurações fazem parte do rascunho e do histórico; o HTML exportado inclui seus estilos. Em ABNT, o painel Tipo do trecho identifica explicitamente citações longas, notas, legendas e referências. Configurar ABNT permite escolher a fonte, os recuos, o tamanho reduzido e a numeração dos títulos. Regras, fontes e limitações estão em [docs/ABNT.md](docs/ABNT.md). A tela é uma folha contínua que cresce com o texto; a impressão realiza a paginação. `dist/presentation.js` e `dist/presentation.css` implementam a apresentação.

O rodapé mostra palavras e caracteres, separados por um ponto roxo. A contagem inclui espaços e quebras entre blocos, acentos combinados e emojis completos como um caractere. Título da publicação, sumário gerado, imagens e controles são excluídos. Células com texto são separadas por tabulação e linhas por quebra de linha. Conteúdo de blocos recolhidos é incluído, pois pertence ao documento.

## Correção ortográfica

`dist/spelling.js` habilita português do Brasil nos campos de texto existentes e dinâmicos, desabilitando correção em código, URLs, valores de cores e medidas. Usa o recurso nativo e não envia texto ao backend. No navegador, o corretor nativo fica desligado de propósito (veja o motivo em [docs/ELECTRON-spelling.md](docs/ELECTRON-spelling.md)). O aplicativo de mesa em Electron, com corretor nativo pt-BR de verdade, fica na pasta irmã [Aplicativo](../Aplicativo/README.md), fora desta pasta.

Os menus de botão direito são próprios da aplicação. dist/context-menu.js implementa as ações de edição e a navegação por teclado; dist/spelling-menu.js integra sugestões nativas quando a ponte Electron está disponível e informa a indisponibilidade no navegador comum. As alças de redimensionamento das imagens desaparecem desde o botão de arraste pressionado até sua liberação ou cancelamento. O indicador lateral não faz parte do documento salvo ou exportado.
