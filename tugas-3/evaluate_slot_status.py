"""Evaluate status per annotated parking slot on independent test images."""
import argparse
import json
from pathlib import Path
import cv2
from ultralytics import YOLO
from occupancy import overlap_status
import torch


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weights',required=True)
    parser.add_argument('--test',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    torch.set_num_threads(4)
    model=YOLO(args.weights,task='detect')
    correct,total,unknown=0,0,0
    images=sorted(p for p in (args.test/'images').iterdir() if p.suffix.lower() in ('.jpg','.png','.jpeg'))
    for image in images:
        frame=cv2.imread(str(image)); h,w=frame.shape[:2]
        polygons,truth={},{}
        for i,line in enumerate((args.test/'labels'/f'{image.stem}.txt').read_text().splitlines()):
            if not line.strip(): continue
            kind,*coords=map(float,line.split())
            x,y,bw,bh=coords
            a,b,c,d=(x-bw/2)*w,(y-bh/2)*h,(x+bw/2)*w,(y+bh/2)*h
            name=str(i)
            polygons[name]=[[a,b],[c,b],[c,d],[a,d]]
            truth[name]='kosong' if kind==0 else 'terisi'
        result=model.predict(frame,imgsz=640,conf=.25,device='cpu',verbose=False)[0]
        dets=[{'bbox_xyxy':[a,b,c,d],'confidence':score,'status':result.names[int(kind)].replace('slot_','')} for a,b,c,d,score,kind in result.boxes.cpu().data.tolist()]
        predicted=overlap_status(polygons,dets,minimum=.5)
        total+=len(truth)
        correct+=sum(predicted[n]==v for n,v in truth.items())
        unknown+=sum(predicted[n]=='belum_diketahui' for n in truth)
    report={'protocol':'offline, compare predicted status for each annotated test slot, IoU >= 0.5, conf >= 0.25; unmatched counts as incorrect; no temporal debounce','images':len(images),'annotated_slots':total,'correct':correct,'unknown':unknown,'accuracy_percent':100*correct/total}
    args.output.write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))


if __name__=='__main__':main()
