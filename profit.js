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
 data.shop=shop;const s=JSON.stringify(data);localStorage.setItem(key,s);rev=s;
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
function priceIndex(rows){
 const map=new Map();
 for(const r of rows){
   if(shopDirectory.identity(r.shop)!==shopDirectory.identity('跨境1店'))continue;
   const k=r.sku;
   if(!map.has(k))map.set(k,[]);
   if(!r.paused)map.get(k).push(r);
 }
 return new Map([...map].map(([sku,plans])=>{
   const r=plans.length===1?plans[0]:null;
   if(!r)return [sku,{reason:plans.length?'多个启用方案，请保留一个':'已暂停'}];
   const c=calc(r);
   const unit=c.usdGain;
   return [sku,Number.isFinite(unit)&&c.usd>0?{unit,pricing:Object.fromEntries(Object.keys(defaults).filter(k=>typeof defaults[k]==="number").map(k=>[k,r[k]]))}:{reason:'请核对成本与汇率'}];
 }));
}
function rememberPrices(previous){
 const old=priceIndex(previous.rows),next=priceIndex(data.rows);
 const history=new Map(data.dailyPrices||[]);
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
 for(const sku of new Set([...old.keys(),...next.keys()])){
   const a=old.get(sku),b=next.get(sku)||{reason:'待定价'};
   if(JSON.stringify(a)===JSON.stringify(b))continue;
   const entries=history.get(sku)||[['',a||b]];
   history.set(sku,[...entries.filter(([date])=>date!==day),[day,b]]);
 }
 data.dailyPrices=[...history];
}
window.dailyPriceLookup=()=>{
 const source=JSON.parse(localStorage.getItem(key)||'{"rows":[]}');
 const current=priceIndex(source.rows),history=new Map(source.dailyPrices||[]);
 return (store,sku,date)=>{
   if(shopDirectory.identity(store)!==shopDirectory.identity('跨境1店'))return {reason:'未接入'};
   const hit=history.get(sku)?.filter(([d])=>d<=date).at(-1);
   const item=hit?.[1]||current.get(sku)||{reason:'待定价'};
   return item.pricing?{unit:calc(item.pricing,date).usdGain}:item;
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
   root.innerHTML='<div class="lf-head"><select id="pr-shop" disabled><option>暂无启用店铺</option></select>'+btn("前往店铺管理","shop")+'</div><p>请先在店铺管理中新增并启用店铺，再从产品表选择 SKU。</p>';
   return;
 }
 const all=data.rows.filter(r=>shopDirectory.same(r.shop,shop)&&shopDirectory.active(shop)),active=all.filter(r=>!r.paused),s=config()||rates;
 const list=all.filter(r=>(mode==="all"||!!r.paused===(mode==="paused"))&&[r.sku].some(x=>keyOf(x).includes(keyOf(query))));
 const cols=["图片 / SKU","含税-售价<br>（USD）","含税-售价<br>（MXN）","采购","头程","退款占比","佣金","RFC-税率","店铺税点","尾程费用","固定成本","仓储费","广告费","折扣","毛利润<br>（MXN）","利润率","毛利润<br>（RMB）","头程运费","盈亏平衡ACOS","不含广告(MXN)","中VS墨","墨VS美","回报率","操作"];
 root.innerHTML=`<div class="lf-head"><select aria-label="利润店铺" id="pr-shop">${opts([...new Set([shop,...stores()])],shop)}</select>${btn("店铺管理","shop")}${btn("店铺税率与汇率","settings")}<span class="pr-space"></span>${btn("导入定价表","import")}${btn("＋ 新增 SKU","new","","main")}</div>
 <div class="pr-rate">RFC 税率 <b>${s.rfc}%</b>　店铺税点 <b>${s.tax}%</b>　1 RMB = ${fmt(fx?.cny??s.cny,6)} MXN　1 MXN = ${fmt(fx?.usd??s.usd,8)} USD　·　${fx?"欧洲央行参考汇率 "+fx.date:"未取得官方汇率，使用配置值"}</div>
 <div class="lf-stats"><div>启用 SKU<strong>${new Set(active.map(r=>r.sku)).size}</strong></div><div>启用方案<strong>${active.length}</strong></div><div>亏损方案<strong class="lf-red">${active.filter(r=>calc(r).gain<0).length}</strong></div><div>已暂停方案<strong>${all.length-active.length}</strong></div></div>
 <div class="lf-head">${[["active","启用中"],["paused","已暂停"],["all","全部"]].map(([k,t])=>btn(t,"mode",k,mode===k?"main":"plain")).join("")}<input id="pr-query" value="${h(query)}" placeholder="搜索 SKU"><span>共 ${list.length} 条 · 单件测算，金额默认 MXN</span></div>
 <div class="lf-scroll"><table><thead><tr>${cols.map((t,i)=>{const tip=({3:"采购成本（MXN）",4:"头程运费折合 MXN",17:"单件头程运费（RMB），已计入头程",20:"1 RMB 折合 MXN",21:"1 MXN 折合 USD"})[i];return (tip?'<th title="'+tip+'">':"<th>")+t+"</th>"}).join("")}</tr></thead><tbody>${list.map(r=>{
 const c=calc(r),f=k=>fmt(c.fee(k))+"<small>"+fmt(r[k])+"%</small>";
 const values=[`<span class="lf-photo" data-pic="${h(r.sku)}" data-img="${h(r.img)}">◇</span>${btn(r.sku,"edit",r.id,"link")}`,fmt(c.dollar),fmt(r.price),fmt(r.buy*c.cny),fmt(r.first*c.cny),f("refund"),f("commission"),f("rfc"),f("tax"),fmt(r.last),fmt(r.fixed),f("storage"),f("ads"),f("discount"),fmt(c.gain,3),percent(c.margin),fmt(c.profit),fmt(r.first),percent(c.acos),fmt(c.before),fmt(c.cny,6),fmt(c.usd,8),percent(c.roi),btn("编辑","edit",r.id,"link")+btn(r.paused?"恢复":"暂停","toggle",r.id,r.paused?"ok":"danger")];
 return "<tr>"+values.map((v,i)=>`<td class="${i>=14&&i<=16?flag(c.gain):""}">${v}</td>`).join("")+"</tr>"
 }).join("")||`<tr><td colspan="${cols.length}" class="pr-empty">${all.length?"当前筛选没有结果":"当前店铺还没有定价方案，可导入定价表或新增 SKU。"}</td></tr>`}</tbody></table></div>`;
 root.querySelectorAll("[data-pic]").forEach(async el=>{const image=(el.dataset.img?(await shipmentImageStore(el.dataset.img).catch(()=>null))?.photo:null)||catalog.find(x=>x.sku===el.dataset.pic)?.image;if(el.isConnected&&image instanceof Blob){const img=new Image();img.src=URL.createObjectURL(image);urls.push(img.src);el.replaceChildren(img)}});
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
  const used=data.rows.filter(r=>shopDirectory.same(r.shop,shop)&&r.sku===p.sku);
  let name="标准",i=2;
  while(used.some(r=>r.name===name))name="方案 "+i++;
  return {...defaults,...config(),id:uid(),shop,sku:p.sku,name,price:"",buy:p.purchaseCost??"",first:p.freightCost??"",fixed:0};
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
  const rows=catalog.filter(p=>!data.rows.some(r=>shopDirectory.same(r.shop,shop)&&r.sku===p.sku)&&[p.sku,p.skuCode,p.name].some(v=>keyOf(v).includes(keyOf(input.value))));
  target.innerHTML='<div class="lf-scroll"><table><thead><tr><th><input type="checkbox" id="pr-all" aria-label="全选当前结果"></th><th>图片 / SKU</th><th>品名</th><th>采购 ¥</th><th>头程 ¥</th><th>合计 ¥</th><th>操作</th></tr></thead><tbody>'+rows.map(p=>{
   const has=data.rows.some(r=>shopDirectory.same(r.shop,shop)&&r.sku===p.sku);
   return '<tr><td><input type="checkbox" data-pick="'+h(p.sku)+'" aria-label="勾选 '+h(p.sku)+'" '+(chosen.has(p.sku)?'checked':'')+'></td><td><span class="lf-photo">◇</span>'+btn(p.sku,"choose",p.sku,"link")+'</td><td>'+h(p.name)+'</td><td>'+amount(p.purchaseCost)+'</td><td>'+amount(p.freightCost)+'</td><td>'+amount(p.purchaseCost==null||p.freightCost==null?null:p.purchaseCost+p.freightCost)+'</td><td>'+btn("选择","choose",p.sku,"plain")+'</td></tr>';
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
 const row=existing||{...defaults,...config(),name,sku:product.sku,price:0,buy:product.purchaseCost??"",first:product.freightCost??"",fixed:0};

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
 if(pr==="shop")window.navigateERP("shop-admin");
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
