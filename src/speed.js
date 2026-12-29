import { cosine } from './rank.js';
import { embed, start } from './recognizer.js';
import { MODEL } from './models.js';

const $ = (id) => document.getElementById(id);
const say = (s) => { $('log').textContent += `${s}\n`; };

function gpu() {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./gpu-worker.js', import.meta.url), { type: 'module' });
    const end = (r) => { clearTimeout(timer); w.terminate(); resolve(r); };
    const timer = setTimeout(() => end({ error: 'no answer within 2 minutes' }), 120_000);
    w.onmessage = ({ data }) => (data.info ? say(`GPU: ${data.info}`) : end(data));
    w.onerror = (e) => end({ error: e.message || 'worker failed' });
    w.postMessage(0);
  });
}

$('go').onclick = async () => {
  $('go').disabled = true;
  $('log').textContent = '';
  const cores = navigator.hardwareConcurrency || 1;
  say(`Cores: ${cores}, threads allowed: ${crossOriginIsolated ? 'yes' : 'no'}`);
  let reference;
  for (const n of crossOriginIsolated ? [1, 2, 3, 4, 6].filter((n) => n <= cores) : [1]) {
    try {
      say(`CPU, ${n} thread${n > 1 ? 's' : ''}: ${Math.round(await start(n))} ms`);
      reference ??= await embed(new Float32Array(3 * MODEL.size ** 2).map((_, k) => Math.sin(k * 0.01)));
    } catch (e) { say(`CPU, ${n}: ${e.message}`); }
  }
  const g = await gpu();
  say(g.error ? `GPU: ${g.error}` : `GPU: ${Math.round(g.ms)} ms, agreement with CPU ${cosine(g.out, reference).toFixed(2)}`);
  say('Done. Please send a screenshot.');
  $('go').disabled = false;
};
