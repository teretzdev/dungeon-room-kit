import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the built preview runs from any sub-path (GitHub Pages).
  base: './',
  publicDir: 'rooms',
  server: {
    host: '0.0.0.0',
    port: 3002,
    strictPort: true,
  },
  build: { target: 'es2022' },
});
