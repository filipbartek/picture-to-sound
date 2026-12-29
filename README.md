# picture-to-sound

Point your phone at a drawing (or photo, or the real thing) of a musical instrument, see its name in
English or Czech, and hear what it sounds like. It is a web app for Chrome on Android; there is no server.

## How it works

1. **Live view.** A compact model looks at the framed part of the camera picture, alternating between the
   whole frame and a tighter crop, and shows the name.
2. **Tap.** The answer usually comes straight from what the live view has just seen, so there is nothing to wait
   for. Only if the camera has moved on, or the picture is unclear, does the app look again. You get the best
   guess plus two alternatives.
3. **Sound.** Recordings are looked up on Wikimedia Commons and streamed, shortest first. If there are
   none, or you want more, a button opens a YouTube search.

On the first start the app tries 1, 2 and 4 processor threads and keeps the fastest. The small line under a result
(time per look · threads) links to a more thorough speed test, `speed.html`, which also tries the graphics chip.

Sounds for a steadily framed instrument are fetched ahead of the tap.

Recognition runs entirely on the phone; pictures never leave it. The model (103 MB) is downloaded once. After that
only sounds need internet.

The model is [SigLIP 2 base patch32-256](https://huggingface.co/onnx-community/siglip2-base-patch32-256-ONNX)
(Google, Apache-2.0), compressed to 8 bits by `scripts/quantize.py`.

## Recognition test (December 2026)

Choosing among 203 instruments:

| Pictures | First guess right | In top 3 |
|---|---|---|
| 41 crops of 7 drawings (6 kinds of instrument) from one children's book, 23 of them distorted to imitate a phone camera | 40 | 41 |
| 30 instrument photos from Wikimedia Commons | 25 | 29 |

The score scale, the "not sure" threshold and the instrument list were tuned on these same pictures, so
expect somewhat lower numbers on new ones.

What did not help enough to keep:

- **A second, more detailed model on tap:** no better on these pictures, and about ten seconds per tap on a Fairphone 4.
- **Two steps (first the family, e.g. guitars, then the type) with the same model:** no clear gain, and the right
  family is sometimes missed. A classifier trained on photos of similar types might do better.
- **Apple's MobileCLIP:** similar accuracy, but its weights are licensed for research only.

## Development

```sh
npm install
pip install -r scripts/requirements.txt && python scripts/quantize.py   # once: builds public/model/
npm run dev      # the camera works on localhost; elsewhere it needs HTTPS
npm test
npm run build
```

**Adding an instrument:** add a line with its Wikidata ID to `data/instruments.txt` and run `npm run vocab`
(downloads a 565 MB text model the first time). `data/negatives.txt` lists things that should *not* be
reported as an instrument.

**Deployment:** in the repository settings choose *Pages → Source: GitHub Actions*. Every push to `main` is then
tested and published by `.github/workflows/pages.yml`.

### Phone photos of a whole picture book

48 instruments cropped from phone photos of the book, plus 18 things that are not instruments:

| | Right name first | Among the first three | Non-instruments rejected |
|---|---|---|---|
| Before | 34 of 48 | 45 of 48 | 12 of 18 |
| With `prior` and more negatives | 42 of 48 | 45 of 48 | 18 of 18 |

`prior` favours instruments covered by more Wikipedias, so a ukulele no longer loses to a cavaquinho. Its strength and the
new entries in `data/negatives.txt` were chosen on these same pages, so expect somewhat less on other books. The cost:
on photos of real instruments the right name came first for 22 instead of 25 of 30 (still 29 among the first three).
