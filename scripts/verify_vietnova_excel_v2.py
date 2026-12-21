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

# Independent oracle: derive each component from source inputs, rather than
# reusing the component formulas, displayed subtotals, or residuals.
from decimal import Decimal, ROUND_HALF_UP

D = Decimal
VND = D("0.000001")  # Workbook currency is VND millions.


def verify_commercial(tabs):
    inp, ctl, out = (tabs[n] for n in ("Sales Input", "Control", "Commercial"))

    def num(sheet, addr):
        value = sheet[addr][0]
        if not isinstance(value, (int, float)):
            raise AssertionError(f"{addr}: expected a number, got {value!r}")
        return D(str(value))

    def rounded(x, quantum=VND):
        return x.quantize(quantum, rounding=ROUND_HALF_UP)

    def col(n):
        return ("" if n <= 26 else col((n - 1) // 26)) + chr(65 + (n - 1) % 26)

    def build(row, start, drivers=None):
        q, p, d, r, c, adj, f, t, u, _ = (num(inp, col(start+j)+str(row)) for j in range(10))
        if drivers:
            vol, price, cost = drivers
            q, p, c = rounded(q*vol, D(1)), rounded(p*price), rounded(c*cost)
        gross = rounded(q*p)
        disc = rounded(gross*d)
        ret = rounded((gross-disc)*r)
        net = gross-disc-ret
        std, fees, trade, fill = map(rounded, (q*c, net*f, net*t, q*u))
        return dict(q=q,p=p,c=c,gross=gross,disc=disc,ret=ret,net=net,std=std,
                    adj=adj,cogs=std+adj,fee=fees,trade=trade,fill=fill,
                    spend=fees+trade+fill,cm=net-std-adj-fees-trade-fill)

    # Decimal and the source spreadsheet engine can differ at half-VND
    # rounding boundaries. Do not widen the internal bridge tolerance.
    def verify(addr, expected, tolerance=2*VND):
        actual = num(out, addr)
        if abs(actual-expected) > tolerance:
            raise AssertionError(f"Commercial!{addr}: {actual} != independent {expected}")

    checked = 0
    cutoff = num(ctl, "C6")
    for month in range(12):
        c = col(month+4)
        rows = range(9+month*4, 13+month*4)
        budget = [build(i, 15) for i in rows]
        drivers = [num(ctl, c+str(i)) for i in (10, 15, 20)] if month >= cutoff else None
        current = [build(i, 25 if drivers else 5, drivers) for i in rows]

        def total(seq, key):
            return sum(x[key] for x in seq)

        def delta(key):
            return total(current,key)-total(budget,key)

        matched = [(b,a) for b,a in zip(budget,current) if b["q"] and a["q"]]
        changed = [(b,a) for b,a in zip(budget,current) if not (b["q"] and a["q"])]
        # Gross counterfactual ladder: planned → volume only → mix → price.
        b0 = sum(b["q"]*b["p"] for b,a in matched)
        bq = sum(b["q"] for b,a in matched)
        aq = sum(a["q"] for b,a in matched)
        at_volume = b0*aq/bq if bq else D(0)
        at_mix = sum(a["q"]*b["p"] for b,a in matched)
        at_price = sum(a["q"]*a["p"] for b,a in matched)
        new = sum(a["gross"] for b,a in changed if a["q"])
        lost = -sum(b["gross"] for b,a in changed if b["q"])
        rev = (at_volume-b0, at_mix-at_volume, at_price-at_mix, new, lost,
               -delta("disc"), -delta("ret"))
        costs = (sum((b["q"]-a["q"])*b["c"] for b,a in matched),
                 sum(a["q"]*(b["c"]-a["c"]) for b,a in matched),
                 sum(b["std"]-a["std"] for b,a in changed),
                 *(-delta(k) for k in ("adj", "fee", "trade", "fill")))
        expected = dict(enumerate((*rev, delta("net")), 40))
        expected.update(enumerate((*costs, delta("cm")), 49))
        for start, seq in ((10, current), (14, budget)):
            expected.update((start+i,total(seq,k)) for i,k in enumerate(("net", "cogs", "spend", "cm")))
        for r, value in expected.items():
            verify(c+str(r),value)
        for r in (48,57):
            verify(c+str(r),D(0),VND)
        checked += len(expected)+2
    print(f"COMMERCIAL ORACLE: {checked} independent component/total checks")


verify_commercial(tabs)
