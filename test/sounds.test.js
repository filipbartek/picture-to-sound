import test from 'node:test';
import assert from 'node:assert/strict';
import { apiUrl, findClips, isUnwanted, orderClips, parseClips, webSearchUrl } from '../src/sounds.js';

const page = (title, index, info) => ({ title: `File:${title}`, index, videoinfo: [{ url: `https://x/${title}`, descriptionurl: 'https://p', mime: 'application/ogg', duration: 14, ...info }] });

test('spoken words and test tones are not instrument sounds', () => {
  for (const s of ['LL-Q1860 (eng)-Vealhurl-trumpet.wav', 'En-us-trumpet.ogg', 'Cs-housle.ogg', 'De-Trompete.ogg', 'Trumpet US.ogg', 'Triangle wave.ogg', 'Triangle 440 Hz.ogg']) assert.ok(isUnwanted(s), s);
  for (const s of ['Straight mute trumpet demo.ogg', 'Cup mute trumpet demo.ogg', 'Hi-hat.ogg', 'C-trumpet.ogg']) assert.ok(!isUnwanted(s), s);
});
test('parseClips keeps playable files in search order and prefers mp3', () => {
  const clips = parseClips({ query: { pages: [
    page('B.ogg', 2), page('A_demo.ogg', 1, { derivatives: [{ src: 'https://x/A.ogg.mp3' }], extmetadata: { Artist: { value: '<a href="#">Jo</a>' }, LicenseShortName: { value: 'CC0' } } }),
    page('C.mid', 3, { mime: 'audio/midi' }), page('En-us-a.ogg', 4), page('Short.ogg', 5, { duration: 0.5 }), { title: 'File:Missing.ogg', missing: true },
  ] } });
  assert.deepEqual(clips.map((c) => [c.title, c.src]), [['A demo', 'https://x/A.ogg.mp3'], ['B', 'https://x/B.ogg']]);
  assert.equal(clips[0].author, 'Jo');
  assert.deepEqual(parseClips({ batchcomplete: true }), []);
});
test('orderClips: curated, then short, no duplicates', () => {
  const c = (src, duration, curated) => ({ src, duration, curated });
  assert.deepEqual(orderClips([c('long', 300), c('short', 10), c('short', 10), c('mid', 100), c('cur', 20, true)]).map((x) => x.src), ['cur', 'short', 'mid', 'long']);
});
test('links are encoded', () => {
  assert.match(webSearchUrl({ en: 'pan flute', cs: 'Panova flétna' }, 'cs'), /Panova%20fl%C3%A9tna/);
  assert.equal(new URL(apiUrl({ gsrsearch: 'intitle:"a&b"' })).searchParams.get('gsrsearch'), 'intitle:"a&b"');
});
test('findClips tries further words only when needed, and reports a dead service', async (t) => {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (u) => {
    const q = new URL(u).searchParams.get('gsrsearch');
    asked.push(q);
    return Response.json(q.includes('panpipes') ? { query: { pages: [page('Panpipes.ogg', 1)] } } : { batchcomplete: true });
  });
  const flute = { id: 'Q1', en: 'pan flute', words: ['pan flute', 'panpipes', 'siku'], audio: [], category: 'Pan flutes' };
  assert.equal((await findClips(flute)).length, 1);
  assert.deepEqual(asked, ['filetype:audio intitle:"pan flute"', 'filetype:audio intitle:"panpipes"']);
  t.mock.method(globalThis, 'fetch', async () => new Response('busy', { status: 429 }));
  await assert.rejects(findClips(flute));
});
