"""Optional native-independent integration test: openpyxl + LibreOffice soffice on PATH.
Uses disposable copies only. Excel Desktop is a separate acceptance step.
"""
from pathlib import Path
import argparse, datetime, os, shutil, subprocess, tempfile, io, zipfile
from xml.etree import ElementTree as ET
import openpyxl

def run(candidate, temp):
    b=Path(temp); inp=b/'inputs';out=b/'recalc';inp.mkdir();out.mkdir()
    profile=b/'profile'
    def save(label,value,keys=None,linked=False):
        w=openpyxl.load_workbook(candidate)
        s=w['Signoff'];w['Evidence']['D6']=value
        for i in range(5,12):
            s[f'B{i}']=1;s[f'C{i}']=f'SIM-LOC-{i}';s[f'D{i}']='Training Controller'
            s[f'H{i}']='SIM-DOC-R1';s[f'I{i}']=46000
            if keys:s[f'F{i}']=keys[i-5]
        if linked:s['F5']='=G5'
        name=inp/(label+'.xlsx');w.save(name);w.close()
        return name
    def calculate(names):
        subprocess.run(['soffice','-env:UserInstallation='+profile.resolve().as_uri(),
                        '--headless','--convert-to','xlsx','--outdir',str(out),*map(str,names)],
                       check=True,timeout=80,capture_output=True)
        reports=[]
        for name in names:
            w=openpyxl.load_workbook(out/name.name,data_only=True,read_only=True)
            s=w['Signoff'];reports.append(([s[f'G{i}'].value for i in range(5,12)],w['Gate']['B15'].value,
                      w['Bridge']['C11'].value,w['Gate']['B12'].value,[s[f'E{i}'].value for i in range(5,12)]))
            w.close()
        return reports
    raw=calculate([save('base-challenge',2950),save('changed-challenge',2800)])
    old,changed=(r[0] for r in raw)
    assert all(isinstance(x,str) and x.startswith('NB1|') for x in old+changed),old
    assert raw[0][1]==raw[1][1]=='HOLD'
    assert [i+5 for i,(a,b) in enumerate(zip(old,changed)) if a!=b]==[5,6,7,9,11]
    runs=calculate([save('current',2950,old),save('stale',2800,old),save('renewed',2800,changed),save('live-formula-not-signature',2950,old,True)])
    expected=[('REVIEW',26100,-350),('HOLD',25950,-500),('REVIEW',25950,-500),('HOLD',26100,-350)]
    for label,r,want in zip(('baseline reviewed','stale inventory','re-attested','linked-key rejection'),runs,expected):
        actual=r[1:4];print(label,actual);assert actual==want,(label,actual,want,r[-1])
    assert [i+5 for i,s in enumerate(runs[1][-1]) if s!='OK']==[5,6,7,9,11]
    from export_review import export
    receipt=export((out/'stale.xlsx').read_bytes(),'training-close-rev2')
    assert (receipt['status'],receipt['modeled_price'],receipt['true_up'])==('HOLD',25950,-500)
    assert len(receipt['attestations'])==7 and len(receipt['workbook_sha256'])==64
    print('PASS: six recalculated snapshots; stale evidence changes gate, not price computation.')
    # Edit literal inputs/cached totals directly in a disposable OOXML archive, deliberately
    # leaving cached formulas unchanged. Saving through openpyxl would clear all caches.
    source=(out/'current.xlsx').read_bytes()
    assert export(source,'current-check')['status']=='REVIEW'
    ns={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    def corrupt(path, address, value):
        output=io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(source)) as z, zipfile.ZipFile(output,'w') as dst:
            for item in z.infolist():
                raw=z.read(item)
                if item.filename==path:
                    tree=ET.fromstring(raw)
                    cell=tree.find(f'.//s:c[@r="{address}"]',ns)
                    assert cell is not None,(path,address)
                    if value is None:
                        for child in list(cell):cell.remove(child)
                        cell.attrib.pop('t',None)
                    else:
                        cell.find('s:v',ns).text=str(value)
                    raw=ET.tostring(tree)
                dst.writestr(item,raw)
        return output.getvalue()
    cases=[('xl/worksheets/sheet1.xml','H5',None),
           ('xl/worksheets/sheet1.xml','B5',0),
           ('xl/worksheets/sheet10.xml','D6',2800),
           ('xl/worksheets/sheet11.xml','C11',12345)]
    for path,addr,value in cases:
        try:export(corrupt(path,addr,value),'must-reject')
        except ValueError as exc:print('PASS: stale persisted',addr,str(exc))
        else:raise AssertionError('accepted incoherent saved snapshot: '+addr)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('candidate',type=Path);args=p.parse_args()
    with tempfile.TemporaryDirectory() as temp: run(args.candidate,temp)
