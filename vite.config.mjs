import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@app/files': path.resolve('./src/sdk.tsx') } },
  build: { outDir: 'dist', assetsInlineLimit: 0, target: 'es2019' },
});
