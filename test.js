const assert=require('assert'),M=require('./logic.js');
const po='po,supplier,sku,qty,price\nPO-1,Acme,A,100,2.00\nPO-1,Acme,B,10,5.00\nPO-2,Acme,C,5,1.00';
const rc='po,sku,qty\nPO-1,A,60\nPO-1,A,40\nPO-1,B,8\nPO-2,C,5';
const run=(inv,tol)=>M.match(po,rc,'invoice,po,sku,qty,price\n'+inv,tol);
const names=l=>l.issues.map(i=>i[0]);
let r=run('I1,PO-1,A,100,2.00');assert.deepStrictEqual(names(r.lines[0]),[]);assert.strictEqual(r.lines[0].supported,200);assert.strictEqual(r.invoices[0].held,0);
r=run('I1,PO-1,A,100,2.10');assert.deepStrictEqual(names(r.lines[0]),['Price high']);assert.strictEqual(r.lines[0].difference,10);
assert.deepStrictEqual(names(run('I1,PO-1,A,100,2.02',{pct:2}).lines[0]),[],'within percent tolerance');
assert.strictEqual(run('I1,PO-1,A,100,2.02',{pct:2}).lines[0].supported,202);
r=run('I1,PO-1,B,10,5');assert.deepStrictEqual(names(r.lines[0]),['Over received']);assert.strictEqual(r.lines[0].supported,40);
r=run('I1,PO-1,A,60,2\nI2,PO-1,A,60,2');assert.deepStrictEqual(names(r.lines[1]),['Over received','Over ordered']);assert.strictEqual(r.lines[1].supported,80);
r=run('I-1,PO-1,A,50,2\ni1,po1,a,50,2');assert.deepStrictEqual(names(r.lines[1]),['Duplicate']);assert.strictEqual(r.lines[1].supported,0);
assert.deepStrictEqual(names(run('I1,PO-9,A,1,2').lines[0]),['No PO line']);
assert.deepStrictEqual(names(M.match(po,'','invoice,po,sku,qty,price\nI1,PO-1,A,1,2').lines[0]),['Not received']);
assert.strictEqual(run('I1,PO-1,A,40,2').unbilled.find(u=>u.sku==='A').qty,60);
r=run('I1,PO-1,A,x,2\n,PO-1,A,1,2');assert.strictEqual(r.lines.length,0);assert.strictEqual(r.errors.length,2);
assert(M.match('foo,bar\n1,2','','').errors[0].includes('missing column'));
assert.strictEqual(M.match('','','').lines.length,0);
assert(M.exportLines(run('=1+1,PO-1,A,1,2')).includes("'=1+1"));
/* credits and returns */
r=run('I1,PO-1,B,10,5\nCM1,PO-1,B,-2,5');assert.strictEqual(r.invoices.reduce((a,v)=>a+v.held,0),0,'credit cancels the over-billing');assert.strictEqual(r.lines[1].supported,0);
r=run('CM1,PO-1,A,-10,2\nI1,PO-1,A,100,2');assert.strictEqual(r.lines[0].supported,-20,'credit listed first still nets');
assert.deepStrictEqual(names(run('CM1,PO-1,A,-1,2').lines[0]),['Credit too big']);
assert.deepStrictEqual(names(M.match(po,rc+'\nPO-1,A,-10','invoice,po,sku,qty,price\nI1,PO-1,A,100,2').lines[0]),['Over received']);
/* freight, tax, currency */
const po2='po,sku,qty,price,freight,currency\nPO-1,A,10,2,15,USD';
r=M.match(po2,'po,sku,qty\nPO-1,A,10','invoice,po,sku,qty,price,freight,tax,currency\nI1,PO-1,A,10,2,25,3,usd',{tax:8});
assert.deepStrictEqual(r.invoices[0].notes.map(n=>n[0]),['Freight high','Tax high']);assert.strictEqual(r.invoices[0].billed,48);assert.strictEqual(r.invoices[0].held,11.4);assert.strictEqual(r.invoices[0].issues,1+0);
assert.deepStrictEqual(names(M.match(po2,'po,sku,qty\nPO-1,A,10','invoice,po,sku,qty,price,currency\nI1,PO-1,A,10,2,CAD').lines[0]),['Currency']);
assert.strictEqual(run('I1,PO-1,A,100,2').invoices[0].notes.length,0);


