// Freight is counted once per ticket. Order lines, receipts and dispatches reference stable IDs.
(() => {
  "use strict";
  const key = storageKey + ".fulfillment.v1";
  const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join("-");
  const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Mexico_City"}).format(new Date());
  const dateTime = () => today()+"T10:00";
  const h = escapeHtml, unique = xs => [...new Set(xs.filter(Boolean))];
  const total = (rows, fn) => rows.reduce((n,r)=>n+Number(fn(r)||0),0);
  const money = v => v==null ? "—" : "¥"+Number(v).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});
  const phase = ["已预约","已发指令","已送仓","平台已签收"];
  const empty = () => ({lines:[],events:[],dates:[],hidden:[],payments:{},audit:[]});
  let version, db, page, all, urls=[], search="", store="", sku="", provider="", masterId="", paid="", wh="", orderDay="";
  function read(){
    version=localStorage.getItem(key);
    db=version ? JSON.parse(version) : empty();
  }
  read();
  const has = id => db.lines.some(l=>l.ticket===id);
  const locked = id => has(id)||!!db.payments[id];
  const ticket = id => all.find(r=>r.id===id);
  const line = id => db.lines.find(r=>r.id===id);
  const events = l => db.events.filter(e=>e.line===l.id);
  const received = l=>total(l.receipts,r=>r.qty);
  const sent = l=>total(events(l),e=>e.status>=2?e.qty:0);
  const held = l=>total(events(l),e=>e.status<2?e.qty:0);
  const stock = l=>received(l)-sent(l);
  const free = l=>stock(l)-held(l);
  const rowKey = l=>JSON.stringify([l.store,l.sku,l.warehouse]);
  const group = l=>db.lines.filter(x=>shopDirectory.active(x.store)&&rowKey(x)===rowKey(l));
  const sameMaster = r=>rawShipments().filter(t=>t.masterId===r.masterId);
  const btn=(title,action,id="",cls="link")=>`<button type="button" class="lf-${cls}" data-flow="${action}" data-key="${h(id)}">${h(title)}</button>`;
  const master=r=>r.masterId?btn(r.masterId+" · "+sameMaster(r).length+" 票","master",r.id):"—";
  const note = v=>`<small>${h(v)}</small>`;
  const option=(v,t,sel)=>`<option value="${h(v)}" ${String(v)===String(sel)?"selected":""}>${h(t)}</option>`;
  const options=(arr,v)=>unique(arr).sort().map(x=>option(x,x,v)).join("");
  const filter=(k,label,arr,v)=>`<select aria-label="${label}" data-filter="${k}">${option("",label,v)}${options(arr,v)}</select>`;
  const shopField=(k,v)=>'<label>店铺<select required name="'+k+'"><option value="">请选择已启用店铺</option>'+shopDirectory.names().map(x=>option(x,x,shopDirectory.name(v))).join('')+'</select></label>';
  const field=(label,k,v="",type="text",extra="required")=>`<label>${label}<input name="${k}" type="${type}" value="${h(v)}" ${extra}></label>`;
  const qty=(label,v,k="qty",min=1)=>field(label,k,v,"number","required min="+min+" step=1");
  const select=(label,k,html)=>`<label>${label}<select required name="${k}">${html}</select></label>`;
  const td=(value,cls="")=>`<td class="${cls}">${value}</td>`;
  const tr=cells=>"<tr>"+cells.map(x=>Array.isArray(x)?td(...x):td(x)).join("")+"</tr>";
  const table=(headers,rows,none="暂无符合条件的数据")=>`<div class="lf-scroll"><table><thead><tr>${headers.map(v=>"<th>"+v+"</th>").join("")}</tr></thead><tbody>${rows.join("")||trEmpty(headers.length,none)}</tbody></table></div>`;
  const trEmpty=(n,text)=>`<tr><td colspan="${n}" class="lf-empty">${h(text)}</td></tr>`;
  const stats=items=>'<div class="lf-stats">'+items.map(([k,v,c])=>`<div>${k}<strong class="${c||""}">${h(v)}</strong></div>`).join("")+"</div>";
  const photo=l=>`<span class="lf-photo" data-photo="${h(l.sku)}" data-ticket="${h(l.ticket)}">◇</span>`;
  const item=l=>photo(l)+btn(l.sku,"trace",l.id);
  async function images(root){
    const cells=[...root.querySelectorAll("[data-photo]")];
    if(!cells.length)return;
    const catalog=await readCatalogImages(unique(cells.map(c=>c.dataset.photo))).catch(()=>({}));
    const cache=new Map();
    for(const c of cells){
      const {photo:code,ticket:id}=c.dataset;
      if(!c.isConnected)continue;
      if(!catalog[code]&&id&&!cache.has(id))cache.set(id,await shipmentImageStore(id).catch(()=>null));
      const blob=catalog[code]||cache.get(id)?.[code];
      if(!(blob instanceof Blob)||!c.isConnected)continue;
      const img=new Image();img.alt=code;img.src=URL.createObjectURL(blob);urls.push(img.src);c.replaceChildren(img);
    }
  }
  const dlg=document.createElement("dialog");
  dlg.className="lf-dialog";document.body.append(dlg);
  function open(title,html,save,fn){
    dlg.innerHTML=`<div class="lf-head"><h3>${h(title)}</h3>${btn("关闭 ×","close")}</div><form>${html}<p role="alert"></p>${fn?'<button class="lf-main">'+h(save)+'</button>':""}</form>`;
    dlg.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      if(!fn)return;
      const backup=structuredClone(db);
      try{
        if(version!==localStorage.getItem(key)||dlg.dataset.stale==="1")throw Error("数据已在其他窗口更新，请关闭后重试。");
        const f=Object.fromEntries(new FormData(e.target));
        for(const k in f) f[k]=f[k].trim();
        const error=fn(f,e.target);
        if(error)throw Error(error);
        const serialized=JSON.stringify(db);
        localStorage.setItem(key,serialized);version=serialized;
      }catch(err){db=backup;dlg.querySelector('[role=alert]').textContent=err.message;return}
      dlg.close();renderAll();
    };
    dlg.dataset.stale="";if(!dlg.open)dlg.showModal();images(dlg);
  }
  function validate(next){
    const prev=rawShipments().find(r=>r.id===next.id);
    if(next.masterId&&rawShipments().some(r=>r.id!==next.id&&r.masterId===next.masterId&&r.provider!==next.provider)){
      alert("同一个总 Shipment ID 只能关联同一货代。");return false;
    }
    if(prev&&locked(next.id)&&["store","provider","orderDate","quantity"].some(k=>String(next[k]??"")!==String(prev[k]??""))){
      alert("已下推或已付款，不可修改店铺、货代、下单日和数量。");return false;
    }
    if(db.payments[next.id]&&enrich(next).costTotal!==db.payments[next.id].amount){alert("请先撤销付款标记，再改金额。");return false}
    return true;
  }
  function match(r){
    return (!provider||r.provider===provider)&&(!masterId||r.masterId===masterId)&&(!search||[r.masterId,r.trackingNo,r.customerOrderNo,r.platformShipmentNo,r.orderDate,...db.lines.filter(l=>l.ticket===r.id).flatMap(l=>[l.ship,l.sku,l.batch]),...(r.declarationItems||[]).map(x=>x.sku)].some(x=>keyOf(x).includes(search)));
  }
  function freight(){
    const rows=all.filter(r=>match(r)&&(!store||shopDirectory.same(r.store,store)||db.lines.some(l=>l.ticket===r.id&&shopDirectory.same(l.store,store)))&&(!sku||(r.declarationItems||[]).some(x=>x.sku===sku)||db.lines.some(l=>l.ticket===r.id&&l.sku===sku)));
    const status=r=>db.payments[r.id]?"已付款":r.costTotal==null?"待补费用":"待付款";
    const bills=rows.filter(r=>!paid||status(r)===paid);
    return stats([["待付款",money(total(rows,r=>status(r)==="待付款"?r.costTotal:0)),"lf-red"],["已付款",money(total(rows,r=>db.payments[r.id]?.amount)),"lf-green"],["待补费用",rows.filter(r=>r.costTotal==null).length+" 票"],["当前列表",bills.length+" 票"]])+
    table(["物流单号 / 客户单号","总 Shipment ID","货代","店铺","总方数","账单方数","单价 / 方","整票应付","付款状态","分摊 / 件"],bills.map(r=>tr([
      btn(shipmentDisplayNo(r),"detail",r.id)+note(r.customerOrderNo),master(r),h(r.provider),[h(r.store),"lf-pink"],fmtNum(r.volume,3),fmtNum(r.billedVolume,3),money(r.quotedCbmRate),[money(r.costTotal),"lf-red"],
      r.costTotal==null?btn("补费用","edit",r.id):btn(db.payments[r.id]?"撤销付款":"标记已付款","pay",r.id,db.payments[r.id]?"ok":"plain")+note(db.payments[r.id]?.date),
      [money(r.avgCost),"lf-sent"]
    ])))+note("按货件计费，同票多个 SKU 只计一次。金额汇总涵盖当前筛选范围内的所有付款状态。");
  }
  function receiving(l){
    return received(l)<l.qty?btn("登记入库","receive",l.id):"";
  }
  function orders(rows){
    const pending=all.filter(r=>!has(r.id)&&match(r)&&(!store||shopDirectory.same(r.store,store))&&!sku&&(!orderDay||orderDay===r.orderDate));

    rows=rows.filter(l=>l.ticket&&(!orderDay||l.date===orderDay));
    return stats([["货件",(pending.length+unique(rows.map(l=>l.ticket)).length)+" 票"],["下单数量",total(rows,l=>l.qty)],["累计实收",total(rows,received)],["实际送仓",total(rows,sent),"lf-sent"]])+
    table(["店铺","批次","图片 / SKU","下单日期","物流单号","总 Shipment ID","平台 Shipment ID","每箱 × 箱数","下单数量","采购单价","采购成本","已送仓","剩余","占用","可派送","操作"],rows.map(l=>tr([
      [h(l.store),"lf-pink"],[h(l.batch),"lf-yellow"],item(l),h(l.date),btn(shipmentDisplayNo(ticket(l.ticket)),"detail",l.ticket),master(ticket(l.ticket)),
      btn(l.ship||"填写","line",l.id),l.pack?h(l.pack)+" × "+h(l.boxes):"—",l.qty,money(l.price),money(l.price==null?null:l.qty*l.price),[sent(l),"lf-sent"],l.qty-sent(l),held(l),Math.max(0,free(l)),btn("编辑 / 拆单","line",l.id)+receiving(l)+(free(l)>0?btn("安排送仓","send",l.id):"")
    ])),"暂无已填写 SKU 的货件。")+(pending.length?table(["待补货件","店铺","操作"],pending.map(r=>tr([h(shipmentDisplayNo(r)),h(r.store),btn("补充 SKU","push",r.id)]))):"");
  }
  let inventoryTab="detail";
  function ageCell(l){
    let shipped=sent(l),oldest=0,overdue=0;
    for(const receipt of [...l.receipts].sort((a,b)=>a.when.localeCompare(b.when))){
      const used=Math.min(shipped,receipt.qty);shipped-=used;
      const remaining=receipt.qty-used;
      if(!remaining)continue;
      const days=Math.max(0,Math.floor((Date.parse(today())-Date.parse(receipt.when.slice(0,10)))/86400000));
      oldest=Math.max(oldest,days);if(days>30)overdue+=remaining;
    }
    return overdue?['超期 '+overdue+' 件 · 最长 '+oldest+' 天','age-overdue']:stock(l)>0?oldest+' 天':'—';
  }
  function inventory(rows){
    const summary=new Map();
    for(const l of db.lines.filter(l=>shopDirectory.active(l.store)&&(!l.ticket||ticket(l.ticket))&&(!sku||l.sku===sku)&&(!wh||l.warehouse===wh))){const n=summary.get(l.sku)||{stock:0,sent:0,held:0};n.stock+=stock(l);n.sent+=sent(l);n.held+=held(l);summary.set(l.sku,n)}
    const tabs='<div class="inv-tabs" aria-label="库存视图">'+btn("店铺库存明细","inv-detail","",inventoryTab==="detail"?"main":"plain")+btn("总库存","inv-total","",inventoryTab==="total"?"main":"plain")+'</div>';
    if(inventoryTab==="total") return tabs+'<h3>总库存 · 全部启用店铺</h3>'+table(["SKU","在库","已预约","可派送","实际送仓"],[...summary].map(([sku,n])=>tr([h(sku),[n.stock,"lf-green"],n.held,n.stock-n.held,[n.sent,"lf-sent"]])));
    return tabs+stats([["待入库",total(rows,l=>l.qty-received(l))],["实际送仓",total(rows,sent),"lf-sent"],["在库",total(rows,stock),"lf-green"],["待送占用",total(rows,held)],["可派送",total(rows,l=>Math.max(0,free(l)))]])+
      '<h3>店铺库存明细</h3>'+table(["店铺","图片 / SKU","海外仓","来源票 / 批次","下单","实收","待入库","实际送仓","在库","在库时间","已预约","可派送","操作"],rows.map(l=>tr([
        [h(l.store),"lf-pink"],item(l),h(l.warehouse),h(l.ticket?shipmentDisplayNo(ticket(l.ticket)):"手工期初")+note(l.batch),l.qty,received(l),l.qty-received(l),[sent(l),"lf-sent"],[stock(l),"lf-green"],ageCell(l),held(l),Math.max(0,free(l)),btn("查看明细","trace",l.id)
      ])),"暂无库存明细。");
  }
  function calendar(list){
    const rows=list.filter(l=>!db.hidden.includes(rowKey(l)));
    const dates=unique([...db.dates,...db.events.map(e=>e.when.slice(0,10))]).sort();
    const visible=rows.flatMap(events);
    const actual=es=>total(es,e=>e.status>=2?e.qty:0);
    const lines=[...groupBy(rows,rowKey).values()].map(g=>{
      const l=g[0],es=g.flatMap(events);
      return tr([[item(l)+note(l.store+" · "+l.warehouse),"lf-pin"],total(g,received),...dates.map(d=>{
        const day=es.filter(e=>e.when.startsWith(d));
        const cells=day.sort((x,y)=>x.when.localeCompare(y.when)).map(e=>btn(e.when.slice(11)+" · "+e.qty+" 件","event",e.id,"stage"+e.status)+note(phase[e.status]+(e.relabel?" · 换标":"")+(e.rebox?" · 换箱":""))).join("");
        return cells+btn("＋","send",l.id+"|"+d);
      }),[actual(es),"lf-sent"],[total(g,stock),"lf-green"],total(g,held),total(g,x=>Math.max(0,free(x))),btn("暂停","pause",l.id)+btn("删除","remove",l.id,"danger")]);
    });
    if(lines.length)lines.push(tr(["合计",total(rows,received),...dates.map(d=>actual(visible.filter(e=>e.when.startsWith(d)))+" 实送"),actual(visible),total(rows,stock),total(rows,held),total(rows,l=>Math.max(0,free(l))),""]));
    return stats([["累计实送",actual(visible),"lf-sent"],["预约待送",total(rows,held)],["在库",total(rows,stock),"lf-green"],["已暂停 / 移除",db.hidden.length+" 行"]])+
      table(["图片 / SKU","实收",...dates.map(d=>btn(d+" ▾","date",d)),"累计实送","在库","占用","可派送","操作"],lines,"点击「增加 SKU」添加产品，或从美客多下单带入货件。")+
      note("墨西哥当地时间 · 点击日期改期或删除，点击格内 ＋ 新增派送，点击时间修改记录。汇总仅含当前显示行。");
  }
  function syncLines(records){
    if(version!==localStorage.getItem(key))read();
    let changed=false;
    for(const r of records){
      const items=r.declarationItems||[];
      if(has(r.id)||!items.length||!r.store||items.some(x=>!x.sku||!(Number(x.quantity)>0)))continue;
      for(const x of items)db.lines.push(newLine({ticket:r.id,sku:x.sku,store:r.store,date:r.orderDate||today(),batch:r.masterId||r.orderDate||today(),warehouse:"墨西哥海外仓",qty:Number(x.quantity),ship:x.platformShipmentNo||(items.length===1?r.platformShipmentNo||"":""),pack:x.unitsPerCarton,boxes:x.cartons}));
      if(r.paidDate)db.payments[r.id]={date:r.paidDate,amount:r.fee};
      changed=true;
    }
    if(changed){const serialized=JSON.stringify(db);try{localStorage.setItem(key,serialized);version=serialized}catch(e){read();throw e}}

  }
  function render(){
    all=shipments();
    if(version!==localStorage.getItem(key))read();
    syncLines(all);
    $("#master-list").innerHTML=options(all.map(r=>r.masterId));
    $("#group-count").textContent="勾选同一货代的货件，可一次关联多票";
    page=document.querySelector(".flow-page.active");
    urls.forEach(u=>URL.revokeObjectURL(u));urls=[];
    if(!page)return;
    const id=page.id, bill=id==="freight", cal=id==="dispatch";
    search=keyOf($("#global-search").value);
    const rows=db.lines.filter(l=>shopDirectory.active(l.store)&&(!store||shopDirectory.same(l.store,store))&&(!sku||l.sku===sku)&&(!wh||bill||l.warehouse===wh)&&
      (l.ticket?ticket(l.ticket)&&match(ticket(l.ticket)):!provider&&!masterId&&(!search||keyOf(l.sku).includes(search))));
    const controls=[
      filter("store","全部店铺",shopDirectory.names(),store),
      filter("sku","全部 SKU",[...all.flatMap(r=>r.declarationItems||[]),...db.lines].map(l=>l.sku),sku),
      filter("provider","全部货代",all.map(r=>r.provider),provider),
      filter("master","总 Shipment ID",all.map(r=>r.masterId),masterId),
      bill?filter("paid","全部付款状态",["待付款","已付款","待补费用"],paid):filter("wh","全部海外仓",db.lines.map(l=>l.warehouse),wh),
      id==="ml-orders"?`<input type="date" aria-label="下单日期" data-filter="orderDay" value="${orderDay}">`:"",
      btn("清空筛选","clear"),bill?btn("核对历史表","history","","plain"):"",bill&&reconciliation?btn("核对结果","results"):"",storageKey.startsWith("new-project.preview.")&&!all.some(t=>t.id==="sample-8-1")?btn("体验 8 票示例","sample","","plain"):"",cal?btn("增加 SKU","add","","main")+btn("增加日期","date","","plain")+btn("恢复行","resume","","plain"):""
    ];
    page.innerHTML='<div class="lf-head">'+controls.join("")+'</div>'+(bill?freight():cal?calendar(rows):id==="warehouse"?inventory(rows):orders(rows));
    images(page);
  }
  function clear(){store=sku=provider=masterId=paid=wh=orderDay="";$("#global-search").value=""}
  document.addEventListener("change",e=>{
    const k=e.target.dataset.filter,v=e.target.value;
    if(k){
      ({store:()=>store=v,sku:()=>sku=v,provider:()=>provider=v,master:()=>masterId=v,paid:()=>paid=v,wh:()=>wh=v,orderDay:()=>orderDay=v})[k]();render();
    }
    if(e.target.matches(".flow-check"))$("#group-count").textContent="已选 "+document.querySelectorAll(".flow-check:checked").length+" 票";
  });
  $("#group-select").onclick=()=>{
    const selected=[...document.querySelectorAll(".flow-check:checked")].map(c=>ticket(c.value));
    if(!selected.length||new Set(selected.map(r=>r.provider)).size!==1)return alert("请勾选同一货代的货件。");
    open(selected[0].provider+" · "+selected.length+" 票",note(selected.map(shipmentDisplayNo).join("、"))+field("总 Shipment ID","master",selected[0].masterId||"","text",'list="master-list" required'),"确认关联",f=>{
      if(!f.master)return "请输入总 Shipment ID";
      const changes=selected.map(r=>({...rawShipments().find(x=>x.id===r.id),masterId:f.master}));
      if(!changes.every(validate))return "请检查所选货代。";
      changes.forEach(saveRecord);
    });
  };
  const newLine=(data)=>({id:uid(),receipts:[],ship:"",price:null,...data});
  function push(r){
    const items=r.declarationItems?.length?r.declarationItems:[{quantity:r.quantity||r.cost?.qty}];
    const fields=items.map((x,i)=>`<div class="lf-fields">${field("SKU","sku"+i,x.sku)}${qty("数量",x.quantity,"qty"+i)}${shopField("store"+i,r.store)}${field("平台 Shipment ID","ship"+i,items.length===1?r.platformShipmentNo:"","text","")}</div>`).join("");
    open("补充货件 SKU · "+shipmentDisplayNo(r),'<div class="lf-fields">'+field("下单日期","date",r.orderDate||today(),"date")+field("批次","batch",r.masterId||r.orderDate||today())+field("海外仓","warehouse","墨西哥海外仓")+'</div><div id="lf-items">'+fields+'</div>'+btn("＋ 增加 SKU","more"),"保存明细",(f,form)=>{
      if(has(r.id))return "已下推";
      let lines=[...form.querySelectorAll("#lf-items .lf-fields")].map((el,i)=>{
        const x=items[i]||{};
        return newLine({ticket:r.id,date:f.date,batch:f.batch,warehouse:f.warehouse,store:f["store"+i],sku:f["sku"+i],qty:+f["qty"+i],ship:f["ship"+i],pack:x.unitsPerCarton,boxes:x.cartons});
      });
      if(lines.some(l=>!l.sku||!l.store||!l.warehouse||!l.batch))return "请补齐店铺、SKU、批次和仓库。";
      if((r.quantity||r.cost?.qty)&&total(lines,l=>l.qty)!==(r.quantity||r.cost?.qty))return "SKU 数量合计必须等于货件件数。";
      db.lines.push(...lines);
    });
  }
  function editLine(l){
    const split=!l.receipts.length&&!events(l).length&&l.qty>1;
    open("下单明细 · "+l.sku,'<div class="lf-fields">'+field("平台 Shipment ID","ship",l.ship,"text","")+field("批次","batch",l.batch)+field("采购单价","price",l.price,"number",'min="0" step="0.01"')+
      (split?qty("拆出件数（可选）",0,"split",0)+field("新平台 Shipment ID","next","","text",""):"")+'</div>',"保存",f=>{
      if(!f.batch)return "请填写批次";
      Object.assign(l,{ship:f.ship,batch:f.batch,price:f.price===""?null:+f.price});
      if(+f.split){
        if(+f.split>=l.qty||!f.next||!f.ship||f.next===f.ship)return "拆出数量须小于原行数量，并填写两个不同的货件号。";
        l.qty-=+f.split;l.boxes=null;l.pack=null;
        db.lines.push({...l,id:uid(),ship:f.next,qty:+f.split,receipts:[]});
      }
    });
  }
  function detail(r){
    const lines=db.lines.filter(l=>l.ticket===r.id),items=lines.length?lines:(r.declarationItems||[]);
    const q=total(items,x=>x.qty??x.quantity);
    open(shipmentDisplayNo(r)+" · "+r.provider,note("客户单号 "+(r.customerOrderNo||"—")+"　总 Shipment ID "+(r.masterId||"—"))+
      table(["下单","送货代","启运","到港","海外仓到货","应付"],[tr([r.orderDate,r.warehouseDate,r.departureDate,r.portArrivalDate,r.overseasArrivalDate,money(r.costTotal)].map(v=>h(v||"—")))])+
      table(["SKU","店铺","件数","单件分摊","分摊总额","已入库","实际送仓"],items.map(x=>tr([x.id?item(x):photo({...x,ticket:r.id})+h(x.sku),h(x.store||r.store),x.qty??x.quantity,money(q&&r.costTotal!=null?r.costTotal/q:null),money(q&&r.costTotal!=null?r.costTotal*(x.qty??x.quantity)/q:null),x.id?received(x):"—",x.id?sent(x):"—"])))+btn("编辑货件","edit",r.id,"plain")+(r.overseasArrivalDate?btn("登记入库","ticket-receive",r.id):""));
  }
  function trace(l){
    const g=group(l);
    open(l.store+" · "+l.sku+" · "+l.warehouse,table(["来源票","平台 Shipment ID","下单日期","下单量","实收","已送","在库"],g.map(x=>tr([x.ticket?btn(shipmentDisplayNo(ticket(x.ticket)),"detail",x.ticket):"期初",h(x.ship),h(x.date),x.qty,received(x),[sent(x),"lf-sent"],[stock(x),"lf-green"]])))+
    table(["时间","来源批次","状态","件数","平台仓 / 备注","操作"],g.flatMap(x=>[
      ...x.receipts.map(z=>tr([h(z.when),h(x.batch),"入库",z.qty,h(z.note),"—"])),
      ...events(x).map(e=>tr([h(e.when),h(x.batch),phase[e.status],e.qty,h(e.dest+" "+e.note),btn("查看","event",e.id)]))
    ])));
  }
  function receiveTickets(ids){
    if(!ids.length){open("批量登记入库",note("请先在物流时效列表勾选货件。"));return}
    const lines=db.lines.filter(l=>ids.includes(l.ticket)&&l.qty>received(l)&&shopDirectory.active(l.store));
    const omitted=ids.filter(id=>!lines.some(l=>l.ticket===id)).map(id=>shipmentDisplayNo(ticket(id)));
    const warnings=omitted.length?note("已收齐或缺少 SKU 明细，跳过："+omitted.map(h).join("、")):"";
    if(!lines.length){open("登记入库",warnings);return}
    const day=lines.reduce((d,l)=>[d,ticket(l.ticket)?.overseasArrivalDate||l.date||""].sort().pop(),today());
    open("登记入库",warnings+field("入库时间","when",day+"T10:00","datetime-local")+table(["货件","SKU","待入库","本次实收"],lines.map((l,i)=>tr([h(shipmentDisplayNo(ticket(l.ticket))),item(l),l.qty-received(l),qty("件",l.qty-received(l),"qty"+i,0)]))),"确认入库",f=>{
      if(!lines.some((l,i)=>+f["qty"+i]>0))return "请填写至少一项实收数量。";
      for(const [i,selected] of lines.entries()){
        const l=line(selected.id);
        const amount=+f["qty"+i];if(!amount)continue;
        if(!Number.isSafeInteger(amount)||amount<0||amount>l.qty-received(l)||f.when.slice(0,10)<(ticket(l.ticket)?.overseasArrivalDate||l.date))return "请检查实收数量和入库时间，入库不得早于到货或下单日期。";
        l.receipts.push({when:f.when,qty:amount,note:"货件入库"});
      }
    });
  }
  function receive(l){
    open(l.sku+" · 分批入库",field("入库时间","when",dateTime(),"datetime-local")+qty("本次实收",l.ticket?l.qty-received(l):1)+field("短少、破损或超收备注","note","","text",""),"确认入库",f=>{
      if((l.ticket&&f.when.slice(0,10)<l.date)||(l.ticket&&+f.qty>l.qty-received(l)))return "入库不能早于下单或超过待收数量，差异请先核对。";
      if(!l.ticket)l.qty+=+f.qty;
      l.receipts.push({...f,qty:+f.qty});
    });
  }
  function addSku(){

    open("手动增加 SKU",shopField("store",store)+field("SKU","sku",sku,"text",'required list="lf-skus"')+'<datalist id="lf-skus">'+options([...all.flatMap(r=>r.declarationItems||[]),...db.lines].map(x=>x.sku))+'</datalist>'+field("海外仓","warehouse",wh||"墨西哥海外仓")+field("期初时间","when",dateTime(),"datetime-local")+qty("期初在库件数",0,"qty",0),"添加",f=>{
      if(!f.sku||!f.warehouse||!f.store)return "请补齐 SKU、店铺与仓库。";
      const x=newLine({...f,qty:+f.qty,date:f.when.slice(0,10),batch:"手工期初",ticket:"",receipts:+f.qty?[{when:f.when,qty:+f.qty}]:[]});
      if(group(x).length)return "该 SKU 在相同店铺和仓库已有记录，请使用恢复行或直接安排送仓。";
      db.lines.push(x);clear();
    });
  }
  function checkStock(){
    for(const l of db.lines){
      if(free(l)<0&&held(l)>Math.max(0,l.qty-sent(l)))return "预约数量超过剩余下单量。";
      const actual=events(l).filter(e=>e.status>=2).sort((a,b)=>a.when.localeCompare(b.when));
      let used=0;
      for(const e of actual){
        used+=e.qty;
        if(used>total(l.receipts,z=>z.when<=e.when?z.qty:0))return "该时间点实收库存不足，请先确认入库或修改送仓时间。";
      }
    }
  }
  function dateEditor(d){
    const list=db.events.filter(e=>e.when.startsWith(d+"T"));
    open(d?"调整日期 · "+d:"增加送仓日期",field("日期（全部店铺共用）","date",d||today(),"date")+(d?note("关联 "+list.length+" 条记录。已实送记录请逐笔修改。")+btn("删除日期","drop",d,"danger"):""),"保存",f=>{
      if(f.date===d)return;
      if(db.dates.includes(f.date)||db.events.some(e=>e.when.startsWith(f.date)))return "该日期已存在。";
      if(list.some(e=>e.status>=2))return "含已实送记录，请点击对应时间单独更正。";
      db.dates=db.dates.filter(x=>x!==d).concat(f.date);
      list.forEach(e=>e.when=f.date+e.when.slice(10));
    });
  }
  function eventEditor(l,d,e){
    const source=group(l).filter(x=>x.id===l.id||(!masterId&&!provider)||x.ticket&&match(ticket(x.ticket))).map(x=>option(x.id,(x.ticket?shipmentDisplayNo(ticket(x.ticket)):"期初")+" / "+(x.ship||x.batch)+" · 可派 "+Math.max(0,free(x)+(x===l&&e?e.qty:0)),l.id)).join("");
    open(l.store+" · "+l.sku+" · "+l.warehouse,select("来源票 / 平台货件号","line",source)+
      '<div class="lf-fields">'+select("进度","status",phase.map((s,i)=>option(i,s,e?.status??0)).join(""))+
      field("预约时间","plan",e?.plan||(d||today())+"T10:00","datetime-local")+
      field("实际送仓时间","actual",e?.actual||"","datetime-local","")+
      field("平台签收时间","signed",e?.signed||"","datetime-local","")+
      qty("件数",e?.qty||1)+field("目的平台仓","dest",e?.dest||"MXRC03")+field("备注","note",e?.note||"","text","")+'</div>'+
      '<label><input type="checkbox" name="relabel" '+(e?.relabel?"checked":"")+'> 换标预约</label>'+
      '<label><input type="checkbox" name="rebox" '+(e?.rebox?"checked":"")+'> 换箱预约</label>'+
      note("已送仓及签收以实际时间入表。未入库可预约，实送须有足够库存。")+(e?btn(e.status>=2?"撤销实送":"删除记录","undo",e.id,"danger"):""),"保存送仓",f=>{
      const status=+f.status;
      if(!f.dest)return "请填写目的仓。";
      if(status>=2&&!f.actual)return "请填写实际送仓时间。";
      if(status===3&&(!f.signed||f.signed<f.actual))return "平台签收时间不能早于送仓。";
      if(e?.status>=2&&status<2)return "请先撤销实际送仓再重新预约。";
      const data={...f,id:e?.id||uid(),status,qty:+f.qty,relabel:!!f.relabel,rebox:!!f.rebox,when:status>=2?f.actual:f.plan,actual:status>=2?f.actual:"",signed:status===3?f.signed:""};
      if(e){db.audit.push({time:Date.now(),before:{...e},reason:"编辑送仓"});Object.assign(e,data)}else db.events.push(data);
      db.dates=unique([...db.dates,data.when.slice(0,10)]);
      db.hidden=db.hidden.filter(k=>k!==rowKey(l));
      return checkStock();
    });
  }

  // Reconcile locally. A batch header alone is never a SKU-level match.
  let reconciliation=null;
  function review(){
    open("历史表核对",note("依次选择原版 Excel。仅在当前浏览器解析，核对通过的货件可单独导入，不会自动入库。")+
      ["物流费用","美客多下单","送仓时间表"].map((t,i)=>field(t,"sheet"+i,"","file",'accept=".xlsx"')).join("")+btn("核对三表","parse","","main"));
  }
  async function parse(){
    const files=[...dlg.querySelectorAll('[type=file]')].map(x=>x.files[0]),msg=dlg.querySelector('[role=alert]');
    if(files.some(f=>!f)){msg.textContent="请完整选择三份 .xlsx 原表。";return}
    msg.textContent="正在核对历史记录…";
    try{
      if(!window.XLSX)await new Promise((ok,fail)=>{
        const s=document.createElement("script");s.src="./vendor/xlsx-0.20.3.full.min.js";s.onload=ok;s.onerror=fail;document.head.append(s);
      });
      const data={bills:[],orders:[],schedule:[]},clean=v=>["/","-","—"].includes(String(v).trim())?"":String(v??"").trim(),code=v=>clean(v).split(/\r?\n/)[0].trim().toUpperCase();
      for(const [index,file] of files.entries()){
        const book=XLSX.read(await file.arrayBuffer(),{cellFormula:false,cellHTML:false,cellText:false});
        for(const name of book.SheetNames){
          let sheet=book.Sheets[name],rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,raw:true});
          if(index===0){
            for(const m of sheet["!merges"]||[])if([1,2,10,11].includes(m.s.c)&&m.s.c===m.e.c)for(let j=m.s.r+1;j<=m.e.r&&j<rows.length;j++)rows[j][m.s.c]=rows[m.s.r][m.s.c];
            for(const r of rows.slice(1)){
              const no=clean(r[0]);if(!/^[A-Za-z0-9-]*\d{5,}$/.test(no))continue;
              data.bills.push({no,provider:clean(r[1]),store:clean(r[10]),batch:clean(r[11]),sku:code(r[15]),qty:+r[13]||null,volume:+r[7]||null,rate:+r[8]||null,fee:clean(r[9])&&Number.isFinite(+r[9])?+r[9]:null,customer:clean(r[6])});
            }
          }else if(index===1&&name!=="剩余待发"&&rows.length>2){
            const main=name==="2店本土",store=main?"本土2店":name;
            const starts=rows[0].map((x,i)=>i>=4&&x?i:-1).filter(i=>i>=0);
            if(main&&!starts.includes(4))starts.unshift(4);
            for(const r of rows.slice(2))for(const [i,start] of starts.entries()){
              if(["","合计","总计","产品名称","产品编码","型号"].includes(clean(r[main?4:1])))continue;
              let stop=starts[i+1]||rows[1].length,qty=null,waybill="";
              for(let j=start;j<stop;j++){const k=clean(rows[1][j]).replace(/\s/g,"");if(["下单数量","第一批数量"].includes(k)&&clean(r[j])&&Number.isFinite(+r[j]))qty=+r[j];if(k==="货件号")waybill=clean(r[j])}
              if(qty==null&&!waybill)continue;
              const refs=r.slice(start,stop).flatMap(v=>clean(v).match(/[A-Za-z]{1,8}\d{5,}/g)||[]);
              data.orders.push({store,sku:code(r[main?4:1]),refs:unique(refs),qty});
            }
          }else if(index===2){
            const head=rows.slice(0,3).findIndex(r=>r[1]==="型号");if(head<0)continue;
            for(const r of rows.slice(head+1))for(let j=2;j<r.length;j++){
              if(["","合计","总计","型号"].includes(clean(r[1]))||!(+r[j]>0)||typeof rows[head][j]!=="number")continue;
              const date=XLSX.SSF.parse_date_code(rows[head][j]);if(!date)continue;
              data.schedule.push([name,code(r[1]),date.m+"/"+date.d,+r[j],date.y<2000?"年份待确认":"来源票待确认"]);
            }
          }
        }
      }
      if(!dlg.open||!msg.isConnected)return;
      if(!data.bills.length||!data.orders.length||!data.schedule.length)throw Error("请检查文件顺序和原表格式。");
      reconciliation=data;showHistory();
    }catch(err){msg.textContent=err.message||"读取失败，请检查 Excel 文件。"}
  }
  function showHistory(){
    const {bills,orders,schedule}=reconciliation;
    const matched=(o,b)=>o.store===b.store&&o.sku===b.sku&&o.refs.includes(b.no);
    open("历史核对 · "+bills.length+" 票 / "+orders.length+" 条下单 / "+schedule.length+" 次送仓",
      table(["物流单号","店铺","SKU","原票件数","核对结果"],bills.map((b,i)=>{
        const found=orders.filter(o=>matched(o,b));
        const reason=all.some(t=>t.trackingNo===b.no)?"已有货件":!b.sku||!b.qty?"缺 SKU 或件数":!found.length?"未匹配产品行":found.length!==1||found[0].refs.length!==1||found[0].qty!==b.qty||bills.filter(t=>t.no===b.no).length!==1?"拆票或数量待核对":"";
        return tr([h(b.no),h(b.store),h(b.sku),b.qty||"—",reason||btn("确认导入","import",i)]);
      }))+'<details><summary>下单明细核对</summary>'+table(["店铺","SKU","下单量","产品行物流号"],orders.map(o=>tr([h(o.store),h(o.sku),o.qty??"—",h(o.refs.join("、")||"待核对")])))+'</details><details><summary>送仓时间及数量待核对</summary>'+table(["店铺","SKU","月日","件数","状态"],schedule.map(a=>tr(a.map(h))))+'</details>');
  }
  function importOne(b){
    open("确认历史货件 · "+b.no,note([b.provider,b.store,b.sku,b.qty+" 件",money(b.fee)].join(" / "))+field("原下单日期","date","","date")+field("总 Shipment ID","master","","text",""),"导入货件，暂不入库",f=>{
      if(rawShipments().some(x=>x.trackingNo===b.no))return "该票已经存在。";
      const record={id:"custom-"+uid(),provider:b.provider,platform:"美客多",store:b.store,trackingNo:b.no,customerOrderNo:b.customer,orderDate:f.date,masterId:f.master,quantity:b.qty,volume:b.volume,quotedCbmRate:b.rate,fee:b.fee,shipmentStatus:"在途",declarationItems:[{sku:b.sku,quantity:b.qty,orderNo:b.customer}]};
      if(!validate(record))return "请检查总 ID";
      saveRecord(record);initFilters();clear();
    });
  }
  document.addEventListener("click",ev=>{
    const b=ev.target.closest("[data-flow]");if(!b)return;
    const {flow:action,key:id}=b.dataset;
    const [lid,d]=id.split("|"),l=line(lid),r=ticket(id),e=db.events.find(x=>x.id===id);
    switch(action){
      case "history":review();break;
      case "parse":parse();break;
      case "results":showHistory();break;
      case "import":importOne(reconciliation.bills[id]);break;
      case "sample":
        if(!storageKey.startsWith("new-project.preview.")||all.some(t=>t.id==="sample-8-1"))return;
        open("载入商达 · 8 票示例","添加到本浏览器的测试数据，含两家示例店铺、分批入库及送仓记录。可按总 Shipment ID「DEMO-SD-08」筛选。","载入示例",()=>{
          const batch=[];
          for(let i=1;i<=8;i++){
            const id="sample-8-"+i,code="TEST-"+(i%2?"A":"B"),shop=i<=6?"示例本土3店":"示例跨境2店";
            const row={id,masterId:"DEMO-SD-08",provider:"商达（示例）",store:shop,platform:"美客多",trackingNo:"DEMO-SD-00"+i,customerOrderNo:"DEMO-2026112700"+i,orderDate:"2026-11-27",warehouseDate:"2026-11-28",departureDate:"2026-11-30",overseasArrivalDate:i<=6?"2026-12-08":"",shipmentStatus:"在途",pieces:2,quantity:60,volume:0.15,quotedCbmRate:3200,fee:480,platformShipmentNo:"MX-TEST-00"+i,declarationItems:[{sku:code,name:"示例产品",quantity:60,unitsPerCarton:30,cartons:2,orderNo:"DEMO-2026112700"+i}]};
            batch.push(row);
            if(i<=3)db.payments[id]={date:"2026-12-10",amount:480};
            if(i===8)continue;
            const x=newLine({ticket:id,sku:code,qty:60,store:shop,warehouse:"墨西哥海外仓",batch:"第1批",date:row.orderDate,ship:row.platformShipmentNo,pack:30,boxes:2,receipts:i<=6?[{when:"2026-12-08T09:00",qty:i<=4?60:30}]:[]});
            db.lines.push(x);
            if(i>6)continue;
            const when="2026-12-"+(9+i)+"T10:00";
            db.events.push({id:uid(),line:x.id,status:i<=4?2:i===5?1:0,qty:20,when,plan:when,actual:i<=4?when:"",dest:"MXRC03",note:"示例"});
          }
          const latest=readShipmentList(storageKey);
          localStorage.setItem(storageKey,JSON.stringify([...batch,...latest]));
          customShipments=[...batch,...latest];initFilters();clear();masterId="DEMO-SD-08";
        });break;
      case "close":dlg.close();break;
      case "clear":clear();render();break;
      case "detail":detail(r);break;
      case "edit":dlg.close();fillForm(rawShipments().find(x=>x.id===id));break;
      case "master":{
        const g=sameMaster(r);
        open(r.masterId+" · "+r.provider+" · "+g.length+" 票",table(["物流单号","客户单号","平台货件号","店铺","费用"],g.map(x=>tr([btn(shipmentDisplayNo(x),"detail",x.id),h(x.customerOrderNo),h(x.platformShipmentNo),h(x.store),money(x.costTotal)]))));break;
      }
      case "pay":{
        const payment=db.payments[id];
        open((payment?"撤销付款标记":"标记已付款")+" · "+shipmentDisplayNo(r),note(r.provider+" · "+money(r.costTotal))+(payment?field("撤销原因","reason"):field("付款日期","date",today(),"date")),"确认",f=>{
          if(payment){db.audit.push({time:Date.now(),id,payment,reason:f.reason});delete db.payments[id]}
          else db.payments[id]={date:f.date,amount:r.costTotal};
        });break;
      }
      case "push":push(r);break;
      case "more":{
        const target=$("#lf-items"),i=target.children.length;
        target.insertAdjacentHTML("beforeend",'<div class="lf-fields">'+field("SKU","sku"+i)+qty("数量",1,"qty"+i)+shopField("store"+i,target.querySelector('[name=store0]').value)+field("平台 Shipment ID","ship"+i,"","text","")+'</div>');break;
      }
      case "orders":clear();window.navigateERP("ml-orders");open("本票下单明细",table(["店铺","SKU","数量","平台 Shipment ID"],db.lines.filter(x=>x.ticket===id).map(x=>tr([h(x.store),item(x),x.qty,h(x.ship)]))));break;
      case "line":editLine(l);break;
      case "ticket-receive":receiveTickets([id]);break;
      case "bulk-receive":receiveTickets([...document.querySelectorAll(".flow-check:checked")].map(el=>el.value));break;
      case "inv-detail":case "inv-total":inventoryTab=action==="inv-total"?"total":"detail";render();break;
      case "receive":receive(l);break;
      case "trace":trace(l);break;
      case "send":eventEditor(l,d);break;
      case "event":eventEditor(line(e.line),null,e);break;
      case "undo":open(e.status>=2?"撤销送仓并回补库存":"删除预约并释放占用",note(e.when+" · "+e.qty+" 件")+field("原因","reason"),"确认",f=>{
        db.audit.push({time:Date.now(),before:e,reason:f.reason});db.events=db.events.filter(x=>x.id!==id);
      });break;
      case "date":dateEditor(id);break;
      case "drop":open("删除日期 "+id,"仅可删除无记录的日期。","确认删除",()=>{
        if(db.events.some(x=>x.when.startsWith(id)))return "仍有记录，请先逐条改期或撤销。";
        db.dates=db.dates.filter(x=>x!==id);
      });break;
      case "add":addSku();break;
      case "pause":case "remove":open((action==="pause"?"暂停":"移除")+" · "+l.sku,"仅隐藏该店铺及仓库的排期行，保留库存、预约与历史实绩。","确认",()=>{db.hidden=unique([...db.hidden,rowKey(l)])});break;
      case "resume":open("恢复排期行",db.hidden.length?select("店铺 / SKU / 仓库","row",db.hidden.map(k=>option(k,JSON.parse(k).join(" · "))).join("")):"没有已暂停或删除的排期行","恢复",db.hidden.length?f=>{db.hidden=db.hidden.filter(x=>x!==f.row);clear()}:null);break;
    }
  });
  window.addEventListener("storage",ev=>{
    if([key,storageKey,editedBaseKey,deletedBaseKey,null].includes(ev.key)){
      if(dlg.open)dlg.dataset.stale="1";
      read();render();
    }
  });
  window.flow={render,syncLines,locked,validate,master};
  renderAll();
})();
