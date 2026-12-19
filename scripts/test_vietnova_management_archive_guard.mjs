#!/usr/bin/env node
/** Check the archived deck's public CLI preflight without requiring its renderer. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const builder = fileURLToPath(new URL('./build_nonbi_management_pack.mjs', import.meta.url));
const summary = 'data/planning/three_year_operating_plan_summary.json';
const deck = 'output/pptx/VNFINANCE_NONBI_FPA_MBR_2026-09-01.pptx';
const renders = deck.replace(/\.pptx$/, '');
const checkout = path.dirname(path.dirname(builder));
const trackedSummary = fs.readFileSync(path.join(checkout, summary), 'utf8');
const withheld = JSON.parse(trackedSummary).liquidity.status;
assert.equal(withheld, 'WITHHELD_PENDING_OPENING_STATE_RECONCILIATION');
const validTypes = { fiscal_year: 'FY2025', scenario: 'BASE', dso_days: 0, dio_days: 1,
  dpo_days: 2, cfo_vnd: -5, cash_vnd: -6 }; // Type fixture, not a valuation source.
const withFields = overrides => JSON.stringify({ baseline: { ...validTypes, ...overrides }, plan: { periods: 1 } });

let count = 0;
function fixture(name, input, expected, existing = null) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-archive-preflight-'));
  try {
    if (input !== null) {
      fs.mkdirSync(path.dirname(path.join(work, summary)), { recursive: true });
      fs.writeFileSync(path.join(work, summary), input);
    }
    const frozen = existing && path.join(work, existing);
    const sentinel = '\x00existing frozen output\n';
    if (frozen) {
      fs.mkdirSync(path.dirname(frozen), { recursive: true });
      fs.writeFileSync(frozen, sentinel);
    }
    const result = spawnSync(process.execPath, [builder], { cwd: work, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, 1, `${name}: stdout=${result.stdout}; stderr=${result.stderr}`);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, expected);
    assert.ok(result.stderr.includes(`Review the committed archive at ${deck}`));
    assert.doesNotMatch(result.stderr, /artifact-tool|ZodError|NaN bn/);
    if (frozen) {
      assert.equal(fs.readFileSync(frozen, 'utf8'), sentinel);
      assert.deepEqual(fs.readdirSync(path.join(work, 'output/pptx')), [
        existing === deck ? path.basename(deck) : path.basename(renders),
      ]);
      if (existing !== deck) assert.deepEqual(fs.readdirSync(path.join(work, renders)), ['sentinel.txt']);
    } else {
      assert.equal(fs.existsSync(path.join(work, 'output')), false);
    }
    if (input !== null) assert.equal(fs.readFileSync(path.join(work, summary), 'utf8'), input);
    console.log(`PASS ${name}`);
    count++;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

fixture('exact current summary; no output directory', trackedSummary,
  /missing or nonnumeric FY25 fields: dso_days, dio_days, dpo_days, cfo_vnd, cash_vnd; missing or invalid legacy plan\.periods/);
fixture('missing summary', null, /cannot read valid source JSON \(ENOENT\)/);
fixture('unparseable summary', '{', /cannot read valid source JSON \(SyntaxError\)/);
fixture('wrong year', withFields({ fiscal_year: 'FY2026' }), /baseline must match FY2025 \/ BASE/);
fixture('wrong scenario', withFields({ scenario: 'DOWNSIDE' }), /baseline must match FY2025 \/ BASE/);
fixture('modern top-level period count cannot replace legacy plan.periods',
  JSON.stringify({ baseline: validTypes, periods: 9 }), /missing or invalid legacy plan\.periods/);
fixture('numeric text is rejected; zero days and signed cash accepted by field preflight',
  withFields({ cfo_vnd: '-5' }), /missing or nonnumeric FY25 fields: cfo_vnd\./);
fixture('existing archived deck protected even with all required types', withFields({}), /Refusing to overwrite/, deck);
fixture('existing render archive protected even with no deck', withFields({}), /Refusing to overwrite/, `${renders}/sentinel.txt`);
assert.equal(fs.readFileSync(path.join(checkout, summary), 'utf8'), trackedSummary);
console.log(`${count}/${count} archive preflight fixtures passed; current summary unchanged.`);
