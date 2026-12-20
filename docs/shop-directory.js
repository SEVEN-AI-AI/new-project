window.shopDirectory = (() => {
  const key = 'new-project.preview.reset1.shop-directory';
  function read() { return JSON.parse(localStorage.getItem(key) || '{"shops":[],"platforms":["美客多"]}'); }
  const norm = value => String(value || '').normalize('NFKC').trim().toLowerCase();
  const find = (value, shops) => shops.find(s => [s.name,s.code].some(v => norm(v) === norm(value)));
  const esc = text => String(text).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let state = read();
  function save(next) { localStorage.setItem(key,JSON.stringify(next)); state=next; location.reload(); }
  addEventListener('storage',e=>{if(e.key===key)location.reload()});
  function render(id) {
    const root=document.getElementById(id), shops=id==='shop-admin', label=shops?'店铺':'平台';
    const table=shops?state.shops.map((s,i)=>'<tr><td>'+esc(s.name)+'</td><td>'+esc(s.code)+'</td><td>'+esc(s.platform)+'</td><td>'+(s.active?'启用':'停用')+'</td><td><button data-toggle="'+i+'">'+(s.active?'停用':'启用')+'</button></td></tr>'):state.platforms.map(p=>'<tr><td>'+esc(p)+'</td></tr>');
    root.innerHTML='<div class="panel"><button class="primary-btn" data-new>新增'+label+'</button><table><thead><tr>'+ (shops?['店铺名称','店铺编号','平台','状态','操作']:['平台名称']).map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+ (table.join('')||'<tr><td colspan="5">暂无店铺</td></tr>')+'</tbody></table></div>';
    root.querySelectorAll('[data-toggle]').forEach(btn=>btn.onclick=()=>{const next=read(),s=next.shops.find(v=>v.code===state.shops[btn.dataset.toggle].code);s.active=!s.active;save(next)});
    root.querySelector('[data-new]').onclick=()=>{
      const dlg=document.createElement('dialog');
      dlg.innerHTML='<form class="directory-form"><h3>新增'+label+'</h3><label>'+label+'名称<input name="title" required maxlength="80"></label>'+(shops?'<label>店铺编号<input name="code" required maxlength="40"></label><label>平台<select name="platform">'+state.platforms.map(p=>'<option>'+esc(p)+'</option>').join('')+'</select></label><label>状态<select name="status"><option>启用</option><option>停用</option></select></label>':'')+'<p role="alert"></p><footer><button type="button">取消</button><button class="primary-btn">保存</button></footer></form>';
      document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.querySelector('[type=button]').onclick=()=>dlg.close();
      dlg.querySelector('form').onsubmit=e=>{
        e.preventDefault();const f=new FormData(e.target),name=f.get('title').trim(),code=String(f.get('code')||'').trim(),next=read();
        if(!name||(shops&&!code)||(shops?[name,code].some(v=>find(v,next.shops)):next.platforms.some(p=>norm(p)===norm(name)))){dlg.querySelector('[role=alert]').textContent='请填写完整，名称及编号须唯一。';return}
        if(shops)next.shops.push({name,code,platform:f.get('platform'),active:f.get('status')==='启用'});else next.platforms.push(name);
        save(next);
      };dlg.showModal();
    };
  }
  return {active:value=>find(value,state.shops)?.active!==false,platform:(value,fallback)=>find(value,state.shops)?.platform||fallback||'美客多',codes:()=>state.shops.filter(s=>s.active).map(s=>s.code),names:()=>state.shops.filter(s=>s.active).map(s=>s.name),platforms:()=>state.platforms,render};
})();
