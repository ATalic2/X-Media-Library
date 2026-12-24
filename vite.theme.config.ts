import { defineConfig } from 'vite';

export default defineConfig({ build: { outDir: 'dist', emptyOutDir: false, lib: { entry: 'src/popup/themeBridge.ts', formats: ['iife'], name: 'ImageCollectorThemeBridge', fileName: () => 'theme.js' } } });
