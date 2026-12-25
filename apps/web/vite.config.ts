import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // No env variables are exposed to the client: all secrets live on the API server.
  envPrefix: 'LIFEOS_PUBLIC_',
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.API_PORT ?? 4000}`, changeOrigin: false } },
  },
  build: { sourcemap: false, outDir: 'dist' },
  test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: ['src/test-setup.ts'] },
});
