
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

import argparse,json,random
def iou(a,b):
    def corners(v):
        _,x,y,w,h=v
        return x-w/2,y-h/2,x+w/2,y+h/2
    a=corners(a);b=corners(b)
    intersection=max(0,min(a[2],b[2])-max(a[0],b[0]))*max(0,min(a[3],b[3])-max(a[1],b[1]))
    union=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-intersection
    return intersection/union if union else 0
def matches(a,b):
    candidates=[[j for j,x in enumerate(b) if x[0]==box[0] and iou(box,x)>=.5] for box in a]
    assigned={}
    def augment(i,seen):
        for j in candidates[i]:
            if j in seen:continue
            seen.add(j)
            if j not in assigned or augment(assigned[j],seen):
                assigned[j]=i;return True
        return False
    return sum(augment(i,set()) for i in range(len(a)))
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('labels_a',type=Path);ap.add_argument('labels_b',type=Path)
    a=ap.parse_args()
    files_a={x.relative_to(a.labels_a) for x in a.labels_a.rglob('*.txt')}
    files_b={x.relative_to(a.labels_b) for x in a.labels_b.rglob('*.txt')}
    if not files_a or files_a!=files_b:ap.error('kedua anotator harus melabel kumpulan gambar yang sama')
    na=nb=m=0
    for f in sorted(files_a):
        x=read_labels(a.labels_a/f);y=read_labels(a.labels_b/f)
        na+=len(x);nb+=len(y);m+=matches(x,y)
    print(json.dumps({'images':len(files_a),'boxes_a':na,'boxes_b':nb,'matches':m,'f1':2*m/(na+nb) if na+nb else None},indent=2))
if __name__=='__main__':main()

