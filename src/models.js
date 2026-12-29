// SigLIP 2 base patch32-256 (Google, Apache-2.0), compressed by scripts/quantize.py.
// public/vocab/live.bin holds text embeddings of the same model: change both together.
export const MODEL = {
  repo: 'onnx-community/siglip2-base-patch32-256-ONNX',
  revision: '7efccb86b5b6601bfe9e14326e1c11b40b68d44c',
  file: 'model/live.onnx?v=1', // raise the number when the file changes, or phones keep the old one
  size: 256,
  std: 0.029, // typical spread of the scores on the recognition test pictures
};
