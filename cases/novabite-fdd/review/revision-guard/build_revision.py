"""Create a branch-preview NovaBite workbook in a NEW path; preserve non-edited OOXML.
Training control only. Recalculate in Excel 2016+ (ISFORMULA required).
"""
import argparse, hashlib, io, re, zipfile
from pathlib import Path
from xml.sax.saxutils import escape
from xml.etree import ElementTree as ET

BASE_BLOB = '0a20d301045c30610bdd8252f57953167723c9ad'
NS = {'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
# Dependencies are conservative. Count/timing and title/NRV depend on inventory;
# closing certificate attests all signed inputs, not commercial upside.
ROWS = {5:[6],6:[6],7:[6,8],8:[8,9,13],9:[6],10:[10,11,12,13],11:list(range(5,15))}

def challenge(n):
    fields = [f'A{n}',f'C{n}',f'D{n}',f'H{n}',f'I{n}']
    for r in ROWS[n]:
        fields.extend(f'Evidence!{col}{r}' for col in 'ACDEG')
    if n == 11: fields += ['Gate!B5','Gate!B7']
    # Length-prefix each string to avoid separator collisions. Value text is Excel's
    # own full general precision, not displayed currency rounded to millions.
    return '"NB1|"&' + '&'.join(f'LEN({f}&"")&":"&{f}&"|"' for f in fields)

def replace_one(text, old, new):
    if text.count(old)!=1: raise ValueError('Unexpected source structure: '+old[:65])
    return text.replace(old,new)

def inline(addr,txt,style):
    return f'<c r="{addr}" s="{style}" t="inlineStr"><is><t>{escape(txt)}</t></is></c>'

def build(raw):
    if hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()!=BASE_BLOB:
        raise ValueError("Use the pinned reviewed workbook; no existing files are overwritten")
    src=zipfile.ZipFile(io.BytesIO(raw))
    with src:
        name='xl/worksheets/sheet1.xml'; sh=src.read(name).decode()
        sh=replace_one(sh,'<dimension ref="A1:E11"/>','<dimension ref="A1:I11"/>')
        sh=sh.replace('spans="1:5"','spans="1:9"')
        sh=replace_one(sh,'</cols>','<col min="6" max="7" width="32" customWidth="1"/><col min="8" max="9" width="23" customWidth="1"/></cols>')
        def edit(m):
            i=int(m.group(1)); body=m.group(0)[:-6]
            if i==2:
                body=re.sub(r'<c r="A2".*?</c>',inline('A2','Review scope; set source revision and signed date. Copy G into F using Paste Values only. Save as a new snapshot; REVIEW never authorizes payment.',33),body,count=1)
            if i==4:
                body+=''.join(inline(col+'4',txt,36) for col,txt in [('F','Reviewed key · paste VALUE'),('G','Current evidence key'),('H','Source revision / locator'),('I','Reviewed on · Excel date')])
            if i in ROWS:
                f=(f'IFERROR(IF(AND(ISNUMBER(B{i}),B{i}=1,LEN(TRIM(C{i}))>0,LEN(TRIM(D{i}))>0,'
                   f'LEN(TRIM(H{i}))>0,ISNUMBER(I{i}),I{i}>0,I{i}<=TODAY(),ISTEXT(F{i}),'
                   f'NOT(_xlfn.ISFORMULA(F{i})),EXACT(F{i},G{i})),"OK","OPEN"),"OPEN")')
                body,changed=re.subn(r'<f>.*?</f>', '<f>'+escape(f)+'</f>',body,count=1)
                if changed!=1:raise ValueError('missing check formula')
                body+=f'<c r="F{i}" s="39"/><c r="G{i}" s="37" t="str"><f>{escape(challenge(i))}</f><v></v></c><c r="H{i}" s="39"/><c r="I{i}" s="39"/>'
            return body+'</row>'
        sh=re.sub(r'<row r="(\d+)"[^>]*>.*?</row>',edit,sh)
        ET.fromstring(sh)
        workbook=src.read('xl/workbook.xml').decode()
        workbook=replace_one(workbook,'<calcPr calcId="191029"/>','<calcPr calcId="0" fullCalcOnLoad="1" forceFullCalc="1"/>')
        out=io.BytesIO()
        with zipfile.ZipFile(out,'w') as z:
            for item in src.infolist():
                z.writestr(item,sh.encode() if item.filename==name else workbook.encode() if item.filename=='xl/workbook.xml' else src.read(item.filename))
        return out.getvalue()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('reviewed_workbook',type=Path);p.add_argument('output',type=Path)
    a=p.parse_args()
    candidate=build(a.reviewed_workbook.read_bytes())
    with a.output.open('xb') as f:f.write(candidate)

if __name__=='__main__': main()
