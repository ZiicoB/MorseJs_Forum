// Gera src/messages.ts com todos os textos que passam por t('…') no código e os rótulos
// das cores padrão. Rode com `npm run messages` depois de mudar algum texto.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );

export function collectMessages(root = 'src') {
  const found = new Set();
  for (const file of walk(root).filter((name) => /\.tsx?$/.test(name) && !name.endsWith('messages.ts'))) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\(\s*'([^']+)'/g)) found.add(match[1]);
  }
  const palette = readFileSync(join(root, 'palette.ts'), 'utf8');
  for (const match of palette.matchAll(/label: '([^']+)'/g)) found.add(match[1]);
  return [...found].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())) {
  const messages = collectMessages();
  const lines = messages.map((text) => `  ${JSON.stringify(text)}: ${JSON.stringify(text)},`);
  writeFileSync(
    'src/messages.ts',
    [
      '/**',
      ' * Todos os textos da interface, em português. A chave é o próprio texto: um app que',
      ' * traduz o editor monta a sua tabela a partir daqui e passa `translate`.',
      ' * Gerado por scripts/messages.mjs (npm run messages).',
      ' */',
      'export const MESSAGES: Readonly<Record<string, string>> = Object.freeze({',
      ...lines,
      '});',
      '',
    ].join('\n'),
  );
  console.log(`${messages.length} textos em src/messages.ts`);
}
