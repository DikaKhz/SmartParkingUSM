"""Run a fixed-view parking camera with a calibrated slots.json on a laptop."""
import argparse
import json
import time
from pathlib import Path
import cv2
from ultralytics import YOLO
from occupancy import Debouncer, overlap_status
from occupancy_geometry import validate_slots


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weights', required=True)
    parser.add_argument('--slots', type=Path, required=True)
    parser.add_argument('--source', default='0', help='USB camera index or video file')
    parser.add_argument('--imgsz', type=int, default=416)
    args = parser.parse_args()
    config = json.loads(args.slots.read_text(encoding='utf-8-sig'))
    source = int(args.source) if args.source.isdigit() else args.source
    model = YOLO(args.weights, task='detect')
    cap = cv2.VideoCapture(source)
    try:
        if not cap.isOpened(): raise RuntimeError('Cannot open camera or video')
        debounce = Debouncer(config['slots'], n=3)
        while True:
            ok, frame = cap.read()
            if not ok: break
            h,w = frame.shape[:2]
            if (w,h)!=(config['frame_size']['width'],config['frame_size']['height']):
                raise ValueError('Recalibrate slots with the same resolution and camera position.')
            slots = validate_slots(config['slots'], w,h)
            started = time.perf_counter()
            result = model.predict(frame,imgsz=args.imgsz,conf=.25,verbose=False)[0]
            dets = []
            for x1,y1,x2,y2,score,kind in result.boxes.cpu().data.tolist():
                status = result.names[int(kind)]
                if status in ('slot_kosong','slot_terisi'):
                    dets.append({'bbox_xyxy':[x1,y1,x2,y2], 'confidence':score, 'status':status.replace('slot_','')})
            status = debounce.update(overlap_status(slots,dets))
            print(json.dumps({'slots':status,'inference_and_status_ms':round((time.perf_counter()-started)*1000,2)}))
            cv2.imshow('Parking occupancy',result.plot())
            if cv2.waitKey(1)&255==27: break
    finally:
        cap.release()
        cv2.destroyAllWindows()


if __name__ == '__main__':
    main()
