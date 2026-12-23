"""Select four corners per parking slot on a reference frame."""
import argparse
import json
from pathlib import Path
import cv2
from occupancy_geometry import validate_slots


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image', type=Path)
    parser.add_argument('--out', type=Path, default=Path('slots.json'))
    args = parser.parse_args()
    image = cv2.imread(str(args.image))
    if image is None:
        raise ValueError('Reference image is unreadable.')
    height, width = image.shape[:2]
    scale = min(1, 1200 / width, 800 / height)
    preview = cv2.resize(image, (round(width * scale), round(height * scale)))
    slots, pending = {}, []

    def click(event, x, y, flags, data):
        if event == cv2.EVENT_LBUTTONDOWN:
            pending.append([min(width-1, round(x/scale)), min(height-1, round(y/scale))])
            if len(pending) == 4:
                name = f'A{len(slots)+1}'
                try:
                    validate_slots({name: pending}, width, height)
                except ValueError as exc:
                    print(exc)
                else:
                    slots[name] = pending.copy()
                pending.clear()

    window = 'Click 4 corners | U undo | S save | Esc cancel'
    cv2.namedWindow(window)
    cv2.setMouseCallback(window, click)
    try:
        while True:
            frame = preview.copy()
            for name, polygon in slots.items():
                points = [(round(x*scale), round(y*scale)) for x,y in polygon]
                for a,b in zip(points, points[1:]+points[:1]):
                    cv2.line(frame, a,b,(0,255,0),2)
                cv2.putText(frame,name,points[0],cv2.FONT_HERSHEY_SIMPLEX,.6,(0,255,0),2)
            for x,y in pending:
                cv2.circle(frame,(round(x*scale),round(y*scale)),4,(0,255,255),-1)
            cv2.imshow(window, frame)
            key = cv2.waitKey(30) & 255
            if key == 27: return
            if key == ord('u'):
                if pending: pending.pop()
                elif slots: slots.pop(next(reversed(slots)))
            if key == ord('s') and slots and not pending:
                validate_slots(slots,width,height)
                args.out.write_text(json.dumps({'reference_image':args.image.name,'frame_size':{'width':width,'height':height},'slots':slots},indent=2))
                return
    finally:
        cv2.destroyAllWindows()


if __name__ == '__main__':
    main()