// Regression coverage added during the release review.
const Common=require('./common.js');
let regressionCases=0;
function regression(name,fn){try{fn();regressionCases++}catch(e){e.message=name+': '+e.message;throw e}}
const aliases={name:['name','description'],qty:['qty','quantity'],price:['price','unitprice']};
regression('quoted delimiters, escaped quotes, BOM, CRLF and blank rows',()=>{
  assert.deepStrictEqual(Common.parseCSV('\uFEFF\r\nname,qty\r\n"Tape, 2"" wide",2\r\n\r\n'),[['name','qty'],['Tape, 2" wide','2']]);
});
regression('semicolon and quoted commas',()=>assert.deepStrictEqual(Common.parseCSV('name;price\r\n"Box, large";"$1,234.50"'),[['name','price'],['Box, large','$1,234.50']]));
regression('tabs inside quotes do not affect delimiter detection',()=>assert.deepStrictEqual(Common.parseCSV('"na\tme",qty\nX,2'),[['na\tme','qty'],['X','2']]));
regression('tab-separated files',()=>assert.strictEqual(Common.records('name\tqty\r\nBox\t3',aliases).records[0].qty,'3'));
regression('multiline fields retain physical row numbers',()=>assert.strictEqual(Common.records('name,qty\r\n"two\r\nlines",2\r\n\r\nX,3',aliases).records[1].line,5));
regression('duplicate headers fail instead of overwriting',()=>assert.match(Common.records('name,qty,quantity\nA,1,9',aliases).error,/column 3.*duplicate/));
regression('duplicate unknown and blank headers are diagnosed',()=>{assert.match(Common.records('name,extra,EXTRA\nA,1,2',aliases).error,/duplicate/);assert.match(Common.records('name,,qty\nA,x,1',aliases).error,/blank header/)});
regression('wrong row widths and malformed quotes are diagnosed',()=>{
  assert.match(Common.records('name,qty\nA,1,2',aliases).error,/Row 2, column 3/);
  assert.match(Common.records('name,qty\nA',aliases).error,/Row 2, column 2/);
  assert.match(Common.records('name,qty\n"A,1',aliases).error,/closing quote/);
  assert.match(Common.records('name,qty\n"A"x,1',aliases).error,/closing quote/);
});
regression('blank input and header-only input',()=>{assert.strictEqual(Common.parseCSV('').length,0);assert(Common.records('name,qty',aliases).error)});
regression('currency symbols and grouped thousands',()=>{
  assert.strictEqual(Common.num('$1,234,567.89'),1234567.89);assert.strictEqual(Common.num('1 234.50'),1234.5);assert.strictEqual(Common.num('£2.50'),2.5);assert.strictEqual(Common.num('1\u00a0234.50'),1234.5);
});
regression('accounting negatives',()=>{assert.strictEqual(Common.num('($1,234.50)'),-1234.5);assert.strictEqual(Common.num('(2.005)'),-2.005)});
regression('blank and invalid numeric formats stay distinct from zero',()=>{
  assert.strictEqual(Common.num(''),null);assert.strictEqual(Common.num('0'),0);
  for(const x of ['1,00','1,2345','1,23,456','1.234,50','0x10','1e8','Infinity','(-1)'])assert(Number.isNaN(Common.num(x)),x);
  assert(Common.issue('','qty',0,100,true));
});
regression('decimal money rounding is symmetric',()=>{
  assert.strictEqual(Common.round(1.005),1.01);assert.strictEqual(Common.round(-1.005),-1.01);assert.strictEqual(Common.round(2.675),2.68);
  assert.strictEqual(Common.moneyProduct(1.005,1),1.01);assert.strictEqual(Common.moneyProduct(-1,.005),-.01);assert.strictEqual(Common.moneyProduct(.1,.05),.01);assert.strictEqual(Common.round(Infinity),Infinity);
});
regression('spreadsheet formulas with leading spaces are neutralized',()=>{
  for(const x of ['=1+1','  =HYPERLINK("x")','\t@SUM(1)',' +cmd'])assert(Common.csvCell(x).startsWith("'")||Common.csvCell(x).startsWith('"\''));
  assert.strictEqual(Common.csvCell(-2.5),'-2.5');assert(Common.toCSV([['a','b']]).endsWith('\r\n'));
});
regression('oversized text fails explicitly',()=>assert.match(Common.records('x'.repeat(Common.MAX_TEXT+1),aliases).error,/5 MiB/));
regression('malformed imports do not pollute object prototypes',()=>{
  const x=Common.records('__proto__,name,qty\nattack,A,1',aliases);assert.strictEqual(x.records[0].name,'A');assert.strictEqual({}.attack,undefined);
});
regression('keyboard tabs, panel labels and safe text rendering',()=>{
  const vm=require('vm'),nodes={};
  class Element{
    constructor(){this.attrs={};this.children=[];this.dataset={}}
    setAttribute(k,v){this.attrs[k]=String(v)}
    append(...kids){this.children.push(...kids)}
    focus(){doc.activeElement=this}
    set innerHTML(v){throw new Error('HTML injection sink used')}
  }
  const buttons=[new Element(),new Element()];buttons.forEach((b,i)=>{b.dataset.tab='p'+i;nodes['p'+i]=new Element()});
  const doc={activeElement:null,getElementById:id=>nodes[id],querySelectorAll:q=>q==='[role=tab]'?buttons:[],createElement:()=>new Element()};
  const context={document:doc,console,setTimeout,clearTimeout};vm.createContext(context);vm.runInContext(require('fs').readFileSync(require('path').join(__dirname,'ui.js'),'utf8'),context);
  const show=context.tabs();assert.strictEqual(buttons[0].attrs['aria-controls'],'p0');assert.strictEqual(nodes.p0.attrs['aria-labelledby'],'sectionTab0');
  let prevented=false;buttons[0].onkeydown({key:'ArrowRight',preventDefault(){prevented=true}});assert(prevented);assert.strictEqual(doc.activeElement,buttons[1]);assert(nodes.p0.hidden);
  buttons[1].onkeydown({key:'Home',preventDefault(){}});assert.strictEqual(doc.activeElement,buttons[0]);
  buttons[0].onkeydown({key:'End',preventDefault(){}});assert.strictEqual(doc.activeElement,buttons[1]);
  show('p0');assert.strictEqual(doc.activeElement,buttons[0]);
  const malicious='<img src=x onerror="throw 1">';assert.strictEqual(context.el('div',null,malicious).children[0],malicious);
});

