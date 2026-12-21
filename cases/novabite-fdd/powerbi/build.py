#!/usr/bin/env python3
"""Build and check portable NovaBite native Power BI source. Standard library only."""
import argparse, copy, hashlib, json, runpy, sys
from pathlib import Path

NAME="NovaBite_FDD"
ROOT="https://developer.microsoft.com/json-schemas/fabric/"
REPORT=f"{NAME}.Report"
DEF=f"{REPORT}/definition"
MODEL=f"{NAME}.SemanticModel"
MD=f"{MODEL}/definition"
FG="#17364F"; BG="#F7FAFC"; MUTED="#486275"; EDGE="#DCE6EB"; WHITE="#FFFFFF"; HOLD="#9A3412"; OK="#117363"
INT="Int64.Type"; TXT="type text"
def schema(item, spec): return ROOT+f"item/{item}/{spec}/schema.json"
def q(x): return '"'+x.replace('"','""')+'"'
def literal(x):
    if x is None: return "null"
    if isinstance(x,str): return q(x)
    if type(x) is int: return str(x)
    raise ValueError("Unsafe model literal")
def model_table(name,cols,rows,measures):
    s="table "+name+"\n"
    for key,t in cols:
        s+=f"\n\tcolumn '{key}'\n\t\tdataType: {'string' if t==TXT else 'int64'}\n\t\t"
        if t==INT: s+='formatString: #,0;(#,0);0\n\t\t'
        s+=f"summarizeBy: none\n\t\tsourceColumn: {key}\n"
    for key,dax in measures.items():
        s+=f"\n\tmeasure '{key}' = {dax}\n\t\tformatString: #,0;(#,0);0\n"
    rowm=", ".join("{"+", ".join(map(literal,row))+"}" for row in rows)
    keys=", ".join(q(k) for k,_ in cols)
    casts=", ".join("{"+q(k)+", "+typ+"}" for k,typ in cols)
    s+=f"\n\tpartition {name} = m\n\t\tmode: import\n\t\tsource =\n\t\t\tlet\n\t\t\t    Raw = #table({{{keys}}}, {{{rowm}}}),\n\t\t\t    Typed = Table.TransformColumnTypes(Raw, {{{casts}}}, \"en-US\")\n\t\t\tin\n\t\t\t    Typed\n"
    return s

