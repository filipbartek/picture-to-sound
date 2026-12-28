// Finds playable recordings on Wikimedia Commons. Nothing is bundled: clips are streamed.
const API = 'https://commons.wikimedia.org/w/api.php';
const CACHE_DAYS = 14;

export function apiUrl(params) {
  return `${API}?${new URLSearchParams({
    action: 'query', prop: 'videoinfo', viprop: 'url|size|mime|derivatives|extmetadata',
    viextmetadatafilter: 'LicenseShortName|Artist', format: 'json', formatversion: '2', origin: '*', ...params,
  })}`;
}

// Commons has many recordings of people *saying* the word, e.g. "LL-Q1860 (eng)-Vealhurl-trumpet.wav",
// "En-us-trumpet.ogg", "Cs-housle.ogg", "Trumpet US.ogg", and test tones, e.g. "Triangle wave.ogg".
const UNWANTED = /^(LL-Q\d|(En|De|Fr|Nl|Cs|Sk|Sv|Pl|Ru|Uk|It|Es|Pt|Da|No|Fi|Hu|Ro|Bg|Hr|Sr|Sl|El|Tr|Ja|Zh|Ko|Ca|Eu|Ga|Cy|Is|Lv|Lt|Et|Hy|Ka|He|Ar|Fa|Hi|Eo|La)-(?!hat)|.* (US|UK|AU|CA)\.\w+$)|\bwave(form)?\b|\d ?k?hz\b|pronunc|pronounc|wikipedia|spoken|podcast|interview|lecture/i;
export const isUnwanted = (title) => UNWANTED.test(title);

const stripTags = (s = '') => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** Turn an API answer into a list of clips the phone can play. */
export function parseClips(json, { curated = false } = {}) {
  const pages = json?.query?.pages ?? [];
  return [...pages].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap((p) => {
    const v = p.videoinfo?.[0];
    const title = p.title.replace(/^File:/, '');
    if (!v?.url || /midi/.test(v.mime ?? '') || (!curated && isUnwanted(title))) return [];
    if (!(v.duration >= 1.5)) return [];
    const src = v.derivatives?.find((d) => /\.mp3$/.test(d.src))?.src ?? v.url;
    return [{
      title: title.replace(/\.\w+$/, '').replace(/_/g, ' '),
      src: src.replace(/^http:/, 'https:'), page: v.descriptionurl, duration: v.duration, curated,
      author: stripTags(v.extmetadata?.Artist?.value).slice(0, 60), license: v.extmetadata?.LicenseShortName?.value ?? '',
    }];
  });
}

/** Short demos first: long files are usually whole pieces with other instruments. */
export function orderClips(clips, max = 4) {
  const seen = new Set();
  const cost = (c) => (c.curated ? -1 : 0) + (c.duration <= 45 ? 0 : c.duration <= 180 ? 1.5 : 3);
  return clips.filter((c) => !seen.has(c.src) && seen.add(c.src))
    .map((c, i) => [cost(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((x) => x[2]);
}

export function webSearchUrl(instrument, lang) {
  const q = lang === 'cs' ? `${instrument.cs} zvuk hudební nástroj` : `${instrument.en} instrument sound`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

async function call(params, signal) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(apiUrl(params), { signal });
      const j = r.ok ? await r.json() : null;
      if (j && !j.error) return j;
    } catch (e) { if (signal?.aborted) throw e; }
    if (attempt === 1) throw new Error('Wikimedia Commons is not answering');
    await new Promise((f) => setTimeout(f, 1200));
  }
}

/** @returns {Promise<Array>} possibly empty; throws only when no lookup worked at all. */
export async function findClips(instrument, signal) {
  const key = `clips:v2:${instrument.id}`;
  try {
    const c = JSON.parse(localStorage.getItem(key));
    if (c && Date.now() - c.at < CACHE_DAYS * 864e5) return c.clips;
  } catch { /* unreadable cache entry: look it up again */ }

  const search = (q) => call({ generator: 'search', gsrnamespace: '6', gsrlimit: '20', gsrsearch: `filetype:audio ${q}` }, signal);
  let clips = [], failed = 0;
  const attempt = async (promise, opts) => {
    try { clips.push(...parseClips(await promise, opts)); } catch (e) { if (signal?.aborted) throw e; failed++; }
  };
  if (instrument.audio.length)
    await attempt(call({ titles: instrument.audio.map((f) => `File:${f}`).join('|') }, signal), { curated: true });
  // Most fitting word first; the others only matter when it finds nothing.
  const curated = clips.length;
  for (const w of instrument.words) {
    if (clips.length > curated || failed) break;
    await attempt(search(`intitle:"${w}"`));
  }
  // Categories also hold pieces that merely feature the instrument, so they are the last resort.
  if (!clips.length && instrument.category) await attempt(search(`incategory:"${instrument.category}"`));
  if (!clips.length && failed) throw new Error('Sound lookup failed');
  clips = orderClips(clips);
  if (!failed) try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), clips })); } catch { /* storage full */ }
  return clips;
}
