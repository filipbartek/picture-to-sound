import { MODELS } from './models.js';
import { score, average, rank } from './rank.js';
import meta from './data/instruments.json';

export const instruments = meta.instruments;

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const pending = new Map(), ready = {}, text = {};
let nextId = 1, onProgress = () => {};

worker.onmessage = ({ data }) => {
  if (data.type === 'progress') return onProgress(data);
  const p = pending.get(data.id);
  pending.delete(data.id);
  data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
};
worker.onerror = (e) => { for (const p of pending.values()) p.reject(new Error(e.message || 'Worker failed')); pending.clear(); };

const ask = (msg, transfer = []) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  worker.postMessage({ ...msg, id }, transfer);
});

export const setProgressHandler = (f) => { onProgress = f; };

/** Loads a model once; a failed load can be retried by calling again. */
export function load(name) {
  ready[name] ??= (async () => {
    const r = await fetch(`${import.meta.env.BASE_URL}vocab/${name}.bin`);
    if (!r.ok) throw new Error('Vocabulary missing');
    text[name] = new Float32Array(await r.arrayBuffer());
    return ask({ type: 'load', name, reference: meta.models[name].reference });
  })().catch((e) => { delete ready[name]; throw e; });
  return ready[name];
}

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

/** `crop` = {x, y, side} in source pixels. */
function pixels(source, crop, size) {
  canvas.width = canvas.height = size;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(source, crop.x, crop.y, crop.side, crop.side, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size), n = size * size, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = data[i * 4 + c] / 127.5 - 1;
  return out;
}

const tighter = (c) => ({ x: c.x + c.side / 8, y: c.y + c.side / 8, side: c.side * 0.75 });

async function run(name, source, crop) {
  const data = pixels(source, crop, MODELS[name].size);
  return score(await ask({ type: 'run', name, data }, [data.buffer]), text[name], MODELS[name].std);
}

export const glance = (source, crop) => run('live', source, crop);

const best = (s) => rank(s, instruments.length, 1).best[0];

/** Both models on the full frame. If they disagree, both also look at a tighter crop. */
export async function study(source, crop) {
  const full = [await run('live', source, crop), await run('fine', source, crop)];
  if (best(full[0]) === best(full[1])) return average(full);
  const close = tighter(crop);
  return average([...full, await run('live', source, close), await run('fine', source, close)]);
}
