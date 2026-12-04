import ast,json
from pathlib import Path
module=ast.parse(Path('ml/vendor/plant-disease-detector/src/dataset.py').read_text())
classes=next(ast.literal_eval(n.value) for n in module.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='CLASSES' for t in n.targets))
Path('ml/classes.json').write_text(json.dumps(classes,indent=2))
