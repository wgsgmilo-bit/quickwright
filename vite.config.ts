import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Quickwright uses Vite for the web UI and for the Tauri WebView bundle.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 3002,
    strictPort: false,
    host: '0.0.0.0',
    watch: {
      // Tauri rebuilds its own Rust sources; Vite does not need to watch them.
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
