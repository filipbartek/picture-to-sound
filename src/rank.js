/** Scale a vector to unit length. */
export function normalize(v) {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  return Float32Array.from(v, (x) => x / n);
}

export function cosine(a, b) {
  const x = normalize(a), y = normalize(b);
  return x.reduce((s, v, i) => s + v * y[i], 0);
}

/**
 * Similarity of one picture to every vocabulary entry, in units of `std`
 * which makes the thresholds easier to read.
 * `text` holds unit vectors of length `dim`, back to back.
 */
export function score(embedding, text, std) {
  const e = normalize(embedding), dim = e.length, out = new Float32Array(text.length / dim);
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let j = 0, o = i * dim; j < dim; j++) s += text[o + j] * e[j];
    out[i] = s / std;
  }
  return out;
}

export function average(list) {
  const out = new Float32Array(list[0].length);
  for (const v of list) for (let i = 0; i < out.length; i++) out[i] += v[i] / list.length;
  return out;
}

/**
 * The first `count` scores belong to instruments, the rest to things that are not instruments.
 * `confident` is false when a non-instrument matches better by more than `slack`. Some slack is
 * needed because a picture of a child playing a triangle is also a good picture of a child.
 */
export function rank(scores, count, top = 3, slack = 0) {
  const best = Array.from({ length: count }, (_, i) => i).sort((a, b) => scores[b] - scores[a]).slice(0, top);
  let other = -Infinity;
  for (let i = count; i < scores.length; i++) other = Math.max(other, scores[i]);
  return { best, confident: scores[best[0]] > other - slack };
}
