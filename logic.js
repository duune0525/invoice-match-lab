(function(root){
const C=typeof module!=='undefined'?require('./common.js'):root.Common;
const ALIASES={po:['po','ponumber','purchaseorder','order','ordernumber'],invoice:['invoice','invoicenumber','invoiceno','inv'],sku:['sku','item','itemnumber','part','partnumber','code'],name:['name','description','product','itemname'],supplier:['supplier','vendor'],qty:['qty','quantity','qtyordered','qtyreceived','qtybilled','received','ordered','billed'],price:['price','unitprice','unitcost','cost'],freight:['freight','shipping','freightcharge'],tax:['tax','salestax','taxamount'],currency:['currency','curr']};
const NEED={po:['po','sku','qty','price'],receipt:['po','sku','qty'],invoice:['invoice','po','sku','qty','price']},LABEL={po:'Purchase orders',receipt:'Receiving',invoice:'Invoices'};
const key=s=>String(s||'').toUpperCase().replace(/[\s-]+/g,''),cents=C.round;
const pair=(...xs)=>JSON.stringify(xs);
function read(kind,text){
  if(!String(text||'').trim())return{rows:[],errors:[],keys:[]};
  const r=C.records(text,ALIASES);if(r.error)return{rows:[],errors:[LABEL[kind]+': '+r.error],keys:[]};
  const missing=NEED[kind].filter(k=>!r.keys.includes(k));
  if(missing.length)return{rows:[],errors:[LABEL[kind]+': missing column '+missing.join(', ')+'.'],keys:r.keys};
  const rows=[],errors=[];
  for(const x of r.records){
    const bad=[];
    for(const k of NEED[kind])if(!['qty','price'].includes(k)&&!key(x[k]))bad.push('column '+k+' is required.');
    for(const k of ['qty','price','freight','tax']){
      if(k==='price'&&kind==='receipt')continue;
      const e=C.issue(x[k],'column '+k,(k==='qty'&&kind!=='po')||(k!=='price'&&kind==='invoice')?-C.MAX_TOTAL:0,C.MAX_TOTAL,NEED[kind].includes(k));if(e)bad.push(e);
    }
    const currency=String(x.currency||'').toUpperCase();
    if(currency&&!/^[A-Z]{3}$/.test(currency))bad.push('column currency must be a three-letter label, such as USD.');
    const qty=C.num(x.qty),price=C.num(x.price)??0,freight=C.num(x.freight)??0,tax=C.num(x.tax)??0;
    if(!bad.length&&![C.moneyProduct(qty,price),C.moneyProduct(qty,price)+freight+tax].every(C.safeAmount))bad.push('column qty/price: the row total exceeds 1 trillion.');
    if(bad.length){errors.push(LABEL[kind]+' row '+x.line+': '+bad.join(' ')+' Row left out.');continue}
    rows.push({...x,qty,price,freight:C.round(freight),tax:C.round(tax),currency,k:pair(key(x.po),key(x.sku))});
  }
  return{rows,errors,keys:r.keys};
}
function match(poText,receiptText,invoiceText,tol={}){
  const po=read('po',poText),rc=read('receipt',receiptText),inv=read('invoice',invoiceText);
  const errors=[...po.errors,...rc.errors,...inv.errors];
  for(const k of ['pct','amt','tax']){const e=C.issue(tol[k],'column '+k,0,k==='tax'?100:C.MAX_TOTAL);if(e)errors.push('Settings: '+e)}
  if(errors.some(e=>e.startsWith('Settings:')))return{lines:[],invoices:[],unbilled:[],totals:[],errors,counts:{po:po.rows.length,receipt:rc.rows.length,invoice:inv.rows.length}};
  const pct=C.num(tol.pct)??0,amt=C.num(tol.amt)??0,rate=C.num(tol.tax);
  const orders=new Map(),received=new Map(),claims=new Map(),claimedQty=new Map(),priceLots=new Map(),seen=new Set(),agreed=new Map(),freightLeft=new Map(),taxHistory=new Map();
  for(const r of po.rows){
    const o=orders.get(r.k);
    if(o){o.qty+=r.qty;if(o.price!==r.price||o.currency!==r.currency||key(o.supplier)!==key(r.supplier)){o.ambiguous=true;errors.push('Purchase orders row '+r.line+': conflicting price, supplier or currency for '+r.po+' / '+r.sku+'. Split or correct this order line; it cannot be matched.')}}
    else orders.set(r.k,{...r});
    const pk=pair(key(r.po),r.currency);agreed.set(pk,cents((agreed.get(pk)||0)+r.freight));
  }
  for(const [k,v]of agreed)freightLeft.set(k,v);
  for(const r of rc.rows)received.set(r.k,(received.get(r.k)||0)+r.qty);
  for(const[k,v]of received)if(v<0){errors.push('Receiving, column qty: returns exceed receipts for an order line. Net received is treated as zero.');received.set(k,0)}
  const lines=new Array(inv.rows.length),groups=new Map();
  const order=inv.rows.map((_,i)=>i).sort((a,b)=>(inv.rows[a].qty<0)-(inv.rows[b].qty<0)||a-b);
  for(const i of order){
    const r=inv.rows[i],o=orders.get(r.k),issues=[],currency=r.currency,supplier=r.supplier||o?.supplier||'',ck=pair(r.k,currency),lots=claims.get(ck)||[];
    const billed=C.moneyProduct(r.qty,r.price),id=pair(key(supplier),key(r.invoice),r.k,currency,r.qty,r.price),used=claimedQty.get(ck)||0,got=received.get(r.k)||0,priceKey=pair(ck,r.price);
    let pay=0,blocked=false;
    if(seen.has(id)){issues.push(['Duplicate','This invoice number already billed the same line, quantity and price.']);blocked=true}
    else{
      seen.add(id);
      if(!o){issues.push(['No PO line',r.sku+' is not on purchase order '+r.po+'.']);blocked=true}
      else if(o.ambiguous){issues.push(['Ambiguous PO','The order has conflicting prices, suppliers or currencies. Correct it before matching.']);blocked=true}
      else{
        if(currency!==o.currency){issues.push([currency&&o.currency?'Currency':'Currency missing','Invoice currency '+(currency||'(blank)')+' differs from PO currency '+(o.currency||'(blank)')+'. No conversion is made.']);blocked=true}
        if(r.supplier&&o.supplier&&key(r.supplier)!==key(o.supplier)){issues.push(['Supplier','Invoice supplier differs from the purchase order supplier.']);blocked=true}
        if(!blocked){
          const over=r.price-o.price,limit=Math.max(o.price*pct/100,amt);
          if(r.qty>=0){
            if(over>limit+1e-9)issues.push(['Price high','Billed '+r.price+' each, ordered at '+o.price+'.']);
            const eligible=Math.max(0,Math.min(got,o.qty)-used),supportedQty=Math.min(r.qty,eligible),supportRate=over>limit+1e-9?o.price:r.price;
            if(r.qty>Math.max(0,got-used)+1e-9)issues.push([got?'Over received':'Not received',got?'Billed '+r.qty+', only '+Math.max(0,got-used)+' received and not yet billed.':'Nothing received for this line.']);
            if(used+r.qty>o.qty+1e-9)issues.push(['Over ordered','Billed '+(used+r.qty)+' in total, ordered '+o.qty+'.']);
            pay=C.moneyProduct(supportedQty,supportRate);
            const lot={qty:r.qty,supportedQty,supportRate,supportedValue:pay,price:r.price};lots.push(lot);claims.set(ck,lots);claimedQty.set(ck,used+r.qty);
            const bucket=priceLots.get(priceKey)||{lots:[],qty:0,unsupported:0,supported:0};bucket.lots.push(lot);bucket.qty+=r.qty;priceLots.set(priceKey,bucket);
          }else{
            let back=-r.qty,credit=0;
            const bucket=priceLots.get(priceKey)||{lots:[],qty:0,unsupported:0,supported:0},available=bucket.qty;
            if(!available&&used>0)issues.push(['Credit price','No earlier billed quantity at this unit price is available. Check the original invoice.']);
            if(back>available+1e-9)issues.push(['Credit too big','Credits '+back+', only '+available+' billed at this price in the supplied rows.']);
            /* Cancel unsupported units first, then reverse their original supported value. */
            while(back>0&&bucket.unsupported<bucket.lots.length){
              const l=bucket.lots[bucket.unsupported],unsupported=Math.max(0,l.qty-l.supportedQty),take=Math.min(back,unsupported);
              l.qty=Math.max(0,l.qty-take);back=Math.max(0,back-take);if(take===unsupported)bucket.unsupported++;
            }
            while(back>0&&bucket.supported<bucket.lots.length){
              const l=bucket.lots[bucket.supported],take=Math.min(back,l.supportedQty);
              l.qty=Math.max(0,l.qty-take);l.supportedQty=Math.max(0,l.supportedQty-take);back=Math.max(0,back-take);
              const amount=Math.min(l.supportedValue,l.supportedQty===0?l.supportedValue:C.moneyProduct(take,l.supportRate));l.supportedValue=cents(l.supportedValue-amount);credit+=amount;
              if(l.supportedQty===0)bucket.supported++;
            }
            const reversed=Math.min(-r.qty,available);bucket.qty=Math.max(0,bucket.qty-reversed);claimedQty.set(ck,Math.max(0,used-reversed));
            pay=-cents(credit)||0;
          }
        }
      }
    }
    const l={invoice:r.invoice,po:r.po,sku:r.sku,supplier,currency,qty:r.qty,price:r.price,billed,supported:pay,difference:cents(billed-pay),freight:r.freight,tax:r.tax,issues,blocked,raw:r};
    lines[i]=l;
    const gk=pair(key(supplier),key(r.invoice),currency);
    if(!groups.has(gk))groups.set(gk,[]);groups.get(gk).push(l);
  }
  const invoices=[],invoiceCurrencies=new Map();
  for(const mine of groups.values()){
    const first=mine[0],id=pair(key(first.supplier),key(first.invoice));
    if(!invoiceCurrencies.has(id))invoiceCurrencies.set(id,new Set());invoiceCurrencies.get(id).add(first.currency);
  }
  for(const mine of groups.values()){
    const first=mine[0],v={invoice:first.invoice,supplier:first.supplier,currency:first.currency,billed:cents(mine.reduce((a,l)=>a+l.billed,0)),supported:cents(mine.reduce((a,l)=>a+l.supported,0)),lines:mine.length,issues:mine.filter(l=>l.issues.length).length,notes:[]};
    const freight=cents(mine.reduce((a,l)=>a+l.freight,0)),tax=cents(mine.reduce((a,l)=>a+l.tax,0));
    let freightOK=0,taxOK=0;
    const valid=mine.filter(l=>!l.blocked),pks=[...new Set(valid.map(l=>pair(key(l.po),l.currency)))];
    const clean=valid.length===mine.length;
    if(invoiceCurrencies.get(pair(key(first.supplier),key(first.invoice))).size>1)v.notes.push(['Mixed currency','This invoice number appears with more than one currency. Review each group separately.']);
    if(freight){
      if(!clean||!po.keys.includes('freight')||!pks.length)v.notes.push(['Freight not checked','Freight needs matching order lines and a PO freight allowance column (zero means none).']);
      else if(freight>0){
        let left=freight;
        for(const p of pks){const take=Math.min(left,Math.max(0,freightLeft.get(p)||0));freightOK+=take;freightLeft.set(p,cents((freightLeft.get(p)||0)-take));left-=take}
        if(left>0.005)v.notes.push(['Freight high','Freight exceeds the remaining PO allowance by '+cents(left).toFixed(2)+'.']);
      }else if(pks.length===1){
        const p=pks[0],previous=Math.max(0,(agreed.get(p)||0)-(freightLeft.get(p)||0));
        freightOK=-Math.min(-freight,previous);freightLeft.set(p,cents((freightLeft.get(p)||0)-freightOK));
        if(freightOK!==freight)v.notes.push(['Freight credit','The freight credit exceeds previously supported freight in these rows.']);
      }else v.notes.push(['Freight credit','Split freight credits by PO so they can be checked.']);
    }
    if(tax){
      if(!clean||rate===null||!Number.isFinite(rate))v.notes.push(['Tax not checked','Enter the expected tax percent to check this charge.']);
      else{
        const expected=C.moneyProduct(v.supported,rate,.01);
        if(tax>0){
          taxOK=Math.min(tax,Math.max(0,expected));
          if(tax>expected+0.02||expected<=0)v.notes.push(['Tax high','Tax is '+tax.toFixed(2)+'; the supported goods imply about '+Math.max(0,expected).toFixed(2)+'.']);
          else taxOK=tax;
          if(pks.length===1)taxHistory.set(pks[0],cents((taxHistory.get(pks[0])||0)+taxOK));
        }else if(pks.length===1){
          const p=pks[0];taxOK=-Math.min(-tax,Math.max(0,-expected),taxHistory.get(p)||0);taxHistory.set(p,cents((taxHistory.get(p)||0)+taxOK));
          if(taxOK!==tax)v.notes.push(['Tax credit','The tax credit exceeds the supported goods or earlier supported tax in these rows.']);
        }else v.notes.push(['Tax credit','Split tax credits by PO so they can be checked.']);
      }
    }
    v.freight=freight;v.tax=tax;v.billed=cents(v.billed+freight+tax);v.supported=cents(v.supported+freightOK+taxOK);v.held=cents(v.billed-v.supported);if(v.notes.length)v.issues++;
    if(![v.billed,v.supported,v.held].every(C.safeAmount))errors.push(v.invoice+': invoice totals exceed 1 trillion. Split the input into smaller groups.');
    invoices.push(v);
  }
  const unbilled=[];
  for(const o of orders.values()){
    const used=(claims.get(pair(o.k,o.currency))||[]).reduce((a,l)=>a+l.qty,0),qty=Math.max(0,(received.get(o.k)||0)-used);
    if(qty>1e-9)unbilled.push({po:o.po,sku:o.sku,qty,price:o.price,currency:o.currency});
  }
  for(const r of rc.rows)if(po.rows.length&&!orders.has(r.k))errors.push('Receiving row '+r.line+', column po/sku: no matching purchase order line.');
  const totals=new Map();
  for(const v of invoices){const t=totals.get(v.currency)||{currency:v.currency,billed:0,held:0};t.billed=cents(t.billed+v.billed);t.held=cents(t.held+v.held);totals.set(v.currency,t)}
  if([...totals.values()].some(t=>![t.billed,t.held].every(C.safeAmount)))errors.push('Combined totals exceed 1 trillion per currency. Split the input into smaller groups.');
  if(errors.some(e=>e.includes('totals exceed')))return{lines:[],invoices:[],unbilled:[],totals:[],errors,counts:{po:po.rows.length,receipt:rc.rows.length,invoice:inv.rows.length}};
  return{lines,invoices,unbilled,totals:[...totals.values()],errors,counts:{po:po.rows.length,receipt:rc.rows.length,invoice:inv.rows.length}};
}
const exportLines=res=>C.toCSV([['Type','Invoice','Supplier','PO','SKU','Currency','Qty','Unit price','Billed','Supported','Difference','Result','Why'],...res.lines.map(l=>['Line',l.invoice,l.supplier,l.po,l.sku,l.currency,l.qty,l.price,l.billed.toFixed(2),l.supported.toFixed(2),l.difference.toFixed(2),l.issues.length?l.issues.map(i=>i[0]).join('; '):'No mismatch found',l.issues.map(i=>i[1]).join(' ')]),...res.invoices.map(v=>['Invoice total',v.invoice,v.supplier,'','',v.currency,'','',v.billed.toFixed(2),v.supported.toFixed(2),v.held.toFixed(2),v.issues?'Review':'No mismatch found',v.notes.map(n=>n[1]).join(' ')]),...res.errors.map(e=>['Validation warning','','','','','','','','','','','Review input',e])]);
const R={read,match,exportLines};if(typeof module!=='undefined')module.exports=R;else root.Match=R;
})(this);
