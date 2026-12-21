#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
const root = process.cwd();
const run = (cmd, args) => {
  const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run('python', ['scripts/reconcile_vietnova_fy25_ar_ap.py', '2025-12']);
// Archived synthetic 36-month statement exports; distinct from the Dec FY25 subledger tie.
run('node', ['scripts/validate_three_statement_model.mjs']);
run('python', ['scripts/build_dashboard_snapshot.py', '--check-liquidity']);
run('node', ['scripts/validate_three_year_operating_plan.mjs']);
run('node', ['scripts/validate_page2_semantics.mjs']);
run('node', ['scripts/validate_page2_performance.mjs', '--check-evidence-only']);
run('node', ['scripts/build_page3_data.mjs', '--check-input-only']);
run('node', ['scripts/build_page5_costing_data.mjs']);
run('node', ['scripts/validate_page5_costing.mjs']);
run('node', ['scripts/test_page5_costing_source_gate.mjs']);
run('python', ['scripts/build_page6_resources_data.py']);
run('node', ['scripts/validate_page6_resources.mjs']);
run('node', ['scripts/build_rolling_origin_revenue_backtest.mjs']);
run('node', ['scripts/validate_rolling_origin_revenue_backtest.mjs']);
run('node', ['--test', 'scripts/test_rolling_origin_revenue_source_gate.mjs']);
run('node', ['scripts/build_page8_forecast_data.mjs']);
run('node', ['scripts/validate_page8_forecast.mjs']);
run('node', ['scripts/test_gate_a_close_chronology.mjs']);
run('node', ['scripts/test_gate_a_required_revenue.mjs']);
run('python', ['scripts/build_page10_dashboard_data.py']);
// Link QA is source/built-output/public validation, then Page 10 consumes its fresh result.
run('node', ['scripts/run_true_link_qa.mjs']);
run('python', ['scripts/build_page10_dashboard_data.py']);
run('node', ['scripts/validate_page10_dashboard.mjs']);
run('node', ['scripts/validate_website_content_alignment.mjs']);
run('node', ['scripts/test_page4_priority.mjs']);
run('node', ['scripts/validate_site_finance_literals.mjs']);
run('node', ['scripts/validate_scope_boundaries.mjs']);
run('node', ['scripts/validate_evidence_taxonomy.mjs']);
run('node', ['scripts/validate_working_capital_semantics.mjs']);
run('node', ['scripts/validate_release_identity_nonbi.mjs']);
run('node', ['scripts/validate_recruiter_site_finance.mjs']);
run('node', ['scripts/validate_excel_recruiter_showcase.mjs']);
run('node', ['scripts/validate_recruiter_interview_pack.mjs']);
console.log('PASS: final recruiter release QA');
