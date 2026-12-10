import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': { target: process.env.API_TARGET || 'http://localhost:8080', changeOrigin: true, ws: true } }, allowedHosts: true },
  build: {
    outDir: 'dist', target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1500,
    // The scene package and zod build their schemas at load time, so the bundler keeps all of zod (about 120 kB) on
    // every screen that imports one colour helper. Neither has other side effects: what a screen does not use is dropped.
    rolldownOptions: { treeshake: { moduleSideEffects: [{ test: /packages[\\/]scene[\\/]src|node_modules[\\/].*zod/, sideEffects: false }] } },
  },
  worker: { format: 'es' },
  // mind-ar is consumed from source (deep imports); its own dependencies still need pre-bundling (CJS → ESM)
  optimizeDeps: { exclude: ['mind-ar'], include: ['@tensorflow/tfjs', 'mind-ar > @tensorflow/tfjs', '@msgpack/msgpack', 'mind-ar > @msgpack/msgpack', 'mind-ar > mathjs', 'mind-ar > ml-matrix', 'mind-ar > svd-js', 'mind-ar > tinyqueue', 'long', '@tensorflow/tfjs > long', 'mind-ar > @tensorflow/tfjs > long', 'mind-ar > mathjs > seedrandom', 'mind-ar > mathjs > complex.js', 'mind-ar > mathjs > decimal.js', 'mind-ar > mathjs > fraction.js', 'mind-ar > mathjs > tiny-emitter', 'mind-ar > mathjs > typed-function', 'mind-ar > mathjs > escape-latex', 'mind-ar > mathjs > javascript-natural-sort'] },
});