regression('required quantity and price cannot be blank',()=>{
  assert.strictEqual(M.read('invoice','invoice,po,sku,qty,price\nI,P,A,,2').rows.length,0);
  assert.match(M.read('po','po,sku,qty,price\nP,A,1,').errors[0],/row 2.*price/);
});
regression('semicolon credit memo and exact line money',()=>{
  const a='po;sku;qty;price\nP;A;2;1.005',b='po;sku;qty\nP;A;2';
  const z=M.match(a,b,'invoice;po;sku;qty;price\nI;P;A;2;1.005\nC;P;A;(1);1.005');
  assert.strictEqual(z.lines[0].billed,2.01);assert.strictEqual(z.lines[1].billed,-1.01);assert.strictEqual(z.lines[1].supported,-1.01);
});
regression('blank PO freight allowance actually means zero',()=>{
  const z=M.match('po,sku,qty,price,freight\nP,A,1,2,0','po,sku,qty\nP,A,1','invoice,po,sku,qty,price,freight\nI,P,A,1,2,10');assert.strictEqual(z.invoices[0].held,10);assert(z.invoices[0].notes.some(n=>n[0]==='Freight high'));
});
regression('freight allowance is consumed only as billed',()=>{
  const z=M.match('po,sku,qty,price,freight\nP,A,3,2,10','po,sku,qty\nP,A,3','invoice,po,sku,qty,price,freight\nI1,P,A,1,2,4\nI2,P,A,1,2,6\nI3,P,A,1,2,1');
  assert.deepStrictEqual(z.invoices.map(v=>v.held),[0,0,1]);
});
regression('unverified charges require review',()=>{
  const z=run('I1,PO-1,A,1,2');assert.strictEqual(z.invoices[0].held,0);
  const t=M.match(po,rc,'invoice,po,sku,qty,price,freight,tax\nI1,PO-1,A,1,2,5,1');assert.strictEqual(t.invoices[0].held,6);assert.strictEqual(t.invoices[0].notes.length,2);
});
regression('tax and currency-mismatched charges cannot bypass goods holds',()=>{
  let z=M.match('po,sku,qty,price,freight,currency\nP,A,2,10,5,USD','po,sku,qty\nP,A,1','invoice,po,sku,qty,price,tax,currency\nI,P,A,2,10,2,USD',{tax:10});assert.strictEqual(z.invoices[0].supported,11);assert.strictEqual(z.invoices[0].held,11);
  z=M.match('po,sku,qty,price,freight,currency\nP,A,2,10,5,USD','po,sku,qty\nP,A,2','invoice,po,sku,qty,price,tax,freight,currency\nI,P,A,2,10,2,5,CAD',{tax:10});assert.strictEqual(z.invoices[0].supported,0);assert.strictEqual(z.invoices[0].held,27);
});
regression('currencies have separate totals and missing currency is flagged',()=>{
  const z=M.match('po,sku,qty,price,currency\nP,A,2,10,USD\nQ,B,2,10,CAD','po,sku,qty\nP,A,2\nQ,B,2','invoice,po,sku,qty,price,currency\nI,P,A,1,10,USD\nJ,Q,B,1,10,CAD');assert.strictEqual(z.totals.length,2);assert.deepStrictEqual(z.totals.map(t=>t.billed),[10,10]);
  assert(M.match('po,sku,qty,price,currency\nP,A,1,2,USD','po,sku,qty\nP,A,1','invoice,po,sku,qty,price\nI,P,A,1,2').lines[0].issues.some(i=>i[0]==='Currency missing'));
});
regression('mixed currency invoice numbers require review',()=>{
  const z=M.match('po,sku,qty,price,currency\nP,A,1,2,USD\nQ,B,1,2,CAD','po,sku,qty\nP,A,1\nQ,B,1','invoice,po,sku,qty,price,currency\nI,P,A,1,2,USD\nI,Q,B,1,2,CAD');assert(z.invoices.every(v=>v.notes.some(n=>n[0]==='Mixed currency')));
});
regression('supplier mismatch and ambiguous PO do not support payment',()=>{
  let z=M.match(po,rc,'invoice,po,sku,qty,price,supplier\nI,PO-1,A,1,2,Other');assert.strictEqual(z.lines[0].supported,0);assert(z.lines[0].issues.some(i=>i[0]==='Supplier'));
  z=M.match(po+'\nPO-1,Acme,A,1,3',rc,'invoice,po,sku,qty,price\nI,PO-1,A,1,2');assert.strictEqual(z.lines[0].supported,0);assert(z.errors.length);
});
regression('credits reverse original supported prices and stay bounded',()=>{
  let z=run('I1,PO-1,A,10,3\nC1,PO-1,A,-10,3');assert.strictEqual(z.lines[1].supported,-20);assert.strictEqual(z.invoices.reduce((a,v)=>a+v.held,0),0);
  z=run('I1,PO-1,A,10,2\nC1,PO-1,A,-10,3');assert.strictEqual(z.lines[1].supported,0);assert(z.lines[1].issues.some(i=>i[0]==='Credit price'));
  z=M.match('po,sku,qty,price\nP,A,3,.335','po,sku,qty\nP,A,3','invoice,po,sku,qty,price\nI,P,A,3,.335\nC1,P,A,-1,.335\nC2,P,A,-1,.335\nC3,P,A,-1,.335');assert.strictEqual(Common.round(z.lines.reduce((a,l)=>a+l.supported,0)),0);
});
regression('freight and tax credits reverse only prior supported charges',()=>{
  const z=M.match('po,sku,qty,price,freight\nP,A,2,10,5','po,sku,qty\nP,A,2','invoice,po,sku,qty,price,freight,tax\nI,P,A,2,10,5,2\nC,P,A,-2,10,-5,-2',{tax:10});assert.strictEqual(z.invoices[1].supported,-27);assert.strictEqual(z.invoices[1].held,0);
});
regression('identifier punctuation and non-Latin SKUs are retained',()=>{
  const z=M.match('po,sku,qty,price\nP,A/B,1,2\nP,部品,1,3','po,sku,qty\nP,A/B,1\nP,部品,1','invoice,po,sku,qty,price\nI,P,AB,1,2\nJ,P,部品,1,3');assert.strictEqual(z.lines[0].supported,0);assert.strictEqual(z.lines[1].supported,3);
});
regression('over 5000 rows are not silently truncated',()=>{
  const n=5001,z=M.match('po,sku,qty,price\nP,A,'+n+',1','po,sku,qty\nP,A,'+n,'invoice,po,sku,qty,price\n'+Array.from({length:n},(_,i)=>'I'+i+',P,A,1,1').join('\n'));assert.strictEqual(z.lines.length,n);assert.strictEqual(z.errors.length,0);
});
regression('unsafe totals and invalid tolerances do not produce amounts',()=>{
  assert(M.read('po','po,sku,qty,price\nP,A,1000000000,1000000000').errors.length);
  const z=run('I1,PO-1,A,1,2',{pct:'bad'});assert.strictEqual(z.lines.length,0);assert(z.errors.length);
});
regression('export includes currency, charges and validation warnings',()=>{
  const z=M.match(po,rc,'invoice,po,sku,qty,price,tax\nI,PO-1,A,1,2,1\nJ,PO-1,A,,2,');const csv=M.exportLines(z);assert(csv.includes('Currency'));assert(csv.includes('Invoice total'));assert(csv.includes('Tax not checked')||csv.includes('Enter the expected'));assert(csv.includes('Validation warning'));
});



