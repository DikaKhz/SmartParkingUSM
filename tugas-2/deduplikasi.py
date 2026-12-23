
from pathlib import Path
from zipfile import ZipFile
from io import BytesIO
from collections import Counter
import argparse,csv,hashlib,json,re,datetime
import numpy as np
from PIL import Image

def label_rows(text):
    rows=[]
    for line in text.splitlines():
        if not line.strip(): continue
        parts=line.split()
        if len(parts)!=5: raise ValueError('Expected YOLO detection label: '+line)
        cls=int(parts[0]); x,y,w,h=map(float,parts[1:])
        if cls not in range(5) or not(0<=x<=1 and 0<=y<=1 and 0<w<=1 and 0<h<=1):
            raise ValueError('Invalid class or coordinates: '+line)
        rows.append(cls)
    return rows

def fingerprint(blob):
    with Image.open(BytesIO(blob)) as im:
        w,h=im.size
        g=im.convert('L')
        a=np.asarray(g.resize((9,8),Image.Resampling.LANCZOS),dtype=np.int16)
        dhash=sum(int(v)<<i for i,v in enumerate((a[:,1:]>a[:,:-1]).ravel()))
        thumb=np.asarray(g.resize((32,32),Image.Resampling.LANCZOS),dtype=np.int16)
    return w,h,dhash,thumb

def filename_hint(name):
    pattern=r'(?<!\d)(2026)[-_]?(\d{2})[-_]?(\d{2})(?:[-_ ]*(?:at[-_ ])?(\d{2})[-_:]?(\d{2})[-_:]?(\d{2}))?'
    m=re.search(pattern,name)
    if not m: return '', ''
    try:
        date=datetime.date(int(m[1]),int(m[2]),int(m[3])).isoformat()
        time=datetime.time(*map(int,m.groups()[3:])).isoformat() if all(m.groups()[3:]) else ''
    except ValueError: return '', ''
    return date,time

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('archive',type=Path)
    ap.add_argument('output',type=Path)
    args=ap.parse_args()
    out=args.output
    if out.exists() and any(out.iterdir()): raise SystemExit('Choose a new or empty output directory.')
    out.mkdir(parents=True,exist_ok=True)
    classes=['helm','motor','plat_nomor','slot_kosong','slot_motor']
    metadata=[]; kept=[]; excluded=[]; stats=Counter(); class_counts=Counter(); day_splits={}; modes=Counter()
    with ZipFile(args.archive) as z:
        names=sorted(n for n in z.namelist() if re.match(r'^(train|valid|test)/images/[^/]+\.(jpg|jpeg|png)$',n,re.I))
        for n in names:
            data=z.read(n); sha=hashlib.sha256(data).hexdigest()
            w,h,dh,thumb=fingerprint(data)
            duplicate=next((item for item in kept if sha==item[0] or ((dh^item[1]).bit_count()<=8 and np.abs(thumb-item[2]).mean()<=8)),None)
            if duplicate:
                excluded.append({'excluded':n,'reference':duplicate[3]})
                continue
            kept.append((sha,dh,thumb,n))
            original_split,_,name=n.split('/')
            split='val' if original_split=='valid' else original_split
            label_name=Path(name).stem+'.txt'
            text=z.read(f'{original_split}/labels/{label_name}').decode('utf-8')
            counts=Counter(label_rows(text))
            date,time=filename_hint(name)
            if date: day_splits.setdefault(date,set()).add(split)
            light='gelap' if thumb.mean()<80 else 'terang' if thumb.mean()>=160 else 'sedang'
            density='rendah' if counts[1]<4 else 'sedang' if counts[1]<10 else 'tinggi'
            dest=out/'images'/split/name
            lab=out/'labels'/split/label_name
            dest.parent.mkdir(parents=True,exist_ok=True);lab.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(data);lab.write_text(text,encoding='utf-8')
            metadata.append({'image':dest.relative_to(out).as_posix(),'label':lab.relative_to(out).as_posix(),
                'split':split,'source_archive':args.archive.name,'source_path':n,'sha256':sha,'width':w,'height':h,
                'tanggal_indikatif_nama':date,'waktu_indikatif_nama':time,'cuaca':'belum diverifikasi',
                'kecerahan_proxy':light,'jumlah_motor':counts[1],'kepadatan_proxy':density,**{c:counts[i] for i,c in enumerate(classes)}})
            stats[split]+=1
            for i,c in enumerate(classes):class_counts[(split,c)]+=counts[i]
            modes[('kecerahan_proxy',light)]+=1;modes[('kepadatan_proxy',density)]+=1
            modes[('cuaca','belum diverifikasi')]+=1
            if date and time:
                hour=int(time[:2]);time_group='pagi' if hour<11 else 'siang' if hour<15 else 'sore' if hour<18 else 'malam'
            else: time_group='tidak diketahui'
            modes[('waktu_indikatif_nama',time_group)]+=1
    def write_csv(path,rows,fields):
        with path.open('w',newline='',encoding='utf-8-sig') as f:
            writer=csv.DictWriter(f,fieldnames=fields);writer.writeheader();writer.writerows(rows)
    write_csv(out/'metadata.csv',metadata,list(metadata[0]))
    write_csv(out/'duplikat.csv',excluded,['excluded','reference'])
    rows=[{'split':s,'images':stats[s],**{c:class_counts[(s,c)] for c in classes}} for s in ('train','val','test')]
    write_csv(out/'distribusi_kelas.csv',rows,['split','images']+classes)
    write_csv(out/'strata.csv',[{'strata':k,'kategori':v,'jumlah':n} for (k,v),n in sorted(modes.items())],['strata','kategori','jumlah'])
    summary={'source':args.archive.name,'images_original':len(names),'images_kept':len(metadata),'removed':len(excluded),
             'thresholds':{'sha256_exact':True,'dhash_hamming_max':8,'grayscale_32x32_mae_max':8},
             'split':dict(stats),'class_counts':rows,'dated_filename_count':sum(bool(m['tanggal_indikatif_nama']) for m in metadata),
             'actual_capture_date_verified':False,'date_hints_multiple_splits':{d:sorted(s) for d,s in day_splits.items() if len(s)>1},
             'verified_wet_images':None,'human_interannotator_f1':None,
             'strata':[{'strata':k,'kategori':v,'jumlah':n} for (k,v),n in sorted(modes.items())]}
    (out/'audit.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
    (out/'data.yaml').write_text('train: images/train\nval: images/val\ntest: images/test\nnc: 5\nnames:\n'+''.join(f'  {i}: {c}\n' for i,c in enumerate(classes)),encoding='utf-8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))
if __name__=='__main__': main()

