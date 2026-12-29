import { MODEL } from './models.js';
import { score, average } from './rank.js';
import data from './data/instruments.json';

export const { instruments } = data;
export const speed = { ms: 0, threads: 0 };

const url = (f) => new URL(f, document.baseURI).href;
const pending = new Map();
let nextId = 1, text, worker, onProgress = () => {};

const ask = (msg, transfer = []) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  worker.postMessage({ ...msg, id }, transfer);
});

/** (Re)starts the recognition with a number of threads, which cannot be changed later. Returns ms per look. */
export async function start(threads) {
  worker?.terminate();
  pending.clear();
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: msg }) => {
    if (msg.type === 'progress') return onProgress(msg.done, msg.total);
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? p?.reject(new Error(msg.error)) : p?.resolve(msg.result);
  };
  worker.onerror = (e) => { for (const p of pending.values()) p.reject(new Error(e.message || 'Worker failed')); pending.clear(); };
  speed.threads = threads;
  return ask({ type: 'load', url: url(MODEL.file), threads });
}

/** Phones mix fast and slow cores, so more threads can be slower. Try, and remember the best. */
async function tune(onTuning) {
  const key = `threads:${MODEL.file}`, max = crossOriginIsolated ? navigator.hardwareConcurrency || 1 : 1;
  if (max === 1) return start(1);
  const saved = +localStorage.getItem(key);
  if (saved && saved <= max) return start(saved);
  const times = [];
  for (const n of [4, 2, 1].filter((n) => n <= max)) {
    const ms = await start(n);
    onTuning();
    times.push([ms, n]);
  }
  const best = times.sort((a, b) => a[0] - b[0])[0][1];
  localStorage.setItem(key, best);
  if (best !== speed.threads) await start(best);
}

export async function load(progress, onTuning) {
  onProgress = progress;
  const vocab = fetch(url('vocab/live.bin')).then((r) => { if (!r.ok) throw new Error('Vocabulary missing'); return r.arrayBuffer(); });
  text = new Float32Array(await vocab);
  await tune(onTuning);
}

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

/** `crop` = {x, y, side} in source pixels. */
function draw(source, crop, size) {
  canvas.width = canvas.height = size;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(source, crop.x, crop.y, crop.side, crop.side, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

/** Tiny grey version of the picture, used to notice that the camera has moved on. */
export function thumbnail(source, crop, size = 16) {
  const d = draw(source, crop, size);
  return Float32Array.from({ length: size * size }, (_, i) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1);
}

/** The model's description of a prepared picture. */
export const embed = (px) => ask({ type: 'run', data: px }, [px.buffer]);

/** Scores of one look. `kind`: 'full' = the whole crop, 'tight' = its middle. */
export async function look(kind, source, crop) {
  const c = kind === 'full' ? crop : { x: crop.x + crop.side / 8, y: crop.y + crop.side / 8, side: crop.side * 0.75 };
  const d = draw(source, c, MODEL.size), n = MODEL.size ** 2, px = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) px[k * n + i] = d[i * 4 + k] / 127.5 - 1;
  const start = performance.now();
  const e = await embed(px);
  speed.ms = Math.round(performance.now() - start);
  return score(e, text, MODEL.std);
}

export const study = async (source, crop) => average([await look('full', source, crop), await look('tight', source, crop)]);
