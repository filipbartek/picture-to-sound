import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { MODEL } from './models.js';

const CACHE = 'models-v3';

// The loader must stay a file of its own: its threads start by loading it again.
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href, mjs: new URL(mjsUrl, self.location.href).href };

let session;
let queue = Promise.resolve(); // one job at a time: ONNX Runtime does not run a session in parallel

async function download(url) {
  for (const k of await caches.keys()) if (k.startsWith('models-') && k !== CACHE) await caches.delete(k);
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
  // With compression the length counts compressed bytes, so it says nothing about `done`.
  const total = res.headers.get('content-encoding') ? 0 : +res.headers.get('content-length') || 0, parts = [];
  let done = 0;
  for (const reader = res.body.getReader(); ;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    parts.push(value); done += value.length;
    postMessage({ type: 'progress', done, total });
  }
  if (total && done !== total) throw new Error('Model download was cut off');
  const bytes = new Uint8Array(done);
  let o = 0;
  for (const p of parts) { bytes.set(p, o); o += p.length; }
  await cache?.put(url, new Response(bytes)).catch(() => {}); // no space: download again next time
  return bytes;
}

async function infer(data) {
  const input = new ort.Tensor('float32', data, [1, 3, MODEL.size, MODEL.size]);
  const { pooler_output } = await session.run({ pixel_values: input }, ['pooler_output']);
  return Float32Array.from(pooler_output.data);
}

/** Loads the model and returns the typical time of one look, in ms. */
async function load({ url, threads }) {
  ort.env.wasm.numThreads = threads;
  session = await ort.InferenceSession.create(await download(url), { executionProviders: ['wasm'] });
  const times = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await infer(new Float32Array(3 * MODEL.size ** 2).map((_, k) => Math.sin(k * 0.01)));
    times.push(performance.now() - start);
  }
  return times.slice(2).sort((a, b) => a - b)[1]; // the first runs are slower
}

onmessage = ({ data: msg }) => {
  queue = queue.then(async () => {
    try {
      postMessage({ type: 'done', id: msg.id, result: msg.type === 'load' ? await load(msg) : await infer(msg.data) });
    } catch (e) { postMessage({ type: 'done', id: msg.id, error: String(e?.message ?? e) }); }
  });
};
