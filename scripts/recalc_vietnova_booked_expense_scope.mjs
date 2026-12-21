#!/usr/bin/env node
// Optional in-memory check of typed April booked interest and tax. No native Excel claim.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [file = "site/public/downloads/VietNova_FPA_Excel_v2.xlsx", pin =
  "b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e"] = process.argv.slice(2);
assert.match(pin,/^[0-9a-f]{64}$/,"Use an exact SHA-256 for an alternate workbook");
const path = resolve(file);
const sha = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await sha(),pin,"Wrong workbook bytes");
const runtime=process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime,"_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));
const range=(s,a)=>w.worksheets.getItem(s).getRange(a);
const val=(s,a)=>range(s,a).values[0][0];
const set=(s,a,v)=>{range(s,a).values=[[v]];};
const f=a=>val("Finance",a), c=a=>val("CFO View",a), i=a=>val("Finance Input",a);
const write=(a,v)=>set("Finance Input",a,v);
const months=Array.from("DEFGHIJKLMNO");
const ties=()=>months.filter(m=>val("Checks",m+"17")==="Khớp").length;
const history=()=>months.slice(0,3).flatMap(m=>[15,20,21,22,23,24,45,52,61,82,85,87].map(n=>f(m+n)));
const unaffected=()=>[f("G10"),f("G14"),f("G15"),f("G19"),c("H12"),c("I12"),c("L12")];
const near=(num,expected)=>typeof num==="number" && Math.abs(num-expected)<=1e-6;
const blank=x=>x===null||x==="";
let count=0;

try {
  w.recalculate();
  assert.equal(val("Control","C5"),"Base");
  assert.equal(val("Control","C6"),3);
  assert(near(c("H12"),99.248787) && near(f("O45"),32.579295004888));
  assert.equal(ties(),12);
  set("Control","C6",4);w.recalculate();
  const fixed=history(), baseline=unaffected(), savedCash=f("G45"), savingsStart=f("G23");
  const interest=i("G66"), taxes=i("G67"), receipts=i("G58");
  assert.equal(interest,.275); assert.equal(taxes,.22);
  assert(near(f("G20"),interest) && near(f("G21"),taxes) && near(savedCash,35.123977));
  assert(near(savingsStart,8.964108) && ties()===12);
  count++;
  for(const [input,own,other,known] of [
    ["G66","G20","G21",interest], ["G67","G21","G20",taxes],
  ]){
    for(const x of [null,0,"0"]){
      write(input,x);w.recalculate();
      const label=input+" "+JSON.stringify(x);
      assert.deepEqual(history(),fixed,label+" changed verified January–March");
      assert.deepEqual(unaffected(),baseline,label+" changed independent EBIT/EBITDA/budget");
      assert(near(f(other),other==="G20"?interest:taxes),label+" masked independent booked expense");
      if(x===0){
        assert.equal(f(own),0);
        assert(near(f("G23"),savingsStart+known)&&near(f("G24"),savingsStart+known));
        assert(near(f("G45"),savedCash+known));
        assert.equal(c("C7"),"OK");assert.equal(ties(),12);
      }else{
        for(const a of [own,"G22","G23","G24","G25","G28","G45","G52","G57","G61","H45","O45"])assert(blank(f(a)),label+" published "+a);
        assert.equal(i("G70"),false,label+" source checker accepted nonnumeric booked amount");
        assert.equal(f("G82"),false,label+" actual readiness");
        assert.equal(c("C7"),"Kiểm tra Finance Input",label+" actual banner");
        assert.match(c("B17"),/Finance Input/);
        assert.equal(c("B16"),"n.a.");assert.equal(ties(),3);
      }
      count++;
    }
    write(input,known);
  }
  // Rounding-scale signed entries remain subject to the pre-existing Finance VND 1 tolerance.
  for(const [field,output,valueToRestore] of [["G66","G20",interest],["G67","G21",taxes]]) {
    write(field,-.0000001); w.recalculate();
    assert.equal(i("G70"),true,"Numeric signed entry wrongly rejected by source readiness");
    assert.equal(f(output),-.0000001,"Signed numeric amount overwritten");
    assert(ties()===12 && c("C7")==="OK");
    write(field,valueToRestore); count++;
  }
  write("G58",null);w.recalculate();
  assert(near(f("G20"),interest)&&near(f("G21"),taxes),"Independent booked amounts disappeared when receipts were missing");
  assert(blank(f("G45"))&&ties()===3);count++;
  write("G58",receipts);w.recalculate();
  assert(near(f("G45"),savedCash)&&ties()===12);
  set("Control","C6",3);w.recalculate();
  assert(near(f("O45"),32.579295004888)&&ties()===12);count++;
  console.log("PASS: "+count+" booked-interest and tax cases; original workbook unchanged.");
} finally {
  assert.equal(await sha(),pin,"Source workbook changed");
}
