import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// GitHub Pages のサブパスでも動くよう相対パスで出力する
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        gpuTest: resolve(import.meta.dirname, 'gpu-test.html'),
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120000,
  },
});
