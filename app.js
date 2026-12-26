const KEY='invoice-match-v1',APP='invoice-match-project',FIELDS=['po','receipt','invoice'];
const TEMPLATES={po:'po,supplier,sku,description,qty,price,freight,currency\nPO-1001,Northline Supply,PK-100,Packing tape,144,2.10,0,USD\n',receipt:'po,sku,qty\nPO-1001,PK-100,144\n',invoice:'invoice,po,sku,qty,price,freight,tax,currency\nINV-501,PO-1001,PK-100,144,2.10,0,0,USD\n'};
const SAMPLE={"po":"po,supplier,sku,description,qty,price,currency\r\nPO-1001,Northline Supply,PK-100,Packing tape,144,2.10,USD\r\nPO-1001,Northline Supply,BX-210,Medium box,1000,0.74,USD\r\nPO-1002,Metro Print,LB-050,Thermal labels,120,6.40,USD\r\nPO-1003,Safeco Goods,GL-330,Work gloves,96,3.25,USD\r\n","receipt":"po,sku,qty\nPO-1001,PK-100,144\nPO-1001,BX-210,950\nPO-1002,LB-050,120\nPO-1003,GL-330,96\n","invoice":"invoice,po,sku,qty,price,currency\r\nNS-881,PO-1001,PK-100,144,2.10,USD\r\nNS-881,PO-1001,BX-210,1000,0.74,USD\r\nMP-204,PO-1002,LB-050,120,6.85,USD\r\nSG-77,PO-1003,GL-330,48,3.25,USD\r\nSG-77,PO-1003,GL-330,48,3.25,USD\r\n"};
let result=null;
const state=()=>({app:APP,po:$('poText').value,receipt:$('receiptText').value,invoice:$('invoiceText').value,pct:$('pct').value,amt:$('amt').value,tax:$('tax').value});
function fill(d){FIELDS.forEach(k=>$(k+'Text').value=str(d&&d[k]));$('pct').value=str(d&&d.pct,12)||'0';$('amt').value=str(d&&d.amt,12)||'0';$('tax').value=str(d&&d.tax,12);compute()}
function compute(){
  const s=state();store.set(KEY,s);
  result=Match.match(s.po,s.receipt,s.invoice,{pct:s.pct,amt:s.amt,tax:s.tax});render();
}
const amount=(n,c)=>(c||'Unspecified')+' '+Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const shownAmount=(n,c)=>el('div',{class:'amount'},el('span',{class:'sub'},c||'Unspecified'),el('span',{class:'value'},Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})));
const badge=bad=>el('span',{class:'status '+(bad?'bad':'ok')},bad||'No mismatch found');
function render(){
  const r=result;
  showErrors('problems',r.errors);
  $('kpis').replaceChildren(kpi('Invoice groups',fmt(r.invoices.length)),kpi('Groups to review',fmt(r.invoices.filter(v=>v.issues).length)),kpi('Total billed by currency',r.totals.map(t=>amount(t.billed,t.currency)).join(' / ')||'0.00'),kpi('Difference by currency',r.totals.map(t=>amount(t.held,t.currency)).join(' / ')||'0.00'));
  replaceContent('invRows',(r.invoices.length?pageRows('invRows',[...r.invoices].sort((a,b)=>b.held-a.held||b.issues-a.issues),render).map(v=>el('tr',null,el('td',null,el('strong',null,v.invoice),el('div',{class:'sub'},v.supplier),...v.notes.map(n=>el('div',{class:'sub'},n[1]))),el('td',null,el('span',{class:'status '+(v.issues?'bad':'ok')},v.issues?v.issues-(v.notes.length?1:0)>0?`Hold: ${v.issues-(v.notes.length?1:0)} of ${v.lines} line${v.lines===1?'':'s'}`:'Hold: check charges':r.errors.length?'Review input errors':'No mismatch found')),el('td',{class:'n'},shownAmount(v.billed,v.currency)),el('td',{class:'n'},shownAmount(v.held,v.currency)))):[emptyRow(4,'Add invoices on the Data tab, or load the sample data.')]));
  const lines=r.lines.filter(l=>!$('onlyBad').checked||l.issues.length);
  replaceContent('lineRows',(lines.length?pageRows('lineRows',lines,render).map(l=>el('tr',null,el('td',null,el('strong',null,l.invoice),el('div',null,l.sku),el('div',{class:'sub'},`${l.po}, ${fmt(l.qty)} at ${amount(l.price,l.currency).replace(/\.00$/,'')}`)),el('td',null,...(l.issues.length?l.issues.map(i=>el('div',null,badge(i[0]),el('div',{class:'sub'},i[1]))):[badge()])),el('td',{class:'n'},shownAmount(l.billed,l.currency)),el('td',{class:'n'},shownAmount(l.supported,l.currency)))):[emptyRow(4,r.lines.length?'No problem lines.':'No invoice lines yet.')]));
  replaceContent('openRows',(r.unbilled.length?pageRows('openRows',r.unbilled,render).map(u=>el('tr',null,el('td',null,u.po),el('td',null,u.sku),el('td',{class:'n'},fmt(u.qty)),el('td',{class:'n'},shownAmount(Common.moneyProduct(u.qty,u.price),u.currency)))):[emptyRow(4,'Nothing waiting on an invoice.')]));
  $('csvBtn').disabled=!r.lines.length;
}
const showTab=tabs();
sources(FIELDS,TEMPLATES,compute);
project(APP,state,d=>{fill(d);showTab('resultTab')});
$('pct').oninput=$('amt').oninput=$('tax').oninput=compute;$('onlyBad').onchange=render;
$('runBtn').onclick=()=>{compute();showTab('resultTab');window.scrollTo(0,0)};
$('sampleBtn').onclick=()=>{if(FIELDS.some(k=>$(k+'Text').value.trim())&&!confirm('Replace your data with the samples?'))return;fill(SAMPLE);showTab('resultTab');window.scrollTo(0,0);toast('Sample data loaded. All names and numbers are made up.')};
$('csvBtn').onclick=()=>download('invoice-check.csv',Match.exportLines(result));
$('printBtn').onclick=()=>window.print();
$('newBtn').onclick=()=>{if(confirm('Clear all data from this browser?'))fill(null)};
fill(store.get(KEY));

window.addEventListener('beforeprint',()=>{printAllRows=true;render()});
window.addEventListener('afterprint',()=>{printAllRows=false;render()});
