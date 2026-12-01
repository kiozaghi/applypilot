import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    emptyOutDir: false,
    outDir: 'dist',
    lib: {
      entry: 'src/content/content-entry.ts',
      name: 'ApplyPilotContent',
      formats: ['iife'],
      fileName: () => 'content-entry.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
