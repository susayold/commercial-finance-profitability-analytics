import sys, zipfile, xml.etree.ElementTree as E, re, math
W='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
f=sys.argv[1]  # Excel workbook path
with zipfile.ZipFile(f) as z:
    assert z.testzip() is None
    wb=E.fromstring(z.read('xl/workbook.xml')); rel=E.fromstring(z.read('xl/_rels/workbook.xml.rels'))
    refs={el.get('Id'):el.get('Target').lstrip('/') for el in rel}
    tabs={}
    errors=[]
    for s in wb.find(W+'sheets'):
        target=refs[s.get(R+'id')]; doc=E.fromstring(z.read(target if target.startswith('xl/') else 'xl/'+target)); cells={}
        for c in doc.iter(W+'c'):
            v=c.find(W+'v'); fm=c.find(W+'f'); val=v.text if v is not None else None
            if c.get('t')=='e': errors.append((s.get('name'),c.get('r'),val, fm.text if fm is not None else None))
            if val is not None and c.get('t','n')=='n':
                try: val=float(val)
                except ValueError: pass
            cells[c.get('r')]=(val,fm.text if fm is not None else None)
        tabs[s.get('name')]=cells
    chart_parts=[n for n in z.namelist() if re.fullmatch(r'xl/(?:drawings/)?charts/chart\d+\.xml',n)]
    print('TABS',list(tabs),'NATIVE CHARTS',len(chart_parts),'EXTERNAL LINKS',sum(n.startswith('xl/externalLinks/') for n in z.namelist()))
    print('ERRORS',len(errors),errors[:30]); assert not errors
    assert len(tabs) == 8
    assert not any(n.startswith(('xl/externalLinks/', 'xl/embeddings/')) or n.endswith('vbaProject.bin') for n in z.namelist())
    h=tabs['Commercial']; q=tabs['Finance']; c=tabs['CFO View'];
    for n,k,x in [('Commercial','D10',h),('Commercial','D13',h),('Commercial','G10',h),('Commercial','G13',h),('Finance','D15',q),('Finance','D45',q),('CFO View','H10',c),('CFO View','H12',c),('CFO View','B16',c)]:
        print(n,k,x.get(k)); assert isinstance(x[k][0],float) and x[k][1]
    for i in range(12):
        col=chr(68+i); val=q[col+'61'][0]; assert isinstance(val,float) and abs(val)<0.010001,(col,val)
    revenue=sum(h[chr(68+i)+'10'][0] for i in range(12)); eb=sum(q[chr(68+i)+'15'][0] for i in range(12)); assert math.isclose(revenue,c['H10'][0],abs_tol=.001); assert math.isclose(eb,c['H12'][0],abs_tol=.001)
    assert abs(h['D48'][0]) < 1e-6 and abs(h['D57'][0]) < 1e-6
    assert h['G18'][0] in (None, '')
    assert math.isclose(h['G10'][0], 86.604711, abs_tol=1e-6)
    assert len(chart_parts)==2
    for n in chart_parts:
        doc=z.read(n).decode(); assert 'lineChart' in doc and '$41:' in doc and 'dispBlanksAs' in doc,n
    assert any(el.get('name')=='_xlnm.Print_Area' and 'CFO View' in (el.text or '') and '$O$37' in el.text for el in wb.iter(W+'definedName'))
