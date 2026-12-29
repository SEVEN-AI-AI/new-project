(()=>{
"use strict";
const root=document.querySelector("#profit"),key=storageKey+".pricing.1",h=escapeHtml;
const dialog=document.createElement("dialog");
dialog.className="lf-dialog pr-dialog";document.body.append(dialog);
const rates={rfc:10.5,tax:3,cny:2.97,usd:.05};
const defaults={name:"标准",sku:"",tag:"",upc:"",code:"",info:"",local:0,cross1:0,cross2:0,price:189,buy:11,first:3.3,refund:3,commission:20,last:0,fixed:35,storage:1,ads:10,discount:0,...rates};
const labels={sku:"SKU / 型号",name:"定价方案",tag:"定位",upc:"UPC",code:"仓库代码",info:"功能",local:"本土数量",cross1:"跨境1店数量",cross2:"跨境2店数量",price:"含税售价 MXN",buy:"采购 RMB",first:"头程 RMB",refund:"退款占比 %",commission:"佣金 %",rfc:"RFC 税率 %",tax:"店铺税点 %",last:"尾程 MXN",fixed:"固定成本 MXN",storage:"仓储 %",ads:"广告 %",discount:"折扣 %",cny:"1 RMB 折合 MXN",usd:"1 MXN 折合 USD"};
const pct=["refund","commission","rfc","tax","storage","ads","discount"];
const fmt=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):"—",percent=n=>n==null?"—":fmt(n*100)+"%";
const uid=()=>crypto.randomUUID?.()||Date.now()+"-"+Math.random();
let data,shop,mode="active",query="",catalog=[],rev,urls=[];
const stores=()=>shopDirectory.names();
function read(){
 rev=localStorage.getItem(key);
 data=rev?JSON.parse(rev):{stores:[],rows:[]};
 shop=[shop,data.shop,...stores()].map(x=>shopDirectory.name(x)).find(x=>x&&shopDirectory.active(x))||"";
}
const config=()=>data.stores.find(x=>shopDirectory.same(x.id,shop));
function ensure(){
 if(!config())data.stores.push({id:shop,...rates,source:"默认参考值，待确认"});
 return config();
}
function persist(){
 if(localStorage.getItem(key)!==rev)throw Error("其他窗口已更新，请刷新后重试。");
 rememberPrices(rev?JSON.parse(rev):{rows:[]});
 data.shop=shop;const s=JSON.stringify(data);localStorage.setItem(key,s);rev=s;syncClock();
}
function calc(r,day){
 const fx=erpFx.at(day);
 if(fx)r={...r,cny:fx.cny,usd:fx.usd};
 const p=r.price,cost=(r.buy+r.first)*r.cny;
 const fee=k=>p*r[k]/100;
 const before=p-cost-r.last-r.fixed-["refund","commission","rfc","tax","storage"].reduce((n,k)=>n+fee(k),0);
 const gain=before-fee("ads")-fee("discount");
 return {cny:r.cny,usd:r.usd,gain,usdGain:gain*r.usd,profit:gain/r.cny,margin:gain/p,roi:cost?gain/cost:null,before,acos:before/p,dollar:p*r.usd,units:[r.local,r.cross1,r.cross2].includes(null)?"待核对":r.local+r.cross1+r.cross2,fee};
}
const btn=(title,a,id="",cls="plain")=>`<button type="button" data-pr="${a}" data-id="${h(id)}" class="lf-${cls}">${h(title)}</button>`;
const opts=(xs,v)=>xs.map(x=>`<option ${x===v?"selected":""} value="${h(x)}">${h(x)}</option>`).join("");
const flag=g=>g<0?"loss":"win";
// Capture changes by Mexico City business day. Older days use the earliest known plan.
const priceSku=v=>String(v??'').normalize('NFKC').trim().toUpperCase();
function priceIndex(rows){
 const map=new Map();
 for(const r of rows){
   if(shopDirectory.identity(r.shop)!==shopDirectory.identity('跨境1店'))continue;
   const k=priceSku(r.sku);
   if(!map.has(k))map.set(k,[]);
   if(!r.paused)map.get(k).push(r);
 }
 return new Map([...map].map(([sku,plans])=>{
   const r=plans.length===1?plans[0]:null;
   if(!r)return [sku,{reason:plans.length?'多个启用方案，请保留一个':'已暂停'}];
   const c=calc(r);
   const unit=c.usdGain;
   return [sku,Number.isFinite(unit)&&c.usd>0?{unit,rmb:Number(c.profit.toFixed(2)),pricing:Object.fromEntries(Object.keys(defaults).filter(k=>typeof defaults[k]==="number").map(k=>[k,r[k]]))}:{reason:'请核对成本与汇率'}];
 }));
}
function rememberPrices(previous){
 const old=priceIndex(previous.rows),next=priceIndex(data.rows);
 const history=new Map((data.dailyPrices||[]).map(([k,v])=>[priceSku(k),v]));
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
 for(const sku of new Set([...old.keys(),...next.keys()])){
   const a=old.get(sku),b=next.get(sku)||{reason:'待定价'};
   if(JSON.stringify(a)===JSON.stringify(b))continue;
   const entries=history.get(sku)||[['',a||b]];
   history.set(sku,[...entries.filter(([date])=>date!==day),[day,b]]);
 }
 data.dailyPrices=[...history];
}
let queue=Promise.resolve(),locks=new Map();
function syncClock(){
 if(!sessionStorage.getItem('erp.clock.auth')||!shopDirectory.active('跨境1店'))return;
 const source=JSON.parse(localStorage.getItem(key)||'{}');
 if(!source.rows?.some(r=>shopDirectory.same(r.shop,'跨境1店')))return;
 const rows=[...priceIndex(source.rows)].filter(([,r])=>Number.isFinite(r.unit)).map(([sku,r])=>[sku,r.unit]);
 return queue=queue.then(async()=>{
 const res=await fetch('/api/v1/selection',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('erp.clock.auth')},body:JSON.stringify({op:"clock",rows:rows.concat([...priceIndex(source.rows)].filter(([,r])=>Number.isFinite(r.rmb)).map(([sku,r])=>['RMB|'+sku,r.rmb]))}),signal:AbortSignal.timeout(5000)});
 if(!res.ok)throw Error();
 const all=await res.json();
 locks=new Map(all.map(r=>[JSON.stringify([r.day,r.sku]),r.unit]));
 const label=document.querySelector('#profit-clock');
 if(label)label.textContent='北京时间 14:00 固定毛利润 · 已同步 '+rows.length+' 个 SKU'+(all.length?' · 最近采集 '+new Date(all.at(-1).captured).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):' · 等待采集');
 }).catch(()=>{const label=document.querySelector('#profit-clock');if(label)label.textContent='定时服务未连接，暂用利润表定价'});
}
document.getElementById('clock-auth').onclick=async()=>{
const dialog=document.createElement('dialog');dialog.className='lf-dialog';dialog.innerHTML='<form method="dialog"><h3>跨境1店定时采集</h3><label>正式版访问码<input type="password" required autocomplete="off"></label><button value="ok">连接</button></form>';document.body.append(dialog);dialog.onclose=()=>{if(dialog.returnValue==='ok'){sessionStorage.setItem('erp.clock.auth',dialog.querySelector('input').value);syncClock()}dialog.remove()};dialog.showModal()};
window.syncProfitClock=syncClock;
window.addEventListener('erp-rates',syncClock);
syncClock();
window.dailyPriceLookup=()=>{
 const source=JSON.parse(localStorage.getItem(key)||'{"rows":[]}');
 const current=priceIndex(source.rows),history=new Map((source.dailyPrices||[]).map(([k,v])=>[priceSku(k),v]));
 return (store,sku,date)=>{
   if(shopDirectory.identity(store)!==shopDirectory.identity('跨境1店'))return {reason:'未接入'};
   sku=priceSku(sku);
   const locked=locks.get(JSON.stringify([date,sku]));
   const lockedRmb=locks.get(JSON.stringify([date,'RMB|'+sku]));
   const hit=history.get(sku)?.filter(([d])=>d<=date).at(-1);
   const plan=current.get(sku);
   const item=(!hit||hit[1]?.reason==='待定价'&&!hit[0])?plan||{reason:'本店无匹配定价'}:hit[1];
   const priced=item.pricing?calc(item.pricing,hit?.[0]?date:undefined):null;
   const rmb=lockedRmb??(priced?Number(priced.profit.toFixed(2)):item.rmb);
   const unit=locked??priced?.usdGain??item.unit;
   if(Number.isFinite(locked))return {unit,locked:true,rmb,basis:'北京时间 14:00 定时毛利润（离线时恢复后补采）'};
   if(!Number.isFinite(unit))return {reason:item.reason||'请核对成本与汇率'};
   return {unit,rmb,basis:hit?.[0]?'按 '+hit[0]+' 生效定价':'无当日定价记录，按最早可用定价补算'};
 };
};
function metrics(r){
 const c=calc(r);
 return `<div class="pr-results">${[["毛利润 (USD)",fmt(c.usdGain)],["毛利润 MXN",fmt(c.gain,3)],["毛利润 RMB",fmt(c.profit)],["利润率",percent(c.margin)],["平衡 ACOS",percent(c.acos)],["回报率",percent(c.roi)],["不含广告 MXN",fmt(c.before)],["含税售价 USD",fmt(c.dollar)],["总数量",c.units]].map(([t,v])=>`<div>${t}<b class="${flag(c.gain)}">${v}</b></div>`).join("")}</div>`;
}
function render(){
 urls.forEach(u=>URL.revokeObjectURL(u));urls=[];
 const fx=erpFx.at();
 if(!shop||!shopDirectory.active(shop)){
   root.innerHTML='<div class="lf-head"><select id="pr-shop" disabled><option>暂无启用店铺</option></select></div><p>请先在店铺管理中新增并启用店铺，再从产品表选择 SKU。</p>';
   return;
 }
 const all=data.rows.filter(r=>shopDirectory.same(r.shop,shop)&&shopDirectory.active(shop)),active=all.filter(r=>!r.paused),s=config()||rates;
 const list=all.filter(r=>(mode==="all"||!!r.paused===(mode==="paused"))&&[r.sku].some(x=>keyOf(x).includes(keyOf(query))));
 const cols=["图片 / SKU","含税-售价<br>（USD）","含税-售价<br>（MXN）","采购","头程","退款占比","佣金","RFC-税率","店铺税点","尾程费用","固定成本","仓储费","广告费","折扣","毛利润<br>（MXN）","利润率","毛利润<br>（RMB）","头程运费","盈亏平衡ACOS","不含广告(MXN)","中VS墨","墨VS美","回报率","操作"];
 root.innerHTML=`<div class="lf-head"><select aria-label="利润店铺" id="pr-shop">${opts(stores(),shop)}</select>${btn("店铺税率与汇率","settings")}<span class="pr-space"></span>${btn("导入定价表","import")}${btn("＋ 新增 SKU","new","","main")}</div>
 <div class="pr-rate">RFC 税率 <b>${s.rfc}%</b>　店铺税点 <b>${s.tax}%</b>　1 RMB = ${fmt(fx?.cny??s.cny,6)} MXN　1 MXN = ${fmt(fx?.usd??s.usd,8)} USD　·　${fx?"欧洲央行参考汇率 "+fx.date:"未取得官方汇率，使用配置值"}</div>
 <div class="lf-stats"><div>启用 SKU<strong>${new Set(active.map(r=>r.sku)).size}</strong></div><div>启用方案<strong>${active.length}</strong></div><div>亏损方案<strong class="lf-red">${active.filter(r=>calc(r).gain<0).length}</strong></div><div>已暂停方案<strong>${all.length-active.length}</strong></div></div>
 <div class="lf-head">${[["active","启用中"],["paused","已暂停"],["all","全部"]].map(([k,t])=>btn(t,"mode",k,mode===k?"main":"plain")).join("")}<input id="pr-query" value="${h(query)}" placeholder="搜索 SKU"><span>共 ${list.length} 条 · 单件测算，金额默认 MXN</span></div>
 <div class="lf-scroll"><table><thead><tr>${cols.map((t,i)=>{const tip=({3:"采购成本（MXN）",4:"头程运费折合 MXN",17:"单件头程运费（RMB），已计入头程",20:"1 RMB 折合 MXN",21:"1 MXN 折合 USD"})[i];return (tip?'<th title="'+tip+'">':"<th>")+t+"</th>"}).join("")}</tr></thead><tbody>${list.map(r=>{
 const c=calc(r),f=k=>fmt(c.fee(k))+"<small>"+fmt(r[k])+"%</small>";
 const values=[`<span class="lf-photo" data-pic="${h(r.sku)}" data-img="${h(r.img)}">◇</span>${btn(r.sku,"edit",r.id,"link")}`,fmt(c.dollar),fmt(r.price),fmt(r.buy*c.cny),fmt(r.first*c.cny),f("refund"),f("commission"),f("rfc"),f("tax"),fmt(r.last),fmt(r.fixed),f("storage"),f("ads"),f("discount"),fmt(c.gain,3),percent(c.margin),fmt(c.profit),fmt(r.first),percent(c.acos),fmt(c.before),fmt(c.cny,6),fmt(c.usd,8),percent(c.roi),btn("编辑","edit",r.id,"link")+btn(r.paused?"恢复":"暂停","toggle",r.id,r.paused?"ok":"danger")];
 return "<tr>"+values.map((v,i)=>`<td class="${i>=14&&i<=16?flag(c.gain):""}">${v}</td>`).join("")+"</tr>"
 }).join("")||`<tr><td colspan="${cols.length}" class="pr-empty">${all.length?"当前筛选没有结果":"当前店铺还没有定价方案，可导入定价表或新增 SKU。"}</td></tr>`}</tbody></table></div>`;
 root.querySelectorAll("[data-pic]").forEach(async el=>{const image=(el.dataset.img?(await shipmentImageStore(el.dataset.img).catch(()=>null))?.photo:null)||catalog.find(x=>priceSku(listing.code(x))===priceSku(el.dataset.pic))?.image;if(el.isConnected&&image instanceof Blob){const img=new Image();img.src=URL.createObjectURL(image);urls.push(img.src);el.replaceChildren(img)}});
}
function popup(title,html,action,submit){
 dialog.innerHTML=`<div class="lf-head"><h3>${h(title)}</h3>${btn("关闭 ×","close","","link")}</div><form>${html}<div role="alert"></div><button class="lf-main">${action}</button></form>`;
 const form=dialog.querySelector("form");
 form.onsubmit=async e=>{
 e.preventDefault();if(form.dataset.busy)return;form.dataset.busy="yes";const before=structuredClone(data),prev=shop;
 try{await submit(form);if(!form.isConnected)return;persist();dialog.close();render()}
 catch(err){delete form.dataset.busy;shop=prev;data=before;form.querySelector("[role=alert]").textContent=err.message}
 };
 if(!dialog.open)dialog.showModal();return form;
}
function field(k,v){
 const fx=erpFx.at();
 if(fx&&["cny","usd"].includes(k))return '<label>'+labels[k]+' · 自动<input type="number" step="any" name="'+k+'" readonly value="'+fx[k]+'"></label>';
 const num=typeof defaults[k]==="number";
 return `<label>${labels[k]}<input name="${k}" value="${h(v)}" ${num? (v===null?'':'required ')+'type="number" min="'+(["cny","usd","price"].includes(k)?"0.00000001":"0")+'" step="'+(["local","cross1","cross2"].includes(k)?"1":"any")+'" '+(pct.includes(k)?'max="100"':''):["sku","name"].includes(k)?"required":""} ${k==="sku"?'list="pr-catalog"':""}></label>`;
}
function values(form){
 const obj={};for(const [k,v] of new FormData(form))obj[k]=typeof defaults[k]==="number"?(v===""?null:Number(v)):v.trim();return obj;
}
function batchPricing(products){
 const rows=products.map(p=>{
  const used=data.rows.filter(r=>shopDirectory.same(r.shop,shop)&&priceSku(r.sku)===priceSku(listing.code(p)));
  let name="标准",i=2;
  while(used.some(r=>r.name===name))name="方案 "+i++;
  return {...defaults,...config(),id:uid(),shop,sku:listing.code(p),name,price:"",buy:p.purchaseCost??"",first:p.freightCost??"",fixed:0};
 });
 const fields=["price","buy","first","last","fixed","ads"];
 const form=popup(shop+" · 批量定价（"+rows.length+" 款）",
 '<small>按店铺税率及汇率测算。其余参数可在保存后逐款编辑。</small><div class="lf-scroll pr-batch"><table><thead><tr><th>SKU</th>'+fields.map(k=>'<th>'+labels[k]+'</th>').join("")+'<th>毛利润 MXN</th><th>利润率</th></tr></thead><tbody>'+
 rows.map((r,i)=>'<tr><td>'+h(r.sku)+'<small>'+h(r.name)+'</small></td>'+fields.map(k=>'<td><input aria-label="'+h(r.sku+' '+labels[k])+'" required name="'+k+i+'" type="number" step="any" min="'+(k==="price"?0.01:0)+'" '+(k==="ads"?'max="100"':'')+' value="'+h(r[k])+'"></td>').join("")+'<td></td><td></td></tr>').join("")+'</tbody></table></div>',"保存全部定价",()=>{
  ensure();data.rows.unshift(...rows);mode="active";query="";
 });
 const refresh=()=>form.querySelectorAll("tbody tr").forEach((tr,i)=>{
  const inputs=[...tr.querySelectorAll("input")];
  inputs.forEach((el,j)=>rows[i][fields[j]]=el.valueAsNumber);
  const c=calc(rows[i]),valid=inputs.every(x=>x.validity.valid);
  tr.cells[7].textContent=valid?fmt(c.gain,3):"待补齐";
  tr.cells[8].textContent=valid?percent(c.margin):"—";
 });
 form.oninput=refresh;refresh();
}

