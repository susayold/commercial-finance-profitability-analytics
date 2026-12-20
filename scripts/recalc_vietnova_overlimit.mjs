import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
// Test report-only facility monitoring. Reads and recalculates the release workbook in memory.
const input=process.argv[2]??"site/public/downloads/VietNova_FPA_Excel_v2.xlsx";
const hash=async p=>createHash("sha256").update(await readFile(p)).digest("hex");
const digest=await hash(input);
assert.equal(digest,"b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e");
const rp=process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const {SpreadsheetFile,FileBlob}=rp
 ? await import(createRequire(resolve(rp,"_resolve.cjs")).resolve("@oai/artifact-tool"))
 : await import("@oai/artifact-tool");
const w=await SpreadsheetFile.importXlsx(await FileBlob.load(input));
const cfo="CFO View", fin="Finance", fi="Finance Input";
const cell=(s,a)=>w.worksheets.getItem(s).getRange(a), val=(s,a)=>cell(s,a).values[0][0];
const set=(s,a,v)=>{cell(s,a).values=[[v]];};
const recalc=()=>w.recalculate(); const f=a=>val(fin,a), q=a=>val(cfo,a), inp=(a,n)=>set(fi,a,n);
const abs=(x,n)=>{assert(typeof x==="number"&&Math.abs(x-n)<1e-6,String(x)+" vs "+String(n));};
const blank=x=>assert(x===""||x===null,"Expected blank, got "+String(x));
const tier=(r,st,cap,over)=>{assert.equal(q("M"+r),st);if(cap===null)blank(q("N"+r));else abs(q("N"+r),cap);if(over===null)blank(q("O"+r));else abs(q("O"+r),over);};
const pass=n=>assert.equal(cell("Checks","D17:O17").values[0].filter(x=>x==="Khớp").length,n);
const output=[];const snap=(t)=>output.push({t,display:q("M16"),cash:q("D16"),firstCashGap:q("G16"),junOK:f("I86"),julOpen:f("J37"),julCap:q("N47"),julExcess:q("O47"),julStatus:q("M47"),julReleased:f("J45"),julPaydown:f("J40")});
recalc();pass(12);tier(41,"Actual",null,null);tier(47,"Khớp",22,0);assert.equal(q("M16"),"Không phát hiện vượt");snap("baseline");
inp("G17",42);inp("H21",30);inp("I49",10);inp("J49",8);recalc();pass(6);
abs(f("I47"),2.838394625806451);abs(f("J37"),10);abs(f("J40"),0);assert.equal(f("J85"),false);tier(47,"Vượt",8,2);
assert.equal(q("G16"),val("Control","I7"));assert.equal(q("D16"),"≥ 2.8");assert.match(q("M16"),/^07\/2027: 2[.,]0 triệu$/);snap("cash-floor-and-limit");
inp("J17",null);recalc();tier(47,"Vượt",8,2);snap("independent-of-July-DSO");inp("J17",28);
inp("J49",null);recalc();tier(47,"Chưa rõ",null,null);assert.equal(q("M16"),"Chưa đủ dữ liệu");assert.equal(q("D16"),"≥ 2.8");snap("blank-active-limit");
inp("J49",-1);recalc();tier(47,"Chưa rõ",null,null);snap("negative-active-limit");
inp("J49",0);recalc();tier(47,"Vượt",0,10);assert.match(q("M16"),/^07\/2027: 10[.,]0 triệu$/);snap("genuine-zero-limit");
inp("J49",10);recalc();tier(47,"Khớp",10,0);assert.equal(q("M16"),"Không phát hiện vượt");snap("exact-equality");
inp("I49",22);inp("J49",10);recalc();
abs(f("J37"),12.83839462580645);tier(47,"Vượt",10,2.83839462580645);
assert.equal(q("D16"),"n.a.");assert.match(q("M16"),/^07\/2027: 2[.,]8 triệu$/);snap("limit-only");
inp("J49",f("J37")-0.000001);recalc();tier(47,"Khớp",f("J37")-.000001,0);snap("exactly-one-vnd-tolerance");
inp("J49",f("J37")-0.0000015);recalc();tier(47,"Vượt",f("J37")-.0000015,.0000015);
assert.match(q("M16"),/^07\/2027: <0\.1 triệu$/);snap("one-point-five-vnd-positive");
inp("I49",10);inp("J49",5);recalc();tier(47,"Vượt",5,5);assert.equal(q("D16"),"≥ 2.8");
assert.match(q("M16"),/^07\/2027: 5[.,]0 triệu$/);snap("combined-confirmed-cash-and-over-cap");
const sales=val("Control","J16");set("Control","J16",null);recalc();
assert.equal(val("Commercial","J33"),"CHECK INPUT");tier(47,"Vượt",5,5);
assert.equal(q("D16"),"≥ 2.8");snap("known-both-with-July-sales-missing");
set("Control","J16",sales);
inp("I49",.5);inp("J49",0);recalc();assert.equal(f("I86"),false);abs(f("J37"),.5);tier(47,"Chưa rõ",0,null);assert.equal(q("M16"),"Chưa đủ dữ liệu");snap("provisional-prior-debt");
inp("G17",28);inp("H21",25);inp("I49",22);inp("J49",22);recalc();pass(12);
assert.equal(q("M16"),"Không phát hiện vượt");
const januarySaved={cap:val(fi,"D49"),open:val(fi,"C84"),cash:val(fi,"C76")};
set("Control","C6",0);inp("C84",12);inp("C76",januarySaved.cash+12);inp("D49",10);recalc();
tier(41,"Vượt",10,2);assert.match(q("M16"),/^01\/2027: 2[.,]0 triệu$/);
assert.equal(f("D40"),0);
output.push({t:"forecast-January-balanced-opening",display:q("M16"),janCap:q("N41"),janExcess:q("O41")});
set("Control","C5","Bas*");recalc();tier(41,"Chưa rõ",null,null);assert.equal(q("M16"),"Chưa đủ dữ liệu");
output.push({t:"reject-invalid-scenario-wildcard",display:q("M16"),janStatus:q("M41")});
set("Control","C5","Base");inp("C84",null);recalc();tier(41,"Chưa rõ",10,null);
inp("C84",januarySaved.open);inp("C76",januarySaved.cash);inp("D49",januarySaved.cap);set("Control","C6",3);
recalc();pass(12);assert.equal(q("M16"),"Không phát hiện vượt");

