import base64,json,sys
from pathlib import Path
sys.path.insert(0,str(Path('ml').resolve()))
from infer import load_model,infer
model,provenance=load_model()
results=[]
for item in json.loads(Path('ml/fixtures/sources.json').read_text()):
 result=infer(model,base64.b64encode(Path(item['file']).read_bytes()).decode())
 results.append({'expected':item['expectedClass'],'top':result['top'],'scoreSum':result['scoreSum']})
print(json.dumps(results))
Path('ml/inference-smoke.json').write_text(json.dumps({'kind':'smoke, not held-out evaluation','results':results,'modelRevision':provenance['revision']},indent=2))
