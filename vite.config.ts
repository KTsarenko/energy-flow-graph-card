import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: () => 'my-energy-graph-card.js' },
    target: 'es2021',
    minify: 'esbuild',
    emptyOutDir: true,
  },
});
