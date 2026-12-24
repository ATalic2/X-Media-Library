import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({ plugins: [react()], base: './', build: { outDir: 'dist', emptyOutDir: true, rollupOptions: { input: { gallery: 'gallery.html', background: 'src/background.ts' }, output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' } } }, test: { environment: 'jsdom' } });
