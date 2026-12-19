#!/usr/bin/env node
// Optional in-memory forecast-interest control check. No native Excel or workbook writes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [file = "site/public/downloads/VietNova_FPA_Excel_v2.xlsx", pin =
  "b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e"] = process.argv.slice(2);
assert.match(pin,/^[0-9a-f]{64}$/,"Pass the exact SHA-256 for an alternate workbook");
const path = resolve(file);
const sha = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await sha(),pin,"Wrong workbook bytes");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime,"_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));
const range = (s,a)=>w.worksheets.getItem(s).getRange(a);
const value = (s,a)=>range(s,a).values[0][0];
const set = (s,a,v)=>{range(s,a).values=[[v]];};
const finance = a=>value("Finance",a), cfo = a=>value("CFO View",a);
const i = (a,v)=>set("Finance Input",a,v);
const hist = ()=>Array.from("DEF").flatMap(m=>[15,20,21,22,23,24,45,52,61,82,85,87].map(row=>finance(m+row)));
const ties = ()=>Array.from("DEFGHIJKLMNO").filter(m=>value("Checks",m+"17")==="Khớp").length;
const near = (a,b)=>typeof a==="number" && Math.abs(a-b)<=1e-6;
const blank = v=>v===null || v==="";
let tested=0;

try {
  w.recalculate();
  assert.equal(value("Control","C5"),"Base");
  assert.equal(value("Control","C6"),3);
  assert.equal(value("Finance Input","G29"),.009);
  assert.equal(ties(),12);
  const fixed = hist();
  const budget=cfo("I12"), preTax=cfo("H12"), aprEbit=finance("G19");
  assert(near(finance("G20"),.2475) && near(finance("G45"),47.70790713333334));
  tested++;
  for(const x of [null,-.01,"not set","0"]) {
    i("G29",x); w.recalculate();
    assert.deepEqual(hist(),fixed,"A forecast-only rate changed January–March");
    assert(near(cfo("I12"),budget)&&near(cfo("H12"),preTax)&&near(finance("G19"),aprEbit),"Independent budget/EBITDA/EBIT changed");
    for(const row of [20,21,22,23,24,45,52])assert(blank(finance("G"+row)),JSON.stringify(x)+" produced an unsupported result at Finance!G"+row);
    assert.equal(finance("G82"),false);
    assert.equal(cfo("C7"),"Kiểm tra Finance Input");
    assert.match(cfo("B17"),/Finance Input/);
    assert.equal(cfo("B16"),"n.a.");
    assert.equal(ties(),3);
    tested++;
  }
  i("G29",0); w.recalculate();
  assert.equal(finance("G20"),0);
  assert(near(finance("G23"),21.7460381333333) && near(finance("G45"),47.90590713333334));
  assert.equal(cfo("C7"),"OK"); assert.equal(ties(),12); tested++;

  i("G29",null); set("Control","C6",4); w.recalculate();
  assert.deepEqual(hist(),fixed);
  assert(near(finance("G20"),.275) && near(finance("G45"),35.123977));
  assert.equal(ties(),12); tested++;

  set("Control","C6",3); i("G29",.009);
  const upside=value("Finance Input","G30"), originalFloor=value("Finance Input","G53");
  i("G30","not set"); w.recalculate();
  assert(near(finance("G20"),.2475) && ties()===12,"Inactive scenario rate affected Base");
  tested++;
  set("Control","C5","Upside");w.recalculate();
  assert.equal(cfo("C7"),"Kiểm tra Finance Input");
  assert(blank(finance("G20")) && blank(finance("G24")) && ties()===3);
  i("G30",upside); w.recalculate();
  assert(near(finance("G20"),(finance("G36")+finance("G37"))*upside) && ties()===12);
  tested++;

  set("Control","C5","Base");i("G53",null);w.recalculate();
  assert(near(finance("G20"),.2475),"An unrelated cash floor masked independently valid interest");
  assert(near(finance("G23"),21.5480381333333)&&blank(finance("G45")),"Valid operating cash should remain separate from the unreleased treasury result");
  i("G53",originalFloor);w.recalculate();
  assert.equal(ties(),12); assert(near(finance("G45"),47.70790713333334));
  tested++;
  console.log("PASS: "+tested+" interest-specific acceptance cases; original workbook unchanged.");
} finally {
  assert.equal(await sha(),pin,"Source workbook changed");
}
