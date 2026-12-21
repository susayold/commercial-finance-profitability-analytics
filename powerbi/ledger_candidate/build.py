#!/usr/bin/env python3
"""Build and check portable VietNova FY25 ledger native Power BI source. Standard library only."""
import argparse, collections, csv, hashlib, json, math
from decimal import Decimal
from pathlib import Path

NAME="VietNova_FY25_Ledger"
ROOT="https://developer.microsoft.com/json-schemas/fabric/"
REPORT=f"{NAME}.Report"
DEF=f"{REPORT}/definition"
MODEL=f"{NAME}.SemanticModel"
MD=f"{MODEL}/definition"
FG="#17364F"; BG="#F7FAFC"; MUTED="#486275"; EDGE="#DCE6EB"; WHITE="#FFFFFF"; HOLD="#9A3412"; OK="#117363"
INT="Int64.Type"; TXT="type text"; NUM="type number"; FIXED="Currency.Type"
def schema(item, spec): return ROOT+f"item/{item}/{spec}/schema.json"
def q(x): return '"'+x.replace('"','""')+'"'
def literal(x):
    if x is None: return "null"
    if isinstance(x,str): return q(x)
    if type(x) is int: return str(x)
    if isinstance(x,Decimal) and x.is_finite(): return format(x,"f")
    if type(x) is float and math.isfinite(x): return repr(x)
    raise ValueError("Unsafe model literal")
def model_table(name,cols,rows,measures):
    s="table "+name+"\n"
    for key,t in cols:
        s+=f"\n\tcolumn '{key}'\n\t\tdataType: {'string' if t==TXT else 'int64' if t==INT else 'decimal' if t==FIXED else 'double'}\n\t\t"
        if t==INT: s+='formatString: #,0;(#,0);0\n\t\t'
        if t in (NUM,FIXED): s+='formatString: #,0.000\n\t\t'
        s+=f"summarizeBy: none\n\t\tsourceColumn: {key}\n"
    for key,(dax,number_format) in measures.items():
        s+=f"\n\tmeasure '{key}' = {dax}\n\t\tformatString: {number_format}\n"
    rowm=", ".join("{"+", ".join(map(literal,row))+"}" for row in rows)
    keys=", ".join(q(k) for k,_ in cols)
    casts=", ".join("{"+q(k)+", "+typ+"}" for k,typ in cols)
    s+=f"\n\tpartition {name} = m\n\t\tmode: import\n\t\tsource =\n\t\t\tlet\n\t\t\t    Raw = #table({{{keys}}}, {{{rowm}}}),\n\t\t\t    Typed = Table.TransformColumnTypes(Raw, {{{casts}}}, \"en-US\")\n\t\t\tin\n\t\t\t    Typed\n"
    return s

def rows(p):
    with p.open(newline="",encoding="utf-8-sig") as f:return list(csv.DictReader(f))

