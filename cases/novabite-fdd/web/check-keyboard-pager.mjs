#!/usr/bin/env node
/**
 * Offline NovaBite pager keyboard-context gate; no packages or browser launch.
 * The disabled-button focus rule is modeled from Chrome's observed behavior.
 * The production HTML, workbook snapshots and app handlers are executed unchanged.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import vm from 'node:vm';

const {values}=parseArgs({options:{case:{type:'string'},app:{type:'string'},'expect-baseline':{type:'boolean'}}});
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

function desktopStub(query='',code=app,continued=null){
  let focus='';
  let focusedElement=null;
  const events=new Map();
  const navigation=continued??{location:new URL(query||home,home),cursor:0};
  const location=navigation.location;
  const entries=navigation.entries??=[{url:location.href,state:null}];
  class Element {
    constructor(id=''){Object.assign(this,{id,children:[],dataset:{},events:{},attrs:{},tBodies:[],hidden:false,_disabled:false});}
    setAttribute(k,v){this.attrs[k]=v;}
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
    get disabled(){return this._disabled;}
    set disabled(value){this._disabled=value;if(value&&focusedElement===this){focusedElement=null;focus='BODY';}}
    focus(){if(!this.disabled){focusedElement=this;focus=this.id;}}
    emit(k,event={}){return this.events[k]?.({target:this,preventDefault(){},...event});}
  }
  const nodes=new Map([...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>[m[1],new Element(m[1])]));
  function get(k){assert.ok(nodes.has(k),'Unexpected DOM id '+k);return nodes.get(k);}
  for(const id of labels){
    const input=[...html.matchAll(/<input\b[^>]+>/g)].find(m=>fileAttrs(m[0]).id===id)?.[0]??'';
    get(id).checked=/\schecked(?:\s|>)/.test(input);
  }
  const presets=['both','aOnly','missing'].map(k=>Object.assign(new Element(),{dataset:{preset:k},closest:()=>presets.find(p=>p.dataset.preset===k)}));
  const wrappers=new Map(['.lang-group','.sheet-scroll','.workbook-shortcuts'].map(k=>[k,new Element()]));
  const document={
    documentElement:{lang:'en'}, get activeElement(){return focusedElement;},
    getElementById:get, createElement:tag=>Object.assign(new Element(),{tagName:tag.toUpperCase()}),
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
  const window={history,location,addEventListener:(k,v)=>events.set(k,v)};
  const context=vm.createContext({window,history,location,document,URL,URLSearchParams,Intl});
  for(const file of ['workbook-data.js','scenario-workbook-data.js','workbook-format-data.js','excel-display.js','model.js','app.js']){
    vm.runInContext(file==='app.js'?code:read(file),context,{filename:file,timeout:2000});
  }
  return {
    get,history,location,focus:()=>focus,
    reload:()=>desktopStub('',code,navigation),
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

const ui=desktopStub('?workbook=original&sheet=02_TB_GL&cell=B75#workbook');
const status=()=>ui.get('page-status').textContent;
function activate(id){
  const btn=ui.get(id);
  assert.ok(!btn.disabled,'Test must press visible enabled pager control '+id);
  btn.focus();
  btn.emit('click',{detail:0});
  return ui.focus();
}
assert.equal(status(),'Rows 39–76 / 379','Initial exact sheet page around journal header');
assert.equal(ui.get('selected-cell').textContent,'02_TB_GL!B75');
for(let page=3;page<=9;page++){
  assert.equal(activate('next-page'),'next-page','Intermediate Next retains keyboard focus');
  assert.equal(status(),'Rows '+(1+(page-1)*38)+'–'+(page*38)+' / 379');
}
const last=activate('next-page');
assert.equal(status(),'Rows 343–379 / 379');
assert.equal(ui.get('next-page').disabled,true);
assert.equal(ui.get('prev').disabled,false);
assert.equal(ui.get('workbook-select').value,'original');
assert.equal(last,values['expect-baseline']?'BODY':'prev','Final Next transfers focus to enabled Previous');
for(let page=9;page>=2;page--){
  assert.equal(activate('prev'),'prev','Intermediate Previous retains keyboard focus');
  assert.equal(status(),'Rows '+(1+(page-1)*38)+'–'+(page*38)+' / 379');
}
const first=activate('prev');
assert.equal(status(),'Rows 1–38 / 379');
assert.equal(ui.get('prev').disabled,true);
assert.equal(ui.get('next-page').disabled,false);
assert.equal(first,values['expect-baseline']?'BODY':'next-page','First Previous transfers focus to enabled Next');
assert.equal(ui.get('workbook-download').href,'../NovaBite_FDD.xlsx');
console.log(values['expect-baseline']?'BASELINE REPRO: both boundaries lose focus to BODY while opposite button is enabled.'
  :'PASS: both keyboard boundaries retain focus within the pager; intermediate focus and selected workbook stay unchanged.');
