import { defineConfig } from 'vite';

// Só a página de demonstração; a biblioteca é empacotada pelo tsup.
export default defineConfig({
  root: 'demo',
  publicDir: 'public',
  build: { outDir: '../demo-dist', emptyOutDir: true },
  server: { port: 5173, strictPort: false },
});