regression('saved projects reject wrong field types and preserve long data',()=>{
  const vm=require('vm'),ctx={document:{querySelectorAll:()=>[]}};vm.createContext(ctx);vm.runInContext(require('fs').readFileSync(require('path').join(__dirname,'ui.js'),'utf8'),ctx);
  const expected={app:'test',po:'',services:[]};assert(ctx.validProject({app:'test',po:'x'.repeat(500001),services:[{price:'1',taxable:false}]},expected));
  assert(!ctx.validProject({app:'test',po:1,services:[]},expected));assert(!ctx.validProject({app:'test',po:'',services:[null]},expected));assert(!ctx.validProject({app:'other',po:'',services:[]},expected));
  assert.strictEqual(vm.runInContext('str('+JSON.stringify('x'.repeat(500001))+')',ctx).length,500001);
});
regression('money differences preserve half cents after subtraction and division',()=>{
  assert.strictEqual(Common.moneyDelta([1.01],1,[1.015],1,1),.01);assert.strictEqual(Common.moneyDelta([1.015],1,[1.01],1,1),-.01);assert.strictEqual(Common.moneyDelta([10.1],10,[10.15],10,1),.01);
});
regression('numeric underflow is not accepted as zero',()=>assert(Number.isNaN(Common.num('0.'+'0'.repeat(400)+'1'))));
regression('table pagination retains all rows for printing',()=>{
  const vm=require('vm'),node={closest:()=>null},ctx={document:{querySelectorAll:()=>[],getElementById:()=>node}};vm.createContext(ctx);vm.runInContext(require('fs').readFileSync(require('path').join(__dirname,'ui.js'),'utf8'),ctx);
  const rows=Array.from({length:201},(_,i)=>i);assert.strictEqual(ctx.pageRows('rows',rows,()=>{}).length,100);ctx.lastTablePage('rows',201);assert.strictEqual(ctx.pageRows('rows',rows,()=>{})[0],200);
  vm.runInContext('printAllRows=true',ctx);assert.strictEqual(ctx.pageRows('rows',rows,()=>{}).length,201);
});
async function clipboardChecks(){
  const vm=require('vm'),nodes={},body={children:[],append(n){this.children.push(n)}};
  class Node{
    constructor(tag){this.tag=tag;this.attrs={};this.children=[]}
    setAttribute(k,v){this.attrs[k]=v;if(k==='id')nodes[v]=this}
    append(...kids){this.children.push(...kids);if(this.tag==='textarea')this.value=kids.join('')}
    focus(){doc.activeElement=this}select(){this.selected=true}showModal(){this.open=true}close(){this.open=false}remove(){body.children=body.children.filter(n=>n!==this)}addEventListener(k,fn){(this.events??={})[k]=fn}
  }
  const doc={activeElement:null,querySelectorAll:()=>[],getElementById:id=>nodes[id],createElement:tag=>new Node(tag),body,execCommand:()=>false};nodes.toast=new Node('div');
  const ctx={document:doc,navigator:{clipboard:{writeText:()=>Promise.reject(Error('blocked'))}},setTimeout:()=>0,clearTimeout(){}};vm.createContext(ctx);vm.runInContext(require('fs').readFileSync(require('path').join(__dirname,'ui.js'),'utf8'),ctx);
  const target=new Node('button');await ctx.copyText('Quote\nTotal: $10.00',target);assert.strictEqual(body.children.length,1);const dialog=body.children[0],area=dialog.children.find(n=>n.tag==='textarea');assert(dialog.open);assert(area.selected);assert(area.value.includes('Total: $10.00'));dialog.children.find(n=>n.tag==='button').events.click();assert.strictEqual(doc.activeElement,target);
  body.children=[];ctx.navigator.clipboard=undefined;await ctx.copyText('No API');assert.strictEqual(body.children.length,1);
  body.children=[];ctx.navigator.clipboard={writeText:()=>Promise.resolve()};await ctx.copyText('Copy succeeds');assert.strictEqual(body.children.length,0);
  regressionCases++;
}


