import * as ort from 'onnxruntime-web/webgpu';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import { MODELS, FILE_F16, FILE_F32, selfTestInput } from './models.js';
import { cosine } from './rank.js';

// The loader must stay a file of its own: its threads start by loading it again.
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href, mjs: new URL(mjsUrl, self.location.href).href };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) >> 1)) : 1;

const sessions = {};
let queue = Promise.resolve(); // one job at a time: ONNX Runtime does not run sessions in parallel

async function download(url, onProgress) {
  const cache = await caches.open('models-v1').catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
  const total = +res.headers.get('content-length') || 0, parts = [];
  let done = 0;
  for (const reader = res.body.getReader(); ;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    parts.push(value); done += value.length;
    onProgress(done, total);
  }
  if (total && done !== total) throw new Error('Model download was cut off');
  const bytes = new Uint8Array(done);
  let o = 0;
  for (const p of parts) { bytes.set(p, o); o += p.length; }
  await cache?.put(url, new Response(bytes)).catch(() => {}); // no space: download again next time
  return bytes;
}

async function infer(session, data, size) {
  const input = new ort.Tensor('float32', data, [1, 3, size, size]);
  const out = await session.run({ pixel_values: input });
  const embedding = Float32Array.from(out.pooler_output.data);
  for (const t of Object.values(out)) t.dispose();
  input.dispose();
  return embedding;
}

async function load({ name, reference }) {
  const m = MODELS[name], progress = (done, total) => postMessage({ type: 'progress', name, done, total });
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  if (adapter?.features.has('shader-f16')) {
    let session;
    try {
      session = await ort.InferenceSession.create(await download(m.base + FILE_F16, progress), { executionProviders: ['webgpu'] });
      // Some phone GPUs return wrong numbers; compare with a known answer before trusting this one.
      const e = await infer(session, selfTestInput(m.size), m.size);
      if (cosine(e, reference) > 0.95) { sessions[name] = session; return 'webgpu'; }
      console.warn('GPU self-test failed, using the CPU');
    } catch (e) { console.warn('GPU not usable, using the CPU', e); }
    await session?.release().catch(() => {});
  }
  sessions[name] = await ort.InferenceSession.create(await download(m.base + FILE_F32, progress), { executionProviders: ['wasm'] });
  return `wasm x${ort.env.wasm.numThreads}`;
}

onmessage = ({ data: msg }) => {
  queue = queue.then(async () => {
    try {
      const result = msg.type === 'load' ? await load(msg) : await infer(sessions[msg.name], msg.data, MODELS[msg.name].size);
      postMessage({ type: 'done', id: msg.id, result });
    } catch (e) { postMessage({ type: 'done', id: msg.id, error: String(e?.message ?? e) }); }
  });
};
