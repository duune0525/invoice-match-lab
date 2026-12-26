(function(root){
const C=typeof module!=='undefined'?require('./common.js'):root.Common;
const MAX_ROWS=5000;
const ALIASES={po:['po','ponumber','purchaseorder','order','ordernumber'],invoice:['invoice','invoicenumber','invoiceno','inv'],
  sku:['sku','item','itemnumber','part','partnumber','code'],name:['name','description','product','itemname'],supplier:['supplier','vendor'],
  qty:['qty','quantity','qtyordered','qtyreceived','qtybilled','received','ordered','billed'],price:['price','unitprice','unitcost','cost']};
const NEED={po:['po','sku','qty','price'],receipt:['po','sku','qty'],invoice:['invoice','po','sku','qty','price']};
const LABEL={po:'Purchase orders',receipt:'Receiving',invoice:'Invoices'};
const key=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const cents=n=>Math.round(n*100+Math.sign(n)*1e-7)/100;
function read(kind,text){
  if(!String(text||'').trim())return{rows:[],errors:[]};
  const r=C.records(text,ALIASES);if(r.error)return{rows:[],errors:[`${LABEL[kind]}: ${r.error}`]};
  const missing=NEED[kind].filter(k=>!r.keys.includes(k));
  if(missing.length)return{rows:[],errors:[`${LABEL[kind]}: missing column ${missing.join(', ')}.`]};
  const rows=[],errors=[];
  for(const x of r.records.slice(0,MAX_ROWS)){
    const qty=C.num(x.qty),price=C.num(x.price),bad=[];
    for(const k of NEED[kind])if(k!=='qty'&&k!=='price'&&!key(x[k]))bad.push(k);
    if(!(qty>=0&&qty<=1e9))bad.push('qty');
    if(NEED[kind].includes('price')&&!(price>=0&&price<=1e9))bad.push('price');
    if(bad.length){errors.push(`${LABEL[kind]} line ${x.line}: check ${bad.join(', ')}. Row left out.`);continue}
    rows.push({...x,qty,price,line:x.line,k:key(x.po)+'|'+key(x.sku)});
  }
  if(r.records.length>MAX_ROWS)errors.push(`${LABEL[kind]}: only the first ${MAX_ROWS} rows were read.`);
  return{rows,errors};
}
/* Three-way match. Each invoice line is checked against the order price and against
   what was received minus what earlier invoice lines already claimed. */
function match(poText,receiptText,invoiceText,tol){
  const po=read('po',poText),rc=read('receipt',receiptText),inv=read('invoice',invoiceText);
  const pct=Math.max(0,+(tol&&tol.pct)||0),amt=Math.max(0,+(tol&&tol.amt)||0);
  const orders=new Map(),received=new Map(),claimed=new Map(),seen=new Set(),errors=[...po.errors,...rc.errors,...inv.errors];
  for(const r of po.rows){const o=orders.get(r.k);if(o){o.qty+=r.qty;if(o.price!==r.price)errors.push(`Purchase orders line ${r.line}: ${r.po} ${r.sku} has two prices. The first one is used.`)}else orders.set(r.k,{...r})}
  for(const r of rc.rows)received.set(r.k,(received.get(r.k)||0)+r.qty);
  const lines=inv.rows.map(r=>{
    const o=orders.get(r.k),got=received.get(r.k)||0,used=claimed.get(r.k)||0,issues=[];
    const billed=cents(r.qty*r.price);
    const id=key(r.supplier||(o&&o.supplier))+'|'+key(r.invoice)+'|'+r.k+'|'+r.qty+'|'+r.price;
    let pay=0;
    if(seen.has(id))issues.push(['Duplicate','This invoice number already billed the same line, quantity and price.']);
    else{
      seen.add(id);
      if(!o)issues.push(['No PO line',`${r.sku} is not on purchase order ${r.po}.`]);
      else{
        const over=r.price-o.price,limit=Math.max(o.price*pct/100,amt);
        if(over>limit+1e-9)issues.push(['Price high',`Billed $${r.price.toFixed(2)} each, ordered at $${o.price.toFixed(2)}.`]);
        const open=Math.max(0,got-used),ok=Math.min(r.qty,open);
        if(r.qty>open+1e-9)issues.push([got?'Over received':'Not received',got?`Billed ${r.qty}, only ${open} received and not yet billed.`:`Billed ${r.qty}, nothing received.`]);
        if(used+r.qty>o.qty+1e-9)issues.push(['Over ordered',`Billed ${used+r.qty} in total, ordered ${o.qty}.`]);
        claimed.set(r.k,used+r.qty);
        /* Supported amount: received units only, at the order price unless the difference is within tolerance. */
        pay=cents(Math.min(ok,Math.max(0,o.qty-used))*(over>limit+1e-9?o.price:r.price));
      }
    }
    return{invoice:r.invoice,po:r.po,sku:r.sku,supplier:r.supplier||(o&&o.supplier)||'',qty:r.qty,price:r.price,billed,supported:pay,difference:cents(billed-pay),issues};
  });
  const invoices=new Map();
  for(const l of lines){const k=key(l.supplier)+'|'+key(l.invoice);const v=invoices.get(k)||{invoice:l.invoice,supplier:l.supplier,billed:0,supported:0,held:0,issues:0,lines:0};
    v.billed=cents(v.billed+l.billed);v.supported=cents(v.supported+l.supported);v.lines++;v.issues+=l.issues.length?1:0;if(l.issues.length)v.held=cents(v.held+l.difference);invoices.set(k,v)}
  const unbilled=[...orders.values()].map(o=>({po:o.po,sku:o.sku,qty:(received.get(o.k)||0)-(claimed.get(o.k)||0),price:o.price})).filter(x=>x.qty>1e-9);
  const stray=rc.rows.filter(r=>!orders.has(r.k)).map(r=>`Receiving line ${r.line}: ${r.sku} is not on purchase order ${r.po}.`);
  return{lines,invoices:[...invoices.values()],unbilled,errors:[...errors,...(po.rows.length?stray:[])],counts:{po:po.rows.length,receipt:rc.rows.length,invoice:inv.rows.length}};
}
const exportLines=res=>C.toCSV([['Invoice','Supplier','PO','SKU','Qty','Unit price','Billed','Supported','Difference','Result','Why'],
  ...res.lines.map(l=>[l.invoice,l.supplier,l.po,l.sku,l.qty,l.price,l.billed.toFixed(2),l.supported.toFixed(2),l.difference.toFixed(2),l.issues.length?l.issues.map(i=>i[0]).join('; '):'Matched',l.issues.map(i=>i[1]).join(' ')])]);
const R={read,match,exportLines,MAX_ROWS};
if(typeof module!=='undefined')module.exports=R;else root.Match=R;
})(this);
