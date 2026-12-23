"""Akuisisi berkala menggunakan webcam USB. Metadata berdasarkan input operator."""
import argparse,csv,time,datetime
from pathlib import Path
import cv2

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--camera',type=int,default=0)
    ap.add_argument('--interval',type=float,default=60)
    ap.add_argument('--count',type=int,default=10)
    ap.add_argument('--condition',required=True)
    ap.add_argument('--density',required=True)
    ap.add_argument('--location',required=True)
    ap.add_argument('--out',type=Path,default=Path('dataset_raw'))
    a=ap.parse_args()
    if a.interval<=0 or a.count<=0:ap.error('interval dan count harus positif')
    if a.out.exists() and any(a.out.iterdir()):ap.error('gunakan folder sesi yang baru')
    a.out.mkdir(parents=True,exist_ok=True)
    cam=cv2.VideoCapture(a.camera)
    try:
        if not cam.isOpened():raise RuntimeError('Kamera tidak tersedia')
        with (a.out/'metadata.csv').open('w',newline='',encoding='utf-8-sig') as f:
            writer=csv.writer(f);writer.writerow(['file','timestamp','cuaca','kepadatan','lokasi'])
            for i in range(a.count):
                ok,frame=cam.read()
                if not ok:raise RuntimeError('Kamera gagal membaca frame')
                now=datetime.datetime.now().astimezone()
                name=now.strftime('%Y%m%d_%H%M%S_%f')+'.jpg'
                if not cv2.imwrite(str(a.out/name),frame):raise RuntimeError('Gagal menyimpan gambar')
                writer.writerow([name,now.isoformat(),a.condition,a.density,a.location]);f.flush()
                if i+1<a.count:time.sleep(a.interval)
    finally:cam.release()
if __name__=='__main__':main()

