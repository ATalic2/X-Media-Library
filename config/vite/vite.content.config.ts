import { defineConfig } from 'vite';

export default defineConfig({ build: { outDir: 'dist', emptyOutDir: false, lib: { entry: 'src/popup/content.ts', formats: ['iife'], name: 'ImageCollectorContent', fileName: () => 'content.js' } } });
