import { defineConfig } from 'tsup';

export default defineConfig({
  // index: laptop / Docker server. vercel: the Vercel function (default-exports the app, no listen()).
  entry: ['src/index.ts', 'src/vercel.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Bundle the workspace package (it ships TypeScript source); keep real deps external.
  noExternal: ['@lifeos/shared'],
});
