#!/usr/bin/env node
// Isolated checks for the six-row synthetic CAPEX QA register (not the Page 6 portfolio).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const original = fs.readFileSync(path.join(root,"data/capex_fixed_asset_planning_synthetic.csv"),"utf8");
const [heading,...records] = original.trimEnd().split(/\r?\n/);
const keys = heading.split(",");
const synthetic = (period, project, changes) => [heading, ...records.map(row => {
  if(!row.startsWith(period+","+project+",")) return row;
  const cols=row.split(",");
  for(const [k,v] of Object.entries(changes)) {
    assert.ok(keys.includes(k));
    cols[keys.indexOf(k)]=v;
  }
  return cols.join(",");
})].join("\n")+"\n";

const temp=fs.mkdtempSync(path.join(os.tmpdir(),"capex-fixture-gate-"));
try {
  function run(tag, text, failedChecks = []) {
    const fixture=path.join(temp,tag+".csv");
    const qa=path.join(temp,tag+".md");
    fs.writeFileSync(fixture,text);
    const p=spawnSync(process.execPath,[
      path.join(root,"scripts/validate_capex_fixed_asset_planning.mjs"),
      fixture,path.join(root,"docs/CAPEX_FIXED_ASSET_PLANNING_MODULE.md"),qa
    ],{encoding:"utf8"});
    assert.equal(p.status,failedChecks.length?1:0,p.stderr || p.stdout);
    assert.equal(JSON.parse(p.stdout).status,failedChecks.length?"FAIL":"PASS");
    const report=fs.readFileSync(qa,"utf8");
    for(const check of failedChecks) assert.ok(report.includes("| "+check+" | FAIL |"),report);
    return report;
  }
  const baseline=run("canonical",original);
  assert.equal(run("ordered-differently",[heading,...records.toReversed()].join("\n")+"\n"),baseline);
  run("blank-in-service",synthetic("2025-01","P-003",{in_service_period:""}),["Depreciation service-date rule"]);
  run("impossible-period",synthetic("2025-01","P-003",{period:"2025-13"}),["Depreciation service-date rule"]);
  run("erased-depreciation",synthetic("2025-02","P-002",{in_service_period:"2025-03",depreciation_vnd:"0"}),["Depreciation service-date rule"]);
  run("missing-payment",synthetic("2025-01","P-001",{cash_payment_vnd:""}),["Cash within commitment","Non-negative values"]);
  run("explicit-zero-payment",synthetic("2025-01","P-001",{cash_payment_vnd:"0"}));
  run("missing-zero-variance",synthetic("2025-01","P-002",{forecast_variance_vnd:""}),["Forecast variance"]);
  console.log("PASS: 8 CAPEX fixture cases; 5 invalid inputs rejected without changing canonical output.");
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
