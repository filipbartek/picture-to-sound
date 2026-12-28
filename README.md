# picture-to-sound

Point your phone at a drawing (or photo, or the real thing) of a musical instrument, see its name in
English or Czech, and hear what it sounds like. It is a web app for Chrome on Android; there is no server.

## How it works

1. **Live view.** A small model looks at the framed part of the camera picture and shows the name.
2. **Tap.** A more detailed model joins in. If the two disagree, both also look at a tighter crop.
   You get the best guess plus two alternatives.
3. **Sound.** Recordings are looked up on Wikimedia Commons and streamed, shortest first. If there are
   none, or you want more, a button opens a YouTube search.

Recognition runs entirely on the phone; pictures never leave it. The models (about 120 MB on phones with a
suitable GPU, 135 MB otherwise) are downloaded from Hugging Face once. After that only sounds need internet.

| | Model (Apache-2.0) | Used for |
|---|---|---|
| live | [SigLIP 2 base patch32-256](https://huggingface.co/onnx-community/siglip2-base-patch32-256-ONNX) | live view, tap |
| fine | [SigLIP base patch16-224](https://huggingface.co/Xenova/siglip-base-patch16-224) | tap |

## Recognition test (December 2026)

Choosing among 203 instruments, with 4-bit models:

| Pictures | First guess right | In top 3 |
|---|---|---|
| 41 crops of 7 drawings (6 kinds of instrument) from one children's book, 23 of them distorted to imitate a phone camera | 40 | 41 |
| 30 instrument photos from Wikimedia Commons | 26 | 29 |

The score scale, the "not sure" threshold and the instrument list were tuned on these same pictures, so
expect somewhat lower numbers on new ones. Not yet measured: real camera pictures, and speed on a phone.
Apple's MobileCLIP scored similarly but its weights are licensed for research only.

## Development

```sh
npm install
npm run dev      # the camera works on localhost; elsewhere it needs HTTPS
npm test
npm run build
```

**Adding an instrument:** add a line with its Wikidata ID to `data/instruments.txt` and run `npm run vocab`
(downloads about 1.2 GB of text models the first time). `data/negatives.txt` lists things that should *not* be
reported as an instrument.

**Deployment:** in the repository settings choose *Pages → Source: GitHub Actions*. Every push to `main` is then
tested and published by `.github/workflows/pages.yml`.
