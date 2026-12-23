"""Benchmark the final detector on a local laptop, replaying test images."""
import argparse
import json
import platform
import time
from itertools import cycle, islice
from pathlib import Path
from statistics import median

import cv2
import numpy as np
import torch
from ultralytics import YOLO


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weights', type=Path, required=True)
    parser.add_argument('--images', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--frames', type=int, default=200)
    args = parser.parse_args()
    paths = sorted(p for p in args.images.iterdir() if p.suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp'})
    frames = [cv2.imread(str(p)) for p in paths]
    if not frames or any(f is None for f in frames) or args.frames < 1:
        raise ValueError('Provide readable source images and a positive frame count.')
    torch.set_num_threads(4)
    cv2.setNumThreads(1)
    model = YOLO(str(args.weights), task='detect')
    results = {'model': 'YOLO26s', 'backend': 'PyTorch CPU', 'source': 'offline replay of test images', 'unique_images': len(frames), 'frames_per_size': args.frames, 'processor': platform.processor(), 'measurements': {}}
    for size in (640, 416, 320):
        options = dict(imgsz=size, device='cpu', conf=.25, verbose=False)
        for frame in islice(cycle(frames), 5):
            model.predict(frame, **options)
        times = []
        for frame in islice(cycle(frames), args.frames):
            start = time.perf_counter()
            model.predict(frame, **options)
            times.append((time.perf_counter()-start)*1000)
        results['measurements'][str(size)] = {'median_ms': median(times), 'p95_ms': float(np.percentile(times, 95)), 'samples_ms': times}
        print(f'{size}: median={median(times):.2f} ms, p95={np.percentile(times,95):.2f} ms', flush=True)
        args.output.write_text(json.dumps(results, indent=2))


if __name__ == '__main__':
    main()
