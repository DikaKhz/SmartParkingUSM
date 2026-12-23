"""Per-slot status using overlap with final YOLO detections, or motor foot points."""
import cv2
import numpy as np
from occupancy_geometry import evaluate_slots


class Debouncer:
    def __init__(self, names, n=3):
        if n < 1: raise ValueError('n must be positive')
        self.n = n
        self.states = dict.fromkeys(names, 'belum_diketahui')
        self.pending = {}

    def update(self, observed):
        for name in self.states:
            value = observed.get(name, 'belum_diketahui')
            previous, count = self.pending.get(name, (None, 0))
            count = count + 1 if previous == value else 1
            self.pending[name] = value, count
            if count >= self.n:
                self.states[name] = value
        return self.states.copy()


def overlap_status(slots, detections, minimum=.3):
    """Assign direct slot_kosong/slot_terisi boxes to one polygon by overlap."""
    candidates = {name: [] for name in slots}
    polygons = {name: np.asarray(poly, dtype=np.float32) for name,poly in slots.items()}
    for det in detections:
        x1,y1,x2,y2 = det['bbox_xyxy']
        rect = np.asarray([[x1,y1],[x2,y1],[x2,y2],[x1,y2]],dtype=np.float32)
        ratios = []
        for name, poly in polygons.items():
            hull = cv2.convexHull(poly)
            area, _ = cv2.intersectConvexConvex(hull, rect)
            union = cv2.contourArea(hull)+(x2-x1)*(y2-y1)-area
            ratios.append((area/union if union>0 else 0,name))
        ratio,name = max(ratios, default=(0,None))
        if ratio >= minimum:
            candidates[name].append((ratio*det['confidence'], det['status']))
    return {name:max(items)[1] if items else 'belum_diketahui' for name,items in candidates.items()}


def footpoint_status(slots, detections):
    """Alternative for a motor detector. Final model instead predicts slot status."""
    return {r['slot_id']:r['prediksi'] for r in evaluate_slots(slots,detections)['slots']}
