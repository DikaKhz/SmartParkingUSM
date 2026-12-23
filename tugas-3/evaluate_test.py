import json, math, sys, zipfile
from pathlib import Path
from collections import Counter
from ultralytics.utils import YAML
import torch
from ultralytics import YOLO

out = Path(sys.argv[1]).resolve()
source = Path(sys.argv[2])
weights = Path(sys.argv[3]).resolve()
work = out / 'dataset-v2'
work.mkdir(exist_ok=True)
with zipfile.ZipFile(source) as z:
    z.extractall(work)
config = YAML.load(work / 'data.yaml')
assert config['roboflow']['version'] == 2 and config['names'] == ['slot_kosong', 'slot_terisi']
for split in ('train', 'valid', 'test'):
    for p in (work / split / 'labels').glob('*.txt'):
        rows = []
        for line in p.read_text().splitlines():
            if not line.strip(): continue
            kind, *xy = line.split()
            xy = list(map(float, xy))
            if len(xy) != 4:
                xs, ys = xy[::2], xy[1::2]
                xy = [(min(xs)+max(xs))/2, (min(ys)+max(ys))/2, max(xs)-min(xs), max(ys)-min(ys)]
            rows.append(kind+' '+' '.join(f'{v:.10f}' for v in xy))
        p.write_text('\n'.join(rows)+'\n' if rows else '')
config.update(path=str(work), train='train/images', val='valid/images', test='test/images')
YAML.save(work/'data.yaml', config)
torch.set_num_threads(4)
model = YOLO(str(weights),task='detect')
metrics = model.val(data=str(work/'data.yaml'), split='test', imgsz=640, batch=4, device='cpu', workers=0, plots=True, project=str(out), name='test_seed42', exist_ok=True, verbose=True)
result = {'seed':42,'split':'test','images':len(list((work/'test'/'images').glob('*'))),'model':'YOLO26s','device':'CPU laptop','precision':float(metrics.box.mp),'recall':float(metrics.box.mr),'mAP50':float(metrics.box.map50),'mAP50-95':float(metrics.box.map),'per_class_maps':[float(x) for x in metrics.box.maps]}
(out/'test_metrics.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
