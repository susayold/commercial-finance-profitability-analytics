#!/usr/bin/env node
// Exercise the checked-in, offline viewer's real event handlers. This detached DOM
// does not emulate the OS select popup, rendering, or a desktop Excel application.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createContext, runInContext } from 'node:vm';

const dir = new URL('../site/preview/fy27-manager/', import.meta.url);
const read = name => readFileSync(new URL(name, dir), 'utf8');
const html = read('workbook.html');
const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
const form = id => {
  const match = markup.match(new RegExp('<form\\b[^>]*\\sid\\s*=\\s*["\\x27]'+id+'["\\x27][^>]*>([\\s\\S]*?)</form>', 'i'));
  assert.ok(match, 'Missing form: '+id);
  return match[1];
};
const presetForm = form('jump-preset');
assert.match(presetForm, /<label\b[^>]*\sfor\s*=\s*["']preset["'][^>]*>\s*[^<]+/i);
assert.match(presetForm, /<select\b(?=[^>]*\sid\s*=\s*["']preset["'])(?=[^>]*\srequired(?=[\s=/>]))(?![^>]*\s(?:disabled|hidden)(?=[\s=/>]))[^>]*>/i);
assert.match(presetForm, /<button\b(?![^>]*\s(?:disabled|hidden)(?=[\s=/>]))[^>]*\stype\s*=\s*["']submit["'][^>]*>\s*[^<]+/i);
assert.doesNotMatch(form('jump'), /\sid\s*=\s*["']preset["']/i);
assert.match(form('jump'), /<input\b[^>]*\sid\s*=\s*["']address["']/i);
const choices = [...presetForm.matchAll(/<option\b[^>]*\svalue\s*=\s*["']([^"']*)["'][^>]*>/gi)].map(m=>m[1]);
assert.equal(choices[0], '', 'Preset must initially be blank');
choices.shift();
assert.ok(choices.length >= 2 && new Set(choices).size === choices.length, 'Expected distinct presets to browse');

class Element {
  constructor() {
    Object.assign(this, { value:'', children:[], dataset:{}, attributes:{}, events:{},
      scrollTop:0, scrollLeft:0, clientHeight:480, clientWidth:800, classList:{add(){}} });
  }
  addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
  emit(type, properties = {}) {
    const event = { target:this, defaultPrevented:false, ...properties, preventDefault(){ this.defaultPrevented = true; } };
    for (const fn of this.events[type] ?? []) fn(event);
    return event;
  }
  setAttribute(k, v) { this.attributes[k] = v; }
  removeAttribute(k) { delete this.attributes[k]; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelectorAll() { return this.children; } // sheet-nav buttons
  closest(selector) { return selector === 'td[data-cell]' && this.dataset.cell ? this : null; }
  newChild() { const child = new Element(); this.append(child); return child; }
  createTHead() { return this.newChild(); }
  createTBody() { return this.newChild(); }
  insertRow() { return this.newChild(); }
  insertCell() { return this.newChild(); }
  focus() { document.activeElement = this; }
  setCustomValidity(v) { this.validation = v; }
  reportValidity() { return !this.validation; }
  scrollTo(x, y) { this.scrollLeft = x; this.scrollTop = y; }
  getBoundingClientRect() { return { top:40, left:50, bottom:65, right:90 }; }
}
const ids = new Map([...markup.matchAll(/<[a-z][\w:-]*\b[^>]*\sid\s*=\s*(["'])([^"']+)\1[^>]*>/gi)]
  .map(([, , id])=>[id, new Element()]));
const el = id => ids.get(id) ?? null;
const defaultTitle = markup.match(/<title>([^<]+)<\/title>/i)?.[1];
assert.ok(defaultTitle);
const document = { title:defaultTitle, getElementById:el, createElement:()=>new Element(), createDocumentFragment:()=>new Element() };
const start = new Map();
let loadedSnapshot;
class CapturedResponse extends Response {
  async json() {
    loadedSnapshot = await super.json();
    return loadedSnapshot;
  }
}
const context = createContext({
  document, URLSearchParams, atob, Blob, DecompressionStream, Response:CapturedResponse,
  window:{location:{search:'?sheet=Finance%20Input&cell=I49'}, addEventListener:(k, fn)=>start.set(k, fn)},
});
runInContext(read('workbook-data.js'), context, { filename:'workbook-data.js' });
const snapshot = JSON.parse(gunzipSync(Buffer.from(context.VIETNOVA_FY27_SNAPSHOT_GZIP, 'base64')));
const script = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(m=>!/\ssrc\s*=/i.test(m[1])).map(m=>m[2]).join('\n');
runInContext(script, context, { filename:'workbook.html' });
await start.get('DOMContentLoaded')();
assert.equal(el('viewer').hidden, false, 'Viewer did not open: '+el('load').textContent);

const preset = el('preset');
const evidence = () => ['inspect-title','shown','raw','formula'].map(id=>el(id).textContent)
  .concat(el('cell-reference').value, el('reopen-reference').attributes.href);
const setPending = value => {
  preset.focus();
  preset.value = value;
  preset.emit('input');
  preset.emit('change');
};
const submit = id => assert.equal(el(id).emit('submit').defaultPrevented, true, id+' must not navigate the document');
const direct = value => {
  el('address').value = value;
  el('address').emit('input');
  submit('jump');
};
const assertCell = (sheet, address) => {
  const cell = sheet.cells.find(c=>c[0]===address);
  assert.ok(cell, 'No archived preset evidence for '+sheet.name+'!'+address);
  const [, , , raw, formula] = cell;
  const name = /^[A-Za-z_][A-Za-z0-9_]*$/.test(sheet.name) ? sheet.name : "'"+sheet.name.replaceAll("'", "''")+"'";
  const [title,, shownRaw, shownFormula, reference, reopen] = evidence();
  assert.equal(title, sheet.name+'!'+address);
  assert.equal(reference, name+'!'+address);
  assert.equal(reopen, 'workbook.html?sheet='+encodeURIComponent(sheet.name).replaceAll("'", '%27')+'&cell='+address);
  assert.equal(shownRaw, raw===null?'(none)':raw===''?'""':raw);
  assert.equal(shownFormula, formula===null?'(no formula)':'='+formula);
};
const financeInput = snapshot.sheets.find(s=>s.name==='Finance Input');
assertCell(financeInput, 'I49');
const bookmarkTitle = 'Finance Input!I49 | '+defaultTitle;
assert.equal(document.title,bookmarkTitle);
const original = evidence();
const firstFocus = document.activeElement;
submit('jump-preset'); // defensive no-op if an empty submission reaches JS despite required
assert.deepEqual(evidence(), original);
assert.equal(document.activeElement, firstFocus);
for (const value of choices) {
  direct("'Finance Input'!I49");
  setPending(value);
  assert.deepEqual(evidence(), original, 'Browsing a preset must not change the inspected cell: '+value);
  assert.equal(document.activeElement, preset, 'Browsing a preset must retain select focus: '+value);
  assert.equal(preset.value, value, 'Pending choice must not reset before submit: '+value);
  submit('jump-preset');
  const [index, address] = value.split(':');
  assertCell(snapshot.sheets[Number(index)], address);
  assert.equal(document.activeElement.dataset.cell, address);
  assert.equal(document.activeElement.attributes['aria-selected'], 'true');
  assert.equal(preset.value, '', 'Applied choice should reset');
}
setPending(choices[0]);
direct('Finance!I45');
assertCell(snapshot.sheets.find(s=>s.name==='Finance'), 'I45');
assert.equal(preset.value, choices[0], 'Exact address must not apply a pending preset');
assert.equal(document.activeElement.dataset.cell, 'I45');
console.log('PASS: '+choices.length+' presets only navigate on explicit submit; blank and exact address stay independent.');

// Follow the exact copied same-sheet formula from balance-sheet cash to released cash.
direct('Finance!O52');
assertCell(snapshot.sheets.find(s=>s.name==='Finance'),'O52');
assert.equal(el('formula').textContent,'=O45');
const sameSheetFormula = el('formula').textContent;
direct(sameSheetFormula);
assertCell(snapshot.sheets.find(s=>s.name==='Finance'),'O45');
assert.equal(el('raw').textContent,'32.579295004888');
assert.equal(el('address').validation,'');
assert.match(form('jump'), /aria-describedby=["']address-scope["']/i);
assert.match(markup, /id="address-scope"[^>]*>[^<]*uses the current worksheet/i);
direct("'Finance Input'!O49");
direct('=$O$45');
assertCell(snapshot.sheets.find(s=>s.name==='Finance Input'),'O45');
assert.equal(el('raw').textContent,'5');
direct("='Finance'!$O$45");
assertCell(snapshot.sheets.find(s=>s.name==='Finance'),'O45');
const releasedCashEvidence = evidence();
for (const invalid of ["='[Other.xlsx]Finance'!O45",'=O45+0','=SUM(O45)','=INDIRECT("O45")','=O45:O46','=O9999999']) {
  direct(invalid);
  assert.ok(el('address').validation);
  assert.deepEqual(evidence(),releasedCashEvidence,invalid+' must not move or retitle evidence');
}
console.log('PASS: a bare single-cell formula uses the explicit current worksheet; qualified links still work and other workbooks, dynamic formulas and ranges do not move evidence.');


// Manager's payoff trace cites editable assumption cells; the same coordinate
// on Finance is reported cash, and row 44 on Finance Input is a selector.
const assertContext = (sheetName, address, expected) => {
  direct(sheetName+'!'+address);
  assertCell(snapshot.sheets.find(s=>s.name===sheetName),address);
  const badge = el('evidence-context');
  assert.equal(badge.hidden,!expected,sheetName+'!'+address);
  assert.equal(badge.textContent,expected,sheetName+'!'+address);
};
assertContext('Finance Input','G45','Scheduled term-loan principal repayment · Apr-27 · Base input · VND millions');
assertContext('Finance Input','H45','Scheduled term-loan principal repayment · May-27 · Base input · VND millions');
assertContext('Finance Input','G44','Scheduled term-loan principal repayment · Apr-27 · Selected scenario · VND millions');
assertContext('Finance','H45','Tiền cuối kỳ · May-27');
assertContext('Finance Input','G57',''); // booked OPEX is not a planned CAPEX or debt driver
assertContext('Control','C5','');
console.log('PASS: the saved term-principal inputs, selected driver, and cash result identify distinct evidence.');

// A preloaded April input is not used until the declared actual cutoff reaches April.
const practiceReceiptCue = 'Preloaded simulated customer receipts · Apr-27 · Not used at saved cutoff (3 closed months) · VND millions';
const forecastReceiptCue = 'Forecast customer receipts (opening AR, credit sales and selected DSO) · Apr-27 · VND millions';
const quickStart = read('index.html').match(/<details\b[^>]*\bid=["']workbook-quick-start["'][^>]*>([\s\S]*?)<\/details>/i)?.[1];
assert.ok(quickStart);
assert.match(quickStart,/href="workbook\.html\?sheet=Finance%20Input&amp;cell=G58">preloaded simulated receipts input/);
assert.match(quickStart,/href="workbook\.html\?sheet=Finance&amp;cell=G64">saved forecast receipts/);
assert.match(quickStart,/VND 40\.00m[^<]+not used at the saved cutoff/);
assert.match(quickStart,/VND 41\.73m instead/);
assertContext('Finance Input','G58',practiceReceiptCue);
assert.equal(el('raw').textContent,'40');
assertContext('Finance','G64',forecastReceiptCue);
assert.equal(el('raw').textContent,'41.72991953333333');
assertContext('Finance Input','H58','');
assert.equal(el('raw').textContent,'(none)');
assertContext('Finance','F64','');
assert.equal(el('raw').textContent,'39');
const receiptCell = (name,ref) => loadedSnapshot.sheets.find(s=>s.name===name).cells.find(c=>c[0]===ref);
for (const [name,ref,index,value,inputCue,resultCue] of [
  ['Finance Input','G58',3,'0',practiceReceiptCue,forecastReceiptCue],
  ['Finance Input','G58',3,null,'',''],
  ['Finance Input','G58',3,'Infinity','',''],
  ['Finance Input','G58',4,'40','',''],
  ['Finance','G64',3,null,'',''],
  ['Finance','G64',4,"'Finance Input'!G58",'',''],
  ['Finance','G8',3,'Actual mô phỏng','',''],
  ['Control','C6',3,'4','',''],
  ['Finance Input','B56',3,'Actual closed in April','',''],
  ['Start Here','B14',3,'Different units','',''],
]) {
  const c = receiptCell(name,ref), old = c[index];
  try {
    c[index] = value;
    direct('Finance Input!G58'); assert.equal(el('evidence-context').textContent,inputCue);
    if (name === 'Finance Input' && ref === 'G58' && value === null) assert.equal(el('raw').textContent,'(none)');
    direct('Finance!G64'); assert.equal(el('evidence-context').textContent,resultCue);
  } finally { c[index] = old; }
}
console.log('PASS: the Manager distinguishes April preload vs saved forecast receipts; closed March and blank May stay separate.');


// In saved Base, June inventory purchases are not cash paid to suppliers.
const supplierNote = read('index.html').match(/<p\b[^>]*\bid=["']supplier-payment-basis["'][^>]*>([\s\S]*?)<\/p>/i)?.[1];
assert.ok(supplierNote, 'Missing saved Base supplier handoff');
assert.match(supplierNote,/href="workbook\.html\?sheet=Finance&amp;cell=I65">credit purchases/);
assert.match(supplierNote,/href="workbook\.html\?sheet=Finance&amp;cell=I66">supplier cash payments/);
assert.match(supplierNote,/VND 63\.40m[\s\S]+VND 59\.61m[\s\S]+VND 3\.79m in higher modeled trade payables/);
const purchaseCue = 'Forecast credit purchases (not supplier cash paid) · Jun-27 · VND millions';
const paymentCue = 'Forecast supplier cash paid (uses modeled trade payables) · Jun-27 · VND millions';
assertContext('Finance','I65',purchaseCue);
assert.equal(el('raw').textContent,'63.39876612903226');
assertContext('Finance','I66',paymentCue);
assert.equal(el('raw').textContent,'59.61234883801594');
assertContext('Finance Input','I60','');
assert.equal(el('raw').textContent,'(none)');
assertContext('Finance','F66',''); // closed simulated period does not get the June forecast cue
assert.equal(el('raw').textContent,'50');
assertContext('Finance','J66',''); // July is a separate period
for (const [name,ref,index,value,expected] of [
  ['Finance','I65',3,'0',purchaseCue],
  ['Finance','I65',3,'Infinity',''],
  ['Finance','I66',3,null,''],
  ['Finance','I66',4,'I65',''],
  ['Finance','I72',4,'I65',''],
  ['Finance','I8',3,'Actual mô phỏng',''],
  ['Finance Input','B24',3,'Wrong driver',''],
  ['Start Here','B14',3,'Different unit',''],
]) {
  const c = receiptCell(name,ref), old = c[index];
  try {
    c[index] = value; direct('Finance!I65');
    assert.equal(el('evidence-context').textContent,expected);
    if (value === '0') assert.equal(el('raw').textContent,'0');
    if (value === null) {direct('Finance!I66');assert.equal(el('raw').textContent,'(none)');}
  } finally { c[index] = old; }
}
console.log('PASS: the saved June purchase and payment proof distinguishes purchase versus cash timing, source and units without showing booked or unavailable figures as forecast.');


// The Manager unit-contribution handoff needs both April volume denominators on the correct basis.
const marketplaceDetail = read('index.html').match(/<details\b[^>]*\bid=["']b-marketplace-run-rate["'][^>]*>([\s\S]*?)<\/details>/i)?.[1];
assert.ok(marketplaceDetail);
for (const [address,basis,raw] of [['G233','Base forecast','194'],['G255','Budget','163']]) {
  const routes = [...marketplaceDetail.matchAll(/\bhref=["']([^"']+)["']/g)].map(([, route]) => route);
  assert.ok(routes.includes('workbook.html?sheet=Commercial&amp;cell='+address), 'Missing Manager denominator link '+address);
  assertContext('Commercial',address,'B / Marketplace · Apr-27 · '+basis+' · Modeled units');
  assert.equal(el('raw').textContent,raw);
}
assertContext('Commercial','D233','B / Marketplace · Jan-27 · Simulated actual · Modeled units');
assertContext('Commercial','D255','B / Marketplace · Jan-27 · Budget · Modeled units');
assert.equal(el('raw').textContent,'0');
assert.equal(el('shown').textContent,'0');
assertContext('Commercial','O233','B / Marketplace · Dec-27 · Base forecast · Modeled units');
assertContext('Commercial','G246','B / Marketplace · Apr-27 · Base forecast · VND millions');
const volumeCell = (name,ref) => loadedSnapshot.sheets.find(s=>s.name===name).cells.find(c=>c[0]===ref);
for (const [name,ref,index,value] of [
  ['Commercial','G233',3,null], ['Commercial','G233',3,'Infinity'],
  ['Commercial','G233',3,'194.5'], ['Commercial','G233',2,200],
  ['Commercial','G233',4,"'Sales Input'!Y24"], ['Commercial','G8',3,''],
  ['Commercial','B233',3,'Giá gộp/đv'], ['Sales Input','B24',3,'A'],
  ['Sales Input','A24',3,'46722'],
]) {
  const cell = volumeCell(name,ref), original = cell[index];
  try {
    cell[index] = value;
    direct('Commercial!G233');
    assert.equal(el('evidence-context').hidden,true,name+'!'+ref);
    if (value === null) assert.equal(el('raw').textContent,'(none)');
  } finally { cell[index] = original; }
}
console.log('PASS: Manager B Marketplace forecast/budget links resolve exact volume denominators, with zero, month, formula and source guards.');


// Forecast/budget cost per unit can look like zero in the workbook's compact format.
const unitCostBadge = (period,basis,amount) => 'B / Marketplace · '+period+' · '+basis+' · Product cost: '+amount+' VND per unit · Raw in VND millions per unit';
assertContext('Commercial','G237',unitCostBadge('Apr-27','Base forecast','48,500'));
assert.equal(el('shown').textContent,'0.0');
assert.equal(el('raw').textContent,'0.0485');
assertContext('Commercial','G261',unitCostBadge('Apr-27','Budget','48,000'));
assert.equal(el('raw').textContent,'0.048');
assertContext('Commercial','O261',unitCostBadge('Dec-27','Budget','48,000'));
assertContext('Commercial','G264','B / Marketplace · Apr-27 · Budget · VND millions');
assert.equal(el('raw').textContent,'7.824');
assertContext('Commercial','G248','B / Marketplace · Apr-27 · Base forecast · VND millions');
assert.equal(el('raw').textContent,'9.489');
assertContext('Commercial','D237',''); // closed simulated actual is not the forecast case
assertContext('Commercial','G238',''); // adjustment is not a unit cost
for (const [name,ref,index,value,expected] of [
  ['Commercial','G261',3,'0',unitCostBadge('Apr-27','Budget','0')],
  ['Commercial','G261',3,'0.000001',unitCostBadge('Apr-27','Budget','1')],
  ['Commercial','G261',3,null,''],
  ['Commercial','G261',3,'Infinity',''],
  ['Commercial','G261',3,'0.0000001',''],
  ['Commercial','G261',4,"'Sales Input'!S24",''],
  ['Commercial','B261',3,'Budget giá vốn',''],
  ['Sales Input','S8',3,'Sản lượng',''],
]) {
  const cell = volumeCell(name,ref), original = cell[index];
  try {
    cell[index] = value; direct('Commercial!G261');
    assert.equal(el('evidence-context').textContent,expected,name+'!'+ref);
    if(value === null) assert.equal(el('raw').textContent,'(none)');
    if(value === '0') assert.equal(el('raw').textContent,'0');
  } finally { cell[index] = original; }
}
console.log('PASS: unlike monthly COGS, the exact forecast/budget stock cost source is VND per modeled sales unit; no-cache, unsupported precision and changed source withhold the cue.');


// The full-year earnings explanation points to portfolio cost aggregates, not a single group.
const costProof = read('index.html').match(/<p\b[^>]*\bid=["']portfolio-cost-proof["'][^>]*>([\s\S]*?)<\/p>/i)?.[1];
assert.ok(costProof,'Missing portfolio cost sources');
assert.deepEqual([...costProof.matchAll(/href="([^"]+)">([^<]+)<\/a>/g)].map(([,url,label])=>[url,label]),[
  ['workbook.html?sheet=Commercial&amp;cell=D11','Adjusted COGS outlook (Jan start)'],
  ['workbook.html?sheet=Commercial&amp;cell=D15','Adjusted COGS budget (Jan start)'],
  ['workbook.html?sheet=Commercial&amp;cell=D12','Variable channel costs outlook (Jan start)'],
  ['workbook.html?sheet=Commercial&amp;cell=D16','Variable channel costs budget (Jan start)'],
]);
assert.match(costProof,/starts in January; read through December for the full-year totals/);
assert.match(costProof,/fees and trade spend based on net sales with fulfilment based on units/);
const portfolio = new Map(snapshot.sheets.find(s=>s.name==='Commercial').cells.map(c=>[c[0],c]));
const costDong = cell => {
  assert.ok(cell?.[1]==='n' && cell[3]!=null && cell[3]!=='' && Number.isFinite(Number(cell[3])), 'Cost evidence must be complete');
  const exact = Number(cell[3])*1_000_000, rounded = Math.round(exact);
  assert.ok(Number.isSafeInteger(rounded) && Math.abs(exact-rounded)<1e-6, 'Unexpected cost precision');
  return rounded;
};
const portfolioCostTotal = row => [...'DEFGHIJKLMNO'].reduce((sum,col)=>sum+costDong(portfolio.get(col+row)),0);
const netOutlook=portfolioCostTotal(10),netBudget=portfolioCostTotal(14);
const cogsOutlook=portfolioCostTotal(11),cogsBudget=portfolioCostTotal(15);
const channelOutlook=portfolioCostTotal(12),channelBudget=portfolioCostTotal(16);
assert.deepEqual([netOutlook,netBudget,cogsOutlook,cogsBudget,channelOutlook,channelBudget],
  [1_077_603_860,1_024_064_892,731_512_000,683_157_000,181_743_073,160_660_941]);
const effects = [netOutlook-netBudget,cogsBudget-cogsOutlook,channelBudget-channelOutlook];
assert.deepEqual(effects,[53_538_968,-48_355_000,-21_082_132]);
assert.equal(effects.reduce((sum,x)=>sum+x,0),portfolioCostTotal(13)-portfolioCostTotal(17));
for (const [month,col] of [...'DEFGHIJKLMNO'].entries()) {
  for (const [row,groupStarts] of [[11,[80,136,192,248]],[15,[96,152,208,264]],[12,[84,140,196,252]],[16,[100,156,212,268]]]) {
    const groups=groupStarts.map(n=>col+n).join(',');
    assert.equal(portfolio.get(col+row)[4],`IF(COUNT(${groups})=4,SUM(${groups}),"")`);
  }
  for (let group=0;group<4;group++) {
    const off=56*group, inputRow=9+4*month+group;
    const ref = row => col+(off+row);
    const guarded = (status,value) => `IF(${ref(status)}="OK",ROUND(${value},6),"")`;
    for (const [row,status,value] of [
      [81,63,ref(78)+'*'+ref(71)],[82,63,ref(78)+'*'+ref(72)],[83,63,ref(65)+'*'+ref(73)],
      [97,64,`${ref(92)}*'Sales Input'!U${inputRow}`],[98,64,`${ref(92)}*'Sales Input'!V${inputRow}`],
      [99,64,`${ref(87)}*'Sales Input'!W${inputRow}`],
    ]) assert.equal(portfolio.get(ref(row))[4],guarded(status,value));
  }
}
for (const missing of [null,'','Infinity']) assert.throws(()=>costDong(['D11','n',200,missing]),/complete/);
console.log('PASS: four portfolio cost links reconcile the signed earnings bridge and verify separate fee and fulfilment bases across all groups and months.');


// The full-year OPEX benefit belongs to forecast, not the simulated closed period.
const opex = read('index.html').match(/<span\b[^>]*\bid=["']opex-period-proof["'][^>]*>([\s\S]*?)<\/span>/i)?.[1];
assert.ok(opex, 'Missing saved Base OPEX period bridge');
const opexRoutes = [...opex.matchAll(/href="([^"]+)">([^<]+)<\/a>/g)].map(([,route,label])=>[route,label]);
assert.deepEqual(opexRoutes,[
  ['workbook.html?sheet=Finance&amp;cell=D14','January simulated OPEX'],
  ['workbook.html?sheet=Finance%20Input&amp;cell=D10','January OPEX budget'],
  ['workbook.html?sheet=Finance&amp;cell=G14','April forecast OPEX'],
  ['workbook.html?sheet=Finance%20Input&amp;cell=G10','April OPEX budget'],
]);
assert.match(opex,/VND 0\.50m full-year favorable variance is not a booked saving/);
assert.match(opex,/Jan–Mar simulated actual OPEX was VND 0\.30m over budget/);
assert.match(opex,/Apr–Dec forecast OPEX is VND 0\.80m under budget/);
const opexSource = (name,ref) => snapshot.sheets.find(s=>s.name===name).cells.find(c=>c[0]===ref);
assert.equal(opexSource('Control','C5')[3],'Base');
assert.equal(opexSource('Control','C6')[3],'3');
const toDong = c => {
  const amount = c?.[1] === 'n' && /^([0-9]+)(?:\.([0-9]{1,6}))?$/.exec(c[3]);
  assert.ok(amount, 'OPEX evidence must be present and numeric');
  return BigInt(amount[1]+(amount[2] || '').padEnd(6,'0'));
};
const opexSplit = cols => [...cols].reduce(([outlook,budget],col) => [
  outlook + toDong(opexSource('Finance',col+'14')), budget + toDong(opexSource('Finance Input',col+'10'))
], [0n,0n]);
const closedOpex = opexSplit('DEF'), forecastOpex = opexSplit('GHIJKLMNO');
assert.deepEqual(closedOpex,[15_600_000n,15_300_000n]);
assert.deepEqual(forecastOpex,[49_500_000n,50_300_000n]);
assert.equal(closedOpex[1]-closedOpex[0]+forecastOpex[1]-forecastOpex[0],500_000n);
for (const [index,col] of [...'DEFGHIJKLMNO'].entries()) {
  assert.equal(opexSource('Finance',col+'8')[3],index < 3 ? 'Actual mô phỏng' : 'Dự phóng');
  assert.equal(opexSource('Finance',col+'14')[4],`IF(${index+1}<=Control!$C$6,'Finance Input'!${col}57,'Finance Input'!${col}12)`);
  if (index >= 3) assert.equal(toDong(opexSource('Finance',col+'14')),5_500_000n);
}
for (const invalid of [null,'','Infinity']) assert.throws(()=>toDong(['G14','n',200,invalid]),/OPEX evidence must be present/);
console.log('PASS: the saved OPEX period bridge cites both closed and forecast rows and ties every month to the exact signed variance.');


// A cash-floor draw can exceed net financing cash flow.
const bridge = read('index.html').match(/<p\b[^>]*\bid=["']june-financing-bridge["'][^>]*>([\s\S]*?)<\/p>/i)?.[1];
assert.ok(bridge, 'Missing saved Base June financing bridge');
assert.match(bridge,/href="workbook\.html\?sheet=Finance&amp;cell=I43">4\.35 revolver draw/);
assert.match(bridge,/href="workbook\.html\?sheet=Finance&amp;cell=I27">Net financing cash flow/);
assert.match(bridge,/7\.65 after term principal[\s\S]+was \+2\.85 \(4\.35 draw less 1\.50 term principal\)/);
const cffCue = 'Net financing cash flow (draws less principal repayments) · Jun-27 forecast · VND millions';
assertContext('Finance','I27',cffCue);
assert.equal(el('raw').textContent,'2.8475774215053775');
assert.equal(el('formula').textContent,'=I43-I39-I40');
assertContext('Finance','I43','Rút nợ quay vòng · Jun-27');
assert.equal(el('raw').textContent,'4.3475774215053775');
assertContext('Finance','J27','');
assert.equal(el('raw').textContent,'-1.5');
assertContext('Finance','J43','Rút nợ quay vòng · Jul-27');
assert.equal(el('raw').textContent,'0');
assertContext('Finance','J71','');
assert.equal(el('raw').textContent,'4.3475774215053775');
assertContext('Finance','F27',''); // closed simulated actual, not the June forecast
for (const [name,ref,index,value] of [
  ['Finance','I27',3,null], ['Finance','I27',3,'Infinity'],
  ['Finance','I27',4,'I43'], ['Finance','I39',3,null],
  ['Finance','B39',3,'Different repayment basis'],
  ['Finance','I8',3,'Actual mô phỏng'], ['Control','C6',3,'6'],
  ['Start Here','B14',3,'Different units'],
]) {
  const c = receiptCell(name,ref), old = c[index];
  try {
    c[index] = value; direct('Finance!I27');
    assert.equal(el('evidence-context').textContent,'');
    if(ref==='I27' && value === null) assert.equal(el('raw').textContent,'(none)');
  } finally { c[index] = old; }
}
console.log('PASS: saved June cash bridge cites gross draw and net financing separately; later months, actual period, and missing source do not inherit its caption.');


// A number in an ungated equity roll-forward is not itself the release check.
const equityGuide = read('index.html').match(/<span\b[^>]*\bid=["']saved-equity-trace["'][^>]*>([\s\S]*?)<\/span>/i)?.[1];
assert.ok(equityGuide, 'Missing archived equity proof handoff');
assert.match(equityGuide,/href="workbook\.html\?sheet=Finance&amp;cell=O78">Closing retained earnings/);
assert.match(equityGuide,/href="workbook\.html\?sheet=Finance&amp;cell=O60">Closing equity/);
assert.match(equityGuide,/populated roll-forward is not a substitute for the tie-out/);
assertContext('Finance','O78','Closing retained earnings (opening balance plus profit after tax) · Dec-27 forecast · VND millions');
assert.equal(el('raw').textContent,'75.10868445539096');
assert.equal(el('formula').textContent,'=O38+N(O22)');
assertContext('Finance','O60','Closing equity (paid-in capital plus retained earnings) · Dec-27 forecast · VND millions');
assert.equal(el('raw').textContent,'153.10868445539097');
assertContext('Finance','O61','');
assert.equal(el('raw').textContent,'0');
assertContext('Checks','O17','');
assert.equal(el('raw').textContent,'Khớp');
assertContext('Finance','H60',''); // distinct May provisional example must not inherit saved December context
for (const [name,ref,index,value] of [
  ['Finance','O22',3,null], ['Finance','O22',3,'Infinity'], ['Finance','O57',3,null],
  ['Finance','O61',3,null], ['Finance','O87',3,'Thiếu hoặc sai dữ liệu'],
  ['Finance','O78',4,'O38'], ['Finance','O60',4,'O78'], ['Finance','O8',3,'Actual mô phỏng'],
  ['Finance','B78',3,'Lợi nhuận sau thuế'], ['Checks','O17',3,'Chưa đủ'],
  ['Control','C6',3,'12'],
]) {
  const c = receiptCell(name,ref), saved = c[index];
  try {
    c[index] = value;
    direct('Finance!O78'); assert.equal(el('evidence-context').textContent,'');
    assert.equal(el('raw').textContent,'75.10868445539096');
    direct('Finance!O60'); assert.equal(el('evidence-context').textContent,'');
    assert.equal(el('raw').textContent,'153.10868445539097');
  } finally { c[index] = saved; }
}
console.log('PASS: the saved December retained earnings and equity roles do not claim release when PAT, assets or tie-out evidence is missing.');


// The archived policy monitor speaks only about supported forecast openings and selected caps.
assert.match(html,/<option value="0:M16">Forecast opening revolver-limit check \(M16\)<\/option>/);
const limitCue = 'No excess detected on opening revolving debt · Apr–Dec forecast vs selected limits · Jan–Mar simulated actuals excluded · Not a covenant test or funding approval';
assertContext('CFO View','M16',limitCue);
assert.equal(el('raw').textContent,'Không phát hiện vượt');
assertContext('CFO View','O41','');
assert.equal(el('raw').textContent,'""');
assertContext('CFO View','O52','');
assert.equal(el('raw').textContent,'0'); // no excess is not no outstanding principal
assertContext('Finance','O37','Nợ quay vòng đầu kỳ · Dec-27');
assert.equal(el('raw').textContent,'4.3475774215053775');
for (const [name,ref,index,value,expected] of [
  ['CFO View','M16',4,'COUNT(O41:O52)',''],
  ['CFO View','M16',3,'Chưa đủ dữ liệu',''],
  ['CFO View','M15',3,'Dư nợ cuối kỳ',''],
  ['CFO View','M44',3,'Chưa rõ',''],
  ['CFO View','M48',3,'Vượt',''],
  ['CFO View','O41',3,null,''],
  ['CFO View','O44',3,null,''],
  ['CFO View','O48',3,'2',''],
  ['CFO View','N52',3,'Infinity',''],
  ['CFO View','N52',3,'0',''],
  ['Finance','O37',3,'23',''],
  ['Finance Input','O48',3,'21',''],
  ['Control','C6',3,'4',''],
]) {
  const c = receiptCell(name,ref), old = c[index];
  try {
    c[index]=value; direct('CFO View!M16');
    assert.equal(el('evidence-context').textContent,expected,name+'!'+ref);
  } finally { c[index]=old; }
}
console.log('PASS: the saved facility note covers nine forecast openings only, preserving real zero, excluded actuals and unverified or excess states.');


// The saved Finance row 42 is before a draw, not remaining capacity at closing.
const forecastCapacity = month => 'Forecast revolver capacity before draw (not month-end headroom) · '+month+' · VND millions';
assertContext('Finance','I42',forecastCapacity('Jun-27'));
assert.equal(el('raw').textContent,'22');
assert.equal(el('formula').textContent,"=MAX(0,'Finance Input'!I48-I37+I40)");
assertContext('Finance','O42',forecastCapacity('Dec-27'));
assert.equal(el('raw').textContent,'17.652422578494622');
assertContext('Finance','D42','Hạn mức còn có thể rút · Jan-27');
assertContext('Finance','I43','Rút nợ quay vòng · Jun-27');
assert.equal(el('raw').textContent,'4.3475774215053775');
assertContext('Finance Input','I48','Committed revolver limit · Jun-27 · Selected scenario · VND millions');
assert.equal(el('raw').textContent,'22');
const capacityCell = (name,ref) => loadedSnapshot.sheets.find(s => s.name === name).cells.find(c => c[0] === ref);
for (const [name,ref,index,value,expected] of [
  ['Finance','I42',3,'0',forecastCapacity('Jun-27')],
  ['Finance','I42',3,null,'Hạn mức còn có thể rút · Jun-27'],
  ['Finance','I42',3,' ','Hạn mức còn có thể rút · Jun-27'],
  ['Finance','I42',4,"MAX(0,'Finance Input'!I48-I71)",'Hạn mức còn có thể rút · Jun-27'],
  ['Finance','I8',3,'Actual mô phỏng','Hạn mức còn có thể rút · Jun-27'],
  ['Finance Input','B48',3,'Different basis','Hạn mức còn có thể rút · Jun-27'],
  ['Start Here','B14',3,'Different units','Hạn mức còn có thể rút · Jun-27'],
]) {
  const cell = capacityCell(name,ref), saved = cell[index];
  try {
    cell[index] = value;
    direct('Finance!I42');
    assert.equal(el('evidence-context').textContent,expected);
    if (value === null) assert.equal(el('raw').textContent,'(none)');
    if (value === '0') assert.equal(el('raw').textContent,'0');
  } finally { cell[index] = saved; }
}
console.log('PASS: facility capacity timing has an exact forecast/source guard; late zero, missing cache, and native labels stay separate.');


// The saved March DIO target is not the inventory balance carried into April.
const closeGuide = read('index.html').match(/<li\b[^>]*\bid=["']inventory-close-handoff["'][^>]*>([\s\S]*?)<\/li>/i)?.[1];
assert.ok(closeGuide, 'Missing March stock handoff to April');
assert.match(closeGuide,/href="workbook\.html\?sheet=Finance&amp;cell=F54">March’s simulated closing inventory/);
assert.match(closeGuide,/href="workbook\.html\?sheet=Finance&amp;cell=F77">March’s DIO target/);
assert.match(closeGuide,/VND 20\.05m[\s\S]+VND 48\.76m[\s\S]+diagnostic[\s\S]+Finance!G31[\s\S]+VND 87\.16m[\s\S]+Finance!G65/);
assert.match(closeGuide,/href="workbook\.html\?sheet=Finance&amp;cell=G31"><code>Finance!G31<\/code>/);
assert.match(closeGuide,/href="workbook\.html\?sheet=Finance&amp;cell=G65"><code>Finance!G65<\/code>/);
const inventoryClose = 'Simulated closing inventory carried into April · Mar-27 · VND millions';
const inventoryTarget = 'DIO target only (not simulated closing inventory or April opening stock) · Mar-27 · VND millions';
assertContext('Finance','F54',inventoryClose);
assert.equal(el('raw').textContent,'20.050999999999988');
assertContext('Finance','F77',inventoryTarget);
assert.equal(el('raw').textContent,'48.76451612903226');
assertContext('Finance','G31','');
assert.equal(el('raw').textContent,'20.050999999999988');
assert.equal(el('formula').textContent,'=F54');
assertContext('Finance','G65','');
assert.equal(el('raw').textContent,'87.15500000000002');
assertContext('Finance','H77',''); // a forecast-month target is not the March diagnostic
for (const [name,ref,index,value] of [
  ['Finance','F54',3,null], ['Finance','F77',3,'Infinity'],
  ['Finance','F8',3,'Dự phóng'], ['Finance','F65',4,'F77'],
  ['Finance','G31',4,'F77'], ['Finance','G31',3,'48.76451612903226'],
  ['Finance','G65',4,'G77'], ['Finance','B77',3,'Tồn kho cuối kỳ'],
  ['Control','C6',3,'4'], ['Start Here','B14',3,'Different unit'],
]) {
  const c = receiptCell(name,ref), old = c[index];
  try {
    c[index]=value;
    direct('Finance!F54'); assert.equal(el('evidence-context').textContent,'');
    if(ref==='F54' && value===null) assert.equal(el('raw').textContent,'(none)');
    direct('Finance!F77'); assert.equal(el('evidence-context').textContent,'');
  } finally { c[index]=old; }
}
const f54=receiptCell('Finance','F54'), g31=receiptCell('Finance','G31');
const savedClose=f54[3], savedOpening=g31[3];
try {
  f54[3]=g31[3]='0';
  direct('Finance!F54');
  assert.equal(el('evidence-context').textContent,inventoryClose);
  assert.equal(el('raw').textContent,'0');
} finally { f54[3]=savedClose; g31[3]=savedOpening; }
console.log('PASS: the saved March target is not the simulated close carried into April purchases; missing data, other scope and true zero remain separate.');


// The December inventory cost basis excludes the off-inventory adjustment in P&L COGS.
const stockBasis = 'Inventory-eligible COGS (excludes off-inventory adjustment) · Dec-27 · Forecast';
const financeStockBadge = stockBasis+' · Source: Commercial!O20 · VND millions';
const sourceStockBadge = stockBasis+' · Feeds Finance!O74 · VND millions';
assertContext('Finance','O74',financeStockBadge);
assert.equal(el('raw').textContent,'73.33449999999999');
assert.equal(el('formula').textContent,'=Commercial!O20');
assertContext('Commercial','O20',sourceStockBadge);
assert.equal(el('raw').textContent,'73.33449999999999');
assertContext('Finance','O11','');
assert.equal(el('raw').textContent,'73.5345');
assertContext('Finance','N74',''); // keep this evidence cue limited to the two reviewed December cells
const stockCell = (name,ref) => loadedSnapshot.sheets.find(s=>s.name===name).cells.find(c=>c[0]===ref);
const financeStock = stockCell('Finance','O74'), commercialStock = stockCell('Commercial','O20');
const stockMutations = [
  [[financeStock,3,'0'],[commercialStock,3,'0']],
  [[financeStock,3,'73.5']],
  [[commercialStock,3,null]],
  [[commercialStock,4,'SUM(O79,O135)']],
  [[stockCell('Finance','O75'),4,'N(O11)']],
  [[stockCell('Finance','O77'),4,"N(O11)*'Finance Input'!O20/'Finance Input'!O9"]],
  [[stockCell('Finance','O8'),3,'Actual mô phỏng']],
];
for(const [i,changes] of stockMutations.entries()) {
  const originals = changes.map(([c,j])=>[c,j,c[j]]);
  try {
    for(const [c,j,value] of changes)c[j]=value;
    for(const [ref,expected] of [['Finance!O74',financeStockBadge],['Commercial!O20',sourceStockBadge]]){
      direct(ref);
      assert.equal(el('evidence-context').hidden,i!==0);
      assert.equal(el('evidence-context').textContent,i===0?expected:'');
      if(i===0) assert.equal(el('raw').textContent,'0');
    }
  } finally {for(const [c,j,value] of originals)c[j]=value;}
}
console.log('PASS: December inventory-eligible COGS source/link roles match and reject a stale, absent or differently scoped value.');


// Finance interest is a monthly VND amount, not the monthly rate or a payment date.
const bookedInterestBadge = 'Booked interest (simulated) · Jan-27 · VND millions';
const forecastInterestBadge = 'Forecast interest · Dec-27 · (Opening term + revolver debt) × monthly rate · VND millions';
assertContext('Finance','D20',bookedInterestBadge);
assert.equal(el('raw').textContent,'0.32');
assertContext('Finance','O20',forecastInterestBadge);
assert.equal(el('raw').textContent,'0.17862819679354838');
assertContext('Finance Input','O28','Monthly debt interest rate · Dec-27 · Selected scenario · % per month');
assertContext('Finance Input','O20','Days inventory outstanding (DIO) · Dec-27 · Selected scenario · days');
assertContext('Finance','O21',''); // tax is not interest
const savedInterestCell = (name,ref) => loadedSnapshot.sheets.find(s=>s.name===name).cells.find(c=>c[0]===ref);
function withLocalInterestChanges(changes,run) {
  const originals = changes.map(([cell,index,value])=>[cell,index,cell[index]]);
  try {
    for (const [cell,index,value] of changes) cell[index] = value;
    run();
  } finally { for (const [cell,index,value] of originals) cell[index] = value; }
}
const expectInterestBadge = (ref,label) => {
  direct('Finance!'+ref);
  assert.equal(el('evidence-context').hidden,!label);
  assert.equal(el('evidence-context').textContent,label);
};
const bookedInterest = savedInterestCell('Finance','D20');
const simulatedPaid = savedInterestCell('Finance Input','D66');
const forecastInterest = savedInterestCell('Finance','O20');
const monthlyRate = savedInterestCell('Finance Input','O28');
const periodPhase = savedInterestCell('Finance','O8');
withLocalInterestChanges([[bookedInterest,3,'0'],[simulatedPaid,3,'0']],()=>{
  expectInterestBadge('D20',bookedInterestBadge);
  assert.equal(el('raw').textContent,'0');
  assert.equal(el('shown').textContent,'–');
});
withLocalInterestChanges([[forecastInterest,3,'0'],[monthlyRate,3,'0']],()=>{
  expectInterestBadge('O20',forecastInterestBadge);
  assert.equal(el('raw').textContent,'0');
});
withLocalInterestChanges([[forecastInterest,3,null]],()=>{
  expectInterestBadge('O20','');
  assert.equal(el('raw').textContent,'(none)');
});
withLocalInterestChanges([[forecastInterest,1,'str'],[forecastInterest,3,'']],()=>{
  expectInterestBadge('O20','');
  assert.equal(el('shown').textContent,'(empty text)');
});
withLocalInterestChanges([[monthlyRate,3,null]],()=>expectInterestBadge('O20',''));
withLocalInterestChanges([[simulatedPaid,3,null]],()=>expectInterestBadge('D20',''));
withLocalInterestChanges([[periodPhase,3,'Actual mô phỏng']],()=>expectInterestBadge('O20',''));
withLocalInterestChanges([[forecastInterest,4,"(O39+O40)*'Finance Input'!O28"]],()=>expectInterestBadge('O20',''));
console.log('PASS: booked and forecast interest keep distinct sources, true zero, empty/missing caches, and the exact modeled forecast formula.');


// The selected CAPEX milestones are separate monthly planning drivers, not cash dates.
assertContext('Finance Input','H32','Planned CAPEX recognition · May-27 · Selected scenario formula · VND millions');
assert.equal(el('raw').textContent,'18');
assertContext('Finance Input','I36','Planned CAPEX placed in service · Jun-27 · Selected scenario formula · VND millions');
assert.equal(el('raw').textContent,'34');
assert.equal(el('formula').textContent,'=CHOOSE($D$5,I37,I38,I39)');
assertContext('Finance Input','I37','Planned CAPEX placed in service · Jun-27 · Base input · VND millions');
assert.equal(el('raw').textContent,'34');
assertContext('Finance Input','I40','Planned CAPEX cash payment · Jun-27 · Selected scenario formula · VND millions');
assert.equal(el('raw').textContent,'14');
assertContext('Finance Input','L40','Planned CAPEX cash payment · Sep-27 · Selected scenario formula · VND millions');
assert.equal(el('raw').textContent,'0');
assert.equal(el('shown').textContent,'–');
assertContext('Finance Input','G43','Planned CAPEX cash payment · Apr-27 · Downside input · VND millions');
assertContext('Finance Input','L64',''); // not preloaded actual CAPEX cash
assert.equal(el('raw').textContent,'(none)');
assertContext('Finance','I68',''); // same amount belongs to the Finance output, not the input
const capexSelect = loadedSnapshot.sheets.find(s=>s.name==='Finance Input').cells.find(c=>c[0]==='I36');
const capexSaved = capexSelect.slice();
capexSelect[4] = 'SUM(I37:I39)'; // do not label an unrelated formula with the same coordinates and cache
direct('Finance Input!I36');
assert.equal(el('evidence-context').hidden,true);
assert.equal(el('formula').textContent,'=SUM(I37:I39)');
capexSelect.splice(0,capexSelect.length,...capexSaved);
capexSelect[3] = null;
direct('Finance Input!I36');
assert.equal(el('evidence-context').hidden,true);
assert.equal(el('raw').textContent,'(none)');
capexSelect.splice(0,capexSelect.length,...capexSaved);
console.log('PASS: CAPEX recognition, use and payment retain distinct exact archive context; an uncached formula stays unavailable.');


// Late Sales Input captions can scroll out of view. Preserve the saved period, units and input basis.
assertContext('Sales Input','O55','B / Retail · Dec-27 · Approved budget (simulated) · Units');
assert.equal(el('raw').textContent,'384');
assertContext('Sales Input','Y55','B / Retail · Dec-27 · Original forecast driver · Units');
assert.equal(el('raw').textContent,'358');
assertContext('Sales Input','E55','B / Retail · Dec-27 · Simulated actual input · Units');
assert.equal(el('raw').textContent,'(none)');
assert.equal(el('shown').textContent,'(blank)');
assertContext('Sales Input','E11','B / Retail · Jan-27 · Simulated actual input · Units');
assert.equal(el('raw').textContent,'0');
assert.equal(el('shown').textContent,'0');
assertContext('Sales Input','AA55',''); // adjacent discount rate is not a volume or unit price
assertContext('Finance','O55',''); // same coordinate, different worksheet
console.log('PASS: Sales Input volume evidence distinguishes approved budget, original forecast driver, blank actual and genuine zero.');

const priceBadge = 'B / Retail · Dec-27 · Gross price · Original forecast driver (before scenario factor) · VND millions per unit';
assertContext('Sales Input','F11','B / Retail · Jan-27 · Gross price · Simulated actual input · VND millions per unit');
assert.equal(el('raw').textContent,'0.08');
assertContext('Sales Input','P55','B / Retail · Dec-27 · Gross price · Approved budget (simulated) · VND millions per unit');
assert.equal(el('shown').textContent,'0.08000');
assertContext('Sales Input','Z55',priceBadge);
assert.equal(el('shown').textContent,'0.08200');
assert.equal(el('raw').textContent,'0.082');
assertContext('Sales Input','F55','');
assert.equal(el('raw').textContent,'(none)');
assert.equal(el('shown').textContent,'(blank)');
assertContext('Sales Input','AA55','');
assert.equal(el('shown').textContent,'7.6%');
const sales = loadedSnapshot.sheets.find(s=>s.name==='Sales Input').cells;
const commercialPrice = loadedSnapshot.sheets.find(s=>s.name==='Commercial').cells.find(c=>c[0]==='O178');
const driverPrice = sales.find(c=>c[0]==='Z55');
const driverIdentity = sales.find(c=>c[0]==='D55');
const priceCases = [
  [driverPrice,3,'0',priceBadge],
  [driverPrice,1,'str',''],
  [driverPrice,3,' ',''],
  [driverIdentity,4,'B55',''],
  [commercialPrice,4,"IF(FALSE,ROUND('Sales Input'!Z55*Control!O15,6),0)",''], // stale substring in a dead branch is insufficient
];
for (const [cell,index,mutation,expected] of priceCases) {
  const original = cell[index];
  try {
    cell[index] = mutation;
    direct('Sales Input!Z55');
    assert.equal(el('evidence-context').hidden,!expected);
    assert.equal(el('evidence-context').textContent,expected);
    if (mutation==='0') assert.equal(el('raw').textContent,'0');
  } finally { cell[index] = original; }
}
console.log('PASS: Sales Input unit-price evidence is distinct from volume/rate and preserves approved, original pre-factor, actual and unavailable scope.');


// Checks row 16 is a guarded month-end cash balance, not the monthly cash movement.
assertContext('Checks','I16','Reported month-end cash (not movement) · Jun-27 · Forecast · VND millions');
assert.equal(el('raw').textContent,'12');
assert.equal(el('formula').textContent,'=IF(COUNT(Finance!I45)=1,Finance!I45,"")');
assertContext('Checks','O16','Reported month-end cash (not movement) · Dec-27 · Forecast · VND millions');
assertContext('Checks','D16','Reported month-end cash (not movement) · Jan-27 · Simulated actual · VND millions');
assertContext('Finance','I28','');
assert.equal(el('raw').textContent,'-4.335848663822396');
assertContext('Checks','I17','');
assert.equal(el('shown').textContent,'Khớp');
// In memory only: a withheld source cannot be described as a reported cash balance.
const checkCash = loadedSnapshot.sheets.find(s=>s.name==='Checks').cells.find(c=>c[0]==='I16');
const sourceCash = loadedSnapshot.sheets.find(s=>s.name==='Finance').cells.find(c=>c[0]==='I45');
const checkSaved = checkCash.slice(), sourceSaved = sourceCash.slice();
sourceCash[1] = 'str';
sourceCash[3] = '';
assertContext('Checks','I16',''); // even a stale numeric cache cannot label the missing source as reported
checkCash[1] = 'str';
checkCash[3] = '';
direct('Checks!I16');
assert.equal(el('shown').textContent,'(empty text)');
assert.equal(el('evidence-context').hidden,true);
checkCash.splice(0,checkCash.length,...checkSaved);
sourceCash.splice(0,sourceCash.length,...sourceSaved);
console.log('PASS: the guarded Checks cash balance identifies its period, source basis and VND millions, unlike movement or a withheld result.');

// Standard grid boundary keys must move both cell focus and reviewed evidence.
direct("'Sales Input'!AB40");
const gridKey = (key, options = {}, target = document.activeElement) =>
  el('grid-wrap').emit('keydown', {key, ...options, target});
const assertGridNavigation = (key, expected, modifiers = {}) => {
  assert.equal(gridKey(key,modifiers).defaultPrevented,true,key+' must prevent native scroll inside a cell');
  assert.equal(document.activeElement.dataset.cell,expected);
  assert.equal(document.activeElement.attributes['aria-selected'],'true');
  assert.equal(el('inspect-title').textContent,'Sales Input!'+expected);
  assert.equal(el('cell-reference').value,"'Sales Input'!"+expected);
  assert.equal(el('reopen-reference').attributes.href,'workbook.html?sheet=Sales%20Input&cell='+expected);
};
assertGridNavigation('End','AH40');
assertGridNavigation('Home','A40');
assertGridNavigation('End','AH56',{ctrlKey:true});
assertGridNavigation('Home','A1',{ctrlKey:true});
assertGridNavigation('ArrowRight','B1');
// A sparse row still uses its rendered boundary, not the last nonblank value.
direct("'Sales Input'!B2");
assertGridNavigation('End','AH2');
assert.equal(el('raw').textContent,'(none)');
assertGridNavigation('Home','A2');
const beforeIgnoredKeys = evidence();
assert.equal(gridKey('Home',{shiftKey:true}).defaultPrevented,false);
assert.equal(gridKey('ArrowLeft',{altKey:true}).defaultPrevented,false);
assert.equal(gridKey('End',{metaKey:true}).defaultPrevented,false);
assert.equal(gridKey('End',{isComposing:true}).defaultPrevented,false);
assert.equal(gridKey('End',{},el('grid-wrap')).defaultPrevented,false);
const focused = document.activeElement;
assert.equal(gridKey('End',{}, {closest:()=>focused}).defaultPrevented,false);
focused.isContentEditable = true;
assert.equal(gridKey('End').defaultPrevented,false);
delete focused.isContentEditable;
assert.deepEqual(evidence(),beforeIgnoredKeys);
assert.equal(document.activeElement,focused);
console.log('PASS: Home/End move focus and cited evidence within row and sheet bounds only.');
assert.equal(document.title,bookmarkTitle,'In-page choices must not retitle the URL bookmark');
console.log('PASS: the validated URL’s cell remains the browser title while inspecting other cells.');
