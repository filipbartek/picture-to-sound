// Rebuilds src/data/instruments.json and public/vocab/*.bin from data/*.txt.
// Downloads about 1.2 GB of text models into .cache/ on the first run.
// Behind a proxy, run with NODE_USE_ENV_PROXY=1.
import fs from 'node:fs';
import { AutoTokenizer, SiglipTextModel, SiglipVisionModel, Tensor, env } from '@huggingface/transformers';
import { MODELS, selfTestInput } from '../src/models.js';
import { normalize } from '../src/rank.js';

env.cacheDir = './.cache/';
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const rows = lines('data/instruments.txt').map((l) => { const [id, en, cs, prompt, words] = l.split('|'); return { id, en, cs, prompt: prompt || en, words: (words || en).split(';') }; });
const negatives = lines('data/negatives.txt');

const query = `SELECT ?i (SAMPLE(?c) AS ?cat) (GROUP_CONCAT(DISTINCT ?a;separator="|") AS ?audio) WHERE {
  VALUES ?i {${rows.map((r) => `wd:${r.id}`).join(' ')}} OPTIONAL{?i wdt:P373 ?c} OPTIONAL{?i wdt:P51 ?a} } GROUP BY ?i`;
const res = await fetch('https://query.wikidata.org/sparql', {
  method: 'POST', body: new URLSearchParams({ query }),
  headers: { accept: 'application/sparql-results+json', 'user-agent': 'picture-to-sound/0.1 (vocabulary build)' },
});
if (!res.ok) throw new Error(`Wikidata: HTTP ${res.status}`);
const wd = new Map((await res.json()).results.bindings.map((b) => [b.i.value.split('/').pop(), b]));
const instruments = rows.map(({ id, en, cs, words }) => ({
  id, en, cs, words, category: wd.get(id)?.cat?.value ?? '',
  audio: (wd.get(id)?.audio.value ?? '').split('|').filter(Boolean).map((u) => decodeURIComponent(u.split('FilePath/')[1])),
}));

const models = {};
fs.mkdirSync('public/vocab', { recursive: true });
for (const [name, m] of Object.entries(MODELS)) {
  const revision = m.base.split('/resolve/')[1].split('/')[0];
  const tokenizer = await AutoTokenizer.from_pretrained(m.repo, { revision });
  const textModel = await SiglipTextModel.from_pretrained(m.repo, { revision, dtype: m.textDtype });
  const encode = async (list) => {
    const out = [];
    for (let i = 0; i < list.length; i += 32) {
      const input = tokenizer(list.slice(i, i + 32).map((s) => s.toLowerCase()), { padding: 'max_length', truncation: true, max_length: 64 });
      out.push(...(await textModel(input)).pooler_output.tolist().map(normalize));
    }
    return out;
  };
  const draw = await encode(rows.map((r) => `a drawing of a ${r.prompt}`)), photo = await encode(rows.map((r) => `a photo of a ${r.prompt}`));
  const all = [...draw.map((d, i) => normalize(d.map((v, j) => v + photo[i][j]))), ...(await encode(negatives.map((n) => `a drawing of ${n}`)))];
  await textModel.dispose();
  const flat = new Float32Array(all.length * all[0].length);
  all.forEach((v, i) => flat.set(v, i * v.length));
  fs.writeFileSync(`public/vocab/${name}.bin`, flat);

  const vision = await SiglipVisionModel.from_pretrained(m.repo, { revision, dtype: 'q4f16' });
  const { pooler_output } = await vision({ pixel_values: new Tensor('float32', selfTestInput(m.size), [1, 3, m.size, m.size]) });
  models[name] = { reference: Array.from(normalize(pooler_output.data), (v) => +v.toFixed(4)) };
  await vision.dispose();
  console.log(name, all.length, 'entries');
}
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/instruments.json', JSON.stringify({ models, instruments }));