// A released booked close supplies the next open month's revolver balance, not the old forecast limit.
const co="Control", rolloverSaved={cutoff:val(co,"C6"),draw:val(fi,"G68"),paydown:val(fi,"G69"),mayCap:val(fi,"H49")};
assert.deepEqual(rolloverSaved,{cutoff:3,draw:0,paydown:0,mayCap:22});
const frozen=()=>JSON.stringify([cell(fin,"D9:F90").values,cell(fin,"D16:O16").values]);
const cashPath=()=>JSON.stringify([cell(fin,"D45:O45").values,cell("Checks","D17:O17").values]);
const originalFrozen=frozen(),originalCash=cashPath();
const rollover=t=>output.push({t,display:q("M16"),firstCashGap:q("G16"),aprilDraw:f("G43"),aprilPaydown:f("G40"),aprilCash:f("G45"),mayOpen:f("H37"),mayCap:q("N45"),mayExcess:q("O45"),mayRaw:f("H44"),mayReleased:f("H45"),juneReleased:f("I45")});
try {
  set(co,"C6",4);recalc();pass(12);abs(f("G45"),35.123977);
  inp("G68",24);recalc();pass(4);
  assert.equal(f("G43"),24,"closed April booked gross draw must remain 24 VNDm");
  abs(f("G71"),24);abs(f("G45"),59.123977);abs(f("G52"),f("G45"));abs(f("G20"),.275);
  tier(44,"Actual",null,null);tier(45,"Vượt",22,2);tier(46,"Chưa rõ",22,null);
  abs(f("H37"),24);abs(f("H42"),0);abs(f("H43"),0);abs(f("H40"),0);
  assert(f("H44")>f("H46"),"May provisional cash must be above the floor in this cap-only fixture");
  assert.equal(f("H85"),false);blank(f("H47"));blank(f("H52"));blank(f("O45"));
  assert(cell(fin,"H45:O45").values[0].every(x=>x===""||x===null),"May–December cash must be withheld");
  assert.equal(q("C7"),"OK");assert.equal(q("D16"),"n.a.");assert.match(q("M16"),/^05\/2027: 2[.,]0 triệu$/);
  assert.match(q("B17"),/hạn mức quay vòng/);rollover("booked-April-draw-over-first-forecast-cap");

  const aprilClose=f("G45"),mayRaw=f("H44");
  inp("H49",24);recalc();pass(5);
  abs(f("G45"),aprilClose);abs(f("H37"),24);abs(f("H45"),mayRaw);abs(f("H42"),0);abs(f("H40"),0);
  tier(45,"Khớp",24,0);tier(46,"Vượt",22,2);blank(f("I45"));
  assert.match(q("M16"),/^06\/2027: 2[.,]0 triệu$/);rollover("same-booked-carry-exact-May-limit-only");

  inp("H49",22);inp("G69",2);recalc();pass(12);
  abs(f("G43"),24);abs(f("G40"),2);abs(f("G71"),22);abs(f("G45"),57.123977);
  abs(f("H37"),22);abs(f("H42"),0);abs(f("H40"),0);abs(f("H45"),75.67227213909123);
  tier(45,"Khớp",22,0);assert.equal(q("M16"),"Không phát hiện vượt");
  assert.equal(frozen(),originalFrozen,"January–March and budget remain frozen");
  rollover("recorded-April-paydown-not-an-automatic-forecast-paydown");
} finally {
  inp("G68",rolloverSaved.draw);inp("G69",rolloverSaved.paydown);inp("H49",rolloverSaved.mayCap);
  set(co,"C6",rolloverSaved.cutoff);recalc();pass(12);assert.equal(q("M16"),"Không phát hiện vượt");
  assert.equal(frozen(),originalFrozen);assert.equal(cashPath(),originalCash,"exact cash and Checks reset");
}
assert.equal(await hash(input),digest);
console.log(JSON.stringify({status:"PASS",digest,output},null,2));
