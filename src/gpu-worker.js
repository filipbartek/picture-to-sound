// Used only by the speed test: runs the 4-bit model from Hugging Face on the graphics chip.
import * as ort from 'onnxruntime-web/webgpu';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import { MODEL } from './models.js';

ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href, mjs: new URL(mjsUrl, self.location.href).href };
ort.env.wasm.numThreads = 1;

onmessage = async () => {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) return postMessage({ error: 'WebGPU not available' });
    const f16 = adapter.features.has('shader-f16'), { vendor, architecture } = adapter.info;
    postMessage({ info: `${vendor} ${architecture}, f16 ${f16 ? 'yes' : 'no'}` });
    const file = `https://huggingface.co/${MODEL.repo}/resolve/${MODEL.revision}/onnx/vision_model_${f16 ? 'q4f16' : 'q4'}.onnx`;
    const res = await fetch(file);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ['webgpu'] });
    const data = new Float32Array(3 * MODEL.size ** 2).map((_, k) => Math.sin(k * 0.01)), times = [];
    let out;
    for (let i = 0; i < 8; i++) {
      const start = performance.now();
      const r = await session.run({ pixel_values: new ort.Tensor('float32', data, [1, 3, MODEL.size, MODEL.size]) }, ['pooler_output']);
      out = Float32Array.from(r.pooler_output.data);
      times.push(performance.now() - start);
    }
    postMessage({ ms: times.slice(3).sort((a, b) => a - b)[2], out });
  } catch (e) { postMessage({ error: String(e?.message ?? e) }); }
};
