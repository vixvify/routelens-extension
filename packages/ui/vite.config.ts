import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    modulePreload: false,
    outDir: fileURLToPath(
      new URL('../extension/dist/webview', import.meta.url),
    ),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: 'main.js',
        assetFileNames: 'main[extname]',
        inlineDynamicImports: true,
      },
    },
  },
});
