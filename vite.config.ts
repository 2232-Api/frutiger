import { defineConfig } from 'vite';

export default defineConfig(({ command, mode }) => ({
  appType: 'mpa',
  base: command === 'serve' && mode !== 'production' && mode !== 'benchmark' ? '/' : './',
  resolve: {
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  build: {
    outDir: mode === 'benchmark' ? 'dist-benchmark' : 'dist',
    target: 'es2023',
    chunkSizeWarningLimit: 2000,
  },
}));
