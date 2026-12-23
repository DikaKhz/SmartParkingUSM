
from pathlib import Path
import math

def read_labels(path):
    rows=[]
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        if not line.strip():continue
        fields=line.split()
        if len(fields)!=5: raise ValueError(f'{path}: format YOLO detection diperlukan')
        c=int(fields[0]);x,y,w,h=map(float,fields[1:])
        if c<0 or not all(math.isfinite(i) for i in (x,y,w,h)) or not (0<=x<=1 and 0<=y<=1 and 0<w<=1 and 0<h<=1):
            raise ValueError(f'{path}: label tidak valid')
        rows.append((c,x,y,w,h))
    return rows

import argparse,csv
from collections import Counter
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('dataset',type=Path)
    a=parser.parse_args()
    counts=Counter(); images=Counter()
    for split in ('train','val','test'):
        for img in sorted((a.dataset/'images'/split).iterdir()):
            if img.suffix.lower() not in ('.jpg','.jpeg','.png'):continue
            label=a.dataset/'labels'/split/(img.stem+'.txt')
            for c,*_ in read_labels(label):
                counts[split,c]+=1
            images[split]+=1
    print('images',dict(images))
    print('annotations',dict(counts))
    with (a.dataset/'metadata.csv').open(encoding='utf-8-sig',newline='') as f:
        rows=list(csv.DictReader(f))
    reported={(r['split'],int(c)):sum(int(x[n]) for x in rows if x['split']==r['split']) for r in rows for c,n in enumerate(['helm','motor','plat_nomor','slot_kosong','slot_motor'])}
    assert all(counts[k]==v for k,v in reported.items())
    assert len(rows)==sum(images.values())
if __name__=='__main__':main()

