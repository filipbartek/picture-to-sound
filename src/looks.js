import { average } from './rank.js';

/** Similarity (-1 to 1) of two small grey pictures, ignoring overall brightness and contrast. */
export function similarity(a, b) {
  let ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) { ma += a[i] / a.length; mb += b[i] / a.length; }
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return aa * bb ? ab / Math.sqrt(aa * bb) : +(aa === bb);
}

const SAME_SCENE = 0.6, STILL = 0.97;

/**
 * Remembers the newest look at the full frame and at the tighter crop, so that a tap
 * can be answered from what the live view has already seen.
 */
export class Looks {
  #seen = { full: null, tight: null };

  add(kind, scores, thumb) { this.#seen[kind] = { scores, thumb, at: performance.now() }; }
  clear() { this.#seen = { full: null, tight: null }; }

  #valid(thumb, limit = SAME_SCENE) {
    return Object.entries(this.#seen).filter(([, l]) => l && similarity(l.thumb, thumb) > limit);
  }

  /** Combined scores of the looks that show the same scene as `thumb`, or null. */
  scores(thumb) {
    const v = this.#valid(thumb);
    return v.length ? average(v.map(([, l]) => l.scores)) : null;
  }

  /** What to look at next: a missing view first, else the older one. Null when nothing has moved. */
  next(thumb) {
    const v = this.#valid(thumb).map(([k]) => k);
    if (!v.includes('full')) return 'full';
    if (!v.includes('tight')) return 'tight';
    if (this.#valid(thumb, STILL).length === 2) return null;
    return this.#seen.full.at <= this.#seen.tight.at ? 'full' : 'tight';
  }
}
