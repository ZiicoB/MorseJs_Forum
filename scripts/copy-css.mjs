import { copyFileSync, mkdirSync } from 'node:fs';

// O CSS da biblioteca é publicado como está, em "./styles.css".
mkdirSync('dist', { recursive: true });
copyFileSync('src/styles/editor.css', 'dist/styles.css');