regression('storage failure is visible and does not repeatedly add banners',()=>{
  const vm=require('vm'),nodes={},main={children:[],prepend(n){this.children.unshift(n)}};
  class Node{constructor(){this.children=[]}setAttribute(k,v){if(k==='id')nodes[v]=this}append(...kids){this.children.push(...kids)}}
  const ctx={document:{querySelectorAll:()=>[],querySelector:()=>main,getElementById:id=>nodes[id],createElement:()=>new Node()},localStorage:{getItem(){throw Error('blocked')},setItem(){throw Error('full')}}};
  vm.createContext(ctx);vm.runInContext(require('fs').readFileSync(require('path').join(__dirname,'ui.js'),'utf8'),ctx);vm.runInContext("store.get('x');store.set('x',{});store.set('x',{})",ctx);
  assert.strictEqual(main.children.length,1);assert(main.children[0].children[0].includes('Save project'));
});
regression('file-size and read failures have clear messages',()=>{
  const vm=require('vm'),toastNode={},ctx={document:{querySelectorAll:()=>[],getElementById:()=>toastNode},Common,setTimeout:()=>0,clearTimeout(){}};let read=false;
  ctx.FileReader=class{readAsText(){read=true;this.onerror()}};
  vm.createContext(ctx);vm.runInContext(require('fs').readFileSync(require('path').join(__dirname,'ui.js'),'utf8'),ctx);
  const input={files:[{size:Common.MAX_TEXT+1}],value:'file'};ctx.readFile(input,()=>assert.fail());assert(!read);assert.strictEqual(input.value,'');assert(toastNode.textContent.includes('5 MiB'));
  ctx.readFile({files:[{size:1}],value:'file'},()=>assert.fail());assert(read);assert(toastNode.textContent.includes('could not be read'));
});


regression('large repeated billings and credits retain every supported amount',()=>{
  const count=12000,positive=Array.from({length:count},(_,i)=>'I'+i+',P,A,1,1'),negative=Array.from({length:count},(_,i)=>'C'+i+',P,A,-1,1');
  const z=M.match('po,sku,qty,price\nP,A,'+count+',1','po,sku,qty\nP,A,'+count,'invoice,po,sku,qty,price\n'+positive.concat(negative).join('\n'));
  assert.strictEqual(z.lines.length,count*2);assert.strictEqual(Common.round(z.lines.reduce((a,l)=>a+l.supported,0)),0);assert.strictEqual(z.errors.length,0);
});

regression('finite numeric values remain valid independently of text notation',()=>{assert.strictEqual(Common.num(.0000001),.0000001);assert(Number.isNaN(Common.num(Infinity)))});
clipboardChecks().then(()=>console.log('all tests passed ('+regressionCases+' regression cases plus original cases)'),e=>{console.error(e);process.exitCode=1});
