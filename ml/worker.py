"""Long-lived JSON-lines classifier worker used only by the Next.js server.

The model is loaded lazily on the first diagnosis process and reused. Images
remain in memory and are never written to disk or logged.
"""
import json
import sys
from infer import infer, load_model

try:
    model, provenance = load_model()
    for line in sys.stdin:
        try:
            request = json.loads(line)
            result = infer(model, request['imageBase64'])
            result['id'] = request['id']
            result['modelRevision'] = provenance['revision']
            result['_timings']['modelLoadMs'] = provenance['_modelLoadMs']
            print(json.dumps(result), flush=True)
        except Exception:
            print(json.dumps({'id': request.get('id') if isinstance(request, dict) else None, 'error': 'CLASSIFIER_UNAVAILABLE'}), flush=True)
except Exception:
    print(json.dumps({'error': 'CLASSIFIER_UNAVAILABLE'}), flush=True)
    raise SystemExit(1)
