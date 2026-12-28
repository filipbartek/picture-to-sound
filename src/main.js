import { STRINGS } from './i18n.js';
import { findClips, webSearchUrl } from './sounds.js';
import { average, rank } from './rank.js';
import { instruments, load, setProgressHandler, glance, study } from './recognizer.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), still = $('still'), audio = $('audio');
const LIVE_PAUSE = 120; // ms between looks, leaves the phone time for the picture

let lang = localStorage.getItem('lang') ?? (/^(cs|sk)/.test(navigator.language) ? 'cs' : 'en');
let state = 'loading'; // loading | live | busy | result | failed
let status = { key: 'loading' }; // {key} for a translated message, {index} for a recognized instrument
let result = null, cameraOn = false, liveScores = [], lookup = null, clipState = {}, playing = null;

const t = (k) => STRINGS[lang][k];
const nameOf = (i, l = lang) => instruments[i][l];

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

/* ---------- drawing the interface ---------- */

function render() {
  document.documentElement.lang = lang;
  $('lang').textContent = lang === 'en' ? 'Česky' : 'English';
  $('photo-text').textContent = t('photo');
  $('tap').textContent = t('tap');
  $('tap').disabled = state !== 'live' || !cameraOn;
  $('photo').disabled = state === 'loading' || state === 'busy' || state === 'failed';
  $('message').textContent = (status.guess !== undefined ? `${nameOf(status.guess)}? ` : '') + (status.key ? t(status.key) : nameOf(status.index));
  $('message').classList.toggle('quiet', !!status.key);
  $('live').hidden = state === 'result';
  $('result').hidden = state !== 'result';
  $('frame').hidden = !!result?.photo || (!cameraOn && state !== 'loading');
  if (state === 'result') renderResult();
}

function renderResult() {
  const { best, confident, chosen } = result;
  $('unsure').hidden = confident;
  $('unsure').textContent = t('unsure');
  $('name').textContent = nameOf(chosen);
  $('other-name').textContent = nameOf(chosen, lang === 'en' ? 'cs' : 'en');
  $('maybe').textContent = t('maybe');
  $('guesses').replaceChildren(...best.filter((i) => i !== chosen).map((i) =>
    el('button', { type: 'button', textContent: nameOf(i), onclick: () => choose(i) })));
  $('close').textContent = t('close');
  $('web').textContent = t('web');
  $('web').href = webSearchUrl(instruments[chosen], lang);
  renderClips();
}

function renderClips() {
  const { clips, error } = clipState;
  if (!clips) return $('sounds').replaceChildren(el('p', { textContent: t(error ? 'soundError' : 'searching') }));
  if (!clips.length) return $('sounds').replaceChildren(el('p', { textContent: t('noSound') }));
  $('sounds').replaceChildren(...clips.map((c) => {
    const on = playing === c;
    const button = el('button', { type: 'button', textContent: on ? '■' : '▶', onclick: () => (on ? stop() : play(c)) });
    button.setAttribute('aria-label', c.title);
    const source = el('a', { href: c.page, target: '_blank', rel: 'noopener', textContent: t('details') });
    const credit = [`${Math.floor(c.duration / 60)}:${String(Math.round(c.duration % 60)).padStart(2, '0')}`, c.author, c.license].filter(Boolean).join(' · ');
    return el('div', { className: 'clip' }, button,
      el('div', {}, c.title, el('small', {}, c.broken ? `${t('playError')} ` : `${credit} · `, source)));
  }));
}

/* ---------- sound ---------- */

function stop() { audio.pause(); playing = null; if (state === 'result') renderClips(); }

async function play(clip) {
  playing = clip;
  audio.src = clip.src;
  renderClips();
  try { await audio.play(); } catch (e) {
    // AbortError: another clip was started. NotAllowedError: the browser wants a tap on the button.
    if (playing !== clip) return;
    playing = null;
    if (e.name === 'NotSupportedError') clip.broken = true;
    if (state === 'result') renderClips();
  }
}
audio.onended = stop;

async function choose(index) {
  lookup?.abort();
  const me = (lookup = new AbortController());
  stop();
  result.chosen = index;
  clipState = {};
  render();
  try { clipState = { clips: await findClips(instruments[index], me.signal) }; } catch { clipState = { error: true }; }
  if (me.signal.aborted || state !== 'result') return;
  renderClips();
  if (clipState.clips?.length && result.confident) play(clipState.clips[0]);
}

/* ---------- recognition ---------- */

/** The part of the camera picture inside the frame on screen, in camera pixels. */
function frameCrop() {
  const box = $('frame').getBoundingClientRect(), w = innerWidth, h = innerHeight;
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight); // object-fit: cover
  return {
    x: (box.left - (w - video.videoWidth * scale) / 2) / scale,
    y: (box.top - (h - video.videoHeight * scale) / 2) / scale,
    side: box.width / scale,
  };
}

