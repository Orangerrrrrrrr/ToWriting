import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@towriting/core': path.resolve(__dirname, '../core/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3821',
      '/media': 'http://127.0.0.1:3821',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
