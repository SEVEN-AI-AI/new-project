// Journal records survive snapshot replacement. Preserve the legacy keys as a backup.
window.adJournal = (() => {
  const labels = ['问题','调整动作','运营感受记录'];
  const fields = ['problem','action','note'];
  const prefix = 'new-project.preview.reset1.ad-journal.';
  const stamp = new Intl.DateTimeFormat('zh-CN',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const text = value => previewData.escape(value??'');
  const dialog = document.createElement('dialog');
  dialog.className = 'ops-diary';
  document.body.append(dialog);
  function keys(row) {
    return (row.sources?.length ? row.sources : ['sku:'+row.product_sku]).map(id=>JSON.stringify([row.store,row.site,id]));
  }
  const local=location.origin==='http://127.0.0.1:4877';
  const destination=local?'本机 SQLite 数据库':'浏览器数据库';
  let db,records=[],ready;
  async function transact(item,migrate=false){
    if(local){
      const res=await fetch('/journal',item?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item,migrate})}:{cache:'no-store'});
      if(!res.ok)throw Error(res.status===409?'记录已变化，请刷新后重试':'数据库访问失败');
      return res.json();
    }
    if(!db)db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open(prefix+'timeline',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('entries',{keyPath:['field','id']});
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('entries',item?'readwrite':'readonly'),store=tx.objectStore('entries');
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(Error('记录冲突或保存失败，请刷新后重试'));
      const req=item?store.get([item.field,item.id]):store.getAll();
      req.onsuccess=()=>{
        if(!item){result=req.result;return}
        if(migrate&&req.result)return;
        if((req.result?.revision||0)!==(item.revision||0))return tx.abort();
        result={...item,revision:(item.revision||0)+1};
        store.put(result);
      };
    });
  }
  async function load(){
    for(const k of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
      const old=JSON.parse(localStorage.getItem(k));
      const {id,keys,date,sku,created,updated}=old;
      if(!keys?.length||!keys.every(key=>JSON.parse(key)[0]==='跨境1店'))continue;
      for(const field of fields)if(old[field]?.trim()){
        await transact({id,keys,date,sku,created,updated,field,body:old[field]},true);
      }
    }
    records=await transact();
  }
  function entries(row,field){
    const ids=keys(row);
    return records.filter(e=>e.field===field&&e.keys.some(k=>ids.includes(k))).sort((a,b)=>b.created-a.created);
  }
  const cells=()=>fields.map((f,i)=>'<td class="ops-cell"><button type="button" data-ops="'+i+'" aria-label="'+labels[i]+'"></button></td>').join('');
  function attach(tr,row) {
    const refresh=()=>{

      tr.querySelectorAll('[data-ops]').forEach((button,i)=>{
        const list=entries(row,fields[i]);
        const value=list.find(item=>item.date===row.date)?.body;
        button.textContent=value || '+ 记录';
        button.title=value || labels[i];
        button.classList.toggle('has-note',!!value);
        {
          const count=document.createElement('small');
          count.textContent='时间线 · '+list.length;
          button.append(count);
        }
      });
    };
    const buttons=tr.querySelectorAll('[data-ops]');
    buttons.forEach(btn=>btn.disabled=true);
    (ready??=load()).then(()=>{
      refresh();
      buttons.forEach(btn=>{
        btn.disabled=false;
        btn.onclick=()=>open(row,+btn.dataset.ops);
      });
      tr.addEventListener('journal-refresh',refresh);
    }).catch(()=>buttons.forEach(btn=>btn.textContent='读取失败，请刷新'));
  }
  function open(row,focus) {
    const field=fields[focus],label=labels[focus];
    dialog.innerHTML=`<header><div><h3>${label}时间线 · ${text(row.product_sku)}</h3>
      <small>${text(row.store)}　报表日期 ${text(row.date)} · 墨西哥城时间</small></div>
      <button class="ghost-btn" type="button" data-close>关闭</button></header>
      <form><label>${label}<textarea required rows="3" maxlength="3000" name="${field}"></textarea></label>
      <footer><span role="status"></span><button class="ghost-btn" type="reset" hidden>取消编辑</button>
      <button class="primary-btn" type="submit">新增记录</button></footer></form>
      <h4>历史记录</h4><section></section>`;
    const form=dialog.querySelector('form'), history=dialog.querySelector('section');
    const status=form.querySelector('[role=status]');
    let editing=null;
    const reset=()=>{
      editing=null;
      form.querySelector('[type=submit]').textContent='新增记录';
      form.querySelector('[type=reset]').hidden=true;
      status.textContent='保存在'+destination;
    };
    form.onreset=reset;
    reset();
    function draw(){
      const list=entries(row,field);
      history.innerHTML=list.map((item,index)=>`<article>
        <button class="ghost-btn" type="button" data-edit="${index}">编辑</button>
        <b>${stamp.format(item.created)}</b>　报表日 ${text(item.date)} · ${text(item.sku)}
        ${item.updated?'<small>上次编辑 '+stamp.format(item.updated)+'</small>':''}
        <p>${text(item.body)}</p>
        </article>`).join('') || '<p>还没有运营记录。</p>';
      history.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{
        editing=list[Number(button.dataset.edit)];
        form.elements[field].value=editing.body;
        status.textContent='编辑 '+stamp.format(editing.created);
        form.querySelector('[type=submit]').textContent='保存修改';
        form.querySelector('[type=reset]').hidden=false;
        form.elements[field].focus();
      });
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      const body=form.elements[field].value.trim(),submit=form.querySelector('[type=submit]');
      if(!body||submit.disabled)return;
      const item=editing?{...editing,updated:Date.now()}:{id:crypto.randomUUID(),created:Date.now(),keys:keys(row),date:row.date,sku:row.product_sku};
      submit.disabled=true;
      try{
        const saved=await transact({...item,field,body});
        records=records.filter(r=>r.id!==saved.id||r.field!==field).concat(saved);
        form.reset();draw();
        document.querySelectorAll('#ad-records-tbody tr').forEach(tr=>tr.dispatchEvent(new Event('journal-refresh')));
        status.textContent='已保存到'+destination;
      }catch(err){status.textContent=err.message}
      finally{submit.disabled=false}
    };
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    draw();dialog.showModal();form.elements[fields[focus]].focus();
  }
  return {cells,attach};
})();
