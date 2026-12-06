import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 3001
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0
  }
});
