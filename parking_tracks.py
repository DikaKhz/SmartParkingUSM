"""Stabilize normalized detections using the monitor's two-frame confirmation."""
def overlap(a, b):
    width = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    height = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    intersection = width * height
    union = (a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - intersection
    return intersection / union if union else 0


class ParkingTracks:
    def __init__(self):
        self.items = []

    def update(self, boxes, now, threshold):
        entry = (threshold, max(.08, threshold-.07))
        used = set()
        for box in sorted(boxes, key=lambda b: b[5], reverse=True):
            kind, score = box[4:]
            candidates = [(overlap(item["box"], box), i) for i, item in enumerate(self.items)
                          if i not in used and now-item["seen"] <= .48]
            iou, i = max(candidates, default=(0, -1))
            if iou <= .42:
                if score < entry[kind] or any(now-item["seen"] <= .48 and overlap(item["box"], box) > .65 for item in self.items):
                    continue
                used.add(len(self.items))
                self.items.append(dict(box=box.copy(), seen=now, hits=1, missed=0, challenger=0))
                continue
            track = self.items[i]
            same = track["box"][4] == kind
            minimum = max(.05, entry[kind]-.07) if same and track["hits"] >= 2 else entry[kind]
            if score < minimum:
                continue
            used.add(i)
            track["missed"] = 0
            if same:
                new_box = box.copy()
                new_box[5] = .68*track["box"][5]+.32*score
                track.update(box=new_box, seen=now, hits=track["hits"]+1, challenger=0)
            else:
                track["challenger"] += 1
                if track["challenger"] >= 2:
                    track.update(box=box.copy(), seen=now, hits=2, challenger=0)
        for i, track in enumerate(self.items):
            if i not in used:
                track["missed"] += 1
                track["challenger"] = 0
        self.items = [t for t in self.items if now-t["seen"] <= .48 and t["missed"] <= (2 if t["hits"] >= 2 else 0)]
        return [t["box"] for t in self.items if t["hits"] >= 2]
