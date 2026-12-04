"""Reproduce held-out metrics only with the upstream grouped split and actual images.
Never relabel smoke fixtures as held-out test data. Does not retrain the model.
Usage: python ml/evaluate.py --data-dir PATH --manifest PATH --output PATH
"""
import argparse
import base64
import json
from pathlib import Path
from sklearn.metrics import accuracy_score, balanced_accuracy_score, f1_score
from infer import CLASSES, infer, load_model
from scripts.make_splits import source_key

parser = argparse.ArgumentParser()
parser.add_argument('--data-dir', type=Path)
parser.add_argument('--manifest', type=Path)
parser.add_argument('--output', type=Path, default=Path('ml/held-out-evaluation.json'))
parser.add_argument('--self-check', action='store_true', help='Verify evaluation runtime and model artifact without claiming accuracy metrics.')
args = parser.parse_args()
if args.self_check:
    model, provenance = load_model()
    print(json.dumps({'status': 'ready', 'classCount': len(CLASSES), 'modelRevision': provenance['revision'],
                      'metricsProduced': False, 'reason': 'A held-out dataset and grouped split manifest are required for metrics.'}))
    raise SystemExit(0)
if args.data_dir is None or args.manifest is None:
    parser.error('--data-dir and --manifest are required for held-out evaluation; use --self-check to verify the local runtime only')
manifest = json.loads(args.manifest.read_text())
splits = manifest.get('splits', manifest)
groups = {name: {str(Path(p).parent.name) + '/' + source_key(Path(p).name) for p in splits[name]} for name in ['train','val','test']}
if any(groups[a] & groups[b] for a,b in [('train','val'),('train','test'),('val','test')]):
    raise ValueError('Source-leaf overlap: refusing evaluation')
model, provenance = load_model()
truth, predicted, accepted = [], [], []
root = args.data_dir.resolve()
for name in splits['test']:
    image = (root / name).resolve()
    if not image.is_relative_to(root):
        raise ValueError('Manifest image is outside dataset')
    expected = image.parent.name
    if expected not in CLASSES:
        raise ValueError('Unsupported test class')
    result = infer(model, base64.b64encode(image.read_bytes()).decode())
    truth.append(expected); predicted.append(result['top'][0]['classId']); accepted.append(result['top'][0]['score'] >= .85)
if set(truth) != set(CLASSES):
    raise ValueError('Evaluation must represent all supported classes')
report = {'modelRevision': provenance['revision'], 'count': len(truth), 'sourceLeafOverlap': False,
          'top1Accuracy': accuracy_score(truth,predicted), 'balancedAccuracy': balanced_accuracy_score(truth,predicted),
          'macroF1': f1_score(truth,predicted,average='macro'), 'scoreThreshold': .85, 'scoreThresholdCoverage': sum(accepted)/len(accepted),
          'limitation': 'Closed-set held-out leaves only; image suitability gate, open-set rejection, field accuracy and score calibration are not measured.'}
args.output.write_text(json.dumps(report,indent=2))
print(json.dumps(report))
