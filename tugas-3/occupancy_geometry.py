"""Geometry for the initial single-photo parking exercise. No model loading."""
import math

def point_position(point, polygon, tolerance=1.0):
    x,y=map(float,point)
    inside=False
    for i,(ax,ay) in enumerate(polygon):
        bx,by=polygon[(i+1)%len(polygon)]
        dx,dy=bx-ax,by-ay
        length2=dx*dx+dy*dy
        t=max(0.0,min(1.0,((x-ax)*dx+(y-ay)*dy)/length2)) if length2 else 0.0
        if (x-ax-t*dx)**2+(y-ay-t*dy)**2 <= tolerance*tolerance:
            return 'boundary'
        if (ay>y)!=(by>y) and x < (bx-ax)*(y-ay)/(by-ay)+ax:
            inside=not inside
    return 'inside' if inside else 'outside'

def _cross(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])

def _intersects(a,b,c,d):
    ca,cb,cc,cd=_cross(a,b,c),_cross(a,b,d),_cross(c,d,a),_cross(c,d,b)
    if ca*cb<0 and cc*cd<0: return True
    for v,p,u,w in [(ca,c,a,b),(cb,d,a,b),(cc,a,c,d),(cd,b,c,d)]:
        if abs(v)<1e-8 and min(u[0],w[0])-1e-8<=p[0]<=max(u[0],w[0])+1e-8 and min(u[1],w[1])-1e-8<=p[1]<=max(u[1],w[1])+1e-8:
            return True
    return False

def validate_slots(slots, width, height):
    if not slots: raise ValueError('Tandai setidaknya satu petak.')
    cleaned={}
    for name,points in slots.items():
        if len(points)!=4: raise ValueError(f'{name}: petak harus memiliki empat sudut.')
        poly=[(float(p[0]),float(p[1])) for p in points]
        if any(not math.isfinite(x) or not math.isfinite(y) or not 0<=x<width or not 0<=y<height for x,y in poly):
            raise ValueError(f'{name}: ada sudut di luar foto.')
        if len(set(poly))!=4: raise ValueError(f'{name}: ada sudut yang sama.')
        area=abs(sum(poly[i][0]*poly[(i+1)%4][1]-poly[(i+1)%4][0]*poly[i][1] for i in range(4)))/2
        if area<25 or _intersects(poly[0],poly[1],poly[2],poly[3]) or _intersects(poly[1],poly[2],poly[3],poly[0]):
            raise ValueError(f'{name}: sudut saling menyilang atau area terlalu kecil. Jalankan ulang sel penandaan.')
        cleaned[str(name)]=poly
    return cleaned

def evaluate_slots(slots, detections, tolerance=1.0):
    rows={name:{'slot_id':name,'prediksi':'kosong','motor_ids':[]} for name in slots}
    notes=[]
    feet=[]
    if not detections:
        for row in rows.values(): row['prediksi']='belum_diketahui'
        notes.append('Model tidak mendeteksi motor pada ambang yang digunakan. Status slot belum dapat dikonfirmasi dari hasil ini.')
    for i,det in enumerate(detections,1):
        box=det['bbox_xyxy']
        if len(box)!=4 or not all(math.isfinite(float(v)) for v in box) or box[2]<=box[0] or box[3]<=box[1]:
            raise ValueError('Kotak motor tidak valid.')
        point=((float(box[0])+float(box[2]))/2,float(box[3]))
        motor_id=f'M{i}'
        feet.append({'motor_id':motor_id,'point':list(point)})
        candidates=[(name,point_position(point,poly,tolerance)) for name,poly in slots.items()]
        candidates=[(name,pos) for name,pos in candidates if pos!='outside']
        if len(candidates)==1 and candidates[0][1]=='inside':
            row=rows[candidates[0][0]]
            row['prediksi']='terisi'; row['motor_ids'].append(motor_id)
        elif candidates:
            affected=[name for name,_ in candidates]
            notes.append(f'{motor_id}: titik tapak mengenai batas atau area petak bertumpuk ({", ".join(affected)}). Periksa batas petak.')
            for name in affected:
                if rows[name]['prediksi']!='terisi': rows[name]['prediksi']='perlu_cek'
    counts={status:sum(r['prediksi']==status for r in rows.values()) for status in ['kosong','terisi','perlu_cek','belum_diketahui']}
    return {'slots':list(rows.values()),'counts':counts,'feet':feet,'notes':notes}
