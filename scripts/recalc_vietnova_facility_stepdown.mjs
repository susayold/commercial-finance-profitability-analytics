#!/usr/bin/env node
// Optional limitation probe. Recalculates in memory; does not save the workbook.
// Requires Node and @oai/artifact-tool (or CODEX_PRIMARY_RUNTIME_NODE_MODULES).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const path = resolve(process.argv[2] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const hash = async () => createHash("sha256").update(await readFile(path)).digest("hex");
const sha = await hash();
assert.equal(sha, "2abced932ff937974f15118b2843f22f94a1c8afc6e6edd87d473b436cd6044b");
const rp = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const sdk = rp ? await import(createRequire(resolve(rp, "_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await sdk.SpreadsheetFile.importXlsx(await sdk.FileBlob.load(path));
const cell = (sheet, a) => w.worksheets.getItem(sheet).getRange(a);
const get = (sheet,a) => cell(sheet,a).values[0][0];
const f = a => get("Finance",a);
const set = (a,n) => { cell("Finance Input",a).values = [[n]]; };
const same = (a,n) => assert(Math.abs(f(a)-n)<=1e-6 && typeof f(a)==="number",a);
const checks = () => cell("Checks","D17:O17").values[0].filter(x=>x==="Khớp").length;
assert.equal(get("Control","C5"),"Base");assert.equal(get("Control","C6"),3);
set("G17",42);set("H21",30);set("I49",22);w.recalculate();
same("I71",12.83839462580645);same("J37",f("I71"));
set("J49",f("J37"));w.recalculate();same("J42",0);assert.equal(checks(),12);
set("J49",10);w.recalculate();
same("J40",0);same("J42",0);same("J43",0);same("J71",12.83839462580645);
assert.equal(f("J84"),false);assert.equal(f("J85"),false);assert.equal(checks(),6);
for (const c of "JKLMNO") for (const r of [45,47,61]) {
  assert.notEqual(typeof f(c+r),"number",c+r+" should be withheld");
}
assert.equal(f("J48"),"Kiểm tra dữ liệu"); // Reproduces the current generic label, not a target for the next version.
assert.equal(await hash(),sha);
console.log(JSON.stringify({status:"LIMITATION REPRODUCED",julyOpeningRevolver:f("J37"),
  julyLimit:10,minimumPaydownIfRequired:f("J37")-10,julyAutomaticRepayment:f("J40"),
  julyReportedCash:f("J45"),julyWarning:f("J48"),verifiedMonths:checks()},null,2));
