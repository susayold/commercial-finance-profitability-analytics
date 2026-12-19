#!/usr/bin/env node
// Optional regression for an April Sales Input return rate. Requires @oai/artifact-tool; saves nothing.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const path = resolve(process.argv[2] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const pin = "0b295d197928d6ebb3f5a7df579a0eb1415a56eef06945f400d9232d546d8dac";
const hash = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await hash(),pin,"Workbook differs from the pinned FY2027 release");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime,"_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));

const sales = "Sales Input", control = "Control", commercial = "Commercial", finance = "Finance", cfo = "CFO View";
const rg = (s,a) => w.worksheets.getItem(s).getRange(a);
const val = (s,a) => rg(s,a).values[0][0];
const put = (s,a,v) => { rg(s,a).values=[[v]]; };
const c = a => val(commercial,a), f = a => val(finance,a), cf = a => val(cfo,a);
const months = [..."DEFGHIJKLMNO"];
const verified = () => months.filter(x=>val("Checks",x+"17")==="Khớp").length;
const blank = x => x==="" || x===null;
const round6 = n => Math.round(n*1e6)/1e6;
const near = (x,y,name) => assert(typeof x==="number" && Math.abs(x-y)<=1e-6,name+": "+x+" vs "+y);
const budget = () => months.flatMap(x=>[14,15,16,17].map(row=>c(x+row)));
const history = () => [..."DEF"].flatMap(x=>[f(x+"10"),f(x+"15"),f(x+"45")]);
const out = [];

w.recalculate();
assert.equal(val(control,"C5"),"Base");
assert.equal(val(control,"C6"),3);
assert.equal(val(sales,"D22"),"A-Marketplace");
assert.equal(val(sales,"A22"),val(control,"G7"),"Expected April A / Marketplace");
assert.equal(verified(),12);
const originalBudget = budget(), originalHistory = history();
const forecastReturns = val(sales,"AB22"), actualReturns = val(sales,"H22");
near(forecastReturns,.035,"Preloaded forecast return rate");
near(actualReturns,.04,"Preloaded actual return rate");
const kept = () => {
  const next = budget().concat(history()), original = originalBudget.concat(originalHistory);
  next.forEach((x,i)=>near(x,original[i],"Approved budget or Jan–Mar Actual changed"));
};
const capture = label => out.push({label, cutoff:val(control,"C6"), rate:c("G124"), skuReturns:c("G133"),
  sales:c("G10"), contribution:c("G13"), aprilCash:f("G45"), annualSales:cf("H10"), verifiedMonths:verified()});
const released = () => {
  assert.equal(c("G119"),"OK");
  assert.equal(c("G120"),"OK");
  assert.equal(c("G33"),"OK");
  assert.equal(f("G83"),true);
  assert.equal(cf("C7"),"OK");
  near(c("G48"),0,"April net-sales bridge ties");
  near(c("G57"),0,"April contribution bridge ties");
  assert.equal(verified(),12);
  kept();
};
const blocked = () => {
  assert.equal(c("G119"),"CHECK");
  assert.equal(c("G120"),"OK","Independent approved budget must remain valid");
  assert.equal(c("G33"),"CHECK INPUT");
  assert.equal(f("G83"),false);
  assert.equal(cf("C7"),"Kiểm tra Sales Input");
  assert.match(cf("B17"),/Sales Input/);
  for (const addr of ["G10","G13","G48","G57","G124","G133","G141"]) {
    assert(blank(c(addr)),"Missing returns must withhold Commercial!"+addr);
  }
  assert.equal(cf("H10"),"n.a.","Missing month must not become a full-year revenue total");
  for (const col of "GHIJKLMNO") assert(blank(f(col+"45")),"Missing returns must withhold Finance!"+col+"45");
  assert.equal(verified(),3);
  kept();
};
const inputsAtRelease = () => ({sales:c("G10"), lineNet:c("G134"), returned:c("G133"),
  channelFee:c("G137"), trade:c("G138"), lineCM:c("G141")});
const verifyZero = saved => {
  released();
  assert.equal(c("G124"),0);
  assert.equal(c("G133"),0);
  const net = saved.lineNet+saved.returned;
  const fee = round6(net*c("G127")), trade = round6(net*c("G128"));
  near(c("G134"),net,"Zero return rate recovers only that line's return deduction");
  near(c("G10"),saved.sales+saved.returned,"April net sales reflect the true numeric zero");
  near(c("G141"),saved.lineCM+saved.returned-(fee-saved.channelFee)-(trade-saved.trade),
    "Contribution recovers returns less incremental channel fees and trade");
};

try {
  released();
  const plan = inputsAtRelease();
  near(plan.returned,.760853,"Saved April A / Marketplace forecast return deduction");

  put(sales,"AB22",null); w.recalculate(); blocked(); capture("active forecast return missing");
  put(sales,"AB22",0); w.recalculate(); verifyZero(plan); capture("active forecast return numeric zero");

  put(sales,"AB22",null); put(control,"C6",4); w.recalculate(); released();
  const actual = inputsAtRelease();
  near(actual.returned,.890007,"April A / Marketplace Actual return deduction");
  near(actual.sales,93.990088,"Closed April ignores its blank inactive forecast rate");
  capture("closed April does not read its missing forecast return rate");

  put(sales,"H22",null); w.recalculate(); blocked(); capture("active Actual return missing");
  put(sales,"H22",0); w.recalculate(); verifyZero(actual); capture("active Actual return numeric zero");
} finally {
  put(sales,"AB22",forecastReturns); put(sales,"H22",actualReturns); put(control,"C6",3); w.recalculate();
  assert.equal(await hash(),pin,"Source workbook must remain byte-for-byte unchanged");
}
released();
near(c("G10"),86.604711,"Reset restores original April forecast net sales");
near(f("O45"),32.579295004888,"Reset restores original December forecast cash");
console.log(JSON.stringify({status:"PASS",sha256:pin,cases:out},null,2));