async function liveLoop() {
  for (;;) {
    await new Promise((r) => setTimeout(r, state === 'live' ? LIVE_PAUSE : 250));
    if (state !== 'live' || !cameraOn || document.hidden || !video.videoWidth) { liveScores = []; continue; }
    try {
      const s = await glance(video, frameCrop());
      if (state !== 'live') continue;
      liveScores = [...liveScores, s].slice(-3); // averaging a few looks stops the name flickering
      const { best, confident } = rank(average(liveScores), instruments.length, 1, 0.3);
      status = confident ? { index: best[0] } : { key: 'aim' };
      render();
    } catch (e) { console.error(e); await new Promise((r) => setTimeout(r, 2000)); }
  }
}

function freeze(source, width, height) {
  const k = Math.min(1, 1600 / Math.max(width, height));
  still.width = width * k; still.height = height * k;
  still.getContext('2d').drawImage(source, 0, 0, still.width, still.height);
  still.hidden = false;
  return k;
}

async function identify(crop, photo) {
  // Keep the live guess, if there is one, on screen while looking closely.
  const guess = !photo && status.index !== undefined ? status.index : undefined;
  state = 'busy'; status = { key: 'looking', guess }; result = { photo };
  render();
  try {
    let done = false;
    load('fine').finally(() => { done = true; }).catch(() => {});
    setTimeout(() => { if (!done && state === 'busy') { status = { key: 'loadingFine' }; render(); } }, 300);
    await load('fine');
    status = { key: 'looking', guess }; $('progress').hidden = true; render();
    const r = rank(await study(still, crop), instruments.length, 3, 0.8);
    result = { ...r, photo, chosen: r.best[0] };
    state = 'result';
    choose(r.best[0]);
    $('name').focus();
  } catch (e) {
    console.error(e);
    back();
    status = { key: 'recognizeError' };
    render();
  }
}

function back() {
  lookup?.abort();
  stop();
  result = null; liveScores = []; still.hidden = true; $('progress').hidden = true;
  state = 'live'; status = { key: cameraOn ? 'aim' : 'cameraError' };
  render();
}

$('tap').onclick = () => {
  const c = frameCrop(), k = freeze(video, video.videoWidth, video.videoHeight);
  identify({ x: c.x * k, y: c.y * k, side: c.side * k }, false);
};

$('photo').onchange = async ({ target }) => {
  const file = target.files[0];
  target.value = '';
  if (!file) return;
  if (state === 'result') back();
  try {
    const img = await createImageBitmap(file);
    freeze(img, img.width, img.height);
    img.close();
  } catch { status = { key: 'recognizeError' }; return render(); }
  const side = Math.max(still.width, still.height); // whole photo, padded with white to a square
  identify({ x: (still.width - side) / 2, y: (still.height - side) / 2, side }, true);
};

$('close').onclick = back;
$('lang').onclick = () => { lang = lang === 'en' ? 'cs' : 'en'; localStorage.setItem('lang', lang); render(); };

/* ---------- start ---------- */

async function startCamera() {
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    await video.play();
    cameraOn = true;
    video.srcObject.getVideoTracks()[0].onended = () => { cameraOn = false; if (state === 'live') back(); };
  } catch (e) { console.warn('camera', e); cameraOn = false; }
}
// Android stops the camera when the app is in the background for long.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return stop();
  if (video.srcObject && !cameraOn) { await startCamera(); if (state === 'live') back(); }
});

/** The service worker adds headers that allow multi-threaded recognition; they apply after one reload. */
async function installServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    if (!crossOriginIsolated && !sessionStorage.getItem('reloaded')) {
      sessionStorage.setItem('reloaded', '1');
      location.reload();
      await new Promise(() => {});
    }
  } catch (e) { console.warn('service worker', e); }
}

setProgressHandler(({ name, done, total }) => {
  if (name === 'fine' && state !== 'busy') return; // background download, do not disturb
  $('progress').hidden = false;
  $('progress').value = total ? done / total : 0;
  if (done === total && state === 'loading') { $('progress').hidden = true; status = { key: 'starting' }; render(); }
});

render();
await installServiceWorker();
const camera = startCamera();
try {
  console.info('live model:', await load('live'));
  await camera;
  $('progress').hidden = true;
  back();
  liveLoop();
  navigator.storage?.persist?.();
  load('fine').then((b) => console.info('fine model:', b)).catch((e) => console.warn(e));
} catch (e) {
  console.error(e);
  state = 'failed'; status = { key: 'modelError' }; $('progress').hidden = true;
  render();
}
