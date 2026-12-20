#!/usr/bin/env node
/**
 * From repo root: node cases/novabite-fdd/web/check-scenario-history.mjs --self-test
 * Executes the actual Nova app with an in-memory desktop DOM and History stack.
 * Does not launch a browser, modify working files or claim native browser fidelity.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import vm from 'node:vm';

const {values}=parseArgs({options:{case:{type:'string'},app:{type:'string'},'expect-bug':{type:'boolean'},'expect-refresh-bug':{type:'boolean'},'expect-download-fallback-bug':{type:'boolean'},'self-test':{type:'boolean'}}});
const from=values.case ? resolve(values.case) : fileURLToPath(new URL('./',import.meta.url));
const read=f=>readFileSync(resolve(from,f),'utf8');
const html=read('index.html'), app=values.app ? readFileSync(values.app,'utf8') : read('app.js');
const home='https://desktop.local.invalid/pinned-checkout/cases/novabite-fdd/web/';
const fileAttrs=s=>Object.fromEntries([...s.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
const manager=Object.fromEntries([...html.matchAll(/<a\b[^>]*\bdata-walkthrough="[\w-]+"[^>]*>/g)].map(m=>{
  const attrs=fileAttrs(m[0]);
  return [attrs['data-walkthrough'], attrs.href.replaceAll('&amp;','&')];
}));
assert.deepEqual(Object.keys(manager).sort(),['adjustment','hold']);
const labels=['include-b','grni-b','receipts'], metrics=['payable','settlement','nwc'];

const liveAmounts=[...metrics,'stock-a','grni-a','net-a','stock-b','new-grni-b','net-b'];
const coldIds=[...liveAmounts,'gate-status','trace-modeled','trace-hold','proof-current'];
const coldMarkup=new Map([...html.matchAll(/(<[\w-]+\b[^>]*\sid="([\w-]+)"[^>]*>)([^<]*)/g)]
  .filter(([, , id])=>coldIds.includes(id))
  .map(([,tag,id,text])=>[id,{textContent:text.trim(),hidden:/\shidden(?=\s|>)/.test(tag)}]));

function desktopStub(query='',code=app,continued=null,withModel=true,navigationType='navigate'){
  let focus='';
  const events=new Map();
  const navigation=continued??{location:new URL(query||home,home),cursor:0};
  const location=navigation.location;
  const entries=navigation.entries??=[{url:location.href,state:null}];
  class Element {
    constructor(id=''){Object.assign(this,{id,children:[],dataset:{},events:{},attrs:{},tBodies:[],hidden:false,disabled:false});}
    setAttribute(k,v){this.attrs[k]=v;}
    removeAttribute(k){delete this.attrs[k];delete this[k];}
    addEventListener(k,fn){this.events[k]=fn;}
    replaceChildren(...children){this.children=children;}
    append(...children){this.children.push(...children);}
    insert(){const e=new Element();this.append(e);return e;}
    createTHead(){return this.tHead??=new Element();}
    createTBody(){const body=new Element();this.tBodies.push(body);return body;}
    insertRow(){return this.insert();}
    insertCell(){return this.insert();}
    querySelector(){return null;}
    scrollIntoView(){}
    focus(){focus=this.id;}
    emit(k,event={}){return this.events[k]?.({target:this,preventDefault(){},...event});}
  }
  const nodes=new Map([...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>[m[1],new Element(m[1])]));
  function get(k){assert.ok(nodes.has(k),'Unexpected DOM id '+k);return nodes.get(k);}
  for(const [id,initial] of coldMarkup)Object.assign(get(id),initial);
  for(const id of labels){
    const input=[...html.matchAll(/<input\b[^>]+>/g)].find(m=>fileAttrs(m[0]).id===id)?.[0]??'';
    get(id).checked=/\schecked(?:\s|>)/.test(input);
  }
  const presets=['both','aOnly','missing'].map(k=>Object.assign(new Element(),{dataset:{preset:k},closest:()=>presets.find(p=>p.dataset.preset===k)}));
  const wrappers=new Map(['.lang-group','.sheet-scroll','.workbook-shortcuts'].map(k=>[k,new Element()]));
  const document={
    documentElement:{lang:'en'},getElementById:get,createElement:()=>new Element(),
    querySelector:k=>wrappers.get(k),querySelectorAll:k=>k==='[data-preset]'?presets:[],
  };
  const navigate=(step)=>{
    assert.ok(entries[navigation.cursor+step],'Browser attempted missing history entry');
    navigation.cursor+=step;
    location.href=entries[navigation.cursor].url;
    events.get('popstate')?.({state:structuredClone(entries[navigation.cursor].state)});
  };
  const history={
    get state(){return structuredClone(entries[navigation.cursor].state);},
    get length(){return entries.length;},
    pushState(state,_unused,next){
      const url=new URL(next??location.href,location.href).href;
      entries.splice(navigation.cursor+1,entries.length,{url,state:structuredClone(state)});
      navigation.cursor+=1;location.href=url;
    },
    replaceState(state,_unused,next){
      const url=new URL(next??location.href,location.href).href;
      entries[navigation.cursor]={url,state:structuredClone(state)};location.href=url;
    },
    back:()=>navigate(-1),forward:()=>navigate(1),
  };
  const window={history,location,performance:{getEntriesByType:kind=>kind==='navigation'?[{type:navigationType}]:[]},addEventListener:(k,v)=>events.set(k,v)};
  const context=vm.createContext({window,history,location,document,URL,URLSearchParams,Intl});
  for(const file of ['workbook-data.js','scenario-workbook-data.js','workbook-format-data.js','excel-display.js','model.js','app.js']){
    if(file==='model.js'&&!withModel)continue;
    vm.runInContext(file==='app.js'?code:read(file),context,{filename:file,timeout:8000});
  }
  return {
    get,history,location,focus:()=>focus,
    reload:()=>desktopStub('',code,navigation,withModel,'reload'),
    reconstructAfterHistoryTraversal:()=>desktopStub('',code,navigation,withModel,'back_forward'),
    lang(code){wrappers.get('.lang-group').emit('click',{target:get('lang-'+code)});},
    live:()=>labels.map(k=>get(k).checked),
    outputs:()=>metrics.map(k=>get(k).textContent),
    apply(name){get('presets').emit('click',{target:presets.find(button=>button.dataset.preset===name)});},
    change(stored){
      labels.forEach((key,i)=>get(key).checked=stored[i]);
      get(labels[2]).emit('change');
    },
    proof(name){
      const href=new URL(manager[name],home).href;
      const link={href,closest:()=>link};
      let stopped=false;
      get('manager-review').emit('click',{target:link,button:0,preventDefault(){stopped=true;}});
      assert.ok(stopped,'Manager path should intercept same-document click');
    },
  };
}
const both=['26,150','−300','+50'], single=['26,100','−350','0'], held=['—','—','—'];
const assertLive=(ui,check,numbers)=>{assert.deepEqual(ui.live(),check,'exact checkbox state');assert.deepEqual(ui.outputs(),numbers,'live display');};
const seek=(ui,route)=>assert.equal(ui.location.searchParams.get('walkthrough'),route,'canonical route state');
const trace=(ui,name,cell)=>{seek(ui,name);assert.equal(ui.get('selected-cell').textContent,cell,'workbook formula reference');};
const openTotals=(ui,expected)=>{
  assert.deepEqual(ui.outputs(),held,'No payment while receipt gate is open');
  assert.equal(ui.get('trace-modeled').hidden,true,'No active result links while OPEN');
  assert.equal(ui.get('trace-hold').hidden,false,'Hold trace available');
  assert.match(ui.get('scenario-note').textContent,/RQ-05 stays open/);
  assert.deepEqual(ui.live(),expected,'Original live settings after Back');
};

const tests=[
  ['A-only survives Back; Forward reopens exact hold proof',code=>{
    const ui=desktopStub('',code);
    ui.apply('aOnly');
    const expected=ui.live();
    assertLive(ui,expected,single);
    assert.equal(expected[0],false,'A-only leaves B excluded');
    ui.proof('hold');
    assert.deepEqual(ui.outputs(),held);
    trace(ui,'hold','01_Tracker!E12');
    assert.equal(ui.focus(),'formula-selection');
    ui.history.back();
    seek(ui,null);
    assertLive(ui,expected,single);
    assert.equal(ui.get('grni-b').disabled,true);
    ui.history.forward();
    trace(ui,'hold','01_Tracker!E12');
    assert.deepEqual(ui.outputs(),held);
    assert.equal(ui.get('trace-hold').hidden,false);
  }],
  ['Manual HOLD survives Back; Forward reopens saved adjustment proof',code=>{
    const ui=desktopStub('',code);
    const expected=[false,false,false];
    ui.change(expected);
    openTotals(ui,expected);
    ui.proof('adjustment');
    trace(ui,'adjustment','Cutoff scenario!D23');
    assertLive(ui,[true,true,true],both);
    ui.history.back();
    seek(ui,null);
    openTotals(ui,expected);
    ui.history.forward();
    trace(ui,'adjustment','Cutoff scenario!D23');
    assertLive(ui,[true,true,true],both);
  }],
  ['Custom GRNI inside proof is restored without implying archived amounts changed',code=>{
    const ui=desktopStub('',code);
    ui.proof('adjustment');
    const expected=[true,false,true];
    ui.change(expected);
    assertLive(ui,expected,single);
    ui.proof('hold');
    assert.deepEqual(ui.outputs(),held);
    ui.history.back();
    trace(ui,'adjustment','Cutoff scenario!D23');
    assertLive(ui,expected,single);
    assert.equal(ui.get('selected-raw').textContent,'26150','Companion cache remains unchanged');
    assert.match(ui.get('proof-context').textContent,/changed the what-if inputs/);
    ui.history.forward();
    trace(ui,'hold','01_Tracker!E12');
    assert.deepEqual(ui.outputs(),held);
  }],
  ['Fresh URLs apply their proof defaults, not someone else’s local what-if',code=>{
    const hold=desktopStub(manager.hold,code);
    trace(hold,'hold','01_Tracker!E12');
    assert.deepEqual(hold.outputs(),held);
    const adjustment=desktopStub(manager.adjustment,code);
    trace(adjustment,'adjustment','Cutoff scenario!D23');
    assertLive(adjustment,[true,true,true],both);
    const archive=desktopStub('?workbook=scenario&sheet=Cutoff%20scenario&cell=C10#workbook',code);
    seek(archive,null);
    assert.equal(archive.get('selected-cell').textContent,'Cutoff scenario!C10');
    assertLive(archive,[true,true,true],both);
  }],
];
let failures=0;
for(const [name,run] of tests){
  try{run(app);console.log('PASS: '+name);}
  catch(error){
    failures++;
    console.error('FAIL: '+name+'\n'+error.message);
  }
}
if(values['expect-bug']){
  assert.equal(failures,3,'Baseline should reproduce only the three Back regressions');
  console.log('Baseline confirms three Back regressions; fresh URLs remain correct.');
}else{
  assert.equal(failures,0,'All history paths must pass');
  const stale=desktopStub();
  stale.history.replaceState({unrelated:'keep me'},'');
  stale.apply('aOnly');
  stale.proof('hold');
  stale.history.replaceState({novaBiteScenarioInputs:{
    includeB:true,grniBInBase:true,receiptsSupported:'yes',
  }},'');
  stale.history.back();
  assert.equal(stale.history.state.unrelated,'keep me','Do not overwrite unrelated history state');
  assert.deepEqual(stale.outputs(),single);
  stale.history.forward();
  trace(stale,'hold','01_Tracker!E12');
  assert.deepEqual(stale.outputs(),held,'Malformed history should fall back to canonical HOLD');
  const unchangedLength=stale.history.length;
  stale.change([true,true,true]);
  assert.deepEqual(stale.outputs(),both);
  stale.proof('hold');
  assert.equal(stale.history.length,unchangedLength,'Clicking same proof should not duplicate history');
  assert.deepEqual(stale.outputs(),held,'An explicit proof re-click intentionally re-runs its preset');
  console.log('PASS: malformed state fallback, unrelated state preserved, and same-proof re-click without phantom history.');
}


function verifyWorkbookRoute(code) {
  const legacy = desktopStub('?sheet=06_Closing&cell=D23#workbook',code);
  assert.equal(legacy.get('selected-cell').textContent,'06_Closing!D23','Omitted workbook still uses the original');
  const scenario = desktopStub('?workbook=scenario&sheet=Cutoff+scenario&cell=D23#workbook',code);
  assert.equal(scenario.get('selected-raw').textContent,'26150','Explicit valid workbook remains addressable');
  const rejected=['scenari','','__proto__','original&workbook=scenario'];
  const verifyEmpty=ui=>{
    assert.equal(ui.get('workbook-download').hidden,true,'Unknown workbook must not offer a substitute XLSX');
    assert.equal(ui.get('workbook-download').href,undefined,'No download target for invalid selection');
    assert.equal(ui.get('workbook-route-alert').hidden,false,'Unknown workbook needs an explicit recovery message');
    assert.equal(ui.get('selected-cell').textContent,'—','No substitute worksheet reference');
    assert.equal(ui.get('selected-raw').textContent,'—','No substitute saved value');
    assert.equal(ui.get('selected-formula').textContent,'','No substitute saved formula');
    assert.equal(ui.get('workbook-select').value,'','Choose a valid workbook explicitly');
    assert.deepEqual(ui.outputs(),both,'Workbook route failure does not change the independent what-if');
  };
  for(const requested of rejected) {
    const ui=desktopStub('?workbook='+requested+'&sheet=06_Closing&cell=D23#workbook',code);
    verifyEmpty(ui);
    ui.get('workbook-select').value='scenario';
    ui.get('workbook-select').emit('change');
    assert.equal(ui.get('selected-cell').textContent,'Cutoff scenario!D23');
    assert.equal(ui.get('selected-raw').textContent,'26150');
    assert.equal(ui.get('workbook-route-alert').hidden,true);
    assert.equal(ui.get('workbook-download').hidden,false);
  }
  verifyEmpty(desktopStub('?walkthrough=adjustment&workbook=original&sheet=06_Closing&cell=D23#workbook',code));
  const ui=desktopStub('?workbook=scenari&sheet=06_Closing&cell=D23#workbook',code);
  verifyEmpty(ui);
  ui.proof('hold');
  trace(ui,'hold','01_Tracker!E12');
  assert.deepEqual(ui.outputs(),held);
  ui.history.back();
  verifyEmpty(ui);
  ui.history.forward();
  trace(ui,'hold','01_Tracker!E12');
  assert.deepEqual(ui.outputs(),held);
}
if(!values['expect-bug']) {
  verifyWorkbookRoute(app);
  console.log('PASS: invalid workbook identities show no alternate cell/download; explicit recovery and proof history work.');
}
if(values['self-test']) {
  const substitute=app.replace(/const book = requested\.length === 0[\s\S]*?;\n    loadWorkbook\(book, citation\);/, "const book = route?.book ?? (requested[0] === 'scenario' ? 'scenario' : 'original');\n    loadWorkbook(book, citation);");
  assert.notEqual(substitute,app,'Workbook fallback mutation was not applied');
  assert.throws(()=>verifyWorkbookRoute(substitute),/Unknown workbook must not offer a substitute XLSX/);
  console.log('PASS: isolated substitute-original workbook mutation rejected.');
}

function verifyPinnedDownload(code) {
  const originalSha = '0e8d84ba2086aae1d021fd0cef9356a2'; // full hash pulled from the exact generated snapshot below
  const data = JSON.parse(read('workbook-data.js').match(/window\.NOVABITE_WORKBOOK = (\{[\s\S]*\});\s*$/)[1]);
  assert.ok(data.sha256.startsWith(originalSha), 'original archive identity');
  const good = '?workbook=original&sheet=06_Closing&cell=D23&snapshot='+data.sha256;
  const stale = good.replace(data.sha256,'f'.repeat(64));
  const requireWithheld = ui => {
    assert.equal(ui.get('workbook-download').hidden,true,'Pinned citation may not offer a substitute XLSX');
    assert.equal(ui.get('workbook-download').href,undefined,'Pinned citation has no substitute XLSX target');
    assert.equal(ui.get('citation-alert').hidden,false);
    assert.equal(ui.get('citation-context').hidden,true);
    assert.equal(ui.get('selected-cell').textContent,'—');
    assert.equal(ui.get('selected-formula').textContent,'');
    assert.equal(ui.get('workbook-select').value,'','Recovery starts at a neutral picker');
  };
  const exact = desktopStub(good+'#workbook',code);
  assert.equal(exact.get('workbook-download').hidden,false,'A verified pin retains the native XLSX');
  assert.equal(exact.get('workbook-download').href,'../NovaBite_FDD.xlsx');
  assert.equal(exact.get('selected-cell').textContent,'06_Closing!D23');
  assert.equal(exact.get('citation-context').hidden,false);
  for(const bad of [stale,good+'&cell=D24',good+'&sheet=01_Tracker',good+'&snapshot=bogus',good.replace('workbook=original&',''),good.replace('cell=D23','cell=AAA999999')])
    requireWithheld(desktopStub(bad+'#workbook',code));
  const ui=desktopStub(stale+'#workbook',code);
  requireWithheld(ui);
  ui.lang('vi');
  requireWithheld(ui);
  ui.lang('en');
  requireWithheld(ui);
  ui.proof('hold');
  assert.equal(ui.get('workbook-download').hidden,false);
  ui.history.back();
  requireWithheld(ui);
  ui.history.forward();
  assert.equal(ui.get('selected-cell').textContent,'01_Tracker!E12');
  ui.history.back();
  ui.get('workbook-select').value='original';
  ui.get('workbook-select').emit('change');
  assert.equal(ui.get('workbook-download').href,'../NovaBite_FDD.xlsx');
  assert.equal(ui.get('citation-alert').hidden,true);
}
if(!values['expect-bug']) {
  verifyPinnedDownload(app);
  console.log('PASS: stale or ambiguous pins offer no substitute XLSX; exact pins, language, history and explicit browsing recovery work.');
}
if(values['self-test']) {
  const bypass=app.replace("download.hidden = !current || state.citationBlocksDownload;", "download.hidden = !current;");
  assert.notEqual(bypass,app);
  assert.throws(()=>verifyPinnedDownload(bypass),/Pinned citation may not offer a substitute XLSX/);
  console.log('PASS: older wrong-download behavior rejected.');
}

// A non-cached evidence-file visit destroys the old document but keeps its History entry.
function verifyColdReturn(code){
  const ui=desktopStub('',code);
  ui.proof('adjustment');
  ui.change([true,true,false]);
  openTotals(ui,[true,true,false]);
  const returned=ui.reconstructAfterHistoryTraversal();
  trace(returned,'adjustment','Cutoff scenario!D23');
  openTotals(returned,[true,true,false]);
  assert.deepEqual(returned.history.state.novaBiteScenarioInputs,{includeB:true,grniBInBase:true,receiptsSupported:false});
  const directRefresh=returned.reload();
  trace(directRefresh,'adjustment','Cutoff scenario!D23');
  assertLive(directRefresh,[true,true,true],both);
  const dirtyHold=desktopStub('',code);
  dirtyHold.proof('hold');
  dirtyHold.change([false,false,true]);
  const reopenedHold=dirtyHold.reconstructAfterHistoryTraversal();
  trace(reopenedHold,'hold','01_Tracker!E12');
  assertLive(reopenedHold,[false,false,true],single);
  assert.match(reopenedHold.get('scenario-note').textContent,/RQ-05 stays open/);
  dirtyHold.history.replaceState({novaBiteScenarioInputs:{receiptsSupported:'no'}},'');
  const invalid=dirtyHold.reconstructAfterHistoryTraversal();
  trace(invalid,'hold','01_Tracker!E12');
  openTotals(invalid,[true,true,false]);
}
if(!values['expect-bug']&&!values['expect-refresh-bug']&&!values['expect-download-fallback-bug']){
  verifyColdReturn(app);
  if(values['self-test']){
    const mutant=app.replace("=== 'back_forward'","=== 'reload'");
    assert.notEqual(mutant,app,'Cold-return negative control not applied');
    assert.throws(()=>verifyColdReturn(mutant),/No payment while receipt gate is open/);
  }
  console.log('PASS: cold evidence return restores live what-if and HOLD; normal refresh and malformed state remain canonical.');
}

const refreshCases=[
  {name:'refreshed Adjustment stays on the default +50 after Back → Forward',
    proof:'adjustment',cell:'Cutoff scenario!D23',beforeRefresh:[true,false,true],
    beforeNumbers:single,afterRefresh:[true,true,true],afterNumbers:both},
  {name:'refreshed HOLD cannot resurrect a payable after Back → Forward',
    proof:'hold',cell:'01_Tracker!E12',beforeRefresh:[true,true,true],
    beforeNumbers:both,afterRefresh:[true,true,false],afterNumbers:held},
];
function verifyRefresh(case_,code){
  const ui=desktopStub('',code);
  ui.apply('aOnly');
  const original=ui.live();
  ui.proof(case_.proof);
  ui.change(case_.beforeRefresh);
  assertLive(ui,case_.beforeRefresh,case_.beforeNumbers);
  assert.match(ui.get('proof-context').textContent,/changed the what-if inputs/);
  // Refresh is a new document/handlers, not popstate; URL and history entry survive.
  const beforeLength=ui.history.length;
  const reopened=ui.reload();
  assert.equal(reopened.history.length,beforeLength,'Refresh must not add a history entry');
  trace(reopened,case_.proof,case_.cell);
  assert.equal(reopened.location.href,ui.location.href,'Refresh retains the canonical URL');
  assertLive(reopened,case_.afterRefresh,case_.afterNumbers);
  reopened.history.back();
  seek(reopened,null);
  assertLive(reopened,original,single);
  reopened.history.forward();
  trace(reopened,case_.proof,case_.cell);
  assert.deepEqual(reopened.outputs(),case_.afterNumbers,'Forward must not resurrect pre-refresh what-if');
  assertLive(reopened,case_.afterRefresh,case_.afterNumbers);
  assert.doesNotMatch(reopened.get('proof-context').textContent,/changed the what-if inputs/);
  if(case_.proof==='hold')assert.equal(reopened.get('trace-modeled').hidden,true,'No money trace on restored HOLD');
}

if(!values['expect-bug']){
  for(const item of refreshCases){
    if(values['expect-refresh-bug']){
      assert.throws(()=>verifyRefresh(item,app),/Forward must not resurrect pre-refresh what-if/);
      console.log('BASELINE REPRO: '+item.name);
    }else{
      verifyRefresh(item,app);
      console.log('PASS: '+item.name);
    }
  }
}


const assetCases=[
  {book:'original',symbol:'NOVABITE_WORKBOOK',proof:'hold',file:'NovaBite_FDD.xlsx',expected:held},
  {book:'scenario',symbol:'NOVABITE_SCENARIO_WORKBOOK',proof:'adjustment',file:'NovaBite_Cutoff_Scenario.xlsx',expected:both},
].flatMap(spec=>['missing','empty'].map(damage=>({...spec,damage})));
function verifyUnavailable(spec,code){
  // Simulate a missing data file, or one that loaded without any sheet.
  const data='window.'+spec.symbol;
  const value=spec.damage==='missing'?'undefined':'{...'+data+',sheets:[]}';
  const script=data+' = '+value+';\n'+code;
  const expectFallback=ui=>{
    assert.match(ui.get('jump-warning').textContent,
      /The snapshot did not load\. The selected XLSX is still available for download/,
      'Preserve download fallback instead of an address error when snapshot is unavailable');
    assert.equal(ui.get('workbook-select').value,spec.book,'Selected workbook remains the requested one');
    assert.equal(ui.get('workbook-download').href,'../'+spec.file,'Direct link remains the correct XLSX');
    for(const id of ['selected-cell','selected-raw','selected-value','selected-format'])
      assert.equal(ui.get(id).textContent,'—','No previous sheet/cell/cache displayed for '+id);
    assert.equal(ui.get('selected-formula').textContent,'','No stale formula');
    assert.equal(ui.get('native-input-note').hidden,true);
    assert.deepEqual(ui.outputs(),spec.expected,'Snapshot availability cannot alter what-if state');
    if(spec.book==='original'){
      for(const id of ['stock-a','grni-a','net-a','stock-b','new-grni-b','net-b'])
        assert.equal(ui.get(id).textContent,'—','Hold must also withhold PO amounts');
    }else{
      assert.match(ui.get('gate-status').textContent,/TRAINING ONLY/,'Synthetic prices are not release evidence');
    }
  };
  const direct=desktopStub(manager[spec.proof],script);
  expectFallback(direct);
  direct.get('cell-address').value='ZZZ9999999';
  direct.get('jump').emit('click');
  expectFallback(direct);
  direct.get('cell-address').value='D23';
  direct.get('cell-address').emit('keydown',{key:'Enter'});
  expectFallback(direct);

  // In-page navigation from the other good book must clear an already selected value.
  const other=spec.book==='original'?'adjustment':'hold';
  const page=desktopStub(manager[other],script);
  assert.notEqual(page.get('selected-raw').textContent,'—','Other input book should render before switching');
  page.proof(spec.proof);
  expectFallback(page);
}
if(!values['expect-bug']&&!values['expect-refresh-bug']){
  for(const spec of assetCases){
    if(values['expect-download-fallback-bug']){
      assert.throws(()=>verifyUnavailable(spec,app),/Preserve download fallback instead of an address error/);
      console.log('BASELINE REPRO: '+spec.damage+' '+spec.book+' snapshot loses download fallback');
    }else{
      verifyUnavailable(spec,app);
      console.log('PASS: '+spec.damage+' '+spec.book+' snapshot keeps download fallback and no stale cache');
    }
  }
  const valid=desktopStub(manager.hold);
  valid.get('cell-address').value='ZZZ9999999';
  valid.get('jump').emit('click');
  assert.match(valid.get('jump-warning').textContent,/outside the displayed range/,'Good snapshot retains address validation');
  assert.equal(valid.get('selected-cell').textContent,'01_Tracker!E12');
  assert.equal(valid.get('selected-raw').textContent,'OPEN');
  assert.deepEqual(valid.outputs(),held);
  console.log('PASS: bad address on a loaded workbook is still diagnosed without changing HOLD.');
}

if(!values['expect-bug']&&!values['expect-refresh-bug']&&!values['expect-download-fallback-bug']){
  for(const id of liveAmounts)
    assert.equal(coldMarkup.get(id)?.textContent,'—','Uncomputed HTML must not show a live amount: '+id);
  assert.equal(coldMarkup.get('gate-status')?.textContent,'NOT CALCULATED');
  for(const id of ['trace-modeled','trace-hold','proof-current'])assert.equal(coldMarkup.get(id)?.hidden,true,id);
  assert.match(html,/<noscript\b[^>]*>\s*<p\b[^>]*>[^<]*No scenario result is shown/);
  console.log('PASS: initial HTML withholds the nine uncomputed amounts without JavaScript.');

  for(const [proof,cell,raw,file] of [
    ['hold','01_Tracker!E12','OPEN','NovaBite_FDD.xlsx'],
    ['adjustment','Cutoff scenario!D23','26150','NovaBite_Cutoff_Scenario.xlsx'],
  ]){
    const ui=desktopStub(manager[proof],app,null,false); // The model script itself is absent.
    trace(ui,proof,cell);
    assert.equal(ui.get('selected-raw').textContent,raw,'Archived value is not a calculated amount');
    assert.equal(ui.get('workbook-download').href,'../'+file);
    for(const id of liveAmounts)assert.equal(ui.get(id).textContent,'—','Model did not load: '+id);
    assert.equal(ui.get('gate-status').textContent,'SIMULATOR UNAVAILABLE');
    assert.match(ui.get('scenario-note').textContent,/No what-if amounts were calculated/);
    for(const id of labels)assert.equal(ui.get(id).disabled,true,id);
    for(const id of ['trace-modeled','trace-hold','proof-current'])assert.equal(ui.get(id).hidden,true,id);
    console.log('PASS: missing model withholds live amounts and preserves the '+proof+' archive/download.');
  }
}

if(values['self-test']){
  const mutant=app.replace('openLocation(false, restoreScenario(historyState));','openLocation();');
  assert.notEqual(mutant,app,'Back/Forward negative control was not applied');
  for(const [name,run] of tests.slice(0,3))assert.throws(()=>run(mutant),{name:'AssertionError'},name);
  tests[3][1](mutant);
  console.log('PASS: isolated legacy-reset mutation rejected on all three routes, while fresh direct links still work.');
  const staleRefresh=app.replace(/\n  rememberScenario\(\);\n(?=\}\(\)\);)/,'\n');
  assert.notEqual(staleRefresh,app,'Refresh-state negative control was not applied');
  for(const item of refreshCases)assert.throws(()=>verifyRefresh(item,staleRefresh),/Forward must not resurrect pre-refresh what-if/);
  console.log('PASS: isolated stale-refresh mutation rejected for both Adjustment and HOLD.');
  const losesDownloadHint=app.replace(/(function jumpTo\(sheetName, supplied, focus = false\) \{\n)\s*if \(!sheets\.size\) return;[^\n]*\n/,'$1');
  assert.notEqual(losesDownloadHint,app,'Unavailable-snapshot negative control was not applied');
  for(const spec of assetCases){
    assert.throws(()=>verifyUnavailable(spec,losesDownloadHint),/Preserve download fallback instead of an address error/);
  }
  console.log('PASS: isolated lost-download-hint mutation rejected in four snapshot cases.');
}
