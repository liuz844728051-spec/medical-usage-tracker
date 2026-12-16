const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto').webcrypto;
const root=process.argv[2]||'.';const html=fs.readFileSync(root+'/index.html','utf8'),photoHtml=fs.readFileSync(root+'/for-you/index.html','utf8');
const scripts=s=>[...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);let results=[];
async function check(name,fn){try{await fn();console.log('PASS',name);results.push([name,'PASS']);}catch(e){console.log('FAIL',name,e.message);results.push([name,'FAIL',e.message])}}
function mock({initial={},failWrite=false}={}){
 const els=new Map(),storage=new Map(Object.entries(initial)),alerts=[],downloads=[],listeners={};
 class Element{
  constructor(id=''){this.id=id;this._innerHTML='';this.textContent='';this.value='';this.dataset={};this.validity={badInput:false};this.style={};this.children=[];this.firstElementChild={textContent:''};this.files=[];this.hidden=false;this.disabled=false;this.removed=false;this.events={};this.classes=new Set();this.classList={add:n=>this.classes.add(n),remove:n=>this.classes.delete(n),toggle:(n,on)=>on?this.classes.add(n):this.classes.delete(n)};}
  set innerHTML(v){this._innerHTML=v;if(this.id==='items'){for(const m of v.matchAll(/<input id="([^"]*)" data-id="([^"]*)"[^>]* value="([^"]*)">/g)){let e=get(m[1]);e.dataset.id=m[2];e.value=m[3]}}}
  get innerHTML(){return this._innerHTML}
  addEventListener(n,f){this.events[n]=f}
  remove(){this.removed=true}
  append(...a){this.children.push(...a)}
  replaceChildren(...a){this.children=a}
  setAttribute(k,v){this[k]=v}
  click(){if(this.tag==='a') downloads.push([this.download,this.href]); else if(this.onclick)this.onclick({target:this})}
 }
 function get(id){if(!els.has(id))els.set(id,new Element(id));return els.get(id)}
 function inputList(){return [...get('items').innerHTML.matchAll(/<input id="([^"]*)" data-id="([^"]*)"[^>]* value="([^"]*)">/g)].map(m=>get(m[1]))}
 let fail=failWrite,nextPrompt='custom item',allowConfirm=true;
 class CaptureBlob{constructor(parts,opts){this.content=parts.join('');this.type=opts.type}}
 class MockURL extends URL{static createObjectURL(b){return b.content}static revokeObjectURL(){}}
 const context=vm.createContext({
  console,Date,Number,TextEncoder,crypto,URL:MockURL,URLSearchParams,Blob:CaptureBlob,setTimeout:()=>{},
  DataTransfer:class{constructor(){this.files=[];this.items={add:f=>this.files.push(f)}}},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('synthetic quota');storage.set(k,v)}},
  document:{getElementById:get,querySelectorAll:()=>inputList(),querySelector:s=>get(s),createElement:tag=>Object.assign(new Element(),{tag})},
  alert:s=>alerts.push(s),confirm:()=>allowConfirm,prompt:()=>nextPrompt,location:{href:'https://example.invalid/for-you/',search:''},
  window:{scrollTo:()=>{},addEventListener:(n,f)=>listeners[n]=f}
 });
 const evalIn=s=>vm.runInContext(s,context);
 return {get,storage,alerts,downloads,eval:evalIn,fail:v=>fail=v,confirm:v=>allowConfirm=v,prompt:s=>nextPrompt=s,
   tracker:()=>evalIn(scripts(html)[1]),lock:()=>evalIn(scripts(html)[0]),photo:()=>evalIn(scripts(photoHtml)[0])};
}
const KEY='medical_usage_v1',parse=m=>JSON.parse(m.storage.get(KEY)||'null');
function date(m,s){m.get('date').value=s;m.get('date').events.change()}
function save(m,d,n){date(m,d);m.get('i_base0').value=String(n);m.get('save').onclick()}
function importData(m,obj){return m.get('import').onchange({target:{files:[{text:async()=>JSON.stringify(obj)}],value:'attached'}})}
(async()=>{
 await check('core counts, leap-year date rows and year summaries',()=>{
  const m=mock();m.tracker();save(m,'2024-02-15',3);save(m,'2024-02-16',4);save(m,'2024-01-01',2);
  m.get('month').value='2024-02';m.get('month').events.change();
  assert.equal(m.get('mid').textContent,3);assert.equal(m.get('late').textContent,4);assert.equal(m.get('total').textContent,7);
  assert.equal((m.get('daily').innerHTML.match(/data-day=/g)||[]).length,29);
  assert.equal(m.eval("sum(Object.keys(state.records),'base0')"),9);
  const second=mock({initial:{[KEY]:m.storage.get(KEY)}});second.tracker();date(second,'2024-02-16');assert.equal(second.get('i_base0').value,'4');
  second.get('items').events.click({target:{closest:()=>({dataset:{id:'base0',step:'1'}})}});assert.equal(parse(second).records['2024-02-16'].base0,5);
  second.get('items').events.click({target:{closest:()=>({dataset:{id:'base0',step:'-1'}})}});assert.equal(parse(second).records['2024-02-16'].base0,4);
 });
 await check('lock setup, mismatch and wrong/correct password',async()=>{
  const m=mock();m.lock();const submit=m.get('lockSubmit').events.click; m.get('lockPassword').value='123';await submit();assert(m.get('lockError').textContent);
  m.get('lockPassword').value='synthetic-123456';m.get('lockConfirm').value='wrong';await submit();assert(!m.get('lockScreen').removed);
  m.get('lockConfirm').value='synthetic-123456';await submit();assert(m.get('lockScreen').removed);
  const second=mock({initial:Object.fromEntries(m.storage)});second.lock();second.get('lockPassword').value='wrong';await second.get('lockSubmit').events.click();assert(!second.get('lockScreen').removed);
  second.get('lockPassword').value='synthetic-123456';await second.get('lockSubmit').events.click();assert(second.get('lockScreen').removed)
 });
 await check('valid backup, custom add/rename/delete, clear and restore',async()=>{
  const m=mock();m.tracker();m.get('add').onclick();let data=parse(m),id=data.items.at(-1).id;
  date(m,'2024-02-01');m.get('i_'+id).value='7';m.get('save').onclick();
  m.get('[data-rename="'+id+'"]').value='renamed';m.get('custom').onclick({target:{dataset:{update:id}}});assert.equal(parse(m).items.at(-1).name,'renamed');
  m.get('json').onclick();const backup=JSON.parse(m.downloads[0][1]);
  m.get('clear').onclick();assert.deepEqual(parse(m).records,{});
  await importData(m,backup);assert.equal(parse(m).records['2024-02-01'][id],7);
  m.get('custom').onclick({target:{dataset:{remove:id}}});assert(!parse(m).items.some(x=>x.id===id));assert.equal(parse(m).records['2024-02-01'][id],undefined)
 });
 await check('reject malformed backup atomically (injection & invalid data)',async()=>{
  const m=mock();m.tracker();save(m,'2024-02-01',5);const before=m.storage.get(KEY),items=parse(m).items;
  const bads=['<img src=x onerror=window.synthetic=1>',-1,1.5,1e30,null,'1',{},true];
  for(const n of bads){await importData(m,{items,records:{'2024-02-01':{base0:n}}});assert.equal(m.storage.get(KEY),before,'bad data overwritten valid data')}
  for(const obj of [{items,records:{'2024-02-31':{base0:1}}},{items,records:{'2024-02-01':{unknown:1}}},{items:[...items,items[0]],records:{}},{items:[{id:'__proto__',name:'synthetic'}],records:{}},{items:[{id:'toString',name:'synthetic'}],records:{}}]){
   await importData(m,obj);assert.equal(m.storage.get(KEY),before)
  }
  assert(!m.get('daily').innerHTML.includes('onerror='));
 });
 await check('missing date, fractional quantity, negative, badInput and safe integers',()=>{
  const m=mock();m.tracker();save(m,'2024-02-01',5);const before=m.storage.get(KEY);
  save(m,'',7);assert.equal(m.storage.get(KEY),before);
  for(const n of [2.5,-1,1e30]){save(m,'2024-02-01',n);assert.equal(m.storage.get(KEY),before)}
  date(m,'2024-02-01');m.get('i_base0').value='';m.get('i_base0').validity.badInput=true;m.get('save').onclick();assert.equal(m.storage.get(KEY),before)
 });
 await check('backup malformed preexisting storage is retained until explicit valid restore',async()=>{
  const invalid='{"items":[],"records":{"2024-02-01":{"oops":"<img>"}}}';const m=mock({initial:{[KEY]:invalid}});m.tracker();
  assert.equal(m.get('storageWarning').hidden,false);m.get('json').onclick();assert.equal(m.downloads[0][1],invalid);
  m.get('add').onclick();assert.equal(m.storage.get(KEY),invalid);
  await importData(m,{items:[{id:'custom1',name:'a'}],records:{'2024-02-01':{custom1:3}}});assert.equal(parse(m).records['2024-02-01'].custom1,3);assert(m.get('storageWarning').hidden)
 });
 await check('storage quota failure does not mutate persisted or in-memory state',()=>{
  const m=mock();m.tracker();save(m,'2024-02-01',5);const before=m.storage.get(KEY);m.fail(true);
  save(m,'2024-02-01',7);assert.equal(m.storage.get(KEY),before);assert.equal(m.eval("state.records['2024-02-01'].base0"),5)
 });
 await check('CSV formula-capable custom labels are neutralized',async()=>{
  const m=mock();m.tracker();await importData(m,{items:[{id:'custom1',name:'=1+1'},{id:'custom2',name:'  @SUM(A1)'},{id:'custom3',name:'normal, "name"'}],records:{'2024-02-01':{custom1:2}}});
  date(m,'2024-02-01');m.get('csv').onclick();const content=m.downloads[0][1];
  assert(content.includes('"\'=1+1"'));assert(content.includes('"\'  @SUM(A1)"'));assert(content.includes('"normal, ""name"""'));assert(content.includes('"2024-02-01","2"'));
 });
 await check('photo filtering, size limit, remove and mocked submit handler',()=>{
  const m=mock();m.photo();const picker=m.get('picker'),send=m.get('send'),form=m.get('photoform');
  picker.files=[{name:'synthetic.png',type:'image/png',size:100},{name:'bad.txt',type:'text/plain',size:100}];picker.onchange();
  assert.equal(m.get('files').children.length,1);assert(!send.disabled);assert(m.get('error').textContent);
  picker.files=[{name:'big.png',type:'image/png',size:10*1024*1024}];picker.onchange();assert(send.disabled);
  m.get('files').children.at(-1).children.at(-1).onclick();assert(!send.disabled);
  let prevented=false;form.events.submit({preventDefault:()=>prevented=true});assert(!prevented);assert(send.disabled);
  assert(m.get('attachments').children.length===1);assert(m.get('attachments').children[0].files[0].name==='synthetic.png');
  picker.files=[{name:'synthetic.heif',type:'',size:100}];picker.onchange();assert.equal(m.get('files').children.length,2);
 });
 await check('explicit non-image HEIC MIME rejected',()=>{
  const m=mock();m.photo();let picker=m.get('picker');picker.files=[{name:'bad.heic',type:'text/html',size:100}];picker.onchange();assert(m.get('send').disabled);assert.equal(m.get('files').children.length,0)
 });
 console.log(JSON.stringify(results));process.exitCode=results.some(r=>r[1]==='FAIL')?1:0;
})();
