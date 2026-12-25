"""Export a NEW receipt from a saved, recalculated revision-preview workbook.
The receipt is a last-saved snapshot, never evidence of payment authorization.
"""
import argparse,hashlib,io,json,math,datetime,decimal,re
from openpyxl.utils.datetime import to_excel
from pathlib import Path
import openpyxl

# Frozen dependency list matches build_revision.py.
from build_revision import ROWS

def require(ok,why):
    if not ok: raise ValueError(why)

def text(v):
    return isinstance(v,str) and bool(v.strip())

def number(v):
    return type(v) in (int,float) and math.isfinite(v)

def serial(v,epoch):
    if isinstance(v,(datetime.date,datetime.datetime)):
        return to_excel(v,epoch)
    return v

def key_values(key):
    if not isinstance(key,str) or not key.startswith('NB1|'):
        raise ValueError('missing calculated current key; recalculate and save the workbook first')
    rest=key[4:]; parts=[]
    while rest:
        match=re.match(r'([0-9]+):',rest)
        require(match is not None,'invalid cached key length')
        size=int(match.group(1)); start=match.end(); end=start+size
        require(end<len(rest) and rest[end]=='|','invalid cached key field')
        parts.append(rest[start:end]);rest=rest[end+1:]
    return parts

def agrees(saved,value,epoch):
    if value is None: return saved==''
    value=serial(value,epoch)
    if number(value):
        try:
            x=decimal.Decimal(saved)
            y=decimal.Decimal(str(value))
            # Excel string conversion is bounded by its general 15-significant-digit precision.
            return x.is_finite() and abs(x-y)<=max(abs(y)*decimal.Decimal('1e-14'),decimal.Decimal('1e-14'))
        except decimal.InvalidOperation: return False
    return isinstance(value,str) and value==saved

def equal_amount(actual,expected):
    return number(actual) and number(expected) and math.isclose(actual,expected,rel_tol=1e-12,abs_tol=1e-7)

def inspect(w,literal):
    """Recompute the modeled bridge and compare persisted evidence-key dependencies.
    This verifies selected cached results, not formula authenticity or external signoff.
    """
    s=w['Signoff'];ls=literal['Signoff'];gate=w['Gate'];ev=w['Evidence']; bridge=w['Bridge']
    require(s['F4'].value=='Reviewed key · paste VALUE','not the revision-preview workbook')
    rows=[]
    for i in range(5,12):
        key=s[f'G{i}'].value
        saved=key_values(key)
        fields=[ls[f'{col}{i}'].value for col in 'ACDHI']
        require(all(ls[f'{col}{i}'].data_type!='f' for col in 'ABCDHI'),
                'signoff inputs must be literal values')
        for r in ROWS[i]:
            fields.extend(ev[f'{col}{r}'].value for col in 'ACDEG')
        if i==11: fields += [gate['B5'].value,gate['B7'].value]
        require(len(saved)==len(fields) and all(agrees(a,b,w.epoch) for a,b in zip(saved,fields)),
                'stale cached current key: recalculate and save')
        reviewed=s[f'F{i}'].value;state=s[f'E{i}'].value
        require(state in ('OPEN','OK'),'unavailable signoff status')
        if state=='OK':
            flag=ls[f'B{i}'].value; signed=serial(ls[f'I{i}'].value,w.epoch)
            today=to_excel(datetime.date.today(),w.epoch)
            require(number(flag) and flag==1 and all(text(ls[f'{col}{i}'].value) for col in 'ACDH')
                    and number(signed) and 0<signed<=today,
                    'incomplete cached OK attestation metadata')
            require(ls[f'F{i}'].data_type!='f' and isinstance(reviewed,str) and reviewed==key,
                    'inconsistent cached status vs bound values')
        rows.append({'sheet_row':i,'item':s[f'A{i}'].value,'status':state,'source_revision':s[f'H{i}'].value,
                     'current_key_sha256':hashlib.sha256(key.encode()).hexdigest(),
                     'reviewed_key_sha256':hashlib.sha256(reviewed.encode()).hexdigest() if isinstance(reviewed,str) else None})
    # Reconcile signed price/peg and estimate/final evidence independently of formula caches.
    require(all(literal['Evidence'][f'{col}{r}'].data_type!='f' for r in range(5,15) for col in 'ACDEG')
            and all(literal['Gate'][f'B{r}'].data_type!='f' for r in (5,7)),
            'closing inputs must be literal values')
    ev_amounts={col:{i:ev[f'{col}{i}'].value for i in range(5,15)} for col in 'CD'}
    price,peg=(gate[f'B{i}'].value for i in (5,7))
    require(all(number(v) for a in ev_amounts.values() for v in a.values()) and number(price) and number(peg),
            'missing closing inputs')
    def payable(a):
        return price-a[12]-a[13]+a[10]-a[11]+sum(a[i] for i in (5,6,7))-a[8]-a[9]-peg-a[14]
    estimate,final=(payable(ev_amounts[c]) for c in 'CD')
    values={'modeled_price':bridge['C11'].value,'true_up':gate['B12'].value,'inventory':ev['D6'].value}
    require(equal_amount(values['modeled_price'],final) and equal_amount(values['true_up'],final-estimate)
            and equal_amount(bridge['B11'].value,estimate) and equal_amount(bridge['D11'].value,final-estimate),
            'stale cached bridge totals: recalculate and save')
    gate_status=gate['B15'].value
    require(gate_status in ('REVIEW','HOLD'),'missing cached gate')
    if gate_status=='REVIEW':
        residuals=[gate[f'B{i}'].value for i in (13,14,16)]
        require(all(x['status']=='OK' for x in rows) and w['InputAudit']['E3'].value=='OK'
                and all(number(v) for v in residuals) and sum(abs(v) for v in residuals)<1e-5,
                'inconsistent cached REVIEW gate')
    return gate_status,values,rows

def export(raw,snapshot):
    if not isinstance(snapshot,str) or not snapshot.strip():raise ValueError('missing snapshot ID')
    w=openpyxl.load_workbook(io.BytesIO(raw),read_only=True,data_only=True)
    literal=openpyxl.load_workbook(io.BytesIO(raw),read_only=True,data_only=False)
    try:
        gate_status,values,rows=inspect(w,literal)
        return dict(receipt_schema='novabite.review.v1',snapshot_id=snapshot,workbook_sha256=hashlib.sha256(raw).hexdigest(),
            source='last-saved calculation with selected consistency checks, not a live recalculation or bank evidence',
            exported_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),units='VND million',
            status=gate_status,**values,attestations=rows)
    finally:w.close();literal.close()

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('workbook',type=Path)
    p.add_argument('snapshot_id');p.add_argument('new_output',type=Path);a=p.parse_args()
    receipt=export(a.workbook.read_bytes(),a.snapshot_id)
    with a.new_output.open('x',encoding='utf-8') as f:json.dump(receipt,f,indent=2,ensure_ascii=False)
if __name__=='__main__': main()