async function pickProduct(){
 dialog.innerHTML='<div class="lf-head"><h3>选择 SKU · '+h(shop)+'</h3>'+btn("关闭 ×","close","","link")+'</div><input id="pr-find" placeholder="搜索 SKU、编码或品名" aria-label="搜索产品"><div id="pr-list">正在读取产品表…</div>';
 if(!dialog.open)dialog.showModal();
 const target=dialog.querySelector("#pr-list"),input=dialog.querySelector("#pr-find");
 input.focus();
 try{
  await window.prepareCatalog();
  catalog=await window.readPricingCatalog();
 }catch{target.textContent="产品表读取失败，请刷新重试。";return}
 const chosen=new Set();
 const amount=v=>v==null?"待填写":String(+v.toFixed(4));
 function list(){
  const rows=catalog.filter(p=>!data.rows.some(r=>shopDirectory.same(r.shop,shop)&&priceSku(r.sku)===priceSku(listing.code(p)))&&[p.sku,p.skuCode,p.name].some(v=>keyOf(v).includes(keyOf(input.value))));
  target.innerHTML='<div class="lf-scroll"><table><thead><tr><th><input type="checkbox" id="pr-all" aria-label="全选当前结果"></th><th>图片 / SKU</th><th>品名</th><th>采购 ¥</th><th>头程 ¥</th><th>合计 ¥</th><th>操作</th></tr></thead><tbody>'+rows.map(p=>{
   const has=data.rows.some(r=>shopDirectory.same(r.shop,shop)&&priceSku(r.sku)===priceSku(listing.code(p)));
   return '<tr><td><input type="checkbox" data-pick="'+h(p.sku)+'" aria-label="勾选 '+h(p.sku)+'" '+(chosen.has(p.sku)?'checked':'')+'></td><td><span class="lf-photo">◇</span>'+btn(listing.code(p),"choose",p.sku,"link")+'</td><td>'+h(p.name)+'</td><td>'+amount(p.purchaseCost)+'</td><td>'+amount(p.freightCost)+'</td><td>'+amount(p.purchaseCost==null||p.freightCost==null?null:p.purchaseCost+p.freightCost)+'</td><td>'+btn("选择","choose",p.sku,"plain")+'</td></tr>';
  }).join("")+'</tbody></table></div>'+(rows.length?'':'<p>没有匹配的未定价产品</p>')+btn("前往产品表","catalog","","link");
  target.insertAdjacentHTML("beforeend",'<div id="pr-selection"><span></span><button type="button" id="pr-next" class="lf-main">下一步 · 定价</button></div>');
  const all=target.querySelector("#pr-all"),next=target.querySelector("#pr-next");
  function sync(){
   const n=rows.filter(p=>chosen.has(p.sku)).length;
   all.checked=!!rows.length&&n===rows.length;all.indeterminate=n>0&&n<rows.length;
   next.disabled=!chosen.size;
   target.querySelector("#pr-selection span").textContent="已选 "+chosen.size+" 款 · 当前结果 "+rows.length+" 款";
   target.querySelectorAll('[data-pr="choose"]').forEach(b=>b.disabled=chosen.size>0);
  }
  target.onchange=e=>{
   const check=e.target;
   if(check!==all&&!check.hasAttribute('data-pick'))return;
   for(const box of check===all?target.querySelectorAll('[data-pick]'):[check]){
    box.checked=check.checked;
    if(box.checked)chosen.add(box.dataset.pick);else chosen.delete(box.dataset.pick);
   }
   sync();
  };
  next.onclick=()=>{
   const items=catalog.filter(p=>chosen.has(p.sku));
   if(items.length===1)edit(null,items[0]);else if(items.length)batchPricing(items);
  };
  sync();
  target.querySelectorAll(".lf-photo").forEach((el,i)=>{
   if(rows[i].image instanceof Blob){const img=new Image();img.src=URL.createObjectURL(rows[i].image);img.onload=img.onerror=()=>URL.revokeObjectURL(img.src);el.replaceChildren(img)}
  });
 }
 input.oninput=list;list();
}
function edit(existing,product){
 const used=data.rows.filter(x=>shopDirectory.same(x.shop,shop)&&x.sku===product?.sku);
 let name="标准",i=2;
 while(used.some(x=>x.name===name))name="方案 "+i++;
 const row=existing||{...defaults,...config(),name,sku:listing.code(product),price:0,buy:product.purchaseCost??"",first:product.freightCost??"",fixed:0};

 const form=popup(shop+" · "+row.sku+" · "+(existing?"编辑定价":"新增定价"),'<div id="pr-live"></div><datalist id="pr-catalog">'+opts(catalog.map(x=>x.sku))+'</datalist>'+[["定价与成本",["price","buy","first","last","fixed","cny","usd"]],["费用占售价比例",pct],["产品与数量",["sku","local","cross1","cross2"]]].map(([t,ks])=>'<b>'+t+'</b><div class="lf-fields">'+ks.map(k=>field(k,row[k])).join("")+'</div>').join("")+'<label>替换 SKU 图片<input type="file" accept="image/png,image/jpeg,image/webp" id="pr-picture"></label>',"保存定价",async f=>{
 const v={...values(f),name:row.name};if(!v.sku||!v.name)throw Error("请填写 SKU 和方案");
 if(data.rows.some(r=>r!==existing&&shopDirectory.same(r.shop,shop)&&r.sku===v.sku&&r.name===v.name))throw Error("此店铺已有同名方案，请换一个方案名称。");
 const pic=f.querySelector('#pr-picture').files[0];if(pic){v.img='price-'+uid();await shipmentImageStore(v.img,{photo:pic})}ensure();if(existing)Object.assign(existing,v,{img:v.img||(existing.sku===v.sku?existing.img:"")});else{data.rows.unshift({...v,shop,id:uid()});mode="active";query=""}
 });
 form.elements.sku.readOnly=true;
 const refresh=()=>form.querySelector("#pr-live").innerHTML=["price","buy","first"].some(k=>!form.elements[k].validity.valid)?"请填写售价、采购成本和头程成本后测算利润。":metrics(values(form));form.oninput=refresh;refresh();
}
async function parse(file){
 if(!window.XLSX)await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="./vendor/xlsx-0.20.3.full.min.js";s.onload=resolve;s.onerror=()=>reject(Error("Excel 组件未加载"));document.head.append(s)});
 const bytes=await file.arrayBuffer();const book=XLSX.read(bytes,{cellHTML:false,cellText:false});
 const name=book.SheetNames.find(n=>String(book.Sheets[n].R2?.v).includes("RFC")&&String(book.Sheets[n].S2?.v).includes("税点"));
 if(!name)throw Error("未找到含 RFC 和店铺税点的原版定价表。");
 const sheet=book.Sheets[name],rows=[],bad=[],counts=Object.create(null),warn=[];
 for(let i=3;i<=XLSX.utils.decode_range(sheet["!ref"]).e.r+1;i++){
 const get=k=>sheet[k+i]?.v,txt=k=>String(get(k)??"").trim(),n=k=>Number(get(k)??0),sku=txt("G").split(/\r?\n/)[0].trim();
 if(!sku&&!get("M"))continue;
 const price=n("M"),cny=n("AE"),rate=k=>Number((100*n(k)/price).toFixed(10));
 if(!sku||!(price>0&&cny>0&&n("AF")>0)||["R","S"].some(k=>!txt(k))){bad.push(i);continue}
 const row={sku,name:"标准",tag:txt("H"),upc:txt("I"),code:txt("J"),info:txt("K"),local:n("B"),cross1:n("C"),cross2:n("D"),price,buy:Number((n("N")/cny).toFixed(10)),first:n("AB"),last:n("T"),fixed:n("U"),refund:rate("P"),commission:rate("Q"),rfc:rate("R"),tax:rate("S"),storage:rate("V"),ads:rate("W"),discount:rate("X"),cny,usd:n("AF"),sourceRow:i,sourceStore:txt("F")};
 if(!Number.isFinite(calc(row).units)){row.local=row.cross1=row.cross2=null;warn.push(i)}
 if(!Number.isFinite(calc(row).gain)||pct.some(k=>row[k]<0||row[k]>100)){bad.push(i);continue}
 counts[sku]=(counts[sku]||0)+1;if(counts[sku]>1)row.name="方案 "+counts[sku];
 rows.push(row);
 }
 if(!rows.length)throw Error("没有可读取的定价行。请在 Excel 计算后保存。");
 for(const [global,path] of [["fflate","vendor/fflate-0.8.3.umd.js"],["findProductImages","product-workbook-images.js"]])if(!window[global])await new Promise((ok,no)=>{const s=document.createElement("script");s.src="./"+path;s.onload=ok;s.onerror=()=>no(Error("图片组件加载失败"));document.head.append(s)});
 const images=window.findProductImages(bytes,name,0,new Set(rows.map(r=>r.sourceRow)));
 return {name,rows,bad,warn,images};
}
function importDialog(){
 popup("导入定价表",'<label>选择原版定价工作簿<input type="file" required accept=".xlsx"></label><small>从 R、S 列金额与含税售价自动计算两项费率。先预览再确认。</small>',"预览",async form=>{
 const {name,rows,bad,warn,images}=await parse(form.querySelector("input").files[0]);
 const sample=rows[0],diff=rows.some(r=>Object.keys(rates).some(k=>r[k]!==sample[k]));
 const source=rows.filter(r=>r.sourceStore&&r.sourceStore!==name).length;
 popup("确认定价 · "+name,`<label>全部导入目标店铺<select name="target" required>${opts(stores(),shop)}</select>
 <div>${rows.length} 个方案 · ${new Set(rows.map(r=>r.sku)).size} 个 SKU · ${bad.length} 行跳过 · ${images.size} 张图片</div>
 <div>首行 RFC ${sample.rfc}%　店铺税点 ${sample.tax}%　中转墨 ${sample.cny}　墨转美 ${sample.usd}</div>
 <small>${diff?"各行费率不同，逐行保留，首行作为新增默认值。":""}${warn.length?"数量异常待核对行 "+warn.join("、")+"。":""}原表有 ${source} 行归属与表名不同。以目标店铺为准，同店同型号同方案将更新，保留暂停状态。${bad.length?"缺少型号或定价数据的行号 "+bad.join("、"):""}</small>
 <div class="lf-scroll"><table><thead><tr><th>原行</th><th>原归属</th><th>SKU</th><th>方案</th><th>售价</th><th>毛利润</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.sourceRow}</td><td>${h(r.sourceStore)}</td><td>${h(r.sku)}</td><td>${h(r.name)}</td><td>${r.price}</td><td>${fmt(calc(r).gain,3)}</td></tr>`).join("")}</tbody></table></div>`,"确认导入",async f=>{
 const target=f.elements.target.value.trim();if(!stores().includes(target))throw Error("请填写店铺");
 shop=target;const conf=ensure();for(const k in rates)conf[k]=sample[k];conf.source="定价表 · "+name;
 for(const r of rows){const prev=data.rows.find(x=>shopDirectory.same(x.shop,shop)&&x.sku===r.sku&&x.name===r.name);const id=prev?.id||uid();const photo=images.get(r.sourceRow);if(photo){r.img="price-"+id;await shipmentImageStore(r.img,{photo:new Blob([photo.image])})}if(prev)Object.assign(prev,r);else data.rows.push({...r,id,shop})}
 mode="active";query="";
 });
 });
}
function handle(e){
 const b=e.target.closest("[data-pr]");if(!b)return;
 const {pr,id}=b.dataset,r=data.rows.find(x=>x.id===id);
 if(pr==="close")dialog.close();
 if(pr==="new")pickProduct();
 if(pr==="choose")edit(null,catalog.find(p=>p.sku===id));
 if(pr==="catalog"){dialog.close();window.navigateERP("products")}
 if(pr==="edit")edit(r);
 if(pr==="mode"){mode=id;render()}
 if(pr==="toggle"){
 const group=data.rows.filter(x=>shopDirectory.same(x.shop,shop)&&x.sku===r.sku&&!!x.paused===!!r.paused);
 popup((r.paused?"恢复":"暂停")+" · "+r.sku,`<div>${h(shop)} · 保留历史定价与其他店铺数据</div>`+(group.length>1?'<label>操作范围<select name="scope"><option value="all">该 SKU 全部方案</option><option value="one">仅当前方案</option></select></label>':""),"确认",f=>{const state=!r.paused;for(const x of f.elements.scope?.value==="all"?group:[r])x.paused=state});
 }

 if(pr==="settings")popup(shop+" · 店铺参数",'<div class="lf-fields">'+Object.keys(rates).map(k=>field(k,(config()||rates)[k])).join("")+'</div><label><input type="checkbox" name="apply">同步更新本店所有方案（含暂停）</label>',"保存",f=>{const v=values(f);delete v.apply;Object.assign(ensure(),v,{source:"手动设置"});if(f.elements.apply.checked)data.rows.filter(x=>shopDirectory.same(x.shop,shop)).forEach(x=>Object.assign(x,v))});
 if(pr==="import")importDialog();
}
root.onclick=dialog.onclick=handle;
root.onchange=e=>{if(e.target.id==="pr-shop"){shop=e.target.value;query="";mode="active";render()}};
root.oninput=e=>{if(e.target.id==="pr-query"){query=e.target.value;render();root.querySelector("#pr-query").focus()}};
window.addEventListener('erp-rates',()=>{if(data&&root.classList.contains('active'))render()});
window.showProfit=()=>{
 read();render();
 const req=indexedDB.open(productCatalogDatabaseName);
 req.onupgradeneeded=()=>req.transaction.abort();
 req.onsuccess=()=>{const db=req.result;if(db.objectStoreNames.contains("products")){
 const result=db.transaction("products").objectStore("products").getAll();
 result.onsuccess=()=>{catalog=result.result;if(root.classList.contains("active"))render()};
 }db.close()};
};
})();

// Product selection: only explicit saves persist, in the current ERP environment.
;(()=>{
 const calcPage=document.getElementById('pick-calc'),pool=document.getElementById('pick-pool'),h=escapeHtml;
 const headers='图片|产品名称|预计售价 (USD)|预计售价 (MXN)|采购成本 (MXN)|头程成本 (MXN)|退款损耗 (MXN)|平台佣金 (MXN)|预估税费 (MXN)|店铺税点 (MXN)|尾程运费 (MXN)|固定/其他成本 (MXN)|仓储费 (MXN)|实际广告费（税前）(MXN)|单件毛利 (MXN)|毛利率|单件毛利 (RMB)|盈亏平衡ACOS|采购单价 (RMB)|头程单件 (RMB)|广告前单件利润 (MXN)|广告前利润率|广告前单件利润 (RMB)|资金回报率|目标ACOS|预计TACOS|目标广告费剩余额度（含税）(MXN)|预计月销量（件）|回本周期（月）|包装长 (cm)|包装宽 (cm)|包装高 (cm)|单件毛重 (kg)|单件体积 (CBM)|单箱数量 (pcs)|海运报价 (RMB/CBM)|本批头程总费 (RMB)|整批备货成本 (RMB)|整批利润 (RMB)'.split('|');
 const groups=[
 ['商品与售价',[['name','产品名称'],['price','预计售价','MXN'],['monthly','预计月销量','件'],['qty','备货数量','件'],['buy','采购单价','RMB'],['first','头程单件','RMB']]],
 ['平台费用与营销',[['refund','退款损耗','%',3],['commission','平台佣金','%',20],['tax','预估税率','%',10.5],['shop','店铺税点','%',3],['last','尾程运费','MXN'],['other','固定 / 其他成本','MXN'],['storage','仓储费率','%',1],['adPct','广告费率（税前）','%']]],
 ['包装与海运',[['l','包装长','cm'],['w','包装宽','cm'],['z','包装高','cm'],['kg','单件毛重','kg'],['pack','单箱数量','件'],['rate','海运报价','RMB/CBM',3200]]],
 ['测算汇率',[['cny','1 人民币折合','MXN'],['usd','1 比索折合','USD']]]];
 const fields=groups.flatMap(g=>g[1]),percent=new Set([15,17,21,23,24,25]);
 const tips={28:'备货成本 ÷（单件毛利 RMB × 预计月销量）',17:'广告前利润率 ÷ (1 + 广告费税率)',23:'广告前单件利润 ÷ (采购成本 + 头程成本)',24:'(广告前利润率 − 目标广告后利润率) ÷ (1 + 广告费税率)',25:'含税广告费 ÷ 预计售价',26:'广告后单件利润 − 售价 × 目标广告后利润率，负值表示已超额',36:'包装长 × 宽 × 高 ÷ 1,000,000 × 海运报价 ÷ 单箱数量。按指定口径为单件分摊值。',37:'采购单价 × 备货数量',38:'广告后单件利润（RMB）× 备货数量'};
 function compute(v){
  const {price:p,buy,cny,usd,qty,pack,rate,l,w,z,peer}=v,vol=l*w*z/1e6,freight=pack&&vol&&v.rate!=null?vol*rate/pack:null;
  const first=v.first??freight,t=1+v.vat/100,fees=[v.refund,v.commission,v.tax,v.shop].map(r=>p*r/100),storage=p*v.storage/100;
  const cost=(buy+first)*cny,pre=p&&cny&&buy!=null&&first!=null?p-cost-fees.reduce((a,b)=>a+b,0)-v.last-v.other-storage:null;
  const post=pre==null?null:pre-v.ads*t;
  const nums=[null,null,p&&usd?p*usd:null,p,cny&&buy!=null?buy*cny:null,cny&&first!=null?first*cny:null,...fees,v.last??0,v.other??0,storage,v.ads??0,post,post==null?null:post/p,post==null?null:post/cny,pre==null?null:pre/p/t,buy,first,pre,pre==null?null:pre/p,pre==null?null:pre/cny,pre==null||!cost?null:pre/cost,pre==null?null:(pre/p-v.goal/100)/t,p?v.ads*t/p:null,post==null?null:post-p*v.goal/100,v.monthly,v.monthly&&qty&&post>0?buy*qty*cny/(post*v.monthly):null,l,w,z,v.kg,vol||null,pack,rate,freight,qty&&buy!=null?buy*qty:null,qty&&post!=null?post/cny*qty:null];
  return nums;
 }
 const fmt=(i,v)=>!Number.isFinite(v)?'—':percent.has(i)?(v*100).toFixed(2)+'%':i===33?v.toFixed(6):[29,30,31,32,34].includes(i)?String(v):v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
 const tone=(i,v)=>[14,15,16,20,21,22,23,26,38].includes(i)&&v!=null?v<0?'pk-loss':'pk-win':'';
 const pic=r=>r.photo?'<img alt="产品图" src="'+h(r.photo)+'">':'＋ 图片';
 const btn=(k,title,primary=false)=>'<button type="button" data-pick="'+k+'" class="lf-'+(primary?'main':'plain')+'">'+title+'</button>';
 let editing,photo='',revision=0,loading=false,manual=false;
 let access='',pending;
 const env=location.origin==='https://123.57.145.157'?'正式版':'测试版';
 function unlock(){
  if(pending)return pending;
  pending=new Promise((resolve,reject)=>{
   const dlg=document.createElement('dialog');dlg.className='lf-dialog';
   dlg.innerHTML='<form method="dialog"><h3>'+env+' · 选品池</h3><p>请输入选品池访问码，仅在本页使用。</p><input type="password" aria-label="选品池访问码" autocomplete="off" required autofocus style="width:100%"><p></p><div class="lf-head"><button type="button" class="lf-plain">取消</button><button class="lf-main" value="ok">确认</button></div></form>';
   dlg.querySelector('button').onclick=()=>dlg.close();
   dlg.onclose=()=>{const code=dlg.querySelector('input').value.trim();dlg.remove();pending=null;
    if(dlg.returnValue==='ok'&&code)resolve(code);else reject(Error('已取消访问'))};
   document.body.append(dlg);dlg.showModal();
  });
  return pending;
 }
 async function dbAction(op,row){
  if(!access)access=await unlock();
  let res;
  try{res=await fetch('https://123.57.145.157/api/v1/selection',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','Authorization':'Bearer '+access},body:JSON.stringify({op,row}),signal:AbortSignal.timeout(30000)})}
  catch{throw Error('数据库连接中断，请在选品池核对保存结果。')}
  if(res.status===401){access='';throw Error('访问码不正确，请核对版本后重试。')}
  if(res.status===409)throw Error('记录已改变，请刷新选品池后再操作。');
  if(!res.ok)throw Error(res.status===413?'图片过大，请换用小图。':'数据库操作未完成，请核对输入或稍后再试。');
  return res.json();
 }
 // Read the former browser store only when the user requests migration.
 async function previousRows(){
  const key=storageKey+'.selection';
  if(indexedDB.databases&&!(await indexedDB.databases()).some(d=>d.name===key))return [];
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open(key);
   req.onupgradeneeded=()=>req.transaction.abort();
   req.onerror=()=>req.error.name==='AbortError'?resolve([]):reject(req.error);
   req.onsuccess=()=>{
    const db=req.result,read=db.transaction('pool','readonly').objectStore('pool').getAll();
    read.onsuccess=()=>resolve(read.result);read.onerror=()=>reject(read.error);db.close();
   };
  });
 }

 function field([k,label,u,def],data){
  const val=data[k]??def??'';
  const min=['pack','qty'].includes(k)?1:['price','cny','usd'].includes(k)?0.00000001:0;
  return '<label>'+label+'<span><input name="'+k+'" '+(k==='name'?'maxlength="120" type="text" placeholder="填写产品名称"':'type="number" min="'+min+'" step="'+(['qty','pack','monthly'].includes(k)?1:'any')+'" '+(u==='%'?'max="100"':'')+' placeholder="'+(k==='first'?'按箱规自动算':['last','other','ads'].includes(k)?'0':'请输入')+'"')+(['name','price','buy','usd','cny'].includes(k)?' required':'')+' value="'+h(val)+'"><small>'+(u||'')+'</small></span></label>'
 }
 function table(records,actions){
  return '<div class="pk-table"><table><thead><tr>'+headers.map((t,i)=>'<th title="'+h(tips[i]||t)+'">'+t+'</th>').join('')+(actions?'<th>操作</th>':'')+'</tr></thead><tbody>'+records.map(r=>'<tr data-key="'+r.id+'"><td>'+pic(r)+'</td><td>'+h(r.v.name||'待命名')+'</td>'+compute(r.v).slice(2).map((v,j)=>'<td class="'+tone(j+2,v)+'">'+fmt(j+2,v)+'</td>').join('')+(actions?'<td>'+btn('edit','编辑')+btn('remove','删除')+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'
 }
 function form(row){
  const token=++revision;editing=row?.id;photo=row?.photo||'';loading=false;manual=!!row;
  const fx=erpFx.at(),data=row?{...row.v,adPct:row.v.adPct??(row.v.price?Number(((row.v.ads||0)*100/row.v.price).toFixed(8)):0)}:{cny:fx?.cny,usd:fx?.usd};
  const inputs=keys=>'<div class="pk-grid">'+keys.split(' ').map(k=>field(fields.find(a=>a[0]===k),data)).join('')+'</div>';
  const more=(title,keys,extra='')=>'<details open><summary>'+title+'</summary>'+inputs(keys)+extra+'</details>';
  calcPage.innerHTML='<form class="pk-layout"><section class="pk-box pk-inputs"><h3>商品参数</h3><div class="pk-upload"><label id="pk-img">'+pic({photo})+'<input hidden type="file" accept="image/png,image/jpeg,image/webp"></label>'+inputs('name')+btn('erase','移除图片')+'</div>'+
  inputs('price buy first last adPct qty monthly')+
  more('平台费用与税率','commission tax shop refund storage other')+
  more('包装与海运测算','l w z kg pack rate','<p>箱规体积 × 海运报价 ÷ 单箱数量。手填头程单件优先。</p>')+
  more('测算汇率','cny usd','<p id="pk-rate"></p>'+btn('rates','使用最新汇率'))+
  '</section><aside class="pk-box pk-summary"><h3>测算结果</h3><div id="pk-results"></div><p id="pk-msg" role="status"></p><div class="pk-buttons">'+btn('clear','清空')+'<button class="lf-main" type="submit">'+(row?'保存修改':'保存到选品池')+'</button></div></aside></form><details class="pk-box"><summary>查看全部 39 项明细</summary><div id="pk-details"></div></details>';
  const f=calcPage.querySelector('form'),el=k=>f.elements.namedItem(k),msg=f.querySelector('#pk-msg'),rate=f.querySelector('#pk-rate');
  rate.textContent=row?'已保存的测算汇率':fx?'欧洲央行 · '+fx.date:'等待获取汇率，也可手填';
  f.addEventListener('invalid',e=>{const d=e.target.closest('details');if(d)d.open=true},true);
  function values(){const v=Object.fromEntries(fields.map(([k,,u])=>[k,k==='name'?el(k).value.trim():el(k).value===''?(u==='%'?0:null):Number(el(k).value)]));return {...v,ads:v.price*v.adPct/100,vat:16,goal:row?.v.goal??12,peer:row?.v.peer??null}}
  function draw(){
   const v=values(),ns=compute(v);
   el('first').placeholder=ns[36]==null?'按箱规自动算':'自动 '+fmt(36,ns[36]);
   const lines=[['预计售价',ns[3]],['采购成本',ns[4]],['头程费用',ns[5]],['尾程运费',ns[10]],['平台佣金',ns[7]],['税费与店铺税点',v.price?ns[8]+ns[9]:null],['退款、仓储与其他',v.price?ns[6]+ns[12]+ns[11]:null],['广告费（含 16% 税）',ns[13]*(1+v.vat/100)],['总毛利',ns[14]]];
   const kpi=(i,title,display=fmt(i,ns[i]))=>'<article title="'+h(tips[i]||title)+'"><small>'+title+'</small><b class="'+tone(i,ns[i])+'">'+display+'</b></article>';
   f.querySelector('#pk-results').innerHTML='<table class="pk-break"><thead><tr><th>成本与收益</th><th>单件 · MXN</th><th>整批 · MXN</th></tr></thead><tbody>'+lines.map(([label,val],i)=>'<tr class="'+(i===8?tone(14,val):'')+'"><td>'+label+'</td><td>'+fmt(3,val)+'</td><td>'+fmt(3,val!=null&&v.qty?val*v.qty:null)+'</td></tr>').join('')+'</tbody></table>'+
   '<section class="pk-ratios">'+[17,24,25].map(i=>'<span>'+headers[i]+' <b>'+fmt(i,ns[i])+'</b><i tabindex="0" aria-label="计算口径">!<small role="tooltip">'+h(tips[i].replace('目标广告后利润率',v.goal+'%').replace('(1 + 广告费税率)','1.16'))+'</small></i></span>').join('')+'</section>'+
   '<section class="pk-kpi">'+kpi(16,'单件毛利 · RMB')+kpi(15,'毛利率')+kpi(38,'总毛利 · RMB')+kpi(37,'备货成本 · RMB')+kpi(23,'资金回报率')+kpi(28,'回本周期 · 月',ns[14]!=null&&ns[14]<=0&&v.monthly&&v.qty?'无法回本':fmt(28,ns[28]))+'</section>';
   const wrap=calcPage.querySelector('#pk-details'),x=wrap.firstChild?.scrollLeft||0;
   wrap.innerHTML=table([{v,photo}],false);wrap.firstChild.scrollLeft=x;
   msg.textContent=ns[14]==null?'请补全售价、采购、头程或箱规及汇率。':'未保存的内容在离开页面后清空。';
  }
  function refresh(){
   const r=erpFx.at();if(!r||token!==revision)return;
   el('cny').value=r.cny;el('usd').value=r.usd;rate.textContent='欧洲央行 · '+r.date;draw();
  }
  if(!row)erpFx.update().then(()=>{if(!manual)refresh()});
  f.oninput=e=>{if(['cny','usd'].includes(e.target.name)){manual=true;rate.textContent='手动汇率'}draw()};
  const upload=f.querySelector('#pk-img'),file=upload.querySelector('input');
  function setPhoto(src){photo=src;upload.innerHTML=pic({photo});upload.append(file);draw()}
  file.onchange=async()=>{
   const image=file.files[0];file.value='';if(!image)return;
   loading=true;
   try{
    const bmp=await createImageBitmap(image);if(token!==revision){bmp.close();return}
    const canvas=document.createElement('canvas'),scale=Math.min(1,800/Math.max(bmp.width,bmp.height));
    canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));
    canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();setPhoto(canvas.toDataURL('image/webp',.88));
   }catch{msg.textContent='图片读取失败，请重新选择'}finally{if(token===revision)loading=false}
  };
  f.onclick=e=>{
   const a=e.target.dataset.pick;
   if(a==='erase'&&!loading)setPhoto('');
   if(a==='clear'){form();window.scrollTo(0,0)}
   if(a==='rates'){manual=false;refresh();erpFx.update().then(()=>{if(!manual)refresh()})}
  };
  f.onsubmit=async e=>{
   e.preventDefault();const v=values();
   if(loading){msg.textContent='请等待图片处理完成';return}
   if(!v.name||!Number.isFinite(compute(v)[14])){msg.textContent='请填写产品名称、售价、采购、头程或完整箱规。';return}
   const submit=f.querySelector('[type=submit]');submit.disabled=true;
   try{await dbAction('put',{id:editing||crypto.randomUUID(),rev:row?.rev||0,photo,v,time:Date.now()});if(token===revision)window.navigateERP('pick-pool')}
   catch(err){msg.textContent=err.message;submit.disabled=false}
  };
  draw();
 }
 async function list(){
  const token=++revision;
  pool.innerHTML='<section class="pk-box"><div class="lf-head"><input type="search" placeholder="搜索产品名称" aria-label="搜索产品名称"><span></span>'+btn('migrate','迁移旧版选品')+btn('lock','锁定')+btn('new','＋ 新建测算',true)+'</div><div id="pk-list">读取中…</div><p>'+env+'服务器数据库 · 本页使用保存时的汇率。编辑后可更新汇率。</p></section>';
  const target=pool.querySelector('#pk-list'),query=pool.querySelector('input');
  try{
   const rows=(await dbAction('getAll')).sort((a,b)=>b.time-a.time);if(token!==revision)return;
   function draw(){
    const result=rows.filter(r=>r.v.name.toLowerCase().includes(query.value.toLowerCase().trim()));
    pool.querySelector('.lf-head span').textContent='共 '+result.length+' 款';
    target.innerHTML=result.length?table(result,true):'<p>暂无匹配的产品。可在利润计算中保存感兴趣的产品。</p>';
   }
   query.oninput=draw;
   pool.onclick=async e=>{
    const a=e.target.dataset.pick;if(!a)return;
    const row=rows.find(r=>r.id===e.target.closest('tr')?.dataset.key);
    if(a==='lock'){access='';pool.onclick=null;target.replaceChildren();window.navigateERP('pick-calc');return}
    if(a==='migrate'){
     try{
      const old=(await previousRows()).filter(x=>!rows.some(r=>r.id===x.id));
      if(!old.length)return alert('当前浏览器没有待迁移的旧版选品。');
      if(!confirm('将 '+old.length+' 条旧版选品及图片保存至'+env+'数据库？已有同编号记录不会被覆盖。'))return;
      for(const x of old)await dbAction('put',x);
      list();
     }catch(err){alert(err.message)}
     return;
    }
    if(a==='new'||a==='edit'){window.navigateERP('pick-calc');if(row)form(row);window.scrollTo(0,0)}
    if(a==='remove'&&row&&confirm('从选品池删除「'+row.v.name+'」？')){
     try{await dbAction('delete',{id:row.id,rev:row.rev});rows.splice(rows.indexOf(row),1);draw()}catch(err){alert(err.message)}
    }
   };
   draw();
  }catch(err){if(token!==revision)return;target.innerHTML=h(err.message)+' '+btn('retry','重新连接');pool.onclick=e=>{if(e.target.dataset.pick==='retry')list();if(e.target.dataset.pick==='new')window.navigateERP('pick-calc')}}
 }
 window.pickView=id=>{
  revision++;calcPage.replaceChildren();pool.replaceChildren();photo='';
  if(id==='pick-calc')form();
  if(id==='pick-pool'){
 const saved=()=>{pool.replaceChildren();list()}
 async function call(op,body){
  if(!access)access=await unlock()
  const result=await fetch('/api/v1/selection',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:JSON.stringify({op:'research',action:op,body}),redirect:'error',cache:'no-store'})
  if(result.status===401){access='';throw Error('正式版访问码不正确')}
  if(result.status===503)throw Error('请检查正式版选品服务配置')
  return result
 }
 openSelection(pool,saved,call)
}
 };
})();
