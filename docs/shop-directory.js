window.shopDirectory = (() => {
  const key = 'new-project.preview.reset1.shop-directory';
  function read() { return JSON.parse(localStorage.getItem(key) || '{"shops":[],"platforms":["美客多"]}'); }
  const norm = value => String(value || '').normalize('NFKC').trim().toLowerCase();
  const find = (value, shops) => shops.find(s => [s.name,s.code,s.alias].some(v => v && norm(v) === norm(value)));
  const esc = text => String(text).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let state = read();
  function save(next) { localStorage.setItem(key,JSON.stringify(next)); state=next; location.reload(); }
  addEventListener('storage',e=>{if(e.key===key)location.reload()});
  function render(id) {
    const root=document.getElementById(id);
    const table=state.shops.map((s,i)=>'<tr><td>'+esc(s.name)+'</td><td>'+esc(s.code)+'</td><td>'+esc(s.alias || '—')+'</td><td>'+(s.active?'启用':'停用')+'</td><td><button data-edit="'+i+'">编辑别名</button> <button data-toggle="'+i+'">'+(s.active?'停用':'启用')+'</button></td></tr>');
    root.innerHTML='<div class="panel"><button class="primary-btn" data-new>新增店铺</button><table><thead><tr>'+ ['店铺名称','店铺编号','店铺别名','状态','操作'].map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+ (table.join('')||'<tr><td colspan="5">暂无店铺</td></tr>')+'</tbody></table></div>';
    root.querySelectorAll('[data-toggle]').forEach(btn=>btn.onclick=()=>{const next=read(),s=next.shops.find(v=>v.code===state.shops[btn.dataset.toggle].code);s.active=!s.active;save(next)});
    function openShop(current){
      const dlg=document.createElement('dialog');
      dlg.innerHTML='<form class="directory-form"><h3>'+ (current?'编辑店铺':'新增店铺')+'</h3><label>店铺名称<input name="title" required maxlength="80"></label><label>店铺编号<input name="code" required maxlength="40"></label><label>店铺别名<input name="alias" maxlength="80"></label><label>状态<select name="status"><option>启用</option><option>停用</option></select></label><p role="alert"></p><footer><button type="button">取消</button><button class="primary-btn">保存</button></footer></form>';
      const fields=dlg.querySelector('form').elements;
      if(current){fields.title.value=current.name;fields.code.value=current.code;fields.title.readOnly=fields.code.readOnly=true;fields.alias.value=current.alias||'';fields.status.value=current.active?'启用':'停用'}
      document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.querySelector('[type=button]').onclick=()=>dlg.close();
      dlg.querySelector('form').onsubmit=e=>{
        e.preventDefault();const f=new FormData(e.target),name=f.get('title').trim(),code=String(f.get('code')||'').trim(),next=read();
        const alias=String(f.get('alias')||'').trim();
        const others=next.shops.filter(s=>!current||s.code!==current.code);
        if(!name||!code||[name,code,alias].filter(Boolean).some(v=>find(v,others))){dlg.querySelector('[role=alert]').textContent='名称、编号或别名已被其他店铺使用，或必填项为空。';return}
        const record={name,code,alias,active:f.get('status')==='启用',platform:current?.platform||'美客多'};
        if(current) Object.assign(next.shops.find(s=>s.code===current.code),record);
        else next.shops.push(record);
        save(next);
      };dlg.showModal();
    };
    root.querySelector('[data-new]').onclick=()=>openShop();
    root.querySelectorAll('[data-edit]').forEach(btn=>btn.onclick=()=>openShop(state.shops[btn.dataset.edit]));
  }
  return {identity:value=>find(value,state.shops)?.code||value,active:value=>find(value,state.shops)?.active===true,name:value=>find(value,state.shops)?.name||"",same:(a,b)=>!!find(a,state.shops)&&find(a,state.shops)===find(b,state.shops),platform:(value,fallback)=>find(value,state.shops)?.platform||fallback||'美客多',codes:()=>state.shops.filter(s=>s.active).map(s=>s.code),names:()=>state.shops.filter(s=>s.active).map(s=>s.name),platforms:()=>state.platforms,render};
})();

// Daily reference rates from the same ECB observation for CNY, MXN and USD.
window.erpFx=(()=>{
 const key='erp.ecb.rates.v1';
 let data={},busy;
 try{data=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
 function at(day='9999-12-31'){
   const date=Object.keys(data).filter(d=>d<=day).sort().at(-1);
   return date?{...data[date],date}:null;
 }
 async function update(){
   if(busy)return busy;
   busy=(async()=>{
     try{
       const res=await fetch('https://123.57.145.157/erp-rates.json',{cache:'no-cache',signal:AbortSignal.timeout(7000)});
       if(!res.ok)return;
       const incoming=await res.json();
       const valid=Object.entries(incoming).filter(([d,r])=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(r.usd)&&Number.isFinite(r.cny)&&r.cny>0&&r.usd>0);
       const prev=at()?.date;
       Object.assign(data,Object.fromEntries(valid));
       if(prev!==at()?.date)window.dispatchEvent(new Event('erp-rates'));
       localStorage.setItem(key,JSON.stringify(data));
     }catch{}finally{busy=null}
   })();
   return busy;
 }
 update();setInterval(update,3600000);
 return {at,update};
})();