def build(repo):
    src=repo/"data/finance_model/final_v1"
    files={name:src/(name+".csv") for name in ("fact_sales","fact_budget","dim_date","dim_channel","dim_product","source_manifest")}
    def gate(cond,why):
        if not cond: raise ValueError(why)
    # Release manifest captures the CSV writer's CRLF; permit newline conversion only, no value edits.
    manifest={r["FileName"]:r for r in rows(files["source_manifest"])}
    for name,path in files.items():
        if name=="source_manifest":continue
        raw=path.read_bytes()
        m=manifest.get(path.name)
        allowed={hashlib.sha256(x).hexdigest() for x in (raw,raw.replace(b"\r\n",b"\n").replace(b"\n",b"\r\n"))}
        gate(bool(m) and m["SHA256"].lower() in allowed,path.name+": approved content hash missing or changed")
    months=[(f"2025-{m:02d}-01",) for m in range(1,13)]
    month_ids={r[0] for r in months}
    gate(month_ids=={r["MonthStart"] for r in rows(files["dim_date"]) if r["Year"]=="2025"},"Wrong fiscal month scope")
    channel=[(r["ChannelKey"],r["Channel"],Decimal(r["CMHurdle"])) for r in rows(files["dim_channel"])]
    product=[(r["ProductKey"],r["Product"]) for r in rows(files["dim_product"])]
    def check_key(rs,n):
        ids={r[0] for r in rs}
        gate(len(ids)==len(rs) and all(ids),n+": duplicate or blank dimension key")
        return ids
    ci=check_key(channel,"Channel");pi=check_key(product,"Product")
    gate(all(c[2]==Decimal("0.25") for c in channel),"Hurdle no longer matches FY25 policy")
    def current(r):return r["MonthStart"].startswith("2025-")
    s=[r for r in rows(files["fact_sales"]) if current(r)]
    b=[r for r in rows(files["fact_budget"]) if current(r) and (r["ScenarioKey"],r["ForecastVersionKey"])==("BUDGET","FY_BASE")]
    expected={(m,c,p) for m in month_ids for c in ci for p in pi}
    gate(len(s)==720 and len(b)==720 and len(expected)==720,"Expected checked FY25 controlled release counts")
    gate(all(r["EvidenceClass"]=="DERIVED" and r["CompanyKey"]=="VN" and r["IsIntercompany"]=="false" for r in s) and all(r["EvidenceClass"]=="SIMULATED" for r in b),"Unexpected operating entity or evidence class")
    gate(len({x["LineID"] for x in s})==len(s) and all(x["LineID"] for x in s),"Blank or duplicate invoice line ID")
    key=lambda q:(q["MonthStart"],q["ChannelKey"],q["SKUKey"])
    bp={key(r):r for r in b}
    gate(len(bp)==len(b),"Duplicate approved budget composite")
    sp=collections.defaultdict(list)
    for z in s:sp[key(z)].append(z)
    gate(set(sp)==set(bp)==expected,"Incomplete coverage: orphan, missing actual or missing plan (not zero)")
    amounts=("NetRevenueVND","CorrectedCOGSVND","AllocatedChannelFeeVND","AllocatedTradeSpendVND","AllocatedVariableFulfilmentVND","ContributionProfitVND")
    def val(z,k):
        a=Decimal(z[k])
        gate(a.is_finite() and a.as_tuple().exponent>=-2,"Unrecognized amount precision or missing metric")
        return a
    result=[]
    for k,lines in sorted(sp.items()):
        for z in lines:
            a,g,f,t,v,c=map(lambda y:val(z,y),amounts)
            gate(a-g-f-t-v==c,z["LineID"]+": contribution failed source tie")
        aggregate=[sum((val(z,c) for z in lines),Decimal(0)) for c in amounts]
        result.append((*k,*(aggregate[:1]),val(bp[k],"BudgetRevenueVND"),*aggregate[1:]," / ".join(sorted(x["LineID"] for x in lines))))
    mcols=[("Month",TXT)]
    ccols=[("Channel key",TXT),("Channel",TXT),("CM hurdle",FIXED)]
    pcols=[("SKU key",TXT),("Product",TXT)]
    lcols=[("Month",TXT),("Channel key",TXT),("SKU key",TXT),("Actual revenue VND",FIXED),("Budget revenue VND",FIXED),("Actual COGS VND",FIXED),("Actual channel fees VND",FIXED),("Actual trade spend VND",FIXED),("Actual fulfilment VND",FIXED),("Actual contribution VND",FIXED),("Invoice line IDs",TXT)]
    m="#,0.000;(#,0.000);0.000"; pct="0.00%;(0.00%);0.00%"
    measures={label:(f"DIVIDE ( SUM ( Ledger[{col}] ), 1000000000 )",m) for label,col in [("Actual net revenue","Actual revenue VND"),("Approved budget net revenue","Budget revenue VND"),("Actual contribution","Actual contribution VND"),("Actual fees","Actual channel fees VND")]}
    measures|={"Revenue variance":("[Actual net revenue] - [Approved budget net revenue]",m),
               "Actual CM":("DIVIDE ( [Actual contribution], [Actual net revenue] )",pct),
               "Channel margin floor":("SELECTEDVALUE ( Channel[CM hurdle] )",pct),
               "Fee share":("DIVIDE ( [Actual fees], [Actual net revenue] )",pct),
               "Hurdle exceptions":('SUMX ( VALUES ( Channel[Channel key] ), VAR Margin = CALCULATE ( [Actual CM] ) VAR Hurdle = CALCULATE ( [Channel margin floor] ) RETURN IF ( NOT ISBLANK ( Margin ) && NOT ISBLANK ( Hurdle ) && Margin < Hurdle, 1, 0 ) )',"0")}
    sums=[sum((r[i] for r in result),Decimal(0)) for i in (3,4,9)]
    ch_result={}
    for cid,name,h in channel:
        data=[x for x in result if x[1]==cid]
        a,bud,g,f,t,v,c=[sum((d[i] for d in data),Decimal(0)) for i in range(3,10)]
        ch_result[name]={"actual_vnd":str(a),"revenue_variance_vnd":str(a-bud),"cm_pct":str((c/a*100).quantize(Decimal("0.0001"))),"fee_pct":str((f/a*100).quantize(Decimal("0.0001"))),"below_hurdle":c/a<h}
    out={}
    def js(k,v): out[k]=json.dumps(v,ensure_ascii=False,indent=2)+"\n"
    js(NAME+".pbip",{"$schema":ROOT+"pbip/pbipProperties/1.0.0/schema.json","version":"1.0","artifacts":[{"report":{"path":REPORT}}],"settings":{"enableAutoRecovery":True}})
    js(REPORT+"/definition.pbir",{"$schema":schema("report","definitionProperties/2.0.0"),"version":"4.0","datasetReference":{"byPath":{"path":"../"+MODEL}}})
    js(MODEL+"/definition.pbism",{"$schema":schema("semanticModel","definitionProperties/1.0.0"),"version":"4.2","settings":{"qnaEnabled":False}})
    out[MD+"/database.tmdl"]="database a5dc5ffb-4d92-5777-b34f-0dd5662240d7\n\tcompatibilityLevel: 1600\n\tcompatibilityMode: powerBI\n"
    out[MD+"/model.tmdl"]='model Model\n\tculture: en-US\n\tdefaultPowerBIDataSourceVersion: powerBI_V3\n\tsourceQueryCulture: en-US\n\tdataAccessOptions\n\t\tlegacyRedirects\n\nannotation __PBI_TimeIntelligenceEnabled = 0\n\nannotation PBI_QueryOrder = ["Months", "Channel", "Product", "Ledger"]\n\nref table Months\nref table Channel\nref table Product\nref table Ledger\n'
    for name,fields,rs,mm in [("Months",mcols,months,{}),("Channel",ccols,channel,{}),("Product",pcols,product,{}),("Ledger",lcols,result,measures)]:
        out[MD+f"/tables/{name}.tmdl"]=model_table(name,fields,rs,mm)
    out[MD+"/relationships.tmdl"]="relationship 452505ae-cc66-5eaf-9cf8-b5649960b30a\n\tfromColumn: Ledger.Month\n\ttoColumn: Months.Month\n\nrelationship fd005e2b-81fe-52f8-87ff-c8bf60683424\n\tfromColumn: Ledger.'Channel key'\n\ttoColumn: Channel.'Channel key'\n\nrelationship b796c933-3a5d-56c9-910f-c11a070ec190\n\tfromColumn: Ledger.'SKU key'\n\ttoColumn: Product.'SKU key'\n"
    out[".gitignore"]="**/.pbi/\n"
    js(DEF+"/report.json",{"$schema":schema("report","definition/report/1.2.0"),"layoutOptimization":"None","themeCollection":{"baseTheme":{"name":"CY24SU10","reportVersionAtImport":"5.61","type":"SharedResources"}},"resourcePackages":[{"name":"SharedResources","type":"SharedResources","items":[{"name":"CY24SU10","path":"BaseThemes/CY24SU10.json","type":"BaseTheme"}]}]})
    js(DEF+"/version.json",{"$schema":schema("report","definition/versionMetadata/1.0.0"),"version":"2.0.0"})
    pages=("133c1648b87bf3073d18","33e0609e1362ef513e42")
    js(DEF+"/pages/pages.json",{"$schema":schema("report","definition/pagesMetadata/1.0.0"),"pageOrder":list(pages),"activePageName":pages[0]})
    def lit(v): return {"expr":{"Literal":{"Value":v}}}
    def col(h): return {"solid":{"color":lit("'"+h+"'")}}
    def obj(**p): return [{"properties":p}]
    def fld(t,key,role="Column"):
        return {"field":{role:{"Expression":{"SourceRef":{"Entity":t}},"Property":key}},"queryRef":f"{t}.{key}","nativeQueryRef":key,"active":True}
    def visual(page,key,kind,box,order,title=None,query=None,objects=None,white=True,alt=None):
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
        if alt: vc["general"]=obj(altText=lit("'"+alt.replace("'","''")+"'"))
        if vc: vv["visualContainerObjects"]=vc
        js(f"{DEF}/pages/{page}/visuals/{name}/visual.json",{"$schema":schema("report","definition/visualContainer/2.0.0"),"name":name,"position":dict(x=x,y=y,width=w,height=h,z=order,tabOrder=order),"visual":vv})
    def tx(page,key,value,box,order,font=16,ink=FG,italic=False,white=False):
        style={"fontFamily":"Segoe UI Semibold" if font>=20 else "Segoe UI","fontSize":str(font)+"px","color":ink}
        if italic: style["fontStyle"]="italic"
        visual(page,key,"textbox",box,order,objects={"general":obj(paragraphs=[{"textRuns":[{"value":value,"textStyle":style}],"horizontalTextAlignment":"left"}])},white=white)
    table_style={"columnHeaders":obj(fontSize=lit("12D"),fontColor=col(WHITE),backColor=col(FG),wordWrap=lit("true")),
                 "values":obj(fontSize=lit("12D"),fontColor=col(FG),backColorPrimary=col(WHITE),backColorSecondary=col(BG),wordWrap=lit("true")),
                 "grid":obj(rowPadding=lit("8D"),gridHorizontal=lit("true"),gridHorizontalColor=col("#E5EDF1")),
                 "total":obj(totals=lit("false"))}
    def table(page,key,t,cols,title,box,order):
        visual(page,key,"tableEx",box,order,title,{"Values":{"projections":[fld(t,k) for k in cols]}},table_style)
    for pid,title in zip(pages,("01  Commercial performance","02  Ledger and allocation proof")):
        js(f"{DEF}/pages/{pid}/page.json",{"$schema":schema("report","definition/page/1.3.0"),"name":pid,"displayName":title,"displayOption":"FitToPage","width":1440,"height":900,"objects":{"background":obj(color=col(BG),transparency=lit("0D"))}})
    def card(page,key,measure,title,box,order,color=FG):
        visual(page,key,"card",box,order,title,{"Values":{"projections":[fld("Ledger",measure,"Measure")]}},{"labels":obj(color=col(color),fontSize=lit("27D"),labelDisplayUnits=lit("1D")),"categoryLabels":obj(show=lit("false"))})
    nav=("#0B2A4A","#0B8F87","#FFFFFF")
    p1,p2=pages
    tx(p1,"kicker","COMMERCIAL FINANCE / VIETNOVA     •     FY2025     •     SIMULATED OPERATING LEDGER",(32,18,1376,31),100,15,MUTED)
    tx(p1,"title","VietNova | Revenue and contribution review",(32,56,1376,54),200,35)
    tx(p1,"gate","CONTROLLER VIEW   ·   Hold scale-up on a channel until weighted contribution clears 25%.",(32,122,1376,50),300,20,HOLD,white=True)
    for i,(m,t) in enumerate(zip(("Actual net revenue","Approved budget net revenue","Revenue variance","Actual CM"),("Ledger actual revenue | VND bn","Approved plan revenue | VND bn","Actual minus budget | VND bn","Weighted actual contribution margin"))):
        card(p1,f"overview{i}",m,t,(32+i*348,192,332,105),400+i,HOLD if i==2 else FG)
    visual(p1,"monthly","lineChart",(32,321,784,310),500,"Actual versus approved FY_BASE budget | VND bn by calendar month",{"Category":{"projections":[fld("Months","Month")]},"Y":{"projections":[fld("Ledger",k,"Measure") for k in ("Actual net revenue","Approved budget net revenue")]}},{"legend":obj(show=lit("true"))})
    visual(p1,"cm","clusteredBarChart",(840,321,568,310),510,"Actual contribution margin vs channel hurdle",{"Category":{"projections":[fld("Channel","Channel")]},"Y":{"projections":[fld("Ledger",k,"Measure") for k in ("Actual CM","Channel margin floor")]}},{"labels":obj(show=lit("true"),color=col(FG)),"legend":obj(show=lit("true"))})
    visual(p1,"channels","tableEx",(32,656,1376,170),550,"Channel register | investigate fees, mix and fulfillment before changing spend",{"Values":{"projections":[fld("Channel","Channel")]+[fld("Ledger",k,"Measure") for k in ("Actual net revenue","Approved budget net revenue","Revenue variance","Actual contribution","Actual CM","Fee share","Channel margin floor")]}},table_style)
    tx(p1,"foot","Revenue variance uses the simulated operating ledger, not the separate Base scenario or FY27 workbook. No budget contribution was inferred.",(32,845,1376,38),650,14,MUTED)
    tx(p2,"kicker","COMMERCIAL FINANCE / CONTRIBUTION TRACE     •     FY2025     •     VND SOURCE VALUES",(32,18,1376,31),100,15,MUTED)
    tx(p2,"title","VietNova | Trace sales to contribution",(32,56,1376,54),200,35)
    slicer_options={"selection":obj(singleSelect=lit("true")),"data":obj(mode=lit("'Dropdown'"))}
    visual(p2,"month","slicer",(32,124,440,72),300,"Reporting month",{"Values":{"projections":[fld("Months","Month")]}},slicer_options,alt="Choose one FY2025 month to filter the ledger rows and summary cards on this page.")
    visual(p2,"channel","slicer",(488,124,440,72),315,"Commercial channel",{"Values":{"projections":[fld("Channel","Channel")]}},slicer_options,alt="Choose one commercial channel to filter the ledger rows and summary cards on this page.")
    tx(p2,"gate","APPROVED SYNTHETIC SNAPSHOT",(948,127,460,63),350,18,OK,white=True)
    for i,(m,t) in enumerate(zip(("Actual net revenue","Actual contribution","Fee share"),("Actual net revenue | VND bn","Actual contribution | VND bn","Actual fees / net revenue"))):
        card(p2,f"drill{i}",m,t,(32+i*464,218,448,104),400+i)
    tx(p2,"how","Select month and channel. Confirm the invoice-line ID, approved plan amount and each cost allocation before explaining the margin gap.",(32,344,1376,51),430,18,FG)
    table(p2,"trace","Ledger",["Month","Channel key","SKU key","Actual revenue VND","Budget revenue VND","Actual COGS VND","Actual channel fees VND","Actual trade spend VND","Actual fulfilment VND","Actual contribution VND","Invoice line IDs"],"Matched month × channel × SKU | approved FY_BASE only",(32,412,1376,312),550)
    tx(p2,"why","Margin is weighted by net revenue. Fees, trade spend and fulfilment are deducted once; a revenue uplift alone does not clear the hurdle.",(32,744,1376,79),580,18,FG,white=True)
    tx(p2,"foot","Build checks line IDs, approved version, unique budget key, full-scope matching, exact source arithmetic and source hashes.",(32,845,1376,39),600,14,MUTED)
    containers={p:[] for p in pages}
    fields={"Months":{k:"Column" for k,_ in mcols},"Channel":{k:"Column" for k,_ in ccols},"Product":{k:"Column" for k,_ in pcols},"Ledger":{k:"Column" for k,_ in lcols}|{k:"Measure" for k in measures}}
    roles={"card":{"Values"},"slicer":{"Values"},"tableEx":{"Values"},"clusteredBarChart":{"Category","Y"},"textbox":set(),"lineChart":{"Category","Y"}}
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
    return out,{"scope":"FY25 simulated ledger only, not FY27 or old archive","actual_invoice_rows":len(s),"approved_budget_rows":len(b),"matched_grains":len(result),"totals_vnd":{"actual_revenue":str(sums[0]),"approved_budget":str(sums[1]),"actual_contribution":str(sums[2])},"channels":ch_result,"input_sha256_lf":{k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in files.items()},"report_files":len(out)}

if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--repo",type=Path,default=Path(__file__).resolve().parents[2]);mode=a.add_mutually_exclusive_group();mode.add_argument("--write",type=Path);mode.add_argument("--check",type=Path);args=a.parse_args()
    out,result=build(args.repo)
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

