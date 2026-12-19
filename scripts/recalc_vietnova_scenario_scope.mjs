#!/usr/bin/env node
// Optional in-memory checks for literal scenario labels and closed-data independence.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [file = "site/public/downloads/VietNova_FPA_Excel_v2.xlsx", pin =
  "f3e13ab853b7cfa24c3131da5328f2f2374bed17047d696286a280ce083e0e65"] = process.argv.slice(2);
assert.match(pin, /^[0-9a-f]{64}$/, "Use an exact SHA-256 for an alternate workbook");
const path = resolve(file);
const sha = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await sha(), pin, "Wrong workbook bytes");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime,"_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));
const range = (s,a) => w.worksheets.getItem(s).getRange(a);
const val = (s,a) => range(s,a).values[0][0];
const put = (s,a,v) => { range(s,a).values=[[v]]; };
const f = a=>val("Finance",a), c = a=>val("CFO View",a), ct = a=>val("Control",a);
const months = Array.from("DEFGHIJKLMNO");
const ties = ()=>months.filter(m=>val("Checks",m+"17")==="Khớp").length;
const near = (a,b)=>typeof a==="number" && Math.abs(a-b)<=1e-6;
const blank = a=>a===null || a==="";
const closed = n=>months.slice(0,n).flatMap(m=>[15,19,20,21,22,23,24,25,26,27,28,29,45,50,52,53,54,55,56,57,58,60,61,70,71,72,73,78,79,80,82,84,85,86,87].map(row=>f(m+row)));
const decide=(n,sc)=>{
  put("Control","C6",n);put("Control","C5",sc);w.recalculate();
};
const comparisons = ()=>["I10","I11","I12","L10","L11","L12"].map(c);
const cashHist = [30.027219,31.175761,27.659869,35.123977];
const ytd = {0:"n.a.",3:17.028351,4:26.835555};
let count = 0;

try {
  w.recalculate();
  assert.equal(ct("C5"),"Base");
  assert.equal(ct("C6"),3);
  for (const n of [0,3,4]) {
    decide(n,"Base");
    const history = closed(n), keep = comparisons(), baseOutlook = c("H12");
    assert.equal(ties(),12);
    assert(near(keep[2],114.646951));
    if (n===0) assert.equal(c("L12"),ytd[n]);
    else {
      assert(near(c("L12"),ytd[n]));
      assert(near(baseOutlook,n===3?99.248787:101.098889));
      months.slice(0,n).forEach((m,i)=>assert(near(f(m+"45"),cashHist[i]),m+" baseline closed cash"));
    }
    for (const raw of [null,"","Unknown","Bas*","Up?ide"," Base",0]) {
      decide(n,raw);
      const label = n+" closed, case "+JSON.stringify(raw);
      assert.equal(c("C7"),"Kịch bản không hợp lệ",label+" CFO label");
      assert.match(c("B17"),/Control/,label+" action");
      assert.deepEqual(comparisons(),keep,label+" changed budget or YTD Actual");
      assert.deepEqual(closed(n),history,label+" masked verified closed balances");
      assert.equal(ct("C8"),"Kịch bản không hợp lệ",label+" Control label");
      for (const a of ["H10","H11","H12","B16"]) assert.equal(c(a),"n.a.",label+" released "+a);
      assert.equal(ties(),n,label+" verified months");
      months.slice(n).forEach(m=>{
        assert.equal(ct(m+"25"),"Thiếu hoặc sai",label+" open Control "+m);
        assert(blank(val("Commercial",m+"10")),label+" open net sales "+m);
        for(const row of [15,23,45,52,57,61])assert(blank(f(m+row)),label+" released Finance "+m+row);
      });
      count++;
    }
    if(n>0){
      decide(n,"Upside");
      assert.equal(c("C7"),"OK");
      assert(near(c("H12"),n===3?142.686463:140.144101));
      assert.deepEqual(closed(n),history,"An allowed forecast case changed closed Actuals");
      decide(n,"base"); // preserve existing case-insensitive spreadsheet label matching
      assert.equal(c("C7"),"OK");
      assert(near(c("H12"),baseOutlook));
      assert.equal(ties(),12);
      count+=2;
    }
  }
  decide(4,null);
  const saved=val("Finance Input","G58");
  put("Finance Input","G58",null);w.recalculate();
  assert.equal(f("G82"),false,"Missing Actual source was not detected");
  assert(blank(f("G45")),"A real incomplete Actual must not be released");
  assert.equal(ties(),3);
  put("Finance Input","G58",saved);decide(3,"Base");
  assert.equal(ties(),12);
  count++;
  console.log("PASS: "+count+" literal selector and cutoff cases; source workbook unchanged.");
} finally {
  assert.equal(await sha(),pin,"Source workbook changed");
}
