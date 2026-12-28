(()=>{
'use strict';
const host=document.querySelector('#shop-report');
if(!host){location.replace('./erp.html?view=store-overview');return}
const root=host.attachShadow({mode:'open'});
root.innerHTML='<link rel="stylesheet" href="./store.css?v=release120"><div id="app"></div><div role="tooltip" id="tip" hidden></div>';
const app=root.querySelector('#app'),tip=root.querySelector('#tip');
let shop='跨境1店',orderShop='',period=7,start='',orderEnd='';
const esc=escapeHtml,day=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
let view,rows,ads,profit,products,rate,end,latest,inventory,mode=0,metric='gain',currency='RMB',daily=false,page=0,q='',version=0;
const num=(x,d=0)=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const pct=x=>x==null?'—':num(x*100,2)+'%';
const cash=x=>x==null?'—':({RMB:'¥',USD:'US$',MXN:'MX$'})[currency]+num(x*rate[currency],2);
const sum=(a,k)=>a.reduce((s,r)=>s+r[k],0),count=a=>new Set(a.map(r=>r.orderId)).size;
const dates=(to,n)=>Array.from({length:n},(_,i)=>day(to,i+1-n));
const paid=new Set(),advertised=new Set();
const buttons=(list,selected,k)=>list.map(([v,t])=>'<button data-'+k+'="'+v+'" class="'+(selected===v?'on':'')+'">'+t+'</button>').join('');
const labels={gain:'经营盈亏',sales:'GMV',orders:'总订单',units:'销售件数',ad:'广告花费',roi:'广告 ROI',tacos:'TACOS',margin:'经营盈亏率',stock:'当前海外仓在库货值',old:'超 30 天货值'};
const info={
gain:'盈利表中，各 SKU 毛利润 USD × 去重订单量，再减实际广告花费。缺少定价或配对时不估算。',
sales:'已付款订单的商品成交金额合计，剔除已取消订单。',
orders:'按已付款订单号去重，同一订单购买多件只算一笔。',
units:'已付款订单中实际售出的商品件数合计。',
ad:'所选周期内广告报表的实际花费，含未出单商品。',
roi:'广告归因销售额 ÷ 广告花费，按广告投产比（ROAS）展示。广告费为零时不计算。',
tacos:'广告花费 ÷ 全店已付款销售额 × 100%。变化按百分点展示。',
margin:'经营盈亏 ÷ 已付款销售额 × 100%。变化按百分点展示。',
stock:'各 SKU 在库件数 × 产品表采购单价（人民币）后求和。含已占用未出库库存，不含在途。缺采购价时不估算。',
old:'按入库批次先进先出，库龄超过 30 天的剩余件数 × 采购单价后求和。'};
const help=k=>'<button class="help" data-help="'+k+'" aria-label="'+labels[k]+'计算口径" aria-describedby="tip">!</button>';
function reveal(el){
 const k=el?.dataset.help;tip.hidden=!k;if(!k)return;
 tip.textContent=info[k]+(k==='old'||k==='stock'?'':' 同比对比去年同期，环比对比前一等长周期。数据不全或基期不可比时显示 —。');
 const r=el.getBoundingClientRect();tip.style.left=Math.max(5,Math.min(innerWidth-tip.offsetWidth-8,r.left-16))+'px';
 tip.style.top=(r.bottom+tip.offsetHeight+10>innerHeight?r.top-tip.offsetHeight-6:r.bottom+6)+'px';
}
for(const ev of ['mouseover','focusin'])root.addEventListener(ev,e=>reveal(e.target.closest('.help')));
for(const ev of ['mouseout','focusout'])root.addEventListener(ev,e=>{if(e.target.matches('.help'))tip.hidden=true});
window.addEventListener('scroll',()=>tip.hidden=true,true);
root.onkeydown=e=>{if(e.key==='Escape')tip.hidden=true};
function stock(){
 const db=JSON.parse(localStorage.getItem(storageKey+'.fulfillment.v1')||'{"lines":[],"events":[]}');
 const ids=new Set(rawShipments().map(r=>r.id));
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
 let total=0,old=0,missing=0;
 for(const l of db.lines){
   if(shopDirectory.identity(l.store)!==shopDirectory.identity(shop)||l.ticket&&!ids.has(l.ticket))continue;
   let sent=sum(db.events.filter(e=>e.line===l.id&&e.status>=2),'qty');
   for(const receipt of [...l.receipts].sort((a,b)=>a.when.localeCompare(b.when))){
     const qty=Math.max(0,receipt.qty-sent);sent=Math.max(0,sent-receipt.qty);
     const cost=products.get(l.sku)?.purchaseCost;
     if(!qty)continue;
     if(cost==null||cost===''||!Number.isFinite(+cost)){missing+=qty;continue}
     total+=qty*cost;
     if(receipt.when.slice(0,10)<day(today,-30))old+=qty*cost;
   }
 }
 return {total,old,missing,today};
}
async function open(id){
 const ticket=++version;
 view=id;tip.hidden=true;page=0;app.innerHTML='<p>正在核对订单与广告数据…</p>';
 const orders=id==='store-orders';
 shop=orders?(shopDirectory.active(orderShop)?orderShop:shopDirectory.active('跨境1店')?shopDirectory.name('跨境1店'):shopDirectory.names()[0]):'跨境1店';
 if(orders&&!shop){app.textContent='请先在店铺管理新增并启用店铺';return}
 if(!shopDirectory.active(shop)){app.textContent='请先在店铺管理新增并启用跨境1店';return}
 try{
 const [batch,resolve,catalog,raw,earnings]=await Promise.all([erpData.orderBatch(),listing.orderResolver(),listing.catalog(),orders?[]:listing.daily({includePending:true}),orders?[]:erpData.get('/profit')]);
 if(ticket!==version)return;
 products=new Map(catalog.map(p=>[p.sku,p]));
 ads=raw.filter(r=>r.store===shop);profit=earnings.filter(r=>r.store===shop);
 paid.clear();advertised.clear();ads.forEach(r=>advertised.add(r.date));
 rows=[];
 for(const group of [batch].flat().filter(b=>b&&shopDirectory.same(b.store,shop))){
   paid.add(group.date);
   for(const l of group.paid){
     const sku=resolve(l);
     rows.push({...l,sku:sku||l.sku,paired:!!sku,sales:l.cents/100});
   }
 }
 const cfg=JSON.parse(localStorage.getItem(storageKey+'.pricing.1')||'{}').stores?.find(x=>shopDirectory.identity(x.id)===shopDirectory.identity(shop));
 const usd=cfg?.usd>0?cfg.usd:.05,cny=cfg?.cny>0?cfg.cny:2.97;
 const fx=erpFx.at();
 rate=fx?{USD:1,MXN:1/fx.usd,RMB:1/fx.usd/fx.cny,date:fx.date}:{USD:1,MXN:1/usd,RMB:1/usd/cny,reference:!(cfg?.usd>0&&cfg?.cny>0)};
 inventory=orders?{today:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date())}:stock();
 latest=[...paid].sort().at(-1)||[...advertised].sort().at(-1);
 if(!latest)latest=day(inventory.today,-1);
 const date=new URLSearchParams(location.search).get('day');
 end=orders&&!period?orderEnd:date&&paid.has(date)?date:latest;
 if(orders&&period)start=day(end,1-period);
 render();
 }catch(e){app.textContent='加载失败 · '+e.message;console.error(e)}
}
function stats(to,n){
 const ds=dates(to,n),has=ds.every(d=>paid.has(d)),hasAds=ds.every(d=>advertised.has(d)),select=r=>ds.includes(r.date);
 const items=rows.filter(select),ar=ads.filter(select),p=profit.filter(select);
 const sales=has?sum(items,'sales'):null,ad=hasAds?sum(ar,'spend'):null;
 const gain=has&&hasAds&&p.every(r=>r.net_profit!=null)?sum(p,'net_profit'):null;
 return {gain,sales,orders:has?count(items):null,units:has?sum(items,'quantity'):null,ad,roi:ad?sum(ar,'revenue')/ad:null,
 tacos:sales&&ad!=null?ad/sales:null,margin:sales&&gain!=null?gain/sales:null};
}
function change(t,r,k){
 const x=t[k],y=r[k],pp=['tacos','margin'].includes(k);
 if(x==null||y==null||!pp&&y<=0)return '—';
 const v=pp?(x-y)*100:(x/y-1)*100;
 return (v>0?'+':'')+num(v,2)+(pp?' 个百分点':'%')
}
const format=(k,x)=>x==null?'—':k==='roi'?num(x,2)+' 倍':['margin','tacos'].includes(k)?pct(x):k==='orders'?num(x)+' 笔':k==='units'?num(x)+' 件':cash(x);
let rangeStart="";
const header=()=>'<div class="bar panel"><b>'+shop+'</b>'+(mode===3?'<label>开始 <input type="date" id="trend-start" max="'+end+'" value="'+rangeStart+'"></label> 至 ':'')+'<input type="date" aria-label="截止日期" min="'+(mode===3?rangeStart:'')+'" max="'+latest+'" value="'+end+'">';
function render(){
 tip.hidden=true;
 if(view==='store-orders')return detail();
 const n=(mode===3?Math.max(1,dayDiff(rangeStart,end)+1):[1,7,30][mode]),prev=day(end,-n);
 const y=String(+end.slice(0,4)-1)+end.slice(4);
 const t=stats(end,n),last=stats(prev,n),prior=stats(end.endsWith('02-29')?day(y,-1):y,n);
 const keys=['sales','orders','ad','roi','tacos','margin','gain','units'],range=d=>n===1?d:day(d,1-n)+' 至 '+d;
 const cards=keys.map(k=>'<article>'+labels[k]+help(k)+'<strong class="'+(['gain','margin'].includes(k)?(t[k]<0?'red':t[k]>0?'green':''):k==='roi'?'blue':'')+'">'+(k==='sales'?['USD','MXN','RMB'].map(c=>'<div class="money">'+c+' '+(t.sales==null?'—':num(t.sales*rate[c],2))+'</div>').join(''):format(k,t[k]))+'</strong><small><span>同比 '+change(t,prior,k)+'</span><span>环比 '+change(t,last,k)+'</span></small></article>').join('');
 const inv=inventory,amount=v=>inv.missing?'—':cash(v/rate.RMB);
 app.innerHTML=header()+buttons([[0,'单日'],[1,'近 7 天'],[2,'近 30 天'],[3,'自定义']],mode,'mode')+
 '<label class=end>统一币种 <select id=currency>'+['RMB','USD','MXN'].map(x=>'<option '+(x===currency?'selected':'')+'>'+x+'</option>').join('')+'</select></label></div>'+
 '<p class=note>'+range(end)+' · 墨西哥城时间　'+(rate.date?'欧洲央行 '+rate.date:rate.reference?'参考汇率（待确认）':'利润表汇率')+'　1 USD = '+num(rate.MXN,4)+' MXN = '+num(rate.RMB,4)+' RMB</p>'+
 '<p class=note>已同步订单 '+dates(end,n).filter(x=>paid.has(x)).length+'/'+n+' 天，广告 '+dates(end,n).filter(x=>advertised.has(x)).length+'/'+n+' 天。缺少完整周期、定价或可比数据时显示 —。</p>'+
 '<div class=grid>'+cards+'</div><div class=split><section class=panel><div class=bar><h3>经营趋势</h3>'+'</div>'+chart(n)+'</section>'+
 '<section class=panel><h3>'+labels.stock+help('stock')+'</h3><p class=note>'+inv.today+' · '+currency+'</p><strong class=big>'+amount(inv.total)+'</strong><p>'+labels.old+help('old')+'　<b class=red>'+amount(inv.old)+'</b></p><div class=track><div style="background:#e16a62;width:'+(inv.total&&!inv.missing?inv.old/inv.total*100:0)+'%"></div></div><p class=note>'+(inv.missing?inv.missing+' 件缺少采购价':'超期占比 '+(inv.total?pct(inv.old/inv.total):'—'))+'</p></section></div>'+
 '<section class=panel><h3>店铺经营对比 · '+currency+'</h3><div class=scroll><table><thead><tr><th>店铺</th>'+keys.map(k=>'<th>'+labels[k]+'</th>').join('')+'</tr></thead><tbody><tr><td>'+shop+'</td>'+keys.map(k=>'<td>'+format(k,t[k])+'</td>').join('')+'</tr></tbody></table></div></section>';
}

function chart(n){
 const days=dates(end,mode===3?n:Math.max(n,7)),values=days.map(d=>stats(d,1));
 const max=values.reduce((m,v)=>Math.max(m,v.sales||0,v.ad||0),0)||1;
 const width=Math.max(620,days.length*22+68),step=(width-65)/days.length,bar=Math.min(18,step*.34);
 const grid=[0,.25,.5,.75,1].map(k=>'<path stroke="#e2eaf5" d="M53 '+(165-k*132)+'H'+width+'"/><text x="49" y="'+(169-k*132)+'" text-anchor="end">'+num(max*k*rate[currency],0)+'</text>').join('');
 const bars=values.map((v,i)=>{
  const x=55+(i+.5)*step;
  const pair=['sales','ad'].map((key,j)=>v[key]==null?'':'<rect x="'+(x+(j?1:-bar-1))+'" y="'+(165-v[key]/max*132)+'" width="'+bar+'" height="'+v[key]/max*132+'" fill="'+(j?'#ed9638':'#3478e8')+'"/>').join('');
  const label=i%Math.ceil(days.length/8)===0||i===days.length-1?'<text x="'+x+'" y="187" text-anchor="middle">'+days[i].slice(5)+'</text>':'';
  return pair+label+'<rect tabindex="0" data-trend="'+i+'" x="'+(x-step/2)+'" width="'+step+'" height="168" fill="transparent"/>';
 }).join('');
 return '<div class="legend"><b style="color:#3478e8">● 销售额</b><b style="color:#b56b19">● 广告花费</b><span>'+currency+'</span></div><div class="trendplot"><svg style="width:100%;min-width:'+width+'px" viewBox="0 0 '+width+' 196">'+grid+bars+'</svg></div><div class="trendcard" hidden></div>';
}
function trendHover(e){
 const el=e.target.closest?.('[data-trend]'),card=root.querySelector('.trendcard');
 if(!card)return;
 card.hidden=!el;if(!el)return;
 const n=mode===3?dayDiff(rangeStart,end)+1:[7,7,30][mode],d=day(end,+el.dataset.trend+1-n),v=stats(d,1);
 card.innerHTML='<strong>'+d+'</strong>'+[['销售额',cash(v.sales)],['广告花费',cash(v.ad)],['广告 ROI',format('roi',v.roi)]].map(([k,x])=>'<div>'+k+'<b>'+x+'</b></div>').join('');
 const rect=el.getBoundingClientRect();card.style.left=Math.max(4,Math.min(innerWidth-218,(e.clientX||rect.left)+10))+'px';card.style.top=Math.max(4,Math.min(innerHeight-158,(e.clientY||rect.top)+12))+'px';
}
app.addEventListener('pointerover',trendHover);app.addEventListener('focusin',trendHover);
for(const type of ['pointerout','focusout'])app.addEventListener(type,e=>{if(e.target.hasAttribute?.('data-trend')){const card=root.querySelector('.trendcard');if(card)card.hidden=true}});

function detail(){
 const n=dayDiff(start,end)+1;
 const menus='<select id="order-shop" aria-label="店铺">'+shopDirectory.names().map(x=>'<option '+(x===shop?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>'+
 '<select id="order-range" aria-label="销量周期">'+[7,14,30,0].map(x=>'<option value="'+x+'" '+(x===period?'selected':'')+'>'+(x?'近'+x+'天':'自定义日期')+'</option>').join('')+'</select>';
 app.innerHTML='<div class="bar panel">'+menus+(period?'<small>'+start+' 至 '+end+'</small>':'<input id="order-start" aria-label="开始日期" type="date" value="'+start+'"> 至 <input id="order-end" aria-label="结束日期" type="date" value="'+end+'"><button data-apply="yes">查询</button><small role="alert" class="red"></small>')+
 buttons([[0,'逐日销量'],[1,'按日订单明细']],+daily,'daily')+'<input class=end id=find placeholder="搜索 SKU" type=search></div>'+
 '<section class=panel><div class=bar><h3>订单与动销</h3><small class=end>USD　<span class=blue>逐日销量</span>　<span class=green>日均销量</span></small></div><div id=table></div>'+
 '<p class=note>墨西哥城时间 · 已同步 '+[...paid].filter(d=>d>=start&&d<=end).length+'/'+n+' 天。逐日销量按 SKU 横向展示件数，按日订单明细按日期和 SKU 拆行。汇总按各 SKU 订单数相加，多 SKU 订单分别计数。'+(n>366?'超过 366 天时仅展示汇总，可切换按日订单明细。':'')+'日均销量按对应完整周期实售件数 ÷ 天数，缺数据标记 —。</p></section>';
 root.querySelector('#find').value=q;draw();
}
function draw(){
 const days=daily||dayDiff(start,end)>365?[]:dates(end,dayDiff(start,end)+1),groups=new Map();
 for(const row of rows){
  if(row.date<start||row.date>end||!String(row.sku??'').toLowerCase().includes(q.toLowerCase().trim()))continue;
  const id=JSON.stringify([daily?row.date:end,row.paired,row.sku]);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(row);
 }
 const list=[...groups.values()].sort((a,b)=>(daily?b[0].date.localeCompare(a[0].date):0)||sum(b,'quantity')-sum(a,'quantity'));
 const pages=Math.max(1,Math.ceil(list.length/10));page=Math.min(page,pages-1);
 const cols=['图片','SKU',...(daily?['日期']:[]),'店铺','订单数','销售件数','GMV ($)','客单价 ($)',...(daily?[]:days.map(d=>start.slice(0,4)===end.slice(0,4)?d.slice(5):d)),...([7,14,30,60].map(n=>n+'天日销'))];
 const cells=(a,tag)=>'<tr>'+a.map((v,i)=>'<'+tag+' class="'+(i===0?'pin order-photo':i===1?'pin code':i>=cols.length-4?'avg':i>=7?'mov':'')+'">'+v+'</'+tag+'>').join('')+'</tr>';
 const body=list.slice(page*10,page*10+10).map(group=>{
  const r=group[0],to=daily?r.date:end,sales=sum(group,'sales'),orders=count(group);
  const history=rows.filter(row=>row.sku===r.sku&&row.paired===r.paired);
  const at=d=>paid.has(d)?sum(history.filter(l=>l.date===d),'quantity'):'—';
  const avg=n=>dates(to,n).every(d=>paid.has(d))?num(sum(history.filter(l=>l.date<=to&&l.date>day(to,-n)),'quantity')/n,2):'—';
  const image=r.paired&&products.get(r.sku)?.image;
  return cells([image instanceof Blob?'<img width="36" height="36" alt="SKU" src="'+URL.createObjectURL(image)+'">':'—',esc(r.sku),...(daily?[to]:[]),esc(shop),orders,sum(group,'quantity'),num(sales,2),num(sales/orders,2),...(daily?[]:days.map(at)),...[7,14,30,60].map(avg)],'td');
 }).join('');
 // Count each paid order once per date and SKU across every page.
 const byDay=new Map();
 for(const group of list){
  const seen=new Set();
  for(const r of group){
   const key=JSON.stringify([r.date,r.orderId]);
   if(seen.has(key))continue;
   seen.add(key);byDay.set(r.date,(byDay.get(r.date)||0)+1);
  }
 }
 const totals=[...byDay.values()].reduce((a,b)=>a+b,0);
 const summary='<tfoot>'+cells(['','订单汇总',...(daily?['全部日期']:[]),'跨页合计',String(totals),'','','',...days.map(d=>paid.has(d)?String(byDay.get(d)||0):'—'),'','','',''],'td')+'</tfoot>';
 root.querySelector('#table').innerHTML='<div class=scroll><table><thead><tr><th colspan="'+(daily?8:7)+'" class=g>基础及订单数据</th>'+(!days.length?'':'<th colspan="'+days.length+'" class="g mov">'+days.length+' 天逐日销量（件）</th>')+'<th colspan=4 class="g avg">日均销量（件 / 天）</th></tr>'+cells(cols,'th')+'</thead><tbody id=order-detail-tbody>'+(body||'<tr><td colspan="'+cols.length+'">暂无匹配订单</td></tr>')+'</tbody>'+summary+'</table></div><div class=bar><small>共 '+list.length+' 条 · 每页 10 条</small><button class=end data-page="-1" '+(!page?'disabled':'')+'>上一页</button>'+(page+1)+' / '+pages+'<button data-page="1" '+(page===pages-1?'disabled':'')+'>下一页</button></div>';
}
for(const ev of ['error','load'])root.addEventListener(ev,e=>{if(e.target.tagName==='IMG')URL.revokeObjectURL(e.target.src)},true);
app.onclick=e=>{
 const a=e.target.dataset;if(!a)return;
 if(a.help)return reveal(e.target);
 if(a.apply){
   const lo=root.querySelector('#order-start').value,hi=root.querySelector('#order-end').value;
   if(!lo||!hi||lo>hi||lo.length!==10||hi.length!==10){root.querySelector('[role=alert]').textContent='请选择有效日期，开始日期不能晚于结束日期';return}
   start=lo;orderEnd=end=hi;page=0;
 }else if(a.mode!=null){mode=+a.mode;if(mode===3&&(!rangeStart||rangeStart>end))rangeStart=day(end,-6)}
 else if(a.metric)metric=a.metric;
 else if(a.daily!=null){daily=!!+a.daily;page=0}
 else if(a.page){page+=+a.page;return draw()}
 else return;
 render();
};
app.oninput=e=>{if(e.target.id==='find'){q=e.target.value;page=0;draw()}};
app.onchange=e=>{
 if(e.target.id==='order-shop'){orderShop=e.target.value;q='';return open(view)}
 if(e.target.id==='order-range'){
   period=+e.target.value;page=0;
   if(period){end=latest;start=day(end,1-period)}else orderEnd=end;
 }else if(e.target.id==='trend-start'){if(!e.target.value||!e.target.validity.valid)return;rangeStart=e.target.value}else if(e.target.id==='currency')currency=e.target.value;
 else if(view!=='store-orders'&&e.target.type==='date'&&e.target.value&&e.target.validity.valid){end=e.target.value;page=0}
 else return;
 render();
};
window.erpStore={open,refresh:()=>open(view)};
})();
