"use strict";

// Hold a confirmed petak briefly while detection confidence recovers.
function createStabilizer() {
  const positions = [];
  const holdMs = 480;
  const retentionMargin = .07;

  function overlap(a, b) {
    const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
    const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const area = box => (box[2] - box[0]) * (box[3] - box[1]);
    return w * h / (area(a) + area(b) - w * h);
  }

  function thresholds(value) {
    const occupied = Math.max(.08, value - .07);
    return {entry: [value, occupied], minimum: Math.max(.05, occupied - retentionMargin)};
  }

  function update(boxes, now, confidence) {
    const {entry} = thresholds(confidence);
    const matched = new Set();
    const ordered = [...boxes].sort((a, b) => b[5] - a[5]);
    for (const box of ordered) {
      const kind = box[4];
      let best = null;
      let bestIoU = .42;
      for (const track of positions) {
        if (matched.has(track) || now - track.seen > holdMs) continue;
        const iou = overlap(track.box, box);
        if (iou > bestIoU) {
          best = track;
          bestIoU = iou;
        }
      }
      if (!best) {
        if (box[5] < entry[kind] || positions.some(track =>
          now - track.seen <= holdMs && overlap(track.box, box) > .65)) continue;
        best = {box: [...box], seen: now, hits: 1, missed: 0, challenger: 0, confirmed: false};
        positions.push(best);
        matched.add(best);
        continue;
      }

      const sameClass = best.box[4] === kind;
      const limit = best.confirmed && sameClass ? Math.max(.05, entry[kind] - retentionMargin) : entry[kind];
      if (box[5] < limit) continue;
      matched.add(best);
      if (sameClass) {
        best.challenger = 0;
        best.hits += 1;
        best.confirmed ||= best.hits >= 2;
        // Current geometry stays aligned with the current image. Smooth only the score.
        best.box = [...box.slice(0, 5), best.box[5] * .68 + box[5] * .32];
        best.seen = now;
      } else {
        best.challenger += 1;
        if (best.challenger >= 2) {
          best.box = [...box];
          best.seen = now;
          best.challenger = 0;
          best.hits = 2;
          best.confirmed = true;
        }
      }
      best.missed = 0;
    }

    for (let index = positions.length - 1; index >= 0; index--) {
      const track = positions[index];
      if (!matched.has(track)) {
        track.missed++;
        track.challenger = 0;
      }
      if (track.missed > (track.confirmed ? 2 : 0) || now - track.seen > holdMs) {
        positions.splice(index, 1);
      }
    }
    return positions.filter(track => track.confirmed).map(track => track.box);
  }

  return {thresholds, update, reset: () => { positions.length = 0; }};
}
