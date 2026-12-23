"""Pengambilan satu gambar untuk uji webcam USB Windows."""
import argparse
from pathlib import Path
import cv2

def main():
    args=argparse.ArgumentParser()
    args.add_argument('--camera',type=int,default=0)
    args.add_argument('--out',type=Path,default=Path('capture_test.jpg'))
    cfg=args.parse_args()
    if cfg.out.exists(): raise SystemExit('Pilih output baru.')
    cam=cv2.VideoCapture(cfg.camera)
    try:
        if not cam.isOpened():raise RuntimeError('Kamera gagal dibuka')
        for _ in range(12):
            ok, frame=cam.read()
        if not ok:raise RuntimeError('Gambar gagal diambil')
        cfg.out.parent.mkdir(parents=True,exist_ok=True)
        if not cv2.imwrite(str(cfg.out),frame):raise RuntimeError('Gagal menyimpan')
        print(cfg.out, frame.shape)
    finally:cam.release()
if __name__=='__main__':main()

