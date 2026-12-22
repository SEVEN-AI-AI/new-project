// Private browser-local journal. Keep changes separate from replaceable API snapshots.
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
  function entries(row) {
    const ids=keys(row), list=[];
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(!k?.startsWith(prefix))continue;
      const entry=JSON.parse(localStorage.getItem(k));
      if(entry.keys.some(key=>ids.includes(key)))list.push(entry);
    }
    return list.sort((a,b)=>b.created-a.created);
  }
  const cells=()=>fields.map((f,i)=>'<td class="ops-cell"><button type="button" data-ops="'+i+'" aria-label="'+labels[i]+'"></button></td>').join('');
  function attach(tr,row) {
    const refresh=()=>{
      const list=entries(row);
      tr.querySelectorAll('[data-ops]').forEach((button,i)=>{
        const latest=list.find(item=>item.date===row.date && item[fields[i]]);
        const value=latest?.[fields[i]] || row[fields[i]];
        button.textContent=value || '+ 记录';
        button.title=value || labels[i];
        button.classList.toggle('has-note',!!value);
        if(i===2){
          const count=document.createElement('small');
          count.textContent='时间线 · '+list.length;
          button.append(count);
        }
      });
    };
    refresh();
    tr.querySelectorAll('[data-ops]').forEach(btn=>btn.onclick=()=>open(row,+btn.dataset.ops,refresh));
  }
  function open(row,focus,refresh) {
    dialog.innerHTML=`<header><div><h3>运营时间线 · ${text(row.product_sku)}</h3>
      <small>${text(row.store)}　报表日期 ${text(row.date)} · 墨西哥城时间</small></div>
      <button class="ghost-btn" type="button" data-close>关闭</button></header>
      <form>${labels.map((label,i)=>'<label>'+label+'<textarea rows="2" maxlength="3000" name="'+fields[i]+'" placeholder="填写'+label+'"></textarea></label>').join('')}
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
      status.textContent='保存在当前浏览器';
    };
    form.onreset=reset;
    reset();
    function draw(){
      const list=entries(row);
      history.innerHTML=list.map((item,index)=>`<article>
        <button class="ghost-btn" type="button" data-edit="${index}">编辑</button>
        <b>${stamp.format(item.created)}</b>　报表日 ${text(item.date)} · ${text(item.sku)}
        ${item.updated?'<small>上次编辑 '+stamp.format(item.updated)+'</small>':''}
        ${fields.map((f,i)=>item[f]?'<p><strong>'+labels[i]+'</strong>　'+text(item[f])+'</p>':'').join('')}
        </article>`).join('') || '<p>还没有运营记录。</p>';
      history.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{
        editing=list[Number(button.dataset.edit)];
        fields.forEach(f=>form.elements[f].value=editing[f]||'');
        status.textContent='编辑 '+stamp.format(editing.created);
        form.querySelector('[type=submit]').textContent='保存修改';
        form.querySelector('[type=reset]').hidden=false;
        form.elements.problem.focus();
      });
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const values=Object.fromEntries(fields.map(f=>[f,form.elements[f].value.trim()]));
      if(!Object.values(values).some(Boolean)){status.textContent='请至少填写一项';return}
      const item=editing?{...editing,updated:Date.now()}:{id:crypto.randomUUID(),created:Date.now(),keys:keys(row),date:row.date,sku:row.product_sku};
      try {
        const key=prefix+item.id;
        if(editing && localStorage.getItem(key)!==JSON.stringify(editing)){status.textContent='记录已变化，请重新打开';return}
        localStorage.setItem(key,JSON.stringify({...item,...values}));
      }catch{status.textContent='保存失败，请检查浏览器存储空间';return}
      form.reset();draw();refresh();
      status.textContent='已保存到当前浏览器';
    };
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    draw();dialog.showModal();form.elements[fields[focus]].focus();
  }
  return {cells,attach};
})();
