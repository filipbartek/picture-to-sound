"""Builds public/model/live.onnx, the fast 8-bit recognition model.

    pip install -r scripts/requirements.txt && python scripts/quantize.py

The ready-made 8-bit file on Hugging Face is inaccurate: in the "fc2" layers a few input channels carry values
up to thousands of times larger than the rest, and one scale per layer cannot represent both. Here those channels
(OUTLIERS, the 8 largest per layer on the test pictures) are computed separately, in full precision.
"""
import hashlib, os, re, sys, tempfile, urllib.request
import numpy as np
import onnx
from onnx import helper, numpy_helper
from onnxruntime.quantization import QuantType, quantize_dynamic

URL = ('https://huggingface.co/onnx-community/siglip2-base-patch32-256-ONNX/resolve/'
       '7efccb86b5b6601bfe9e14326e1c11b40b68d44c/onnx/vision_model.onnx')
OUT = 'public/model/live.onnx'
OUTLIERS = {
    0: [753, 1149, 1166, 1236, 1294, 2349, 2558, 3065],
    1: [59, 174, 323, 881, 1266, 2031, 2597, 2955],
    2: [82, 546, 585, 1160, 1611, 2126, 2392, 2591],
    3: [0, 120, 1363, 1442, 1665, 2217, 2714, 2768],
    4: [282, 1185, 1324, 1606, 1883, 1983, 2232, 2483],
    5: [153, 401, 1449, 1816, 1827, 2659, 2809, 2996],
    6: [133, 209, 311, 324, 945, 1624, 2272, 3019],
    7: [485, 856, 1414, 1527, 1573, 1719, 2264, 2719],
    8: [1037, 1823, 2052, 2125, 2473, 2559, 2581, 2681],
    9: [399, 670, 964, 1038, 1413, 1610, 1869, 2948],
    10: [408, 571, 671, 1048, 1592, 2083, 2209, 2326],
    11: [1192, 1416, 1425, 1838, 1954, 2342, 2890, 2993],
}


def split(model):
    weights = {i.name: i for i in model.graph.initializer}
    nodes, found = [], 0
    for n in model.graph.node:
        layer = re.search(r'encoder/layers\.(\d+)/mlp/fc2/MatMul$', n.name)
        if not layer:
            nodes.append(n)
            continue
        found += 1
        p, x, w = n.name, n.input[0], numpy_helper.to_array(weights[n.input[1]])
        idx = np.array(OUTLIERS[int(layer[1])], np.int64)
        mask = np.ones(w.shape[0], np.float32)
        mask[idx] = 0
        model.graph.initializer.extend(numpy_helper.from_array(a, p + s) for a, s in ((mask, '_mask'), (idx, '_idx'), (w[idx], '_w')))
        nodes += [
            helper.make_node('Mul', [x, p + '_mask'], [p + '_rest'], p + '_mul'),
            helper.make_node('MatMul', [p + '_rest', n.input[1]], [p + '_a'], p),
            helper.make_node('Gather', [x, p + '_idx'], [p + '_picked'], p + '_gather', axis=-1),
            helper.make_node('MatMul', [p + '_picked', p + '_w'], [p + '_b'], p + '_outliers'),
            helper.make_node('Add', [p + '_a', p + '_b'], [n.output[0]], p + '_add'),
        ]
    assert found == len(OUTLIERS), found
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    return [n.name for n in nodes if n.name.endswith('_outliers')]


with tempfile.TemporaryDirectory() as tmp:
    source, step = os.path.join(tmp, 'source.onnx'), os.path.join(tmp, 'step.onnx')
    if len(sys.argv) > 1:
        source = sys.argv[1]
    else:
        urllib.request.urlretrieve(URL, source)
    model = onnx.load(source)
    precise = split(model)
    onnx.save(model, step)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    quantize_dynamic(step, OUT, per_channel=True, reduce_range=True, weight_type=QuantType.QInt8, nodes_to_exclude=precise,
                     op_types_to_quantize=['MatMul', 'Gemm'], extra_options={'MatMulConstBOnly': True})
data = open(OUT, 'rb').read()
print(OUT, len(data), hashlib.sha256(data).hexdigest())
