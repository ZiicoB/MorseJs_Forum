# Morsejs Editor (TottemCamp Fórum)

Editor de texto rico e publicação voltado para a plataforma **TottemCamp / Fórum**. O projeto combina formatação avançada de texto, realce de sintaxe de código com Shiki, manipulação e anotação visual de imagens, blocos de tabelas interativas, comandos rápidos por barra (/) e suporte a múltiplos modos de layout e exportação em HTML.

---

## Como Executar

### Pré-requisitos
- **Node.js 20+** instalado no computador.

### Executando localmente
1. Abra um terminal na pasta raiz do projeto.
2. Inicie o servidor embutido:
   `ash
   npm start
   ```
3. Acesse no navegador: [http://localhost:3000](http://localhost:3000)

> O servidor local (server.mjs) serve os módulos ES e assets do diretório dist/. Não é necessária nenhuma instalação pesada para rodar a aplicação web.

---

## Funcionalidades Principais

### 1. Formatação de Conteúdo e Barra de Ferramentas
- **Títulos e Estrutura:** Cabeçalhos (H1 a H4), listas não ordenadas, listas numeradas e listas de tarefas interativas (*To-do list*).
- **Estilos de Texto:** Negrito (Ctrl+B), Itálico (Ctrl+I), Sublinhado (Ctrl+U), Tachado, Sobrescrito e Subscrito.
- **Seletor de Cores:** Paleta rápida de cores e painel avançado com saturação, luminosidade, matiz e seletor hexadecimal.
- **Citações e Blocos Retráteis:** Bloco de citação formatado e blocos retráteis expansíveis/recolhíveis com título e corpo.
- **Contador em Tempo Real:** Rodapé com contagem dinâmica e precisa de palavras e caracteres (suportando grafemas complexos e emojis via Intl.Segmenter).

### 2. Comandos Rápidos (/)
Digite / em uma linha vazia ou durante a edição para abrir o menu rápido de inserção:
- **Style:** Heading 1–3, Bullet List, Numbered List, To-do list, Blockquote, Code Block.
- **Insert:** Tabela, Linha divisória/separador e Sumário dinâmico (*Table of Contents*).
- **Upload:** Envio direto de imagens locais (PNG, JPEG, WebP, GIF até 2 MB).

### 3. Blocos de Código (Syntax Highlighting)
- Integração completa com o **Shiki**, fornecendo realce de sintaxe fiel ao VS Code.
- Suporte a dezenas de linguagens de programação e temas visuais (como *One Dark Pro* e *Vitesse Dark*).
- Ação integrada para copiar o código com um clique.

### 4. Mídias e Imagens
- **Redimensionamento:** Alças laterais interativas para ajuste fluido de largura.
- **Organização e Linhas:** Imagens reduzidas podem compartilhar a mesma linha lado a lado (.media-row) com alinhamento à esquerda, centro ou direita.
- **Anotações e Marcações em Imagens:** Dê dois cliques em qualquer imagem para abrir o visualizador ampliado com ferramentas de:
  - Desenho livre (caneta) com espessura ajustável.
  - Formas geométricas (retângulo, elipse, linha, seta).
  - Inserção de caixas de texto com cores customizáveis.
  - Borracha por contato e histórico próprio de Desfazer/Refazer.
- **Vídeos incorporados:** Suporte a vídeos do YouTube, Vimeo e MP4 preservando proporção natural 16:9 sem distorções.

### 5. Tabelas Interativas
- Inserção de tabelas com controle de linhas e colunas.
- Alças superiores e laterais para redimensionar, mover e reordenar dados.
- Menus contextuais para inserção, duplicação, limpeza, exclusão e alinhamento de células.

### 6. Sumário Automático (*Table of Contents*)
- Geração automática de sumário a partir dos cabeçalhos do documento.
- Configuração de níveis visíveis (H1 a H4), numeração e hierarquia.
- Links navegáveis diretamente para as seções correspondentes no artigo.

### 7. Correção Ortográfica e Menu do Sistema
- O corretor ortográfico nativo do navegador fica ativado por padrão em português (pt-BR), sinalizando erros com o sublinhado vermelho.
- O clique com o botão direito abre o menu de contexto nativo do sistema operacional/navegador para correções rápidas e inclusão de termos no dicionário pessoal.

---

## Estrutura do Projeto

```
├── dist/                   # Arquivos servidos ao navegador
│   ├── index.html          # Estrutura HTML do editor
│   ├── editor.css          # Estilos gerais da interface e ferramentas
│   ├── editor.js           # Lógica principal, histórico e salvamento
│   ├── blocks.js & .css    # Suporte a tabelas e blocos dinâmicos
│   ├── commands.js         # Menu rápido acionado por \