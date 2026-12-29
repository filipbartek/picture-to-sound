// Rebuilds src/data/instruments.json and public/vocab/live.bin from data/*.txt.
// Downloads a 565 MB text model into .cache/ on the first run.
// Behind a proxy, run with NODE_USE_ENV_PROXY=1.
import fs from 'node:fs';
import { AutoTokenizer, SiglipTextModel, env } from '@huggingface/transformers';
import { MODEL } from '../src/models.js';
import { normalize } from '../src/rank.js';

env.cacheDir = './.cache/';
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const rows = lines('data/instruments.txt').map((l) => { const [id, en, cs, prompt, words] = l.split('|'); return { id, en, cs, prompt: prompt || en, words: (words || en).split(';') }; });
const negatives = lines('data/negatives.txt');

const query = `SELECT ?i ?links (SAMPLE(?c) AS ?cat) (GROUP_CONCAT(DISTINCT ?a;separator="|") AS ?audio) WHERE {
  VALUES ?i {${rows.map((r) => `wd:${r.id}`).join(' ')}} ?i wikibase:sitelinks ?links OPTIONAL{?i wdt:P373 ?c} OPTIONAL{?i wdt:P51 ?a} } GROUP BY ?i ?links`;
const res = await fetch('https://query.wikidata.org/sparql', {
  method: 'POST', body: new URLSearchParams({ query }),
  headers: { accept: 'application/sparql-results+json', 'user-agent': 'picture-to-sound/0.1 (vocabulary build)' },
});
if (!res.ok) throw new Error(`Wikidata: HTTP ${res.status}`);
const wd = new Map((await res.json()).results.bindings.map((b) => [b.i.value.split('/').pop(), b]));
// How well known an instrument is: the number of Wikipedias (and sister projects) that cover it.
const links = (id) => Math.max(1, +(wd.get(id)?.links.value ?? 1)), most = Math.max(...rows.map((r) => links(r.id)));
const PRIOR = 0.3; // best of 0 to 1 on photographed book pages
const instruments = rows.map(({ id, en, cs, words }) => ({
  id, en, cs, words, prior: +(PRIOR * Math.log(links(id) / most)).toFixed(3), category: wd.get(id)?.cat?.value ?? '',
  audio: (wd.get(id)?.audio.value ?? '').split('|').filter(Boolean).map((u) => decodeURIComponent(u.split('FilePath/')[1])),
}));

const { repo, revision } = MODEL;
const tokenizer = await AutoTokenizer.from_pretrained(repo, { revision });
const textModel = await SiglipTextModel.from_pretrained(repo, { revision, dtype: 'fp16' });
async function encode(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 32) {
    const input = tokenizer(list.slice(i, i + 32).map((s) => s.toLowerCase()), { padding: 'max_length', truncation: true, max_length: 64 });
    out.push(...(await textModel(input)).pooler_output.tolist().map(normalize));
  }
  return out;
}
const draw = await encode(rows.map((r) => `a drawing of a ${r.prompt}`)), photo = await encode(rows.map((r) => `a photo of a ${r.prompt}`));
const all = [...draw.map((d, i) => normalize(d.map((v, j) => v + photo[i][j]))), ...(await encode(negatives.map((n) => `a drawing of ${n}`)))];
const flat = new Float32Array(all.length * all[0].length);
all.forEach((v, i) => flat.set(v, i * v.length));
fs.mkdirSync('public/vocab', { recursive: true });
fs.writeFileSync('public/vocab/live.bin', flat);
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/instruments.json', JSON.stringify({ instruments }));
console.log(all.length, 'entries');
