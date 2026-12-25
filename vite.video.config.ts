import { defineConfig } from 'vite';

export default defineConfig({ build: { outDir: 'dist', emptyOutDir: false, lib: { entry: 'src/popup/videoBridge.ts', formats: ['iife'], name: 'XMediaLibraryVideos', fileName: () => 'video.js' } } });
