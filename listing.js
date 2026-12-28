// The browser preview keeps source data separate from the ERP product catalog.
window.listing = (() => {
  const prefix = 'erp.v1.';
  const correctionsKey=prefix+'listing-corrections';
  const linksKey = prefix + 'listing-links';
  const key = r => JSON.stringify([shopDirectory.name(r.store)||r.store,r.site,r.platformSku]);
  const links = () => new Map(JSON.parse(localStorage.getItem(linksKey)||'[]').map(([id,v])=>{const [store,site,platformSku]=JSON.parse(id);return [key({store,site,platformSku}),v]}));
  const esc = x => erpData.escape(String(x??'')).replaceAll('"','&quot;');
  const db = new Promise((resolve,reject)=>{
    const req=indexedDB.open(prefix+'listing',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('ad_raw',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  const request = req => new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  async function catalog(){
    const req=indexedDB.open(productCatalogDatabaseName);
    req.onupgradeneeded=()=>req.transaction.abort();
    let conn;
    try {conn=await request(req)} catch(e){if(e.name==='AbortError')return [];throw e}
    try {
      return await request(conn.transaction('products').objectStore('products').getAll());
    } finally {conn.close()}
  }
  const fields=['prints','clicks','cost','advertising_items_quantity','total_amount','organic_items_quantity','organic_units_amount'];
  async function ingest(batch){
    const {store,site,date,ads}=batch;
    if(store!=='跨境1店'||site!=='MLM'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Array.isArray(ads)||!ads.length)
      throw Error('请选择跨境1店墨西哥站的完整广告快照');
    const ids=new Set();
    const records=ads.map(a=>{
      const id=JSON.stringify([store,site,date,a.item_id,a.campaign_id,a.ad_group_id]);
      if(ids.has(id)||!/^MLM\d+$/.test(a.item_id)||typeof a.platformSku!=='string'||
        fields.some(f=>!Number.isFinite(a.metrics?.[f])))throw Error('记录重复或缺少必要的广告、自然订单字段，未导入');
      ids.add(id);
      return {...a,store,site,date,id};
    });
    const tx=(await db).transaction('ad_raw','readwrite');
    const table=tx.objectStore('ad_raw');
    const prior=table.getAll();
    prior.onsuccess=()=>{
      for(const row of prior.result)if(row.store===store&&row.site===site&&row.date===date)table.delete(row.id);
      records.forEach(r=>table.put(r));
    };
    await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(tx.error)});
  }
  const ready=(async()=>{
    {
      
      const response=await fetch('/api/v1/ads',{cache:'no-store'});
      if(response.ok){const data=await response.json();for(const batch of [data].flat())await ingest(batch);}
    }
  })();
  async function source(){
    await ready;
    const raw=await request((await db).transaction('ad_raw').objectStore('ad_raw').getAll());
    const products=new Map((await catalog()).map(p=>[p.sku,p]));
    const map=links();
    const corrections=new Map(JSON.parse(localStorage.getItem(correctionsKey)||'[]'));
    for(const a of raw)if(!a.platformSku)a.platformSku=corrections.get(JSON.stringify([a.store,a.site,a.item_id]))||'';
    return {raw,products,map};
  }
  const code=p=>String(p?.skuCode??'').trim()||p?.sku||'';
  let photos=new Map();
  function photoCell(row,blob=row.paired && photos.get(row.product_sku)){
    if(!(blob instanceof Blob))return '<td>—</td>';
    const url=URL.createObjectURL(blob);
    return '<td><img width="44" height="44" style="object-fit:contain;border-radius:6px" alt="SKU 图片" src="'+url+'"></td>';
  }
  document.addEventListener('load',release,true);
  document.addEventListener('error',release,true);
  function release(e){
    if(e.target.matches?.('#listing tbody img[src^="blob:"],#ad-records-table img[src^="blob:"],#profit-table img[src^="blob:"]'))URL.revokeObjectURL(e.target.src);
  }
  async function daily({includePending=false,status=null}={}){
    const {raw,products,map}=await source(),groups=new Map(),pending=new Set();
    photos=new Map([...products].map(([sku,p])=>[sku,p.image]));
    for(const r of raw){
      if(!shopDirectory.active(r.store))continue;
      const state=String(r.status||'').toLowerCase();
      if(status&&!(status==='paused'?['paused','hold'].includes(state):state===status))continue;
      const p=products.get(map.get(key(r)));
      const paired=!!(p&&r.platformSku);
      if(!paired){
        pending.add(r.platformSku||r.item_id);
        if(!includePending)continue;
      }
      const sku=paired?p.sku:(r.platformSku||r.item_id);
      const id=JSON.stringify([r.store,r.site,r.date,paired,sku]);
      if(!groups.has(id))groups.set(id,{date:r.date,year_month:r.date.slice(0,7),site:r.site,store:r.store,
        sku,product_name:paired?(p.name||p.sku):(r.title||r.item_id),impressions:0,clicks:0,spend:0,ad_orders:0,
        organic_orders:0,ad_sales:0,organic_sales:0,revenue:0,organic_gmv:0,sources:[],paired,missingSku:!r.platformSku});
      const d=groups.get(id),m=r.metrics;
      d.impressions+=m.prints;d.clicks+=m.clicks;d.spend+=m.cost;
      d.ad_orders+=m.advertising_items_quantity;d.organic_orders+=m.organic_items_quantity;
      d.sources.push('item:'+r.item_id);
      if(r.platformSku)d.sources.push('platform:'+r.platformSku);
      for(const [field,metric] of [['ad_sales','units_quantity'],['organic_sales','organic_units_quantity']]){
        d[field]=d[field]!=null && Number.isFinite(m[metric]) ? d[field]+m[metric] : null;
      }
      d.revenue+=m.total_amount;d.organic_gmv+=m.organic_units_amount;
    }
    const message=pending.size?'还有 '+pending.size+' 个平台 SKU 或商品 ID 待配对，配对后可匹配单品利润。':'';
    for(const el of document.querySelectorAll('.listing-warning')){
      el.hidden=!message;el.textContent=message+' 前往 LISTING 配对表 →';
    }
    return [...groups.values()];
  }

  async function saveLinks(next){
    localStorage.setItem(linksKey,JSON.stringify([...next]));
    if(shopDirectory.same(shop,'跨境1店'))try{await erpData.get('/profit')}catch{alert('配对已保存，请到盈利表点击重新计算')}
  }
  const root=document.getElementById('listing');
  const go=()=>document.querySelector('button[data-view="listing"]').click();
  document.querySelectorAll('.listing-warning').forEach(el=>el.onclick=go);
  let search='',filter='',shop='';
  async function render(){
    const {raw,products,map}=await source();
    const all=new Map();
    for(const r of raw){
      const id=r.platformSku?key(r):JSON.stringify([r.store,r.site,r.item_id]);
      if(!all.has(id))all.set(id,{...r,items:new Set()});
      all.get(id).items.add(r.item_id);
    }
    const orders=await erpData.orderBatch();
    for(const order of (orders||[]).flatMap(b=>b.paid)){
      const row={store:order.store,site:'MLM',platformSku:order.sku,items:new Set()};
      if(!all.has(key(row)))all.set(key(row),row);
    }
    for(const id of map.keys()){
      const [store,site,platformSku]=JSON.parse(id);
      if(!all.has(id))all.set(id,{store,site,platformSku,items:new Set()});
    }
    const shops=shopDirectory.names();
    if(!shops.includes(shop))shop=shops[0]||'';
    const list=[...all.values()].filter(r=>shopDirectory.same(r.store,shop)),bound=r=>products.get(map.get(key(r)));
    const latest=raw.filter(r=>shopDirectory.same(r.store,shop)).map(a=>a.date).sort().at(-1);
    const batch=raw.filter(a=>a.date===latest&&shopDirectory.same(a.store,shop));
    const total=field=>batch.reduce((sum,a)=>sum+a.metrics[field],0);
    const reconciliation=batch.length?`<div class="listing-check"><strong>入库核对 · ${esc(latest)} · 含未配对</strong>
      <span>广告订单 ${total('advertising_items_quantity')} 笔 · ${total('total_amount').toFixed(2)}</span>
      <span>自然订单 ${total('organic_items_quantity')} 笔 · ${total('organic_units_amount').toFixed(2)}</span>
      <span>广告费 ${total('cost').toFixed(2)}</span></div>`:'';
    root.innerHTML=`<div class="panel"><div class="panel-head"><h3>LISTING 配对表</h3>
      <div class="product-actions"><button class="ghost-btn" id="listing-import">导入配对模板</button><button class="ghost-btn" id="listing-template">下载导入模板</button>
      <input id="listing-file" type="file" hidden accept=".xlsx">
      <button class="primary-btn" id="listing-add">＋ 新增配对</button></div></div>
      ${reconciliation}
      <div class="product-actions"><select aria-label="店铺" id="listing-shop">${shops.map(v=>'<option>'+esc(v)+'</option>').join('')}</select><input type="search" placeholder="搜索平台 SKU、商品 ID 或产品" id="listing-search">
      <select id="listing-status"><option value="">全部状态</option><option value="no">待配对</option><option value="yes">已配对</option></select>
      <span>已配对 ${list.filter(bound).length} / ${list.length}　·　原始广告 ${raw.filter(r=>shopDirectory.same(r.store,shop)).length} 条</span></div>
      <p class="ad-context">${products.size?'':'本浏览器产品表为空，请先新增或导入产品。'}同一店铺、站点的多个平台 SKU 可关联同一产品。未配对的订单保留平台 SKU，解绑保留原始记录并重新计算历史报表。</p>
      <div class="table-wrap"><table><thead><tr><th>店铺 / 站点</th><th>平台 SKU</th><th>商品 ID</th><th>图片</th><th>产品 SKU 编码</th><th>产品名称</th><th>状态</th><th>操作</th></tr></thead><tbody></tbody></table></div></div>
      <dialog class="lf-dialog"></dialog>`;
    const el=s=>root.querySelector(s);
    const draw=()=>{
      el('tbody').innerHTML=list.map((r,i)=>{
        const p=bound(r),sku=map.get(key(r)),items=[...r.items].join(' · ');
        if(filter&&filter!==(p?'yes':'no')||![r.store,r.platformSku,items,sku,p?.skuCode,p?.name].join(' ').toLowerCase().includes(search.toLowerCase()))return '';
        return `<tr><td>${esc(r.store)} / ${esc(r.site)}</td><td><b>${esc(r.platformSku)||'待补平台 SKU'}</b></td>
          <td>${esc(items)||'—'}</td>${photoCell({},p?.image)}<td>${esc(code(p)||sku)||'—'}</td><td>${esc(p?.name)||'—'}</td>
          <td>${p?'已配对':sku?'产品已移除':'待配对'}</td><td><button class="ghost-btn" data-link="${i}">${sku?'解绑':r.platformSku?'配对':'补录并配对'}</button></td></tr>`;
      }).join('')||'<tr><td colspan="8">暂无匹配记录，可新增配对或导入配对模板。</td></tr>';
    };
    el('#listing-search').value=search;el('#listing-status').value=filter;
    el('#listing-search').oninput=e=>{search=e.target.value;draw()};
    el('#listing-status').onchange=e=>{filter=e.target.value;draw()};
    draw();
    const file=el('#listing-file');
    el('#listing-import').onclick=()=>file.click();
    const pick=el('#listing-shop');pick.value=shop;pick.onchange=()=>{shop=pick.value;search=filter='';render()};
    const excel=async()=>{
      if(!shop)throw Error('请先新增并启用店铺');
      if(!window.XLSX)await new Promise((ok,no)=>{const t=document.createElement('script');t.src='./vendor/xlsx-0.20.3.full.min.js';t.onload=ok;t.onerror=()=>no(Error('表格组件加载失败'));document.head.append(t)});
      return window.XLSX;
    };
    const headers=['店铺','平台 SKU','产品 SKU'];
    el('#listing-template').onclick=async()=>{try{
      const x=await excel(),book=x.utils.book_new(),data=[headers,...list.filter(r=>r.platformSku&&!bound(r)).map(r=>[shop,r.platformSku,''])];
      const sheet=x.utils.aoa_to_sheet(data);sheet['!cols']=headers.map(()=>({wch:26}));
      x.utils.book_append_sheet(book,sheet,'配对');x.writeFile(book,shop+'-配对模板.xlsx')
    }catch(e){alert(e.message)}};
    file.onchange=async()=>{try{
      if(!file.files[0])return;
      const x=await excel(),book=x.read(await file.files[0].arrayBuffer()),[head,...data]=x.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,raw:false,defval:''});
      if(!headers.every((v,i)=>head?.[i]===v))throw Error('请使用下载的配对模板');
      const next=links(),seen=new Set();
      data.forEach((line,i)=>{
        const [name,platformSku,sku]=line.map(v=>String(v).trim());
        if(!sku)return;
        const id=key({store:shop,site:'MLM',platformSku});
        const hits=[...products.values()].filter(p=>code(p)===sku);
        if(!shopDirectory.same(name,shop)||!platformSku||hits.length!==1||seen.has(id)||next.has(id))throw Error('第 '+(i+2)+' 行店铺或 SKU 不匹配，或存在重复配对。本次未导入');
        next.set(id,hits[0].sku);seen.add(id)
      });
      if(!seen.size)throw Error('请填写产品 SKU');
      await saveLinks(next);await render();alert('已配对 '+seen.size+' 条');
    }catch(e){alert(e.message)}finally{file.value=''}};
    const dialog=el('dialog');
    function edit(r){
      if(!shopDirectory.names().length){alert('请先在店铺管理新增并启用店铺');return}
      const current=r&&map.get(key(r));
      dialog.innerHTML=`<form><h3>${current?'解除配对':'新增配对'}</h3>
        <label>店铺 · 墨西哥站 MLM<select name="store">${[shop].map(s=>'<option '+(shopDirectory.same(s,r?.store)?'selected':'')+'>'+esc(s)+'</option>').join('')}</select></label>
        <label>平台 SKU<input name="platformSku" required value="${esc(r?.platformSku)}"></label>
        <label>产品表 SKU<select name="sku" required><option value="">请选择产品</option>${current?'<option selected>'+esc(current)+'</option>':[...products.values()].map(p=>'<option value="'+esc(p.sku)+'">'+esc(p.sku)+' · '+esc(p.name)+'</option>').join('')}</select></label>
        <div role="alert"></div><div class="product-actions"><button type="button" class="ghost-btn">取消</button><button class="lf-main">${current?'确认解绑':'保存配对'}</button></div></form>`;
      const form=el('form'),f=form.elements;
      f.store.disabled=true;
      dialog.style.width='min(700px,94vw)';
      const choices=document.createElement('div');
      choices.style.cssText='max-height:260px;overflow:auto;margin-block:10px';
      f.sku.parentElement.after(choices);
      if(!current){
        f.sku.required=false;f.sku.parentElement.hidden=true;f.sku.parentElement.style.display='none';
        const find=document.createElement('input');find.placeholder='搜索产品 SKU 或名称';choices.before(find);
        find.oninput=()=>{for(const row of choices.children)row.hidden=!row.textContent.toLowerCase().includes(find.value.trim().toLowerCase())};
      }
      for(const p of products.values()){
        if(current&&current!==p.sku)continue;
        const row=document.createElement('div');
        row.innerHTML='<label style="display:grid;grid-template-columns:22px 48px 1fr 2fr;align-items:center;gap:10px;padding:8px;border-bottom:1px solid #edf2fb;cursor:pointer"><input type="radio" name="choice" style="width:16px;height:16px" '+(current?'checked disabled':'required')+'><span>—</span><b>'+esc(code(p))+'</b><span>'+esc(p.name)+'</span></label>';
        row.querySelector('input').onchange=()=>f.sku.value=p.sku;
        if(p.image instanceof Blob){const img=new Image(44,44);img.style.objectFit='contain';img.onload=img.onerror=()=>URL.revokeObjectURL(img.src);img.src=URL.createObjectURL(p.image);row.querySelector('span').replaceWith(img)}
        choices.append(row)
      }
      f.platformSku.readOnly=!!r?.platformSku;f.sku.disabled=!!current;
      if(!products.size&&!current)el('[role=alert]').textContent='请先在产品表新增或导入产品。';
      el('form button').onclick=()=>dialog.close();
      form.onsubmit=async e=>{
        e.preventDefault();
        const from={store:f.store.value,site:'MLM',platformSku:f.platformSku.value.trim()},id=key(from),next=links();
        const warn=t=>el('[role=alert]').textContent=t;
        if(!from.platformSku)return warn('请输入平台 SKU');
        if(current){
          if(next.get(id)!==current)return warn('配对已变化，请刷新');
          next.delete(id);
        }else{
          if(next.has(id))return warn('该平台 SKU 已配对，请先解绑');
          if(!products.has(f.sku.value))return warn('请选择产品表中的 SKU');
          if(r&&!r.platformSku){
            const overrides=new Map(JSON.parse(localStorage.getItem(correctionsKey)||'[]'));
            overrides.set(JSON.stringify([r.store,r.site,r.item_id]),from.platformSku);
            localStorage.setItem(correctionsKey,JSON.stringify([...overrides]));
          }
          next.set(id,f.sku.value);
        }
        await saveLinks(next);dialog.close();await render();
      };
      dialog.showModal();
    }
    el('#listing-add').onclick=()=>edit();
    el('tbody').onclick=e=>{if(e.target.dataset.link!=null)edit(list[e.target.dataset.link])};
  }
  async function orderResolver(){
    const {products,map}=await source();
    photos=new Map([...products].map(([sku,p])=>[sku,p.image]));
    return row=>products.get(map.get(key({store:row.store,site:'MLM',platformSku:row.sku})))?.sku;
  }
  return {code,render,daily,ingest,photoCell,orderResolver,catalog};
})();
