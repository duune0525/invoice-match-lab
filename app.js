const KEY='invoice-match-v1',APP='invoice-match-project',FIELDS=['po','receipt','invoice'];
const TEMPLATES={po:'po,supplier,sku,description,qty,price\nPO-1001,Northline Supply,PK-100,Packing tape,144,2.10\n',receipt:'po,sku,qty\nPO-1001,PK-100,144\n',invoice:'invoice,po,sku,qty,price\nINV-501,PO-1001,PK-100,144,2.10\n'};
const SAMPLE={po:'po,supplier,sku,description,qty,price\nPO-1001,Northline Supply,PK-100,Packing tape,144,2.10\nPO-1001,Northline Supply,BX-210,Medium box,1000,0.74\nPO-1002,Metro Print,LB-050,Thermal labels,120,6.40\nPO-1003,Safeco Goods,GL-330,Work gloves,96,3.25\n',
  receipt:'po,sku,qty\nPO-1001,PK-100,144\nPO-1001,BX-210,950\nPO-1002,LB-050,120\nPO-1003,GL-330,96\n',
  invoice:'invoice,po,sku,qty,price\nNS-881,PO-1001,PK-100,144,2.10\nNS-881,PO-1001,BX-210,1000,0.74\nMP-204,PO-1002,LB-050,120,6.85\nSG-77,PO-1003,GL-330,48,3.25\nSG-77,PO-1003,GL-330,48,3.25\n'};
let result=null;
const state=()=>({app:APP,po:$('poText').value,receipt:$('receiptText').value,invoice:$('invoiceText').value,pct:$('pct').value,amt:$('amt').value});
function fill(d){FIELDS.forEach(k=>$(k+'Text').value=str(d&&d[k]));$('pct').value=str(d&&d.pct,12)||'0';$('amt').value=str(d&&d.amt,12)||'0';compute()}
function compute(){
  const s=state();store.set(KEY,s);
  result=Match.match(s.po,s.receipt,s.invoice,{pct:Common.num(s.pct)||0,amt:Common.num(s.amt)||0});render();
}
const badge=bad=>el('span',{class:'status '+(bad?'bad':'ok')},bad||'Matched');
function render(){
  const r=result,held=r.invoices.reduce((a,v)=>a+v.held,0),billed=r.invoices.reduce((a,v)=>a+v.billed,0);
  $('problems').replaceChildren(...(r.errors.length?[el('div',{class:'note'},`${r.errors.length} thing${r.errors.length===1?'':'s'} to check in the data:`,el('ul',null,...r.errors.slice(0,12).map(e=>el('li',null,e))))]:[]));
  $('kpis').replaceChildren(kpi('Invoices',fmt(r.invoices.length)),kpi('On hold',fmt(r.invoices.filter(v=>v.issues).length)),kpi('Total billed',money(billed)),kpi('Held back',money(held)));
  $('invRows').replaceChildren(...(r.invoices.length?[...r.invoices].sort((a,b)=>b.held-a.held||b.issues-a.issues).map(v=>el('tr',null,el('td',null,el('strong',null,v.invoice),el('div',{class:'sub'},v.supplier)),el('td',null,el('span',{class:'status '+(v.issues?'bad':'ok')},v.issues?`Hold: ${v.issues} of ${v.lines} line${v.lines===1?'':'s'}`:'Ready to approve')),el('td',{class:'n'},money(v.billed)),el('td',{class:'n'},money(v.held)))):[emptyRow(4,'Add invoices on the Data tab, or load the sample data.')]));
  const lines=r.lines.filter(l=>!$('onlyBad').checked||l.issues.length);
  $('lineRows').replaceChildren(...(lines.length?lines.map(l=>el('tr',null,el('td',null,el('strong',null,l.invoice),el('div',null,l.sku),el('div',{class:'sub'},`${l.po}, ${fmt(l.qty)} at ${money(l.price).replace(/\.00$/,'')}`)),el('td',null,...(l.issues.length?l.issues.map(i=>el('div',null,badge(i[0]),el('div',{class:'sub'},i[1]))):[badge()])),el('td',{class:'n'},money(l.billed)),el('td',{class:'n'},money(l.supported)))):[emptyRow(4,r.lines.length?'No problem lines.':'No invoice lines yet.')]));
  $('openRows').replaceChildren(...(r.unbilled.length?r.unbilled.map(u=>el('tr',null,el('td',null,u.po),el('td',null,u.sku),el('td',{class:'n'},fmt(u.qty)),el('td',{class:'n'},money(u.qty*u.price)))):[emptyRow(4,'Nothing waiting on an invoice.')]));
  $('csvBtn').disabled=!r.lines.length;
}
const showTab=tabs();
sources(FIELDS,TEMPLATES,compute);
project(APP,state,d=>{fill(d);showTab('resultTab')});
$('pct').oninput=$('amt').oninput=compute;$('onlyBad').onchange=render;
$('runBtn').onclick=()=>{compute();showTab('resultTab');window.scrollTo(0,0)};
$('sampleBtn').onclick=()=>{if($('invoiceText').value.trim()&&!confirm('Replace your data with the samples?'))return;fill(SAMPLE);showTab('resultTab');window.scrollTo(0,0);toast('Sample data loaded. All names and numbers are made up.')};
$('csvBtn').onclick=()=>download('invoice-check.csv',Match.exportLines(result));
$('printBtn').onclick=()=>window.print();
$('newBtn').onclick=()=>{if(confirm('Clear all data from this browser?'))fill(null)};
fill(store.get(KEY));
