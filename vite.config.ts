import { defineConfig } from 'vite';
import { gameWorldPlugin } from './tools/game-world.ts';

export default defineConfig(({ command, mode }) => ({
  appType: 'mpa',
  base: command === 'serve' && mode !== 'production' && mode !== 'benchmark' ? '/' : './',
  plugins: [gameWorldPlugin(process.env.FRUTIGER_GAME_SCENE)],
  resolve: {
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  build: {
    outDir: mode === 'benchmark' ? 'dist-benchmark' : 'dist',
    target: 'es2023',
    chunkSizeWarningLimit: 2000,
  },
}));
