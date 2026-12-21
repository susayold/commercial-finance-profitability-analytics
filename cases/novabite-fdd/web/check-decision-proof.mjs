#!/usr/bin/env node
/**
 * NovaBite decision-proof release gate. Node 18+, built-ins only.
 *
 * In a checkout: node cases/novabite-fdd/web/check-decision-proof.mjs --self-test
 * With a staged copy: add --case /path/to/cases/novabite-fdd.
 *
 * Exact XLSX checksums pin the native protected tabs and validation rules.
 * Each canonical worksheet payload digest was computed after independent
 * cross-checking every OOXML cached value and authored formula. The page stays
 * read-only; neither this gate nor the decision walkthrough recalculates Excel.
 * Desktop keyboard, Back, and live workbook focus are browser QA, not mocked here.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';

const books = {
  original: {
    file: 'NovaBite_FDD.xlsx',
    data: 'workbook-data.js',
    global: 'NOVABITE_WORKBOOK',
    workbookSha: '0e8d84ba2086aae1d021fd0cef9356a2338e28a6dac8b54866aaddfedd2a36a1',
    cellSha: 'dfe50c471acb201fd4ebd31530d2407bf21e014547d0def2188499318564c880',
    cells: 3922, sheets: 8, formulas: 986,
  },
  scenario: {
    file: 'NovaBite_Cutoff_Scenario.xlsx',
    data: 'scenario-workbook-data.js',
    global: 'NOVABITE_SCENARIO_WORKBOOK',
    workbookSha: '6c61b498f7c8afc123e2b2c00e20cebf425d1f7630f032780b3671afa272deac',
    cellSha: '899f52039879dfab478c70160e1151350f9271f8e15f591dad51857c9489faa2',
    cells: 133, sheets: 2, formulas: 34,
  },
};
const editableFile = 'NovaBite_FDD_Editable_Input_Sign_Checks.xlsx';
const proof = {
  adjustment: {
    book: 'scenario', sheet: 'Cutoff scenario', cell: 'D23', preset: 'both',
    archived: 26150, evidence: '../cutoff/PO_GL_RECONCILIATION.md',
    result: ['RECONCILED_IN_TRAINING_ONLY', 26150, -300, 50],
  },
  hold: {
    book: 'original', sheet: '01_Tracker', cell: 'E12', preset: 'missing',
    archived: 'OPEN', evidence: '../request-log.md',
    result: ['OPEN', null, null, null],
  },
};
const localPage = 'https://example.invalid/cases/novabite-fdd/web/';
const summary = ({status,buyerPayable,trueUp,nwcDelta}) => [status,buyerPayable,trueUp,nwcDelta];
const digest = (bytes, algo = 'sha256') => createHash(algo).update(bytes).digest('hex');

function tagAttributes(tag) {
  return new Map([...tag.matchAll(/\s([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
    .map(m => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']));
}
function anchors(html) {
  return [...html.matchAll(/<a\b[^>]*>/gi)].map(m => tagAttributes(m[0]));
}
function readSnapshot(src, global) {
  const m = src.match(new RegExp('window\\.' + global + '\\s*=\\s*([\\s\\S]+);\\s*$'));
  assert.ok(m, 'Missing workbook dataset ' + global);
  return JSON.parse(m[1]);
}
function verifyBook(key, bytes, text) {
  const spec = books[key];
  assert.equal(digest(bytes), spec.workbookSha, key + ': pinned workbook bytes (including native validations)');
  const p = readSnapshot(text, spec.global);
  assert.equal(p.sha256, spec.workbookSha, key + ': snapshot provenance');
  const gitBlob = digest(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes]), 'sha1');
  assert.equal(p.gitBlob, gitBlob, key + ': snapshot Git blob provenance');
  const rows = p.sheets.map(s => [s.name, Object.entries(s.cells).sort(([a],[b]) => a<b?-1:a>b?1:0)]);
  const all = rows.flatMap(([,a]) => a.map(([,v]) => v));
  assert.equal(p.sheetCount, spec.sheets, key + ': declared sheets');
  assert.equal(rows.length, spec.sheets, key + ': actual sheets');
  assert.equal(new Set(rows.map(([n]) => n)).size, spec.sheets, key + ': unique sheets');
  assert.equal(all.length, spec.cells, key + ': cached cell count');
  assert.equal(p.formulaCount, spec.formulas, key + ': declared native formulas');
  assert.equal(all.filter(v => v[1] !== null).length, spec.formulas, key + ': actual native formulas');
  assert.equal(digest(JSON.stringify(rows)), spec.cellSha, key + ': cached values and formula digest');
  return Object.fromEntries(p.sheets.map(s => [s.name,s.cells]));
}

function verifyProof(cfg) {
  const archived = Object.fromEntries(Object.keys(books).map(id => [id,verifyBook(id,cfg.bytes[id],cfg.data[id])]));
  assert.equal(archived.original['06_Closing'].D23[0],26.1,'signed case payable kept separate');
  assert.ok(Math.abs(archived.original['06_Closing'].E23[0]+.350) < 1e-10,'signed case true-up kept separate');
  assert.equal(archived.original['01_Tracker'].C18[0],3,'original request count');
  assert.equal(archived.scenario['Cutoff scenario'].C5[0],'HOLD: RQ-05 OPEN','companion certificate state');

  const bridgeRows = cfg.html.match(/<table class="bridge-table">([\s\S]*?)<\/table>/)?.[1] ?? '';
  const impacts = [['E19',-300],['E18',50],['E17',-50],['E20',-50],['E23',-350]];
  const closing = archived.original['06_Closing'];
  assert.equal(anchors(bridgeRows).length,impacts.length,'bridge must offer all five workbook proofs');
  const actualRows = [...bridgeRows.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(m=>m[1]).filter(row=>row.includes('class="number"')&&row.includes('scope="row"'));
  const displayAmount = (value) => value < 0 ? '−'+(-value) : '+'+value;
  for (const [i,[cell,vndM]] of impacts.entries()) {
    const row=actualRows[i] ?? '';
    const [link]=anchors(row);
    const href=link?.get('href')?.replaceAll('&amp;','&') ?? '';
    const target=new URL(href,localPage);
    const expected=new URL('?' + new URLSearchParams({workbook:'original',sheet:'06_Closing',cell,snapshot:books.original.workbookSha}) + '#workbook', localPage);
    assert.equal(link?.get('data-bridge-cell'),cell,'bridge exact cell order');
    assert.equal(target.href,expected.href,'bridge exact pinned workbook link');
    assert.equal(link.get('target'),'_blank','bridge proof must not reset live what-if on the current page');
    assert.ok(link.get('rel')?.split(/\s+/).includes('noopener'),'bridge proof must use a separate tab');
    assert.ok(row.includes('>'+displayAmount(vndM)+'</a>'),'bridge display sign and VND million must match the source');
    const [raw, formula]=closing[cell];
    assert.equal(Math.round(raw*1000),vndM,'bridge workbook cached VND bn must convert to displayed VND million');
    const excelRow=cell.slice(1);
    assert.ok(formula.includes('D'+excelRow+'-C'+excelRow),'bridge workbook must subtract the same seller row from the buyer row');
  }
  assert.deepEqual([closing.C31[0],closing.D31[0]],[4,4],'bridge eligible cash and CapEx changes offset in net debt');
  assert.equal(impacts.slice(0,-1).reduce((sum,[,impact])=>sum+impact,0),impacts.at(-1)[1],'bridge components must tie to total');
  const links = anchors(cfg.html);
  assert.ok(links.some(a => a.get('href')==='#manager-review'),'decision entry must reach proof panel');
  const editable = links.filter(a => a.get('id')==='editable-copy-download');
  assert.equal(editable.length,1,'exactly one separate editable workbook link required');
  assert.equal(editable[0].get('href'),'../'+editableFile,'editable download must target the separate native workbook');
  assert.ok(editable[0].has('download'),'editable XLSX must be a download');
  assert.equal(editable[0].get('aria-describedby'),'editable-copy-help','editable download must describe separate file and authority');
  assert.equal(cfg.editableBytes.subarray(0,4).toString('hex'),'504b0304','editable XLSX must be a native package');
  assert.ok(cfg.editableBytes.includes(Buffer.from('xl/workbook.xml')),'editable XLSX must contain the workbook');
  assert.ok(Object.values(books).every(spec=>digest(cfg.editableBytes)!==spec.workbookSha),'editable copy must not replace either pinned workbook');
  const selector = cfg.html.match(/<select\b[^>]*\bid="workbook-select"[^>]*>([\s\S]*?)<\/select>/i)?.[1] ?? '';
  const options = [...selector.matchAll(/<option\b[^>]*>/gi)].map(m=>tagAttributes(m[0]));
  const placeholders = options.filter(a=>a.has('disabled'));
  assert.ok(placeholders.length===1 && placeholders[0].get('value')==='' && placeholders[0].has('hidden'),
    'workbook selector requires one disabled hidden recovery placeholder');
  const bookChoices = options.filter(a=>!a.has('disabled')).map(a=>a.get('value'));
  assert.deepEqual(bookChoices,Object.keys(books),'only the two pinned viewer snapshots are selectable');
  const candidate = links.filter(a => a.has('data-walkthrough'));
  assert.equal(candidate.length,2,'two explicit decision proof links required');
  assert.equal(new Set(candidate.map(a => a.get('data-walkthrough'))).size,2,'proof routes have distinct identifiers');
  const scripts = [...cfg.html.matchAll(/<script\b[^>]*>/gi)].map(m => tagAttributes(m[0]).get('src')).filter(Boolean);
  assert.deepEqual(scripts,['workbook-data.js','scenario-workbook-data.js','workbook-format-data.js','excel-display.js','model.js','app.js'],'local runtime scripts');
  assert.doesNotMatch(cfg.html,/<(?:iframe|embed|object)\b/i,'proof viewer must not import an embedded office service');
  const focus = [...cfg.html.matchAll(/<[a-z][a-z0-9-]*\b[^<>]*>/gi)]
    .map(m=>tagAttributes(m[0])).find(a=>a.get('id')==='formula-selection');
  assert.equal(focus?.get('tabindex'),'-1','workbook proof target must allow programmatic keyboard focus');
  assert.match(cfg.controller,/\$\(['"]formula-selection['"]\)\.focus\(/,'decision controller must hand off focus');
  assert.ok(cfg.controller.includes("$('formula-selection').scrollIntoView("),'decision controller must reveal the proof inspector itself before focusing it');
  assert.match(cfg.controller,/history\.pushState\(/,'decision controller must add shareable history');
  assert.match(cfg.controller,/addEventListener\(['"]popstate['"]/,'decision controller must handle Back');

  const match = cfg.controller.match(/const walkthroughs\s*=\s*Object\.freeze\((\{[\s\S]*?\})\);/);
  assert.ok(match,'missing explicit canonical decision route bindings');
  const routeMap = JSON.parse(JSON.stringify(runInContext('(' + match[1] + ')',createContext({}),{timeout:1500})));
  assert.deepEqual(Object.keys(routeMap).sort(),Object.keys(proof).sort(),'controller proof route coverage');

  const context = createContext({window:{}});
  runInContext(cfg.model,context,{timeout:1500,filename:'model.js'});
  const engine = context.window.NOVABITE_MODEL;
  const cards=[...cfg.html.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/gi)].map(m=>m[0]);
  const routeOutput={};
  for (const [id,expected] of Object.entries(proof)) {
    const card=cards.find(x=>anchors(x).some(a=>a.get('data-walkthrough')===id));
    assert.ok(card,id+': missing decision proof card');
    const href=anchors(card).find(a=>a.get('data-walkthrough')===id)?.get('href');
    assert.ok(href?.startsWith('?'),id+': proof target must be same-page');
    const target=new URL(href.replaceAll('&amp;','&'),localPage);
    assert.equal(target.origin,new URL(localPage).origin,id+': same-origin proof target');
    assert.equal(target.pathname,new URL(localPage).pathname,id+': same-path proof target');
    assert.equal(target.hash,'#workbook',id+': worksheet focus region');
    assert.deepEqual([...target.searchParams.keys()].sort(),['cell','sheet','walkthrough','workbook'],id+': exact deep-link parameters');
    assert.deepEqual(Object.fromEntries(target.searchParams),{walkthrough:id,workbook:expected.book,sheet:expected.sheet,cell:expected.cell},id+': wrong proof worksheet cell');
    assert.deepEqual(routeMap[id],{preset:expected.preset,book:expected.book,sheet:expected.sheet,cell:expected.cell},id+': controller route differs from shareable URL');
    assert.ok(anchors(card).some(a=>a.get('href')===expected.evidence),id+': source document link');
    assert.ok(cfg.evidence[id]?.trim(),id+': supporting document is missing or empty');
    const source=archived[expected.book][expected.sheet][expected.cell];
    assert.equal(source[0],expected.archived,id+': wrong cached workbook value');
    const outcome=engine.calculate(engine.PRESETS[expected.preset]);
    assert.deepEqual(summary(outcome),expected.result,id+': live balance/gate result');
    if (id==='hold') assert.equal(outcome.rows,null,'Do not expose line amounts with missing evidence');
    if (id==='adjustment') {
      assert.match(source[1],/D20-Reference!C11\+D22-D21-Reference!C12/,id+': archived scenario formula');
      assert.deepEqual([...outcome.rows].map(x=>[x.id,x.inventory,x.incrementalGRNI,x.nwc]),
        [['A',100,100,0],['B',50,0,50]],id+': no duplicate GRNI deduction');
    }
    routeOutput[id]={cell:expected.sheet+'!'+expected.cell,archivedValue:source[0],live:summary(outcome)};
  }
  const {buyer,seller,signedEV,peg,historicalEBITDA}=engine.BASE;
  assert.deepEqual([buyer,seller,signedEV,peg,historicalEBITDA],[26100,26450,30600,2400,3650],'proof cannot mutate signed-case parameters');
  return {routes:routeOutput,
    original:{sheets:books.original.sheets,caches:books.original.cells,formulas:books.original.formulas},
    scenario:{sheets:books.scenario.sheets,caches:books.scenario.cells,formulas:books.scenario.formulas,nativeValidationsPreservedByChecksum:true},
    signedCaseBaseVndM:buyer};
}

function selfTest(cfg){
  const failures=[
    [{...cfg,html:cfg.html.replace('cell=E19&amp;snapshot=','cell=E29&amp;snapshot=')},/bridge exact pinned workbook link/],
    [{...cfg,html:cfg.html.replace('cell=E18&amp;snapshot=0e8','cell=E18&amp;snapshot=1e8')},/bridge exact pinned workbook link/],
    [{...cfg,html:cfg.html.replace('>+50</a>','>−50</a>')},/bridge display sign/],
    [{...cfg,html:cfg.html.replace('cell=D23#workbook','cell=D24#workbook')},/wrong proof worksheet cell/],
    [{...cfg,html:cfg.html.replace('id="formula-selection" tabindex="-1"','id="formula-selection"')},/keyboard focus/],
    [{...cfg,controller:cfg.controller.replace("$('formula-selection').scrollIntoView(","$('workbook').scrollIntoView(")},/reveal the proof inspector itself/],
    [{...cfg,html:cfg.html.replace('href="../cutoff/PO_GL_RECONCILIATION.md"','href="../request-log.md"')},/source document link/],
    [{...cfg,bytes:{...cfg.bytes,scenario:cfg.bytes.original}},/pinned workbook bytes/],
    [{...cfg,data:{...cfg.data,scenario:cfg.data.scenario.replace('[26150,','[26100,')}},/cached values and formula digest/],
    [{...cfg,model:cfg.model.replace("!state.receiptsSupported","false")},/live balance\/gate result/],
    [{...cfg,html:cfg.html.replace('href="../'+editableFile+'"','href="../'+books.original.file+'"')},/editable download must target/],
    [{...cfg,editableBytes:cfg.bytes.original},/editable copy must not replace/],
    [{...cfg,editableBytes:Buffer.from('not an XLSX')},/editable XLSX must be a native package/],
    [{...cfg,html:cfg.html.replace('<option value="scenario"', '<option value="editable">Editable</option><option value="scenario"')},/only the two pinned viewer snapshots/],
  ];
  for(const [altered,failure] of failures) assert.throws(()=>verifyProof(altered),failure);
  return failures.length;
}

function cli(argv) {
  let caseRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
  let negative=false;
  while(argv.length) {
    const flag=argv.shift();
    if(flag==='--self-test') negative=true;
    else if(flag==='--case' && argv.length) caseRoot=resolve(argv.shift());
    else throw new Error('Use --case DIR and/or --self-test');
  }
  const file=(p)=>readFileSync(join(caseRoot,p));
  const text=(p)=>file(p).toString('utf8');
  const cfg={
    html:text('web/index.html'),controller:text('web/app.js'),model:text('web/model.js'),
    editableBytes:file(editableFile),
    bytes:Object.fromEntries(Object.entries(books).map(([id,info])=>[id,file(info.file)])),
    data:Object.fromEntries(Object.entries(books).map(([id,info])=>[id,text('web/'+info.data)])),
    evidence:{adjustment:text('cutoff/PO_GL_RECONCILIATION.md'),hold:text('request-log.md')},
  };
  const result=verifyProof(cfg);
  if(negative) result.deliberateFailuresRejected=selfTest(cfg);
  return result;
}

try {
  console.log(JSON.stringify(cli(process.argv.slice(2)),null,2));
} catch(error) {
  console.error('NOVABITE DECISION-PROOF GATE FAILED: '+error.message);
  process.exitCode=1;
}
