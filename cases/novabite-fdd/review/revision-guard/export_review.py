"""Export a NEW receipt from a saved, recalculated revision-preview workbook.
The receipt is a last-saved snapshot, never evidence of payment authorization.
"""
import argparse,hashlib,io,json,math,datetime
from pathlib import Path
import openpyxl

def export(raw,snapshot):
    if not isinstance(snapshot,str) or not snapshot.strip():raise ValueError('missing snapshot ID')
    with io.BytesIO(raw) as f:
        w=openpyxl.load_workbook(f,read_only=True,data_only=True)
        try:
            s=w['Signoff'];gate=w['Gate']; ev=w['Evidence']
            if s['F4'].value!='Reviewed key · paste VALUE':raise ValueError('not the revision-preview workbook')
            rows=[]
            for i in range(5,12):
                key=s[f'G{i}'].value
                if not isinstance(key,str) or not key.startswith('NB1|'):
                    raise ValueError('missing calculated current key; recalculate and save the workbook first')
                reviewed=s[f'F{i}'].value;state=s[f'E{i}'].value
                if state not in ('OPEN','OK'):raise ValueError('unavailable signoff status')
                if state=='OK' and (not isinstance(reviewed,str) or reviewed!=key):
                    raise ValueError('inconsistent cached status vs bound values')
                rows.append({'item':s[f'A{i}'].value,'status':state,'source_revision':s[f'H{i}'].value,
                        'current_key_sha256':hashlib.sha256(key.encode()).hexdigest(),
                        'reviewed_key_sha256':hashlib.sha256(reviewed.encode()).hexdigest() if isinstance(reviewed,str) else None})
            values={'modeled_price':w['Bridge']['C11'].value,'true_up':gate['B12'].value,'inventory':ev['D6'].value}
            if any(type(v) not in (float,int) or not math.isfinite(v) for v in values.values()):
                raise ValueError('missing calculated amounts')
            gate_status=gate['B15'].value
            if gate_status not in ('REVIEW','HOLD'):raise ValueError('missing cached gate')
            if gate_status=='REVIEW' and any(x['status']!='OK' for x in rows):raise ValueError('inconsistent gate')
            return dict(snapshot_id=snapshot,workbook_sha256=hashlib.sha256(raw).hexdigest(),
                source='last-saved calculation, not a live recalculation or bank evidence',
                exported_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),units='VND million',
                status=gate_status,**values,attestations=rows)
        finally:w.close()

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('workbook',type=Path)
    p.add_argument('snapshot_id');p.add_argument('new_output',type=Path);a=p.parse_args()
    receipt=export(a.workbook.read_bytes(),a.snapshot_id)
    with a.new_output.open('x',encoding='utf-8') as f:json.dump(receipt,f,indent=2,ensure_ascii=False)
if __name__=='__main__': main()
