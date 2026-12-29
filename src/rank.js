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
 * The first scores (as many as `prior` has) belong to instruments, the rest to things that are not instruments.
 * `prior` favours well-known instruments a little, so that a ukulele is not taken for a rarer lookalike.
 * `confident` is false when a non-instrument matches better by more than `slack`. Some slack is
 * needed because a picture of a child playing a triangle is also a good picture of a child.
 */
export function rank(scores, prior, top = 3, slack = 0) {
  const n = prior.length, value = prior.map((p, i) => p + scores[i]);
  const best = value.map((_, i) => i).sort((a, b) => value[b] - value[a]).slice(0, top);
  const max = (from, to) => scores.slice(from, to).reduce((a, b) => Math.max(a, b), -Infinity);
  return { best, confident: max(0, n) > max(n) - slack };
}
