// Both models are Apache-2.0 (Google). Revisions are pinned: the text embeddings in
// public/vocab/ only match the exact model they were built with.
const hf = (repo, rev) => `https://huggingface.co/${repo}/resolve/${rev}/onnx/`;

export const MODELS = {
  // Fast: runs continuously on the camera picture.
  live: {
    repo: 'onnx-community/siglip2-base-patch32-256-ONNX',
    base: hf('onnx-community/siglip2-base-patch32-256-ONNX', '7efccb86b5b6601bfe9e14326e1c11b40b68d44c'),
    size: 256,
    std: 0.029, // typical spread of the scores on the recognition test pictures
    textDtype: 'fp16',
  },
  // Slower and more detailed: added when the user taps.
  fine: {
    repo: 'Xenova/siglip-base-patch16-224',
    base: hf('Xenova/siglip-base-patch16-224', '4649052661e53c7000355844105f8a1792088239'),
    size: 224,
    std: 0.037,
    textDtype: 'fp32',
  },
};

// 4-bit weights. The 8-bit files on the hub are noticeably less accurate for these models.
export const FILE_F16 = 'vision_model_q4f16.onnx';
export const FILE_F32 = 'vision_model_q4.onnx';

/** Deterministic input used to check that a phone's GPU computes the model correctly. */
export function selfTestInput(size) {
  const d = new Float32Array(3 * size * size);
  for (let c = 0, i = 0; c < 3; c++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) d[i++] = Math.sin((c + 1) * x * 0.05 + y * 0.03);
  return d;
}