def build(case):
    case=case.resolve()
    sys.path.insert(0,str(case/"cutoff"))
    try: reviewer=runpy.run_path(str(case/"cutoff/novabite_po_gl.py"))["review"]
    finally: sys.path.pop(0)
    fixture=case/"cutoff/synthetic_po_gl_batch.json"
    payload=json.loads(fixture.read_text(encoding="utf-8"))
    saved_path=case/"cutoff/synthetic_po_gl_batch_result.json"
    saved=json.loads(saved_path.read_text(encoding="utf-8"))
    good=reviewer(copy.deepcopy(payload))
    if good!=saved or good["status"]!="RECONCILED_IN_TRAINING_ONLY" or good["amount_unit"]!="VND million":
        raise ValueError("Canonical result / scope mismatch")
    weak=copy.deepcopy(payload)
    absent=weak["matched_purchases"][0]["po_line_id"]
    del weak["matched_purchases"][0]["evidence"]["goods_receipt"]
    bad=reviewer(weak)
    money=("incremental_inventory","incremental_ap","incremental_grni","nwc_delta","buyer_cash_payment","true_up")
    if bad["status"]!="OPEN" or any(bad.get(k) is not None for k in money):
        raise ValueError("Missing receipt leaked an amount or unexpectedly cleared")
    inv,ap,grni,nwc,payment,trueup=(good[k] for k in money)
    if inv-ap-grni!=nwc or good["baseline_buyer_cash_payment"]+nwc!=payment or payment-good["seller_cash_payment"]!=trueup:
        raise ValueError("NWC and cash bridge do not reconcile")
    dims=[("Scope",TXT),("Training status",TXT),("Price approval",TXT),("Modeled delta VND m",INT),("Modeled payment VND m",INT),("Modeled true-up VND m",INT),("Issue",TXT)]
    good_name="A | Supported two-PO fixture"; bad_name="B | Missing receipt"
    srows=[(good_name,"TRAINING ONLY","HOLD - RQ-05 OPEN",nwc,payment,trueup,"Selected subset; not proof of full inventory."),
           (bad_name,"OPEN","HOLD - RQ-05 OPEN",None,None,None,"Receipt missing; no modeled decision amounts released.")]
    det=[("Scope",TXT),("PO line",TXT),("Trace",TXT),("Inventory VND m",INT),("Incremental AP VND m",INT),("Incremental GRNI VND m",INT),("Existing GRNI VND m",INT),("Net NWC VND m",INT)]
    drows=[]
    for x in good["detail"]:
        li=x["purchase_liability"]
        drows.append((good_name,x["po_line_id"],x["inventory_reason"],x["inventory_delta"],li["incremental_ap"],li["incremental_grni"],li["baseline_grni_coverage"],x["nwc_delta"]))
    drows.sort(key=lambda x:x[1])
    if len({row[1] for row in drows})!=len(drows) or sum(row[-1] for row in drows)!=nwc:
        raise ValueError("PO lineage or subtotal mismatch")
    drows.append((bad_name,absent,"Receipt missing; amounts withheld",None,None,None,None,None))
    mkeys={"NWC impact":dims[3][0],"Buyer modeled payment":dims[4][0],"Modeled true-up":dims[5][0]}
    # Scope A is the overview default, not permission to override a B-only filter.
    supported_scope=f"KEEPFILTERS ( 'Cases'[Scope] = {q(good_name)} )"
    measures={key:f"CALCULATE ( SELECTEDVALUE ( 'Cases'[{col}] ), {supported_scope} )" for key,col in mkeys.items()}
    out={}
    def js(p,o): out[p]=json.dumps(o,ensure_ascii=False,indent=2)+"\n"
    js(NAME+".pbip",{"$schema":ROOT+"pbip/pbipProperties/1.0.0/schema.json","version":"1.0","artifacts":[{"report":{"path":REPORT}}],"settings":{"enableAutoRecovery":True}})
    js(REPORT+"/definition.pbir",{"$schema":schema("report","definitionProperties/2.0.0"),"version":"4.0","datasetReference":{"byPath":{"path":"../"+MODEL}}})
    js(MODEL+"/definition.pbism",{"$schema":schema("semanticModel","definitionProperties/1.0.0"),"version":"4.2","settings":{"qnaEnabled":False}})
    out[MD+"/database.tmdl"]="database 57e064e1-4780-5ba7-a17d-704a4863b2da\n\tcompatibilityLevel: 1600\n\tcompatibilityMode: powerBI\n"
    out[MD+"/model.tmdl"]='model Model\n\tculture: en-US\n\tdefaultPowerBIDataSourceVersion: powerBI_V3\n\tsourceQueryCulture: en-US\n\tdataAccessOptions\n\t\tlegacyRedirects\n\nannotation __PBI_TimeIntelligenceEnabled = 0\n\nannotation PBI_QueryOrder = ["Cases", "POTrace"]\n\nref table Cases\nref table POTrace\n'
    out[MD+"/tables/Cases.tmdl"]=model_table("Cases",dims,srows,measures)
    out[MD+"/tables/POTrace.tmdl"]=model_table("POTrace",det,drows,{"Supported NWC":f"CALCULATE ( SUM ( 'POTrace'[Net NWC VND m] ), {supported_scope} )"})
    # A report/page/visual filter for B must not expose A's synthetic price.
    scope_measures=[
        line for table in ("Cases","POTrace")
        for line in out[MD+f"/tables/{table}.tmdl"].splitlines()
        if line.startswith("\tmeasure ") and "'Cases'[Scope]" in line
    ]
    if len(scope_measures)!=len(mkeys)+1 or any("KEEPFILTERS ( 'Cases'[Scope] = " not in line for line in scope_measures):
        raise ValueError("Scope-sensitive measures must preserve the current scenario filter")
    out[MD+"/relationships.tmdl"]="relationship 87d8af7c-2067-5608-894f-ed10930c240c\n\tfromColumn: POTrace.Scope\n\ttoColumn: Cases.Scope\n"
    out[".gitignore"]="**/.pbi/\n"
    js(DEF+"/report.json",{"$schema":schema("report","definition/report/1.2.0"),"layoutOptimization":"None","themeCollection":{"baseTheme":{"name":"CY24SU10","reportVersionAtImport":"5.61","type":"SharedResources"}},"resourcePackages":[{"name":"SharedResources","type":"SharedResources","items":[{"name":"CY24SU10","path":"BaseThemes/CY24SU10.json","type":"BaseTheme"}]}]})
    js(DEF+"/version.json",{"$schema":schema("report","definition/versionMetadata/1.0.0"),"version":"2.0.0"})
    pages=("6a60e1a4f062325341e1","09171b72d195b4488ee4")
    js(DEF+"/pages/pages.json",{"$schema":schema("report","definition/pagesMetadata/1.0.0"),"pageOrder":list(pages),"activePageName":pages[0]})
    def lit(v): return {"expr":{"Literal":{"Value":v}}}
    def col(h): return {"solid":{"color":lit("'"+h+"'")}}
    def obj(**p): return [{"properties":p}]
    def fld(t,key,role="Column"):
        return {"field":{role:{"Expression":{"SourceRef":{"Entity":t}},"Property":key}},"queryRef":f"{t}.{key}","nativeQueryRef":key,"active":True}
    def visual(page,key,kind,box,order,title=None,query=None,objects=None,white=True):
        name=hashlib.sha256(key.encode()).hexdigest()[:20]
        x,y,w,h=box
        if min(x,y)<0 or min(w,h)<=0 or x+w>1440 or y+h>900:
            raise ValueError(f"Outside canvas: {key}")
        vv={"visualType":kind}
        vc={}
        if query: vv["query"]={"queryState":query}
        if objects: vv["objects"]=objects
        if white:
            vc={"background":obj(show=lit("true"),color=col(WHITE),transparency=lit("0D")),
                "border":obj(show=lit("true"),color=col(EDGE),radius=lit("6D"),width=lit("1D"))}
        if title: vc["title"]=obj(show=lit("true"),text=lit("'"+title.replace("'","''")+"'"),fontSize=lit("13D"),fontColor=col(FG),fontFamily=lit("'Segoe UI Semibold'"))
        if vc: vv["visualContainerObjects"]=vc
        js(f"{DEF}/pages/{page}/visuals/{name}/visual.json",{"$schema":schema("report","definition/visualContainer/2.0.0"),"name":name,"position":dict(x=x,y=y,width=w,height=h,z=order,tabOrder=order),"visual":vv})
    def tx(page,key,value,box,order,font=16,ink=FG,italic=False,white=False):
        style={"fontFamily":"Segoe UI Semibold" if font>=20 else "Segoe UI","fontSize":str(font)+"px","color":ink}
        if italic: style["fontStyle"]="italic"
        visual(page,key,"textbox",box,order,objects={"general":obj(paragraphs=[{"textRuns":[{"value":value,"textStyle":style}],"horizontalTextAlignment":"left"}])},white=white)
    for p,title in zip(pages,("01  Deal decision","02  Evidence trace")):
        js(f"{DEF}/pages/{p}/page.json",{"$schema":schema("report","definition/page/1.3.0"),"name":p,"displayName":title,"displayOption":"FitToPage","width":1440,"height":900,"objects":{"background":obj(color=col(BG),transparency=lit("0D"))}})
    p=pages[0]
    tx(p,"kicker","DEALS / FINANCIAL DUE DILIGENCE     •     31 JAN 2026     •     SYNTHETIC CASE",(32,20,1376,30),100,15,MUTED)
    tx(p,"hero","NovaBite Foods | Hold price approval",(32,54,1376,54),200,36)
    tx(p,"gate","RQ-05 OPEN   ·   Obtain same-cutoff count and reserve evidence; no payment is approved.",(32,120,1376,52),300,20,HOLD,white=True)
    for i,(key,t,c) in enumerate(zip(mkeys,("Additional NWC | VND m","Modeled buyer payment | VND m","Modeled true-up | VND m"),(OK,FG,HOLD))):
        visual(p,"kpi"+str(i),"card",(32+i*464,196,448,117),400+i,t,{"Values":{"projections":[fld("Cases",key,"Measure")]}},{"labels":obj(color=col(c),fontSize=lit("29D"),labelDisplayUnits=lit("1D")),"categoryLabels":obj(show=lit("false"))})
    table_style={"columnHeaders":obj(fontSize=lit("12D"),fontColor=col(WHITE),backColor=col(FG),wordWrap=lit("true")),
                 "values":obj(fontSize=lit("12D"),fontColor=col(FG),backColorPrimary=col(WHITE),backColorSecondary=col(BG),wordWrap=lit("true")),
                 "grid":obj(rowPadding=lit("8D"),gridHorizontal=lit("true"),gridHorizontalColor=col("#E5EDF1")),
                 "total":obj(totals=lit("false"))}
    def table(page,key,t,cols,title,box,order):
        visual(page,key,"tableEx",box,order,title,{"Values":{"projections":[fld(t,k) for k in cols]}},table_style)
    table(p,"scenarios","Cases",[k for k,_ in dims[:-1]],"Scenario claims | mutually exclusive; never add",(32,343,1376,235),510)
    visual(p,"po-chart","clusteredBarChart",(32,600,704,208),550,"Supported net NWC by PO | VND m",{"Category":{"projections":[fld("POTrace","PO line")]},"Y":{"projections":[fld("POTrace","Supported NWC","Measure")]}},{"labels":obj(show=lit("true"),color=col(FG)),"dataPoint":obj(defaultColor=col(OK))})
    tx(p,"driver","Why only one PO adds net NWC",(752,600,656,48),565,23)
    tx(p,"note","One PO adds inventory and a matching incremental accrual. The other liability is already in baseline GRNI; adding it twice would erase that PO’s modeled NWC impact. Open Evidence trace to see the exact lines.",(752,662,656,146),590,19,FG,white=True)
    tx(p,"foot","Source: synthetic PO / GL cutoff case. Not a binding settlement, statutory closing, or evidence of full inventory population.",(32,836,1376,40),620,14,MUTED)
    p=pages[1]
    tx(p,"e_kicker","DEALS / FINANCIAL DUE DILIGENCE     •     SELECTED PO SCOPE     •     SYNTHETIC CASE",(32,20,1376,30),100,15,MUTED)
    tx(p,"e_hero","Evidence trace | PO → GRNI → NWC",(32,53,1376,55),200,36)
    tx(p,"e_gate","Missing receipt remains OPEN and detail amounts are withheld. A training pass never clears RQ-05.",(32,116,1376,52),300,20,HOLD,white=True)
    visual(p,"scope","slicer",(32,190,440,115),400,"Scenario",{"Values":{"projections":[fld("Cases","Scope")]}},{"selection":obj(singleSelect=lit("true"))})
    tx(p,"e_action","Select a scenario. Compare incremental GRNI with existing GRNI before explaining the NWC impact.",(498,197,910,99),450,18,FG,white=True)
    table(p,"trace","POTrace",[k for k,_ in det],"Lineage by scoped PO | amount fields in VND million",(32,328,1376,310),500)
    table(p,"reason","Cases",["Scope","Training status","Issue","Price approval"],"Review disposition",(32,671,1376,145),550)
    tx(p,"e_foot","Original workbook: 01_Tracker!E12 (RQ-05 OPEN). Buyer model D23 is not a payment authorization.",(32,836,1376,40),600,14,MUTED)
    containers={p:[] for p in pages}
    fields={"Cases":{k:"Column" for k,_ in dims}|{k:"Measure" for k in mkeys},"POTrace":{k:"Column" for k,_ in det}|{"Supported NWC":"Measure"}}
    roles={"card":{"Values"},"slicer":{"Values"},"tableEx":{"Values"},"clusteredBarChart":{"Category","Y"},"textbox":set()}
    for path,data in out.items():
        if not path.endswith((".json",".pbip",".pbir",".pbism")): continue
        doc=json.loads(data)
        if not doc["$schema"].startswith(ROOT): raise ValueError(path+": unexpected schema")
        if not path.endswith("/visual.json"): continue
        v=doc["visual"]
        bindings=v.get("query",{}).get("queryState",{})
        if set(bindings)!=roles[v["visualType"]]: raise ValueError(path+": incompatible roles")
        for binding in bindings.values():
            for projection in binding["projections"]:
                [(typ,ref)]=projection["field"].items()
                if fields[ref["Expression"]["SourceRef"]["Entity"]][ref["Property"]]!=typ: raise ValueError(path+": unresolved field")
        rect=doc["position"]
        siblings=containers[path.split("/")[3]]
        for old in siblings:
            if (max(old["x"],rect["x"])<min(old["x"]+old["width"],rect["x"]+rect["width"])
                and max(old["y"],rect["y"])<min(old["y"]+old["height"],rect["y"]+rect["height"])):
                raise ValueError(path+": overlapping visual")
        siblings.append(rect)
    if Path(json.loads(out[NAME+".pbip"])["artifacts"][0]["report"]["path"],"definition.pbir").as_posix() not in out:
        raise ValueError("PBIP report path does not resolve")
    if (Path(REPORT)/json.loads(out[REPORT+"/definition.pbir"])["datasetReference"]["byPath"]["path"]).parts[-1]!=MODEL:
        raise ValueError("PBIR semantic model path does not resolve")
    hashes={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (fixture,saved_path,case/"cutoff/novabite_po_gl.py")}
    return out,{"canonical":[nwc,payment,trueup],"missing_receipt":list(srows[1][3:6]),"scoped_PO":len(drows)-1,"report_files":len(out),"input_sha256":hashes}

if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--case",type=Path,default=Path(__file__).resolve().parent.parent);mode=a.add_mutually_exclusive_group();mode.add_argument("--write",type=Path);mode.add_argument("--check",type=Path);args=a.parse_args()
    out,result=build(args.case)
    if args.write:
        if args.write.exists(): a.error("--write must be a new folder")
        for path,body in out.items():
            target=args.write/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_text(body,encoding="utf-8",newline="\n")
    if args.check:
        for path,body in out.items():
            target=args.check/path
            if not target.is_file() or target.read_text(encoding="utf-8")!=body:
                a.error("generated file missing or differs: "+path)
        result["matched_project_files"]=len(out)
    print(json.dumps(result,indent=2))

