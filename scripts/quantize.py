"""Builds public/model/live.onnx, the fast 8-bit recognition model.

    pip install -r scripts/requirements.txt && python scripts/quantize.py

The ready-made 8-bit file on Hugging Face is inaccurate: the inputs of a few layers contain single
values up to 9000 times larger than the rest, and one scale per layer cannot represent both.
Those layers get block-wise 8-bit weights and per-row input scales; the others use the faster plain kind.
"""
import hashlib, os, re, sys, tempfile, urllib.request
import onnx
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer

URL = ('https://huggingface.co/onnx-community/siglip2-base-patch32-256-ONNX/resolve/'
       '7efccb86b5b6601bfe9e14326e1c11b40b68d44c/onnx/vision_model.onnx')
OUTLIERS = re.compile(r'encoder/layers\.(5|6|8|9|10|11)/mlp/fc2/')
OUT = 'public/model/live.onnx'

with tempfile.TemporaryDirectory() as tmp:
    source = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tmp, 'source.onnx')
    if len(sys.argv) == 1:
        urllib.request.urlretrieve(URL, source)
    model = onnx.load(source)
    weights = {i.name for i in model.graph.initializer}
    layers = [n.name for n in model.graph.node if n.op_type in ('MatMul', 'Gemm') and any(i in weights for i in n.input)]
    special = [n for n in layers if OUTLIERS.search(n)]
    assert len(special) == 6, special

    q = MatMulNBitsQuantizer(model, bits=8, block_size=32, is_symmetric=True, accuracy_level=4,
                             nodes_to_exclude=[n for n in layers if n not in special])
    q.process()
    step = os.path.join(tmp, 'step.onnx')
    onnx.save(q.model.model, step)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    quantize_dynamic(step, OUT, per_channel=True, reduce_range=True, weight_type=QuantType.QInt8,
                     op_types_to_quantize=['MatMul', 'Gemm'], extra_options={'MatMulConstBOnly': True})
data = open(OUT, 'rb').read()
print(OUT, len(data), hashlib.sha256(data).hexdigest())
