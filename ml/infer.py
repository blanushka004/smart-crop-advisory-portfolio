"""Version-pinned CPU inference. Input/output are JSON on stdio; photos are not saved.

The vendored MIT model/dataset code was reviewed before importing. Checkpoints load
with weights_only=True, never unrestricted pickle. No training runs in this path.
"""
import base64
import hashlib
import io
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'vendor' / 'plant-disease-detector'))
from src.model import EfficientNetB4Classifier
from src.dataset import CLASSES, get_transforms, prepare_input_image
import torch
from PIL import Image, ImageOps, ImageStat

Image.MAX_IMAGE_PIXELS = 20_000_000
torch.set_num_threads(2)

def load_model():
    started = time.perf_counter()
    provenance = json.loads((ROOT / 'artifacts' / 'provenance.json').read_text())
    artifact = ROOT / 'artifacts' / 'efficientnet-b4-plantvillage.pth'
    if hashlib.sha256(artifact.read_bytes()).hexdigest() != provenance['sha256']:
        raise ValueError('Artifact integrity check failed')
    checkpoint = torch.load(artifact, map_location='cpu', weights_only=True)
    model = EfficientNetB4Classifier(num_classes=len(CLASSES), pretrained=False)
    model.load_state_dict(checkpoint['model_state_dict'], strict=True)
    model.eval()
    provenance['_modelLoadMs'] = round((time.perf_counter() - started) * 1000)
    return model, provenance

def infer(model, encoded):
    decode_started = time.perf_counter()
    raw = base64.b64decode(encoded, validate=True)
    if len(raw) > 4 * 1024 * 1024:
        raise ValueError('Image too large')
    with Image.open(io.BytesIO(raw)) as original:
        if original.format not in ('JPEG', 'PNG', 'WEBP') or min(original.size) < 32:
            raise ValueError('Unsupported image')
        if original.width * original.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError('Image dimensions exceed limit')
        original.load()
        image = ImageOps.exif_transpose(original).convert('RGB')
        decode_ms = round((time.perf_counter() - decode_started) * 1000)
        # A flat/near-flat upload contains no usable leaf structure. This local
        # suitability check keeps blank fixtures and accidental empty images out
        # of the classifier without depending on a network AI service.
        luminance = image.convert('L').resize((64, 64))
        if ImageStat.Stat(luminance).stddev[0] < 3.0:
            return {'unsupported': True, 'top': [], 'scoreSum': 0.0, 'classCount': len(CLASSES),
                    '_timings': {'imageDecodeMs': decode_ms, 'preprocessingMs': 0, 'inferenceMs': 0, 'postprocessingMs': 0}}
        preprocess_started = time.perf_counter()
        # Same serving preparation documented by upstream; validation transform
        # is exactly the one used by its evaluation script.
        # Square dataset images use the exact held-out transform (bilinear resize).
        # For off-square phone photos, use upstream's documented serving crop.
        prepared = image if image.width == image.height else prepare_input_image(image)
        tensor = get_transforms('val')(prepared).unsqueeze(0)
    preprocess_ms = round((time.perf_counter() - preprocess_started) * 1000)
    inference_started = time.perf_counter()
    with torch.inference_mode():
        scores = model(tensor).softmax(dim=1)[0]
    inference_ms = round((time.perf_counter() - inference_started) * 1000)
    if not torch.isfinite(scores).all():
        raise ValueError('Invalid scores')
    post_started = time.perf_counter()
    values, indices = scores.topk(3)
    return {'top': [{'classId': CLASSES[i], 'score': float(v)} for v, i in zip(values, indices)],
            'scoreSum': float(scores.sum()), 'classCount': len(CLASSES),
            '_timings': {'imageDecodeMs': decode_ms, 'preprocessingMs': preprocess_ms, 'inferenceMs': inference_ms,
                         'postprocessingMs': round((time.perf_counter() - post_started) * 1000)}}

if __name__ == '__main__':
    try:
        request = json.loads(sys.stdin.read(6 * 1024 * 1024))
        model, provenance = load_model()
        result = infer(model, request['imageBase64'])
        result['modelRevision'] = provenance['revision']
        result['_timings']['modelLoadMs'] = provenance['_modelLoadMs']
        print(json.dumps(result))
    except Exception:
        # Never print image data, request bodies, local paths or provider details.
        print(json.dumps({'error': 'CLASSIFIER_UNAVAILABLE'}))
        sys.exit(1)
