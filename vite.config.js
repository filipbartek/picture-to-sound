import { defineConfig } from 'vite';

// Relative paths, so the app works under https://<user>.github.io/<repo>/.
export default defineConfig({
  base: './',
  // Use the ONNX Runtime build that loads its .mjs/.wasm from the URLs set in src/worker.js.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
  build: { target: 'es2022', rolldownOptions: { input: ['index.html', 'speed.html'] } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
});
