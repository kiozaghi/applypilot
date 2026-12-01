import { defineConfig } from 'vite';

const target = process.env.FF_TARGET === 'content' ? 'content' : 'bg';

export default defineConfig({
  build: {
    emptyOutDir: false,
    outDir: 'dist-firefox',
    lib:
      target === 'bg'
        ? {
            entry: 'src/background/service-worker.ts',
            name: 'ApplyPilotBackground',
            formats: ['iife'],
            fileName: () => 'background-firefox.js',
          }
        : {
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
