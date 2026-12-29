function screenPool(x,params={}){
 const r=x.snapshot||{},n=(k,d)=>x[k]??params[k]??d
 const rate=n('rate',2.5),p=x.price/rate,s=poolFreight(x).value
 const ratio=['fee','tax','store','loss'].reduce((a,k,i)=>a+n(k,[20,10.5,3,3][i]),0)/100
 const fixed=n('tail',50)+n('other',0),storage=n('storage',null)
 const ceiling=(discount,ship,fx)=>{
 if(!(p>0&&rate>0&&s!=null&&s>=0))return null
 const sale=p*discount*fx,net=sale*(1-ratio)-(fixed+(storage??x.price*discount*.01))/rate*fx
 return Math.floor((Math.min(net-sale*.25,net/1.8)-s*ship)*100+1e-8)/100
 }
 const cap=ceiling(1,1,1),safe=cap==null?null:Math.min(ceiling(.9,1,1),ceiling(1,1.2,1),ceiling(1,1,.95))
 const rawDate=String(r.first_listed_on||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')
 const days=Math.floor(((x.capturedAt||x.time||Date.now())-Date.parse(rawDate))/86400000)+1
 const age=days>0?Math.min(30,days):30
 const speed=x.month>0&&x.week!=null?x.week*age/Math.min(7,age)/x.month*100:null
 const fresh=days>=15&&days<=90&&x.month>=50&&x.week>=15&&speed>=100
 const small=s!=null&&s<=6.4&&s/p<=.06&&x.month>=80&&x.week>=15
 const high=x.price>=699&&x.month>=50&&x.week>=10
 const grow=x.month>=100&&x.week>=35&&speed>=120
 const strategy=fresh?'新品突围':grow?'快速增长':small?'小件高货值':high?'高客单':x.month>=150&&speed>=85&&speed<=130?'稳定候选':'常规'
 const trail=[...(r.taxonomy_trail||[]),x.cat].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 const blocked=/juguetes|celulares|computacion|electronica|cosmeticos|maquillaje|perfumes|medicamentos|suplementos|alimentos y bebidas|ropa interior|玩具|化妆品|成人服装|3C|保健品|药品/i.test(trail)||/^Ropa, Bolsas/i.test(trail)&&!/mochila|bolso|maleta|equipaje/i.test(trail)
 const special=/recargable|electric|bateria|tijera|cuchillo|vidrio|navidad|navide|带电|刃具|季节性|电器/i.test([x.name,x.cat,x.note].join(' '))||x.season==='季节性'
 const hard=[],warn=[]
 if(blocked||x.check==='不通过'||x.status==='已淘汰')hard.push('排除品类或审核未通过')
 if(x.month!=null&&x.week!=null&&!fresh&&!small&&!high&&(x.month<100||x.week<20))hard.push('销量未达准入')
 if(speed!=null&&speed<70)hard.push('动能低于70%')
 else if(speed!=null&&speed<85)warn.push('动能偏低')
 if(s>20||s!=null&&p>0&&s/p>.12)hard.push('头程超20元或售价12%')
 const dims=[r.parcel_length_cm,r.parcel_width_cm,r.parcel_height_cm]
 if(dims.every(v=>v>0)&&(Math.max(...dims)>40||dims.reduce((a,b)=>a*b,1)>6000))hard.push('单件最长边超40cm或体积超6000cm³')
 if(cap!=null&&cap<=0)hard.push('模拟采购空间不足')
 else if(cap!=null&&(cap/p<.15||safe<=0))warn.push('采购空间偏紧')
 if(special)warn.push('特殊物流或季节性复核')
 if(!x.image||!x.cat||x.cat==='待分类'||speed==null||s==null||cap==null)warn.push('关键数据缺失')
 if(days>0&&days<15)warn.push('上架不足15天')
 const parts={'需求':(x.month>=200?10:x.month>=100?8:x.month>=50?5:0)+(x.week>=50?10:x.week>=20?8:x.week>=10?5:0),
 '动能':speed>=120?20:speed>=100?17:speed>=85?13:speed>=70?7:0,
 '物流':s==null||!(p>0)?0:(s<=5?10:s<=10?8:s<=20?5:0)+(s/p<=.05?10:s/p<=.08?8:s/p<=.12?5:0),
 '成本空间':cap==null?0:cap/p>=.3?20:cap/p>=.25?17:cap/p>=.2?14:cap/p>=.15?10:0,
 '新品机会':(fresh?5:0)+(x.reviews!=null&&x.month>=50?(x.reviews<50?5:x.reviews<200?3:0):0),
 '风险':blocked||special?0:x.check==='通过'?10:5}
 const score=Object.values(parts).reduce((a,b)=>a+b,0)
 const missing=!hard.length&&warn.includes('关键数据缺失')
 const grade=missing?'C':hard.length||score<60?'D':warn.length||score<75?'C':score<85?'B':'A'
 const advice=missing?'待补数据':{A:'优先寻源',B:'人工复核',C:'观察待核',D:'暂缓开发'}[grade]
 return {score,grade,advice,speed,cap,safe,strategy,focus:grade==='A'||grade==='B',why:[...hard,...warn,...Object.entries(parts).map(([k,v])=>k+v),'重量单位待核，按体积估算'].join(' · ')}
}

function poolFreight(x){
 const p=x.snapshot||{},rate=+x.freight
 const carton=[x.l,x.w,x.h].every(n=>+n>0)&&Number.isInteger(+x.box)&&+x.box>0
 const dims=carton?[x.l,x.w,x.h]:[p.parcel_length_cm,p.parcel_width_cm,p.parcel_height_cm]
 if(x.ship!=null&&x.ship!=='')return {value:+x.ship,label:'手动头程'}
 if(!(rate>0)||!dims.every(n=>+n>0))return {value:null,label:'待补费率或尺寸'}
 const count=carton?+x.box:1
 return {value:dims.reduce((a,b)=>a*b,1)/1e6*rate/count,label:(carton?'外箱分摊':'单件包装估算')+' · '+dims.join(' × ')+' cm ÷ 1,000,000 × '+rate+(carton?' ÷ '+count:'')}
}
function poolMetrics(x){
 const {price:p,rate:r,cost:c,ad:a,tail,fee,tax,store,loss,storage,other}=x
 const s=poolFreight(x).value
 const errors=[]
 if(['transit','payout','month','week','links','reviews','vendors','daily','limit','pack','moq','share'].some(k=>x[k]!=null&&x[k]<0)||x.share>100||['pack','moq'].some(k=>x[k]!=null&&(!Number.isInteger(x[k])||x[k]<1)))errors.push('请检查销量、占比、备货倍数和起订量')
 if(!x.name||!x.model||!x.spec||!x.cat)errors.push('补全商品、分类、型号和规格')
 if(x.check!=='通过')errors.push('规格、物流与合规须核实通过')
 if(!(c>0&&c<100))errors.push('采购须大于 0 且低于 100 元')
 if(s==null||s<0||s>20)errors.push('头程须为 0–20 元')
 if(!(p>0&&r>0)||[a,tail,fee,tax,store,loss,storage,other].some(v=>v==null||v<0))errors.push('填写售价、汇率和各项费用，无费用填 0')
 const P=p/r,F=(tail+storage+other)/r+P*(fee+tax+store+loss)/100,G=P-F-c-s,m=G/P,roi=G/(c+s),A=P*a*.0116,N=G-A
 const ge=(v,t)=>v>=t-1e-12
 if(!ge(m,.2)||Math.abs(m-.2)<1e-12)errors.push('毛利率须高于 20%')
 if(!ge(roi,.8))errors.push('资金回报率须达到 80%')
 const grade=errors.length?'—':ge(m,.35)&&ge(roi,1.2)?'S':ge(m,.3)?'A':ge(m,.25)?'B':'C'
 const cap=Math.min(9999,Math.ceil((.8*P-F-s)*100-1e-9)-1,Math.floor(((P-F)/1.8-s)*100+1e-9))/100
 const stress=[['无广告',1,0],['降价 10%',.9,0],['降价 20%',.8,0],['广告 10%',1,.1],['广告 20%',1,.2],['头程 +20%',1,0,1.2],['收入 −5%',1,0,1,.95],['综合',.9,.15,1.1]].map(([label,k,b,u=1,t=1])=>{
 const sale=P*k*t,n=sale*(1-(fee+tax+store+loss)/100-b*1.16)-(tail+storage+other)/r*t-c-s*u
 return [label,n,n/sale,n/(c+s*u)]})
 const [min,max]=({S:[30,45],A:[20,30],B:[15,20],C:[7,15]})[grade]||[0,0]
 const q=Math.ceil(Math.max(x.daily*min,x.moq)/x.pack)*x.pack,invest=q*(c+s)
 const possible=x.daily>0&&x.moq>0&&x.pack>0&&q<=x.daily*max&&invest<=x.limit&&max&&x.status!=='已淘汰'
 const parts={'需求':8*(x.month>=100)+4*(x.week>=20)+4*(x.growth>=10)+4*x.stable,'竞争':5*(x.links>=3)+5*(x.share<50)+5*(x.reviews<200),'毛利':ge(m,.35)?15:ge(m,.3)?12:ge(m,.25)?9:5,'回报':ge(roi,1.2)?15:ge(roi,1)?12:9,'差异化':5*x.pain*(1+x.improve),'供应链':5*(x.vendors>=2)+5*x.delivery,'周转':5*(invest<=x.limit)+5*(q<=x.daily*max),'抗风险':5*(stress.at(-1)[1]>0)}
 const score=errors.length||'month week growth stable links share reviews pain improve vendors delivery daily limit pack moq'.split(' ').some(k=>x[k]==null)||!(x.daily>0&&x.pack>0&&x.moq>0)?null:Object.values(parts).reduce((a,b)=>a+b,0)
 const advice=errors.length?'待核实':x.status==='已淘汰'?'停止推荐':score==null?'待补评分':score>=90?'强烈推荐':score>=80?'重点关注':score>=70?'小批测试':'谨慎观察'
 const ready=p>0&&r>0&&c>0&&s!=null&&s>=0&&[a,tail,fee,tax,store,loss,storage,other].every(v=>Number.isFinite(v)&&v>=0)
 return {s,P,...(ready?{F,G,m,roi,A,N,net:N/(c+s),balance:m/1.16,cap}:{F:null,G:null,m:null,roi:null,A:null,N:null,net:null,balance:null,cap:null}),stress,grade,parts,score,advice,focus:['S','A'].includes(grade)&&score>=80&&x.status!=='已淘汰',qty:possible?q:null,invest:possible?invest:null,months:possible&&N>0?invest/(30*x.daily*N):null,errors}
}
if(typeof module==='object'&&module.exports)module.exports=poolMetrics
async function openSelection(host,saved,call){
 host.onclick=null
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const fmt=v=>v!=null&&Number.isFinite(v)?v.toFixed(2):'—',pct=v=>v==null?'—':fmt(v*100)+'%'
 const states=['待确认','已确认','已淘汰'],opts=(arr,v)=>arr.map(t=>'<option '+(t===v?'selected':'')+'>'+esc(t)+'</option>').join('')
 const root=document.createElement('div');root.className='sp4877';host.replaceChildren(root)
 const $=s=>root.querySelector(s)
 let demo=false,rows=[],rev=0,page=1,detail=false,sort='',dir=-1,filter={},busy=false
 let runs=[],marketVersion=0
 const params={rate:2.5,fee:20,tax:10.5,store:3,loss:3,tail:50,other:0}
 try{const saved=JSON.parse(localStorage.getItem('erp.v1.poolEstimates'));for(const k of Object.keys(params))if(Number.isFinite(saved?.[k]))params[k]=saved[k]}catch{}
 async function sync(row){
 if(busy)return
 busy=true
 try{
 const res=await call('list',{rev,row})
 if(!res.ok)throw Error(res.status===400?'请核对商品信息和入池条件':res.status===409?'数据已变化，请刷新后重试':res.status===422?'该型号及规格已存在，请编辑原商品':'读写失败，请重试')
 const data=await res.json();marketVersion=data.marketVersion||0;runs=data.runs||[];rows=data.rows;rev=data.rev;return true
 }catch(e){alert(e.message);return false}finally{busy=false}
 }
 async function load(){
 root.innerHTML='正在读取选品…'
 if(!await sync()){root.innerHTML='<button>重新读取</button><button id="saved">定价存档</button>';$("#saved").onclick=saved;$('button').onclick=load;return}
 
 render()
 }
 function render(){
 const select=(k,label,arr)=>'<select aria-label="'+label+'" data-f="'+k+'"><option value="">'+label+'</option>'+opts(arr,filter[k])+'</select>'
 root.innerHTML=`<div class="spbar"><div><strong>墨西哥 · MLM</strong>　${demo?'演示数据 · 独立保存':'正式选品库 · 已保存数据'}<small>最近更新　${rows.some(x=>x.time)?new Date(Math.max(...rows.map(x=>x.time||0))).toLocaleString():'—'}</small></div><button id="saved">定价存档</button><button id="calc">利润计算</button><button class="primary" id="add">＋ 手动新增</button></div>
 <div id="picker"></div><div class="spbar" id="pilot"></div><div class="spcards"></div><div class="spbar"><input data-f="query" placeholder="商品名 / 编号 / SKU" value="${esc(filter.query)}">${select('source','全部来源',['AI','手动'])+select('cat','全部分类',[...new Set(rows.map(x=>x.cat))])+select('grade','初筛等级',[...'ABCD'])+select('advice','选品建议',[...new Set(rows.map(x=>screenPool(x,params).advice))])+select('status','审核状态',states)}<button id="reset">重置</button><button id="switch">${detail?'选品概览':'利润明细'}</button></div>
 <details><summary>更多筛选</summary>${Object.entries({m:'最低毛利率 %',roi:'最低 ROI %',cost:'最高采购 ¥',week:'最低7天销量',month:'最低月销量'}).map(([k,l])=>'<input type="number" data-f="'+k+'" placeholder="'+l+'" value="'+esc(filter[k])+'">').join('')}</details><div id="results"></div>`

 if(filter.batch===undefined)filter.batch=!demo&&runs.length?runs[0].id:!demo&&rows.some(x=>x.batch==='mixed10')?'mixed10':''
 const pilot=rows.filter(x=>x.batch===filter.batch&&filter.batch)
 if(!demo&&(runs.length||rows.some(x=>x.batch))){
 const choices=document.createElement('select')
 choices.setAttribute('aria-label','选品批次')
 choices.innerHTML='<option value="">全部批次</option>'
 choices.innerHTML+=runs.map(r=>'<option value="'+esc(r.id)+'">'+esc(new Date(r.time).toLocaleString()+' '+(r.keyword||r.category||'跨类目')+' 第'+r.page+'页 · '+r.added+'款')+'</option>').join('')
 choices.value=filter.batch
 choices.onchange=()=>{filter={batch:choices.value};page=1;render()}
 $('#reset').before(choices)
 }
 if(!runs.some(r=>r.id===filter.batch))$('#pilot').remove()
 const modes={regular:'常规 · 月销≥100，近期上架优先',new:'新品 · 90天内，月销≥50',popular:'畅销 · 月销≥50，销量优先'}
 const picker=$('#picker')
 picker.innerHTML=(demo?'':'<div class="spbar"><select id="mode">'+Object.entries(modes).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select><input id="category" placeholder="墨西哥类目 ID（可选）"><input id="keyword" placeholder="西语关键词（可选）"><button class="primary" id="pull">获取 100 条</button><small id="progress">不限售价 · 每次仅查一页 · 自动去重，不补查</small></div>')+
 '<details><summary>ABCD 分级标准与模拟费用 · 点击展开</summary><p>A ≥85 优先寻源　B 75–84 人工复核　C 60–74 观察　D ＜60 暂缓。无硬性淘汰原因但关键数据缺失时，暂列 C 待补数据。分数为单品初筛，不含同款市场集中度。点击等级查看单品依据。</p>'+
 '<p>需求 20 分（30天 50/100/200 件得 5/8/10，7天 10/20/50 件得 5/8/10） · 动能 20 分（70/85/100/120% 得 7/13/17/20，按可售天数折算） · 物流 20 分（头程 ≤5/10/20 元及占价 ≤5/8/12% 各得 10/8/5） · 采购上限占售价 15/20/25/30% 得 10/14/17/20 · 新品与低评价各 5 分 · 风险 10 分，未核实得 5 分。</p>'+
 '<p>常规月销 ≥100 且周销 ≥20。新品 15–90 天且动能 ≥100% 放宽至 50/15，小件头程 ≤6.4 元且占比 ≤6% 放宽至 80/15，售价 ≥699 放宽至 50/10。排除类目、审核不通过、未达销量、动能低于70%、头程超20元或12%、单件超40cm或6000cm³、采购上限≤0 直接 D。特殊品、关键数据不全、动能低于85%或采购空间偏紧最高 C。重量单位待核。</p>'+
 '<p>采购上限按广告前毛利率 ≥25%、资金回报率 ≥80% 取较低值。安全价取降价10%、运价上涨20%、汇率不利5%分别测算后的最低值。优先使用商品已填费用，未填按下列假设及仓储1%估算。修改只影响本机初筛，不覆盖利润测算。</p><div class="spbar">'+Object.entries({rate:'汇率 MXN/元',fee:'佣金%',tax:'预估税%',store:'店铺税%',loss:'损耗%',tail:'尾程 MXN',other:'其他 MXN'}).map(([k,v])=>'<label>'+v+' <input type="number" min="0" step="any" style="width:85px" data-param="'+k+'" value="'+params[k]+'"></label>').join('')+'</div></details>'
 picker.onchange=e=>{
 const k=e.target.dataset.param
 if(!k)return
 const v=e.target.valueAsNumber
 if(!Number.isFinite(v)||v<0||k==='rate'&&!v||(['fee','tax','store','loss'].includes(k)&&v>100)){e.target.value=params[k];return}
 params[k]=v;try{localStorage.setItem('erp.v1.poolEstimates',JSON.stringify(params))}catch{};draw()
 }
 if(!demo)$('#pull').onclick=async()=>{
 if(busy)return
 if(!marketVersion)return alert('请检查正式版服务配置。')
 const category=$('#category').value.trim(),keyword=$('#keyword').value.trim(),mode=$('#mode').value
 if(/[\u4e00-\u9fff]/.test(keyword))return alert('请使用西语关键词')
 if(category&&!/^(MLM)?[0-9]+$/.test(category))return alert('请填写类目 ID，或在关键词框输入西语')
 if(!confirm('大麦墨西哥站 · '+(category||'跨类目')+' '+keyword+' · '+modes[mode]+'。将使用一次商品搜索额度，最多100条，重复商品跳过。继续？'))return
 const button=$('#pull'),progress=$('#progress')
 button.disabled=busy=true;progress.textContent='查询中，请勿刷新…'
 try{
 const res=await call('batch',{category,keyword,mode,rev})
 if(res.status===404)throw Error('请检查正式版服务配置')
 const data=await res.json()
 if(!res.ok)throw Error(data.error||'未完成获取')
 rows=data.rows;rev=data.rev;runs=data.runs;filter={batch:data.summary.id};page=1;sort='';render()
 }catch(e){progress.textContent=e.message}finally{busy=false;button.disabled=false}
 }
 const chosen=runs.find(r=>r.id===filter.batch)
 if(chosen)$('#pilot').textContent='第 '+chosen.page+' 页 · 返回 '+chosen.raw+' 条 · 重复 '+chosen.duplicates+' · 无效 '+(chosen.raw-chosen.duplicates-chosen.added)+' · 新增 '+chosen.added+' 款 · 待确认 '+pilot.filter(x=>x.status==='待确认').length

 $('#calc').onclick=()=>window.navigateERP('pick-calc')
 $('#add').onclick=()=>edit({id:crypto.randomUUID(),source:'手动',status:states[0]})
 $('#saved').onclick=saved
 $('#reset').onclick=()=>{filter={batch:''};page=1;sort='';render()}
 $('#switch').onclick=()=>{detail=!detail;render()}
 root.oninput=e=>{const k=e.target.dataset.f;if(k){if(k==='status')filter.focus=false;filter[k]=e.target.value;page=1;draw()}}
 draw()
 }
 function draw(){
 const f=filter
 let list=rows.filter(x=>!f.batch||x.batch===f.batch).map(x=>{const y=poolMetrics(x);return {...x,...y,...screenPool(x,params),risk:y.m==null?null:y.stress.at(-1)[1]}}).filter(x=>['source','cat','grade','advice'].every(k=>!f[k]||x[k]===f[k])&&[x.name,x.model,x.sku,x.id,x.cat,x.spec].join(' ').toLowerCase().includes((f.query||'').trim().toLowerCase())&&(!f.m||x.m*100>=+f.m)&&(!f.roi||x.roi*100>=+f.roi)&&(!f.cost||x.cost<=+f.cost)&&(!f.week||x.week>=+f.week)&&(!f.month||x.month>=+f.month))
 const cards=['全部商品','优先复核 A/B',...states],match=(x,i)=>!i|| (i===1?x.focus:x.status===cards[i])
 $('.spcards').innerHTML=cards.map((t,i)=>`<button class="${(f.focus?1:Math.max(0,cards.indexOf(f.status)))===i?'chosen':''}">${t}<b>${list.filter(x=>match(x,i)).length}</b></button>`).join('')
 $('.spcards').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{f.focus=i===1;f.status=i>1?cards[i]:'';page=1;render()})
 list=list.filter(x=>(!f.status||x.status===f.status)&&(!f.focus||x.focus)).sort((a,b)=>sort?(a[sort]==null?1:b[sort]==null?-1:dir*(a[sort]-b[sort])):a.grade.localeCompare(b.grade)||(b.score??-1)-(a.score??-1)||b.roi-a.roi)
 const pages=Math.max(1,Math.ceil(list.length/15));page=Math.min(page,pages)
 const batch=list.slice((page-1)*15,page*15)
 const cols={grade:'初筛等级',photo:'图片',name:'商品 / 来源',cat:'品类 / 策略',week:'近7天销量',month:'近30天销量',speed:'销量动能',price:'售价 MXN',s:'头程 ¥',cap:'采购上限 ¥',safe:'安全价 ¥',...(detail?{cost:'采购 ¥',G:'毛利 ¥',m:'毛利率',roi:'资金回报率',F:'销售费用 ¥',A:'含税广告 ¥',N:'净利润 ¥',net:'净 ROI',balance:'保本 TACOS',risk:'综合压力 ¥',qty:'首批 / 投入 ¥'}:{}),status:'审核状态',action:'操作'}
 const mlmCode=x=>x.mlm||[x.sku,x.model].find(v=>/^MLM\d+$/i.test(v))||''
 const tips={m:'广告前毛利 ÷ 售价',roi:'广告前毛利 ÷（采购 + 头程）',net:'净利润 ÷（采购 + 头程）',G:'人民币售价 − 采购 − 头程 − 销售费用',A:'售价 × 广告占比 × 1.16',balance:'毛利率 ÷ 1.16',speed:'近7天日均销量 ÷ 近30天日均销量，按上架天数折算',safe:'三项单独压力测试中最低的采购上限',cap:'同时满足毛利率25%和资金回报率80%的估算采购上限',N:'毛利 − 含税广告费'}
 $('#results').innerHTML=`<div class="spgrid"><table><thead><tr>${Object.entries(cols).map(([k,t])=>'<th title="'+(tips[k]||t)+'" data-k="'+k+'">'+t+(sort===k?(dir>0?' ↑':' ↓'):'')+'</th>').join('')}</tr></thead><tbody>${batch.map((x,i)=>{
 const code=mlmCode(x)
 const copyButton=(field,label)=>'<button class="copyOne" data-copy="'+field+'" data-rowidx="'+i+'" title="复制'+label+'" aria-label="复制'+label+'">⧉</button>'
 const photo=String(x.image||'').startsWith('https://')?'<button class="poolThumb" data-photo="'+i+'" title="点击放大" aria-label="放大商品图片"><img alt="商品图" referrerpolicy="no-referrer" src="'+esc(x.image)+'"></button>':'—'
 const product='<div class="compactItem"><div><div><button data-i="'+i+'" title="'+esc(x.name)+'">'+esc(x.name)+'</button>'+copyButton('title','商品标题')+'</div><div><em class="'+(x.source==='AI'?'ai':'')+'">'+esc(x.source)+'</em><span title="'+esc(code||x.sku)+'">'+esc(code||x.sku)+'</span>'+(code?copyButton('code','MLM编码'):'')+'</div></div></div>'
 const cells={s:fmt(x.s)+(x.s!=null?'<small>'+poolFreight(x).label.split(' · ')[0]+'</small>':''),score:'<strong>'+x.advice+'</strong><small>'+(x.score??'—')+' / 100</small>',photo,name:product,cat:esc(x.cat)+'<small>'+esc(x.strategy)+'</small>',grade:'<button data-grade="'+i+'" title="'+esc(x.why)+'">'+x.grade+' · '+x.score+'</button><small>'+x.advice+'</small>',week:esc(x.week??'—'),month:esc(x.month??'—'),speed:x.speed==null?'—':Math.round(x.speed)+'%',qty:x.qty?x.qty+' 件<small>'+fmt(x.invest)+'</small>':'暂缓',status:'<select data-state="'+i+'">'+opts(states,x.status)+'</select>',action:'<button data-i="'+i+'">详情</button> <button data-profit="'+i+'">利润测算</button>',risk:fmt(x.risk)}
 return '<tr>'+Object.keys(cols).map(k=>'<td>'+(cells[k]??(['m','net','roi','balance'].includes(k)?pct(x[k]):fmt(x[k])))+'</td>').join('')+'</tr>'
 }).join('')}</tbody></table></div>${list.length?'':'<p>暂无符合条件的商品，可重置筛选或手动新增。</p>'}<div class="spbar">共 ${list.length} 款　${page} / ${pages}<button id="prev">上一页</button><button id="next">下一页</button></div>`
 const grid=$('.spgrid table')
 grid.querySelectorAll('[data-grade]').forEach(b=>b.onclick=()=>{const x=batch[b.dataset.grade];alert(x.name+'\n'+x.grade+' · '+x.score+' 分 · '+x.advice+'\n'+x.why)})
 const colsList=document.createElement('colgroup')
 grid.prepend(colsList)
 const storageKey='erp.v1.pool.widths.v1'
 let sizes={}
 try{sizes=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
 const defaults={score:100,photo:76,name:224,cat:145,grade:105,week:108,speed:96,cap:110,safe:96,month:106,price:98,cost:78,G:78,m:78,roi:98,qty:116,status:110,action:166}
 const widths=[]
 grid.querySelectorAll('th').forEach((th,j)=>{
 const key=th.dataset.k,base=defaults[key]||112
 const col=document.createElement('col'),handle=document.createElement('span')
 colsList.append(col)
 const resize=w=>{
 widths[j]=Math.max(({name:175,status:98,action:155}[key]||54),Math.min(800,Math.round(w)))
 col.style.width=widths[j]+'px'
 grid.style.width=widths.reduce((a,b)=>a+b,0)+'px'
 }
 resize(Number(sizes[key])||base)
 const save=()=>{sizes[key]=widths[j];try{localStorage.setItem(storageKey,JSON.stringify(sizes))}catch{}}
 handle.className='resizeCol'
 handle.title='拖动调整列宽，双击恢复默认'
 th.append(handle)
 handle.onclick=e=>e.stopPropagation()
 handle.ondblclick=()=>{resize(base);save()}
 handle.onpointerdown=e=>{
 if(e.button!==0)return
 e.preventDefault()
 const start=e.clientX,initial=widths[j]
 handle.setPointerCapture(e.pointerId)
 handle.onpointermove=ev=>resize(initial+ev.clientX-start)
 handle.onlostpointercapture=()=>{handle.onpointermove=null;save()}
 }
 })
 grid.querySelectorAll('.poolThumb').forEach(button=>{
 const item=batch[button.dataset.photo]
 button.querySelector('img').onerror=()=>{button.textContent='无图';button.disabled=true}
 button.onclick=e=>{
 e.stopPropagation()
 const viewer=document.createElement('dialog')
 viewer.className='poolPhotoViewer'
 viewer.setAttribute('aria-label','商品图片预览')
 viewer.innerHTML='<button aria-label="关闭大图">×</button><img referrerpolicy="no-referrer" alt="商品大图"><div></div>'
 viewer.querySelector('img').src=item.image
 viewer.querySelector('div').textContent=[mlmCode(item),item.name].filter(Boolean).join(' · ')
 viewer.onclick=ev=>{if(ev.target===viewer||ev.target.closest('button,img'))viewer.close()}
 viewer.onclose=()=>viewer.remove()
 document.body.append(viewer)
 viewer.showModal()
 }
 })
 grid.querySelectorAll('.copyOne').forEach(button=>button.onclick=async e=>{
 e.stopPropagation()
 const item=batch[button.dataset.rowidx]
 const value=button.dataset.copy==='title'?item.name:mlmCode(item)
 try{
 await navigator.clipboard.writeText(value)
 button.textContent='✓'
 button.title='已复制'
 clearTimeout(button.resetTimer)
 button.resetTimer=setTimeout(()=>{button.textContent='⧉';button.title=button.getAttribute('aria-label')},1300)
 }catch{prompt('浏览器未允许复制，请手动复制',value)}
 })
 const original=i=>rows.find(x=>x.id===batch[i].id)
 $('#results').onclick=e=>{const {i,k,profit}=e.target.dataset;if(profit!=null)return edit(original(profit),5);if(i!=null)edit(original(i));if(k&&!['photo','name','cat','grade','action','status'].includes(k)){dir=sort===k?-dir:-1;sort=k;draw()}}
 $('#results').onchange=async e=>{const i=e.target.dataset.state;if(i!=null){const x=original(i);const reason=prompt('变更原因（选填）','');if(reason!==null)await sync({...x,status:e.target.value,reason,operator:'本机操作员'});draw()}}
 $('#prev').onclick=()=>{page=Math.max(1,page-1);draw()};$('#next').onclick=()=>{page++;draw()}
 }
 function edit(original,start){
 const pos=window.scrollY,existing=rows.some(r=>r.id===original.id)
 const dialog=document.createElement('div');dialog.className='fullReport';root.replaceChildren(dialog);window.scrollTo(0,0)
 function productAddress(code){
 if(demo||typeof location==='undefined')return
 const url=new URL(location.href)
 if(code)url.searchParams.set('product',code)
 else url.searchParams.delete('product')
 window.history.replaceState(window.history.state,'',url)
 }
 if(existing&&original.mlm)productAddress(original.mlm)
 const leave=()=>{productAddress();render();window.scrollTo(0,pos)}
 const area=(k,label)=>'<label class="longField">'+label+'<textarea name="'+k+'" rows="6">'+esc(original[k])+'</textarea></label>'
 const choose=(k,label,values)=>'<label>'+label+'<select name="'+k+'"><option value="">待补</option>'+opts(values,original[k])+'</select></label>'
 const notes={evidence:'市场来源 / 日期 / 样本范围',commentSource:'评价对象 / 来源 / 日期',diff:'差异化方案',forecast:'日销预测依据'}
 
 const tabs=['综合报告','商品与审核','市场数据','评价分析','备货与周转','利润测算','1688 货源','压力测试']
 const basic={name:'商品名称',cat:'分类',model:'型号 / 编号',spec:'规格',sku:'SKU',image:'图片 HTTPS 地址',url:'美客多链接',check:'规格、物流及合规',status:'审核状态',operator:'操作人',reason:'变更原因',note:'差评样本、日期、来源与风险'}
 const fees={price:'售价 MXN',rate:'每元人民币兑 MXN',cost:'含国内运费采购 ¥',ship:'已核实头程 ¥',tail:'尾程 MXN',fee:'佣金 %',tax:'预估税 %',store:'店铺税 %',loss:'退款损耗 %',storage:'仓储 MXN',other:'其他 MXN',ad:'税前广告占比 %',l:'箱长 cm',w:'箱宽 cm',h:'箱高 cm',box:'每箱件数',freight:'海运 ¥/m³'}
 const market={month:'30 天销量',week:'7 天销量',growth:'月环比 %',stable:'90 天稳定增长',links:'出单链接数',share:'前三卖家占比 %',reviews:'竞品评价数',pain:'验证共性痛点',improve:'货源已解决痛点',vendors:'合格供应商数',delivery:'交期已核实达标',daily:'保守日销',limit:'单款预算 ¥',pack:'备货倍数',moq:'最低起订量'}
 Object.assign(market,notes,{transit:'运输天数',payout:'平台回款天数'})
 const group=keys=>fields(Object.fromEntries(keys.split(' ').map(k=>[k,market[k]])))
 const fields=obj=>'<div class="spfields">'+Object.entries(obj).map(([k,t])=>{
 const choices=k==='status'?states:k==='check'?['待核实','通过','不通过']:['stable','pain','improve','delivery'].includes(k)?['待补','是','否']:null
 return '<label>'+t+(choices?'<select name="'+k+'">'+opts(choices,typeof original[k]==='number'?original[k]?'是':'否':original[k])+'</select>':'<input name="'+k+'" '+(k in basic||k in notes?'':'type="number" step="any"')+' value="'+esc(original[k]??(k==='freight'&&original.batch==='mixed10'?3200:''))+'">')+'</label>'
 }).join('')+'</div>'
 dialog.innerHTML=`<div class="spbar"><strong>${existing?'选品分析报告':'手动新增'} · ${esc(original.source)} ${demo?'（演示）':''}</strong><button id="close">← 返回选品池</button><button id="printReport">打印 / 存为 PDF</button></div><div class="spbar">${tabs.map((t,i)=>'<button data-tab="'+i+'">'+t+'</button>').join('')}</div>
 <article><details id="prSources" ${demo||!existing?'hidden':''}><summary id="prSourceLabel">数据来源与按需查询</summary><div id="marketTools" class="marketTools"></div></details><div id="fullAnalysis"></div></article><article hidden>${fields(basic)}<div id="analysis"></div><h4>审核记录</h4>${(original.history||[]).map(h=>esc(h.join(' · '))).join('<br>')}</article>
 <article hidden><details id="damaiInfo"><summary>大麦数据 MCP · 连接校验</summary><p id="damaiStatus">尚未校验。请检查正式版服务配置。</p></details><h3>代表竞品 · 同规格与统计日期</h3>${group('month week growth stable reviews evidence')}
 <div class="spfields">${choose('season','季节性',['非季节性','季节性'])}${choose('priceTrend','价格趋势',['稳定','上涨','持续降价'])}</div>
 <h3>同款竞争样本</h3>从 Excel 粘贴，无表头，每行一个商品，支持制表符或 |。缺失留空，保留零销量链接。
 ${area('marketData','商品 ID | 卖家 | 品牌 | 30 天销量 | 上架天数 | 开店天数 | 售价 MXN | 评分 | 评价数')}
 <p>有有效样本时自动计算下列两项，否则可手动填写。</p>${group('links share')}<p id="sampleCheck"></p></article>
 <article hidden><div id="reviewJump"></div><h3>手工补录与改进验证</h3>${group('commentSource diff')}${area('comments','每行以星级和空格开头，例如 2 Material muy delgado。不同商品请分开录入。')}${group('pain improve')}<p>请在综合报告中复核评价原文，再确认痛点。</p></article>
 <article hidden><h3>销量预测与资金约束</h3>${group('daily forecast limit pack moq transit payout vendors delivery')}<p>日销参考同类新品 30 天销量 ÷ 30，再按流量与价格折减。S / A / B / C 分别按 30 / 20 / 15 / 7 天起备。</p></article>
 <article hidden><div class="spbar"><strong id="calcProduct"></strong><button id="quoteJump">1688 比价</button></div><p id="calcContext"></p>单件费用，无费用填 0。缺失费用不参与利润排名。头程手填优先，其次按外箱分摊，缺箱规时按单件包装估算。${fields(fees)}<button id="restore">恢复原参数</button></article>
 <article hidden><div id="supplierPanel"></div><details><summary>1688 官方图搜 API 配置说明</summary><p>使用「商品与审核」中的商品图片查找相似货源。图片仅用于初筛，同款需另行核实规格。</p>
<div id="imageCheck"></div>
<p><a href="https://open.1688.com/console" target="_blank" rel="noopener noreferrer">1688 开放平台控制台 ↗</a>　<a href="https://open.1688.com/solution/solutionDetail.htm?solutionKey=1697015308755" target="_blank" rel="noopener noreferrer">查看跨境 ERP 方案 ↗</a></p>
</details><h4>已有参考报价</h4><p>仅使用已核实的同规格报价。自动图搜未授权。</p><div id="quotes"></div></article>
 <article hidden id="stress"></article>
 <footer><div id="summary"></div><button id="save" class="primary">保存到${demo?'演示库':'选品池'}</button></footer>`
 $('#damaiInfo').ontoggle=async e=>{
 if(!e.target.open)return
 const target=$('#damaiStatus')
 try{
 const r=await call('status',{})
 if(!r.ok){target.textContent='校验状态服务未加载，请重启 4877 测试版。';return}
 const status=await r.json()
 target.textContent=status.configured?'已配置大麦数据服务':'请配置正式版大麦数据服务'
 }catch{target.textContent='无法读取正式服务状态'}
 }

 const pathKey=v=>JSON.stringify([v.snapshot?.taxonomy_trail||[],v.snapshot?.taxonomy_name||v.cat])
 const poolPeers=rows.filter(v=>v.snapshot&&pathKey(v)===pathKey(original))
 let cachedMarket={},marketBusy=false
 const tools=dialog.querySelector('#marketTools')
 const parts={overview:'行业概览',reviews:'商品评论',top:'畅销与集中度',new:'新品进入'}
 function showMarketTools(message=''){
 if(!existing||demo)return
 const sources=dialog.querySelector('#prSources')
 if(!marketVersion){sources.open=true;tools.innerHTML='<p class="reportRisk">市场数据服务待加载。请检查正式版服务配置。</p>';return}
 const d=cachedMarket,c=d.category
 const complete=d.overview&&!d.overview.error&&d.reviews&&!d.reviews.error
 sources.open=!!(message||d.error||!complete)
 dialog.querySelector('#prSourceLabel').textContent=complete?'行业概览与评论已入库 · 查看来源与补充数据':'数据来源与按需查询 · 仅读取本地记录，补查前确认次数'
 const jump=dialog.querySelector('#reviewJump')
 if(d.reviews?.items?.length){
 jump.innerHTML='<button class="primary">查看 '+d.reviews.items.length+' 条大麦评论与分析 →</button>'
 jump.querySelector('button').onclick=()=>{tab(0);dialog.querySelector('#prFeedback')?.scrollIntoView()}
 }
 const options=d.lookup?.options||[]
 const categorySelect=options.length?'<select aria-label="候选类目" id="matchCat"><option value="">选择匹配的类目</option>'+options.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.label||v.name)+' · '+esc(v.id)+'</option>').join('')+'</select>':''
 let html='<div class="spbar"><strong>大麦市场数据　'+esc(d.path||original.cat)+'　'+esc(c)+'</strong>'
 if(!d.lookup)html+='<button data-market="lookup">匹配类目并获取免费数据</button>'
 html+='</div><details '+(!c&&d.lookup?'open':'')+'><summary>'+(c?'更正类目关联':'手动匹配类目')+'</summary><div class="spbar">'+categorySelect+'<input placeholder="MLM 类目 ID" id="bindCat" value="'+esc(c)+'"><button data-market="bind">保存类目关联</button></div><small>按完整类目路径共享，同名不同路径分开。'+(d.lookup&&!options.length?'未找到类目候选，请核对类目 ID。':'')+'</small></details>'
 if(c||d.reviewSupport&&d.sku){
 let missing=0
 html+='<div class="spbar">'
 for(const [k,label] of Object.entries(parts)){
 if(k==='reviews'?(!d.reviewSupport||!d.sku):!c)continue
 if(d[k])html+='<span class="marketSaved">'+label+' · '+(d[k].error?'已存待核':new Date(d[k].time).toLocaleDateString('zh-CN'))+'</span>'
 else{missing++;html+='<label><input type="checkbox" data-kind="'+k+'" '+(['reviews','overview'].includes(k)?'checked':'')+'> '+label+'（1 次）</label>'}
 }
 if(missing)html+='<button class="primary" data-market="fetch">获取勾选数据</button>'
 html+='</div>'
 }
 tools.innerHTML=html+'<small role="status">'+esc(message||d.error||d.lookup?.error||Object.keys(parts).map(k=>d[k]?.error).find(Boolean)||'行业按类目复用，评论按商品编码复用。每项只查一页，已入库的自动跳过。')+'</small>'
 const select=tools.querySelector('#matchCat')
 if(select)select.onchange=()=>{tools.querySelector('#bindCat').value=select.value}
 }
 async function marketRequest(action){
 if(marketBusy||!existing||demo)return
 if(!marketVersion)return showMarketTools()
 const body={id:original.id,action,category:cachedMarket.category}
 if(action==='bind'){
 body.category=tools.querySelector('#bindCat').value.trim().toUpperCase()
 if(!/^(MLM)?\d+$/.test(body.category))return alert('请选择候选类目或填写类目 ID')
 }
 if(action==='fetch'){
 const kinds=[...tools.querySelectorAll('[data-kind]:checked')].map(v=>v.dataset.kind)
 if(!kinds.length)return alert('请勾选需要补充的数据')
 if(!confirm('大麦 · '+(body.category||original.mlm)+' · '+kinds.map(k=>parts[k]).join('、')+'，最多消耗 '+kinds.length+' 次。已入库的项目自动跳过，每项仅查一次，继续？'))return
 body.kinds=kinds
 }
 marketBusy=true
 tools.textContent=action==='read'?'正在读取本地类目数据…':'正在处理，请勿重复点击…'
 try{
 const response=await call('market',body)
 if(!dialog.isConnected)return
 const result=await response.json()
 if(!response.ok)throw Error(result.error||'读取失败')
 cachedMarket=result
 showMarketTools()
 update()
 }catch(e){if(dialog.isConnected)showMarketTools('读取未完成，未自动重试。请先核对本地服务与额度。'+e.message)}
 finally{marketBusy=false}
 }
 tools.onclick=e=>{if(e.target.dataset.market)marketRequest(e.target.dataset.market)}
 tools.oninput=e=>e.stopPropagation()
 const el=k=>dialog.querySelector('[name="'+k+'"]')
 el('reason').value=''
 const tab=i=>{dialog.querySelectorAll('article').forEach((a,j)=>a.hidden=i!==j);dialog.querySelectorAll('[data-tab]').forEach((b,j)=>b.classList.toggle('chosen',i===j))}
 dialog.querySelectorAll('[data-tab]').forEach((b,j)=>b.onclick=()=>tab(j))
 $('#close').onclick=leave
 $('#printReport').onclick=()=>{tab(0);window.print()}
 $('#quoteJump').onclick=()=>tab(6)
 $('#restore').onclick=()=>{for(const k in fees)el(k).value=original[k]??'';update()}
 const sourcing=setupSourcing($("#supplierPanel"),original,el,esc,update,tab,demo)
 function update(){
 const x={...original}
 sourcing(x)
 for(const k of Object.keys({...basic,...fees,...market})){
 const v=el(k).value.trim()
 x[k]=k in basic||k in notes?v:!v||v==='待补'?null:v==='是'?1:v==='否'?0:Number(v)
 }
 for(const k of ['marketData','comments','season','priceTrend'])x[k]=el(k).value
 const probe=prepare1688Image(x.image)
 $('#imageCheck').innerHTML='<div class="reportRisk">'+(probe.ok?'图片地址格式通过，尚未验证能否下载':probe.message)+'<br>图搜未启用 · 待核实应用权限、账号授权和计费。未上传图片。</div>'
 const data=selectionEvidence(x)
 for(const k of ['links','share']){
 const field=el(k)
 if(data.items.length){
 if(!field.readOnly)field.dataset.prior=field.value
 field.readOnly=true
 x[k]=k==='links'?data.orders:data.share==null?null:data.share*100
 field.value=x[k]??''
 }else if(field.readOnly){field.readOnly=false;field.value=field.dataset.prior||'';x[k]=field.value===''?null:+field.value}
 }
 $('#sampleCheck').textContent='有效样本 '+data.items.length+' 条，跳过 '+data.skipped+' 条。'
 const y=poolMetrics(x)
 $('#calcProduct').textContent=[x.mlm||x.sku,x.name,x.spec].filter(Boolean).join(' · ')
 $('#calcContext').textContent='近 7 天 '+(x.week??'—')+' 件　近 30 天 '+(x.month??'—')+' 件　原始售价 '+(original.snapshot?.price??original.price??'—')+' MXN　起订 '+(x.moq??'—')+' 件'
 const shipping=poolFreight(x)
 $('#calcContext').textContent+='　'+shipping.label+(shipping.value==null?'':' = ¥'+shipping.value.toFixed(2)+'/件')
 const valid=!y.errors.length
 const ready=x.price>0&&x.rate>0&&x.cost>0&&y.s!=null&&['tail','fee','tax','store','loss','storage','other','ad'].every(k=>x[k]!=null)
 const screening=screenPool(x,params)
 const extra=reportView(x,y,esc,fmt,pct,demo,ready)
 $('#fullAnalysis').innerHTML=demo||!existing?extra:(cachedMarket.overview?.months?.length||cachedMarket.reviews?.items?poolDossier(x,cachedMarket,params,esc,fmt,pct):marketView(x,params,cachedMarket,esc,fmt,pct,poolPeers))+'<details class="supplement"><summary>补充复核 · 手工评价、同规格样本与备货周转</summary>'+(x.snapshot?'<p>商品编码 '+esc(x.mlm)+' · 原价 '+esc(x.snapshot.price)+' MXN · 90 天销量 '+esc(x.snapshot.ninety??'—')+' · 评分 '+esc(x.snapshot.rating??'—')+' · 品牌 '+esc(x.snapshot.brand??'—')+' · 库存 '+esc(x.snapshot.stock??'—')+'</p>':'')+extra+'</details>'
 wirePoolDossier($('#fullAnalysis'),x,params,cachedMarket,esc,fmt,pct,tab)
 $('#summary').innerHTML=(valid?'<strong>备货利润档 · '+y.grade+' 级</strong>':'<span class="warn">'+y.errors.join(' · ')+'</span>')+(ready?'<br>毛利 ¥'+fmt(y.G)+'　毛利率 '+pct(y.m)+'　账面 ROI '+pct(y.roi)+'<br>净利 ¥'+fmt(y.N)+'　净 ROI '+pct(y.net)+'　初筛采购上限 ¥'+fmt(screening.cap):'')
 $('#save').disabled=!x.model||!x.name||!x.cat||!x.spec||(!valid&&!rows.some(r=>r.id===x.id))
 $('#analysis').innerHTML='<h4>V1.0 · '+y.advice+'</h4>'+(y.score==null?'补齐市场、供应链及备货依据后评分':Object.entries(y.parts).map(([k,v])=>k+' '+v).join('　'))+'<p>'+(y.qty?'建议 '+y.qty+' 件，投入 ¥'+fmt(y.invest)+'，利润回本 '+(y.months?fmt(y.months)+' 个月':'无法回本'):'暂缓备货，核对日销、起订量、预算和审核状态')+'</p>'+[x.share>80?'卖家集中度高':'',x.reviews>1000?'评价门槛高':'',ready&&y.stress.at(-1)[1]<=0?'综合压力下无利润':'',x.status==='已确认'&&valid&&y.qty?'采购候选':''].filter(Boolean).join(' · ')
 $('#stress').innerHTML=!ready?'请先补齐利润测算参数':'<table><thead><tr><th>情景</th><th>净利润 ¥</th><th>净利率</th><th>净 ROI</th></tr></thead><tbody>'+y.stress.map(([t,n,m,r])=>'<tr class="'+(n<0?'warn':'')+'"><td>'+t+'</td><td>'+fmt(n)+'</td><td>'+pct(m)+'</td><td>'+pct(r)+'</td></tr>').join('')+'</tbody></table>'
 $('#quotes').innerHTML=(x.quotes||[]).map(([name,min,c,d],i)=>'<p>'+esc(name)+' · 同规格 · '+min+' 件起 · ¥'+c+' + 国内运费 ¥'+d+' <button data-q="'+i+'" '+(y.qty>=min?'':'disabled')+'>采用报价</button></p>').join('')||'暂无已核实货源'
 $('#quotes').onclick=e=>{const q=x.quotes?.[e.target.dataset.q];if(q){el('cost').value=q[2]+q[3];el('moq').value=q[1];update();tab(5)}}
 return x
 }
 dialog.oninput=update
 $('#save').onclick=async()=>{const x=update();if($('#save').disabled)return;if(await sync(x)){if(!x.batch)filter={batch:''};leave()}}
 tab(start??(existing?0:1));update();marketRequest('read')
 }
 await load()
 if(!demo&&typeof location!=='undefined'){
 const requested=new URL(location.href).searchParams.get('product')
 const found=requested&&rows.find(row=>row.mlm===requested)
 if(found)edit(found,0)
 }
}


function marketCase(x,params,data){
 const grade=screenPool(x,params),a=data.basics||{},b=data.overview||{},t=data.top||{},n=data.new||{}
 const sales=b.sales??a.sales,price=b.price??a.price,active=b.active??a.active,gmv=b.gmv??a.gmv
 const setting=(k,fallback)=>x[k]??params[k]??fallback
 const rate=setting('rate',2.5),ship=poolFreight(x).value
 const fee=['fee','tax','store','loss'].reduce((s,k,i)=>s+setting(k,[20,10.5,3,3][i]),0)
 const fixed=setting('tail',50)+setting('other',0)
 const model=p=>{
 if(!(p>0))return {}
 const {safe,cap}=screenPool({...x,price:p},params)
 const sale=p/rate
 const gross=cap==null||!(x.cost>0)?null:sale*(1-fee/100)-(fixed+(x.storage??p*.01))/rate-ship-x.cost
 return {price:p,safe,cap,gross,margin:gross==null?null:gross/sale,roi:gross==null?null:gross/(ship+x.cost)}
 }
 const cases=[['当前售价',model(x.price)],['类目成交均价',model(price)],['畅销样本中位价',model(t.median)],['出单新品中位价',model(n.median)]]
 const lower=[x.price,price,t.priced>=5?t.median:null,n.priced>=5?n.median:null].filter(v=>v>0)
 const limit=model(lower.length?Math.min(...lower):null)
 const issues=[],wait=[],notes=[]
 const percent=v=>(v*100).toFixed(1)+'%'
 if([x.fee,x.tax,x.loss,x.store,x.storage,x.tail,x.other].some(v=>v!=null&&v<0)||x.cost!=null&&x.cost<=0)wait.push('请核实费用与采购报价')
 const stale=[a,b,t,n].some(v=>v.time&&Date.now()-v.time>30*86400000)
 if(grade.grade==='D')issues.push('单品初筛 D，'+(grade.why.split(' · 需求')[0].startsWith('需求')?'得分 '+grade.score+' 低于 60':grade.why.split(' · 需求')[0]))
 if(grade.grade==='C')wait.push('单品初筛 C，'+(grade.why.startsWith('需求')?'得分 '+grade.score:grade.why.split(' · 需求')[0]))
 if(sales==null)wait.push('缺少类目近30天总销量')
 else if(sales<300)issues.push('类目近30天仅 '+sales+' 件，低于 3 条各 100 件的最低需求')
 if(!price)wait.push('缺少成交均价')
 if(!(t.n>=10))wait.push('畅销样本 '+(t.n??0)+' 条，需至少 10 条')
 else{
 if(t.weekly<t.n&&t.valid<3)wait.push('部分畅销链接缺7天销量')
 else if(t.valid<3)issues.push('月销≥100 且周销≥20 的链接只有 '+t.valid+' 条')
 else if(t.validSellers<2)wait.push('未验证至少两家不同卖家达标')
 if(t.seller?.three==null||t.brand?.three==null)wait.push('品牌或店铺缺失，集中度待核实')
 if(t.top3>.8||t.seller?.three>.8||t.brand?.three>.7)issues.push('畅销样本过度集中，前三链接 '+percent(t.top3)+'，前三品牌 '+(t.brand?.three==null?'未知':percent(t.brand.three))+'，前三店铺 '+(t.seller?.three==null?'未知':percent(t.seller.three)))
 if(sales!=null&&t.sales>sales)wait.push('畅销样本合计超过类目销量，需核对类目和日期')
 }
 if(!(n.n>=10)||n.weekly<n.n)wait.push('需至少 10 条含周销量的新品样本')
 else if(n.wins<3)issues.push('仅 '+n.wins+'/'+n.n+' 款新品月销≥50 且周销≥15，未达 3 款')
 else if(n.winSellers<2)wait.push('新品达标记录未覆盖至少两家可识别店铺')
 if(limit.cap==null)wait.push('补齐售价、头程与汇率')
 else if(limit.cap<=0)issues.push('保守售价下没有可用采购空间')
 else if(x.cost>limit.cap)issues.push('采购价比保守上限高 ¥'+(x.cost-limit.cap).toFixed(2))
 else if(limit.safe<=0||x.cost>limit.safe)wait.push('降价或运费变化后可能不达标')
 if(stale)wait.push('部分市场快照已超过 30 天，需核对时效')
 if(grade.speed!=null)notes.push('单品近7天 '+x.week+' 件，近30天 '+x.month+' 件，销量动能 '+grade.speed.toFixed(1)+'%')
 if(t.n)notes.push('畅销样本 '+t.valid+'/'+t.n+' 条销量达标')
 if(n.n)notes.push('新品 '+n.wins+'/'+n.n+' 款达标，来自 '+n.winSellers+' 家可识别店铺')
 if(limit.cap>0)notes.push('按 '+limit.price.toFixed(2)+' MXN 测算，采购含国内运费不超过 ¥'+limit.cap.toFixed(2))
 const needsQuote=!(x.cost>0)||x.check!=='通过'||['rate','fee','tax','store','loss','tail','other','storage'].some(k=>x[k]==null)||!(x.ship!=null||x.box>0&&x.l>0&&x.w>0&&x.h>0)
 const verdict=issues.length?'暂缓开发':wait.length?'待核实，暂不备货':needsQuote?'有进入机会，先询价核实':'可小批测试'
 return {grade,sales,price,active,gmv,verdict,issues,wait,notes,limit,cases,ship,fee,fixed,rate,needsQuote}
}
function marketView(x,params,data,esc,fmt,pct,poolPeers=[]){
 const m=marketCase(x,params,data),{grade,sales,price,gmv,active,limit}=m
 const a=data.basics||{},b=data.overview||{},t=data.top||{},n=data.new||{}
 const show=v=>v==null?'—':esc(v),pc=v=>v==null?'—':pct(v)
 const yuan=v=>v==null?'—':v<=0?'无空间':'¥'+fmt(v)
 const stamp=d=>d?.time?new Date(d.time).toLocaleDateString('zh-CN'):'未获取'
 const metric=(title,v,note)=>'<div><small>'+title+'</small><b>'+v+'</b><small>'+note+'</small></div>'
 const table=(head,rows)=>'<div class="reportTable"><table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const section=(number,label,body)=>'<section class="reportSection"><h3><span>'+number+'</span>'+label+'</h3>'+body+'</section>'
 const leaders=d=>table(['排名','MLM / 商品','品牌 / 店铺','售价 MXN','7 天','30 天','上架天数','评分 / 评价数'],(d.leaders||[]).map((r,i)=>[i+1,esc(r.code)+'<small>'+esc(r.name)+'</small>',esc(r.brand||'未识别')+' / '+esc(r.seller||'—'),fmt(r.price),show(r.week),show(r.sales),show(r.age),show(r.rating)+' / '+show(r.reviews)]))
 let html='<div class="reportHero"><small>墨西哥 · '+esc(x.mlm||x.sku)+'　/　单品初筛 '+grade.grade+' · '+grade.score+' 分　/　'+esc(data.path||x.snapshot?.taxonomy_name||x.cat)+'</small><h2>'+m.verdict+'</h2><strong>'+esc((m.issues.length?m.issues:m.wait.length?m.wait:m.notes).join('；'))+'</strong><p>'+esc(x.name)+'</p></div>'
 if(m.issues.length||m.wait.length)html+='<p>'+esc(m.notes.join(' · '))+'</p>'
 if(m.issues.length&&m.wait.length)html+='<small>待补证据　'+esc(m.wait.join(' · '))+'</small>'
 if(!m.issues.length&&!m.wait.length&&m.needsQuote)html+='<p class="reportRisk">先核实同规格含国内运费报价、箱规、费用和合规，再决定备货。</p>'
 html+='<div class="reportStats">'+metric('类目近 30 天销量',show(sales),'件 · '+show(active)+' 个活跃链接')+metric('类目成交均价 · MXN',fmt(price),price&&x.price?'当前售价较均价 '+pc(x.price/price-1):'缺少均价时不代入单品价')+metric('新品达标 / 样本',n.n?n.wins+' / '+n.n:'—','上架 15–90 天 · 月 ≥50 且周 ≥15')+metric('保守采购上限',yuan(limit.cap),'压力测试后 '+yuan(limit.safe))+'</div>'
 html+='<details><summary>查看单品初筛依据和市场判断标准</summary><p>'+esc(grade.why)+'</p><p>类目月销至少 300 件。畅销与新品各至少 10 个样本，各至少 3 条达标且覆盖 2 家店铺。畅销链接月销 ≥100 且周销 ≥20。前三链接或前三店铺销量占比超过 80%、前三品牌超过 70% 时暂缓。单品 C 需复核，D 暂缓。阈值是选品假设，未核实的费用按筛选页参数估算。</p></details>'
 const localPrices=poolPeers.map(v=>Number(v.snapshot.selling_price)).filter(v=>v>0&&Number.isFinite(v))
 const localDemand=poolPeers.filter(v=>v.snapshot.orders_last_30_days>=100&&v.snapshot.orders_last_7_days>=20).length
 const localInfo=poolPeers.length?'<p>本地同类目已保存 '+poolPeers.length+' 款（含本品），其中 '+localDemand+' 款月销 ≥100 且周销 ≥20。'+(localPrices.length>=2?'已选商品标价范围 '+fmt(Math.min(...localPrices))+'–'+fmt(Math.max(...localPrices))+' MXN。':'')+'选品池有筛选偏差，不参与大盘和集中度计算。</p>':''
 const growth=b.growth?esc(b.growth)+'（接口原值）':'—'
 const months=b.months||[]
 html+=section('01','品类有没有市场？',localInfo+table(['统计范围','近30天销售额 MXN','活跃 / 总链接','商家数','每活跃链接月销量','行业日均销量','月销量环比'],[[esc(data.category||'待匹配类目'),fmt(gmv),show(active)+' / '+show(b.total),show(a.merchants),sales!=null&&active>0?fmt(sales/active):'—',show(b.daily),growth]])+
 '<p>'+(sales==null?'暂无类目销量。当前单品近 30 天 '+show(x.month)+' 件、近 7 天 '+show(x.week)+' 件，不能推断整个类目需求。':'近 30 天类目销量 '+sales+' 件，'+(sales>=300?'达到初筛容量下限，继续验证有多少卖家能出单。':'未达到 300 件容量下限。'))+'</p>'+
 (months.length?'<details><summary>查看历史月销量、成交均价与销售额</summary>'+table(['月份','销量','均价 MXN','销售额 MXN'],months.map(v=>[esc(v.month),show(v.orders),fmt(v.average_selling_price),fmt(v.revenue)]))+'</details>':'')+
 '<small>类目快照 '+stamp(a)+' · 行业概览 '+stamp(b)+'。优先用类目近 30 天总量，行业日均不直接当月销量。'+(b.unavailable?'大麦未提供此行业数据。':'')+'</small>')
 html+=section('02','销量是否集中在头部？',t.n?
 table(['畅销样本','前三链接','前十链接','前三店铺','第一品牌','前三品牌','品牌可识别销量占比'],[[t.n+' 条 / '+t.sales+' 件',pc(t.top3),pc(t.top10),pc(t.seller.three),pc(t.brand.first),pc(t.brand.three),pc(t.brand.coverage)]])+
 '<p>'+t.valid+' 条链接近 30 天 ≥100 且近 7 天 ≥20，覆盖 '+t.validSellers+' 家可识别店铺。'+t.priced+' 条有销量且有价格的链接，平均标价 '+fmt(t.mean)+' MXN，中位价 '+fmt(t.median)+' MXN。</p><small>'+stamp(t)+' · 类目月销降序取最多 100 条在售商品，返回 '+t.raw+' 条。占比以清洗后的样本销量为分母，不代表全类目。店铺或品牌缺失时对应集中度留空。</small><h4>类目销量前十 · 需核对规格</h4>'+leaders(t)
 :t.n===0?'本次无有效畅销样本，无法判断集中度。':'待获取类目畅销样本。初筛批次已过滤销量，不能用于推算集中度。')
 html+=section('03','新品能否进入？',n.n?
 '<p>抽取 '+n.n+' 款在售新品，'+n.sold+' 款出单，'+(n.n-n.sold)+' 款零销量。'+n.wins+' 款同时满足月销 ≥50、周销 ≥15，来自 '+n.winSellers+' 家可识别店铺。出单新品标价中位数 '+fmt(n.median)+' MXN。</p><small>'+stamp(n)+' · 按上架日期从新到旧取最多 100 条，返回 '+n.raw+' 条，周销量有效 '+n.weekly+' 条。新品不等于新卖家，样本达标比例不代表开店成功率。</small><details><summary>查看新品样本中的销量前十</summary>'+leaders(n)+'</details>':n.n===0?'未得到有效新品，无法据此判断进入机会。':'待获取上架 15–90 天的在售样本，不设销量下限，包含零销量。')
 html+=section('04','卖多少钱、最多能花多少钱采购？',table(['情景','售价 MXN','采购上限 ¥','安全价 ¥','单件毛利 ¥','毛利率','资金回报率'],[...m.cases,['保守测算',limit]].map(([label,v])=>[label,fmt(v.price),yuan(v.cap),yuan(v.safe),fmt(v.gross),pc(v.margin),pc(v.roi)]))+
 '<p>'+(x.cost>0?'按含国内运费采购价 ¥'+fmt(x.cost)+' 测算。':'未填采购报价，仅显示采购上限，不能认定有实际利润。')+'保守售价取当前售价、类目成交均价及至少 5 条有效标价的两组中位价中的最低值。'+(!price?'当前缺少市场均价。':'')+'</p>'+
 '<small>广告前毛利率 ≥25%，资金回报率 ≥80%。汇率 '+fmt(m.rate)+' MXN/元，佣金、税费与损耗合计 '+fmt(m.fee)+'%，尾程及其他 '+fmt(m.fixed)+' MXN，仓储 '+(x.storage==null?'按售价 1%':fmt(x.storage)+' MXN')+'，头程 ¥'+fmt(m.ship)+'（'+esc(poolFreight(x).label)+'）。安全价取降价 10%、头程上涨 20%、折算收入减少 5% 三种独立情景的最低上限。未填费用取初筛默认值，可在利润测算中修正。</small>')
 return html
}

function selectionEvidence(x){
 const lines=v=>(v||'').split(/\r?\n/).filter(s=>s.trim())
 const positive=v=>v?.trim()&&Number.isFinite(+v)&&+v>=0?+v:null
 const seen=new Set(),items=[]
 const raw=lines(x.marketData)
 for(const line of raw){
 const [id,seller,brand,sales,days,age,price,rating,count]=line.split(/\t|\|/).map(t=>t.trim())
 if(!id||!seller||seen.has(id)||positive(sales)==null||!Number.isInteger(+sales))continue
 seen.add(id);items.push({id,seller,brand,sales:+sales,days:positive(days),age:positive(age),price:positive(price),rating:positive(rating),count:positive(count)})
 }
 items.sort((a,b)=>b.sales-a.sales)
 const sum=a=>a.reduce((n,v)=>n+v.sales,0),total=sum(items),top=items.slice(0,10)
 function group(key){
 const map=new Map()
 for(const row of items)map.set(row[key],(map.get(row[key])||0)+row.sales)
 return [...map.values()].sort((a,b)=>b-a)
 }
 const fresh=items.filter(v=>v.days!=null&&v.days<=90),sellers=new Set(items.filter(v=>v.age!=null&&v.age<=90).map(v=>v.seller))
 const sellerOrders=[...sellers].filter(s=>items.some(v=>v.seller===s&&v.sales>0)).length
 const share=total?group('seller').slice(0,3).reduce((a,b)=>a+b,0)/total:null
 const brands=total&&items.every(v=>v.brand&&v.brand!=='-')?group('brand')[0]/total:null
 const orders=items.filter(v=>v.sales>0).length
 const comments=lines(x.comments).map(t=>t.match(/^([1-5])(?:\s+|\|)(.+)$/)).filter(Boolean)
 const good=comments.filter(t=>+t[1]>=4),bad=comments.filter(t=>+t[1]<=2)
 const problems=[['材质太薄',/薄|delgad|fin[oa]\b|frágil|fragil/i,'对比加厚样品，实测厚度'],['尺寸偏小',/偏小|太小|pequeñ|chic[oa]\b/i,'验证大尺寸款，补充尺寸对照'],['包装破损',/破损|包装|rot[oa]\b|empaque|embalaje/i,'增加内衬并做跌落测试'],['安装困难',/安装|instalar|armar|instrucci/i,'提供西语图解说明书'],['其他',/.*/,'复核原文，再决定是否改款']]
 const counts=problems.map(()=>0)
 bad.forEach(t=>counts[problems.findIndex(p=>p[1].test(t[2]))]++)
 return {items,top,total,topSales:sum(top),share,brands,orders,fresh,sellers,sellerOrders,good,bad,comments,problems,counts,skipped:raw.length-items.length,invalid:lines(x.comments).length-comments.length}
}
function reportView(x,y,esc,fmt,pct,demo,ready){
 const z=selectionEvidence(x),{items,top,total,topSales,share,brands,orders,fresh,sellers,sellerOrders,good,bad,comments,problems,counts}=z
 const na='待补',num=v=>v==null?na:v,pc=v=>v==null?na:pct(v)
 const table=(head,rows)=>'<div class="reportTable"><table><thead><tr>'+head.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const section=(n,t,s)=>'<section class="reportSection"><h3><span>'+n+'</span>'+t+'</h3>'+s+'</section>'
 const metric=(label,value,hint)=>'<div><small>'+label+'</small><b>'+value+'</b><small>'+hint+'</small></div>'
 const check=(v,ok)=>v==null?na:ok?'达标':'未达参考值'
 const daily=x.daily>0?x.daily:null,monthly=daily*30,days=y.qty?y.qty/daily:null
 const cycle=days!=null&&x.transit!=null&&x.payout!=null?days+x.transit+x.payout:null
 const target=({S:30,A:20,B:15,C:7})[y.grade]
 const planned=daily&&target?Math.ceil(daily*target):null
 const cash=ready&&cycle>0?y.net*365/cycle:null
 const newRate=fresh.length?fresh.filter(v=>v.sales>50).length/fresh.length:null
 const prices=top.map(v=>v.price).filter(v=>v>0).sort((a,b)=>a-b)
 const median=prices.length?(prices[Math.floor(prices.length/2)]+prices[Math.floor((prices.length-1)/2)])/2:null
 const risk=[x.month<100&&x.month!=null?'月销量不足 100 件':'',x.week<20&&x.week!=null?'近 7 天不足 20 件':'',x.share>80?'前三卖家高度集中':'',x.reviews>1000?'评价门槛高':'',x.season==='季节性'?'需核对旺季结束时间':'',x.priceTrend==='持续降价'?'存在价格战风险':'',ready&&y.stress.at(-1)[1]<=0?'综合压力下无利润':'',ready&&y.N<=0?'广告后无利润':'',x.status==='已淘汰'?'已人工淘汰':''].filter(Boolean)
 const next=!ready||y.errors.length?'核对备货条件与报价':x.status==='已淘汰'?'保留历史，停止推荐':risk.length?'先核实风险，再决定备货':!items.length||!comments.length||y.score==null||!y.qty?'补齐样本与备货依据':x.status!=='已确认'?'提交人工复核':'核对供应商报价和交期'
 const market=[['代表竞品近 30 天',num(x.month),'≥ 100 件',check(x.month,x.month>=100)],['近 7 天',num(x.week),'≥ 20 件',check(x.week,x.week>=20)],['30 天环比',x.growth==null?na:fmt(x.growth)+'%','≥ 10% 优先',check(x.growth,x.growth>=10)],['90 天稳定或增长',x.stable==null?na:x.stable?'是':'否','稳定或增长',check(x.stable,x.stable)],['有效出单链接',num(x.links),'≥ 3 个',check(x.links,x.links>=3)],['季节性',esc(x.season)||na,'非季节性优先',x.season==='季节性'?'按旺季倒推到仓日':'核对全年销量']]
 let html='<div class="reportHero"><small>MLM　/　墨西哥市场　·　'+(demo?'模拟样本，禁止用于采购':'单品及人工同款样本 · 备货复核')+'</small><h2>'+esc(x.name||'新商品')+' · 选品综合报告</h2><strong>'+next+'</strong><p>'+esc(x.evidence||'请记录市场来源、样本范围与采集日期')+'</p></div>'
 html+='<div class="reportStats">'+metric('备货建议',y.advice,'复核分 '+(y.score??'—')+' / 100')+metric('前十销量合计',top.length?topSales+' 件':na,'近 30 天 · 实际 '+top.length+' 条')+metric('单件净利润',ready?'¥'+fmt(y.N):na,'已计广告及 16% 广告税')+metric('首批资金',y.qty?'¥'+fmt(y.invest):'暂缓',y.qty?y.qty+' 件':'核对预算、日销与起订量')+'</div>'
 html+='<p class="reportRisk">'+(risk.join(' · ')||'已填数据未触发风险提示，缺失项仍需核实')+'</p>'
 html+=section('01','单品销量与增长',table(['指标','实际值','判断依据','结果'],market)+'<p>环比 =（本期销量 − 上期销量）÷ 上期销量。上期为零时视为新增，不计增长分。7 天销量已包含在 30 天内。</p>')
 html+=section('02','同款销量前十 · 近 30 天',items.length?'<p>样本 '+items.length+' 条，共 '+total+' 件。前十占 '+pc(total?topSales/total:null)+'，前十有效售价中位数 '+fmt(median)+' MXN。仅代表录入样本。跳过重复或无效行 '+z.skipped+' 条。</p>'+table(['排名','商品 ID','卖家 / 品牌','销量','占样本','售价 MXN','上架天数','评分 / 评价数'],top.map((v,i)=>[i+1,esc(v.id),esc(v.seller)+' / '+esc(v.brand),'<div class="salesBar" style="--bar:'+100*v.sales/(top[0].sales||1)+'%">'+v.sales+'</div>',pc(total?v.sales/total:null),fmt(v.price),num(v.days),num(v.rating)+' / '+num(v.count)])):'在「市场数据」粘贴同规格链接，系统按销量降序取前十。无效行 '+z.skipped+' 条。')
 html+=section('03','竞争格局与进入机会',table(['观察项','样本结果','解读'],[
 ['同款链接 / 有出单',items.length?items.length+' / '+orders:na,'与同类目相同口径比较，链接越多竞争越强'],
 ['前三卖家销量占比',pc(share),'同卖家合并后取前三 ÷ 样本总销量，低于 50% 优先，高于 80% 预警'],
 ['首位品牌销量占比',pc(brands),'同品牌合并，品牌信息不全时不估算'],
 ['新品成功率',pc(newRate),fresh.filter(v=>v.sales>50).length+' / '+fresh.length+'，上架 ≤ 90 天且月销 > 50 件，分母含零销量新品'],
 ['新卖家出单率',sellers.size?pc(sellerOrders/sellers.size):na,sellerOrders+' / '+sellers.size+'，开店 ≤ 90 天的不同卖家中有销量者，不用上架日替代开店日'],
 ['代表竞品评价',num(x.reviews),'少于 200 条优先，超过 1000 条需验证差异化'],
 ['价格趋势',esc(x.priceTrend)||na,'持续降价时先看压力测试'],['差异化',esc(x.diff)||na,'结合评价、样品和改良成本复核']]))
 const example=demo&&!comments.length
 const negatives=example?[32,25,18,15,10]:counts
 html+=section('04','好评与差评 · 产品改良', '<p>'+esc(x.commentSource||'评价来源、日期及对应商品待补')+'</p><p>有效评价 '+comments.length+' 条，4–5 星 '+good.length+' 条，3 星 '+(comments.length-good.length-bad.length)+' 条，1–2 星 '+bad.length+' 条。跳过 '+z.invalid+' 条。</p><h4>好评中值得保留的体验</h4>'+(good.slice(0,3).map(t=>'<p>'+esc(t[2])+'</p>').join('')||'没有好评原文')+'<h4>差评问题与改良建议</h4>'+(example?'<p>模拟占比 · 用户提供示例，非实采</p>':'')+(bad.length||example?table(['首要问题','条数','差评内占比','产品动作'],problems.map(([label,re,act],i)=>[label,example?'—':counts[i],pc(negatives[i]/(example?100:bad.length)),act])):'请粘贴带星级的评价原文。')+'<p>本地中西语关键词初筛，每条差评只计首个匹配主题。未调用 AI 模型，需人工复核。</p>'+bad.slice(0,3).map(t=>'<p>'+esc(t[2])+'</p>').join(''))
 html+=section('05','库存与资金周转',table(['指标','预计结果','计算依据'],[
 ['保守日销',num(daily),esc(x.forecast||'需填写可比新品销量与折减依据')],
 ['首批需求',num(planned),'日销 × 等级测试天数 '+num(target)+' 天，向上取整'],
 ['建议备货',y.qty??'暂缓','取需求和起订量较大者，按备货倍数取整，再核对覆盖上限与预算'],
 ['首批投入 ¥',fmt(y.invest),'建议件数 ×（采购 '+fmt(x.cost)+' + 头程 '+fmt(y.s)+'）'],
 ['预计月销量',daily?fmt(monthly):na,'保守日销 × 30，假设持续有货'],
 ['预计月毛利 ¥',daily&&ready?fmt(y.G*monthly):na,'单件广告前毛利 × 月销量'],
 ['预计月净利润 ¥',daily&&ready?fmt(y.N*monthly):na,'单件广告后净利润 × 月销量'],
 ['库存周转天数',fmt(days),'建议备货量 ÷ 保守日销'],
 ['利润回本月数',ready&&y.N<=0?'无法回本':fmt(y.months),'首批投入 ÷ 预计月净利润'],
 ['资金回收天数',fmt(cycle),'运输 '+num(x.transit)+' + 售完 '+fmt(days)+' + 平台回款 '+num(x.payout)],
 ['年化资金回报率',pc(cash),'净 ROI × 365 ÷ 资金回收天数，单利估算，不含复投']]))
 html+=section('06','评分拆解与复核',table(['评分项','得分 / 上限','计分规则'],Object.entries(y.parts).map(([k,v],i)=>[k,(y.score==null?'待补':v)+' / '+[20,15,15,15,10,10,10,5][i],['月销 8、周销 4、增长 4、90 天趋势 4','链接、前三占比、评价各 5','≥35% 得 15，≥30% 得 12，≥25% 得 9，其余合格 5','≥120% 得 15，≥100% 得 12，≥80% 得 9','痛点已验证 5，改良已验证再加 5','至少两家 5，交期达标 5','预算和覆盖上限各 5','综合压力下净利润为正得 5'][i]]))+'<p>新卖家、品牌、季节性及评价主题作为复核依据，不重复计分。'+esc(x.note)+'</p>')
 return html
}

function prepare1688Image(image){
 if(!image)return {ok:false,message:'待补商品图片 HTTPS 地址'}
 try{
 const url=new URL(image)
 if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.')||url.hostname.endsWith('.local')||/^[0-9.]+$/.test(url.hostname))throw Error()
 url.hash=''
 return {ok:true,method:'product.search.imageQuery',candidate:{imageAddress:url.href}}
 }catch{return {ok:false,message:'请使用不含登录信息的公开 HTTPS 图片地址'}}
}

function supplierRows(matrix,source){
 const clean=v=>String(v??'').trim()
 const keys={l:'箱长|外箱长|箱长CM',w:'箱宽|外箱宽|箱宽CM',h:'箱高|外箱高|箱高CM',box:'装箱数量|装箱数|每箱件数|箱装量',name:'供应商|供应商名称|商家名称|公司|公司名称|店铺|店铺名称|店铺名|卖家|旺旺|卖家昵称',spec:'规格|规格名称|商品规格|SKU名称|SKU规格|SKU|销售属性|规格属性',price:'单价|商品价格|价格|报价|采购价|SKU单价|SKU价格|批发价|阶梯价|阶梯价格',min:'最低起订量|起订量|起批量|最小起订量|最小起批量|起购量|最小采购量',freight:'运费|总运费|国内运费|国内总运费|整单运费|快递费',unit:'单件运费|单件国内运费',url:'商品链接|链接|商品地址|商品URL|详情链接|商品详情链接',title:'标题|商品标题|商品名称|产品名称',from:'阶梯起始量|起始数量',to:'阶梯结束量|截止数量'}
 let idx,start=0
 for(const row of matrix.slice(0,20)){
 start++
 const h=row.map(v=>clean(v).normalize('NFKC').replace(/\s|\((?:元|件|人民币|¥|元\/件)\)/g,'').toUpperCase())
 idx=Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,h.findIndex(t=>v.split('|').includes(t))]))
 if(idx.price>=0&&[idx.spec,idx.name,idx.url,idx.title].some(n=>n>=0))break
 idx=null
 }
 if(!idx)return []
 return matrix.slice(start).map(r=>{
 const q=Object.fromEntries(Object.entries(idx).map(([k,i])=>[k,clean(r[i]).slice(0,500)]))
 const attrs=matrix[start-1].map((h,i)=>/^(颜色|型号|尺码|尺寸|款式|材质|容量|大小)$/.test(clean(h))?clean(r[i]):'').filter(Boolean)
 if(attrs.length)q.spec=[q.spec,...attrs].filter(Boolean).join(' / ')
 if(!q.freight&&q.unit){q.freight=q.unit;q.per=true}
 return {...q,source}
 }).filter(q=>q.price&&(q.name||q.title||q.spec||q.url))
}
function rankSuppliers(rows,qty,spec,product={}){
 const norm=s=>String(s||'').normalize('NFKC').replace(/\s/g,'').toLowerCase()
 const price=s=>{const v=norm(s).replace(/^[¥￥]/,'').replace(/元$/,'');return /^\d+(\.\d{1,6})?$/.test(v)?Number(v):null}
 const number=v=>Number(norm(v).replace(/件(起批|起订)?$/,''))
 const ordered=Number.isSafeInteger(qty)&&qty>0
 const ranked=rows.map((r,i)=>{
 const reasons=[],min=number(r.min),freight=['包邮','免运费','免邮'].includes(r.freight)?0:price(r.freight)
 if(!ordered)reasons.push('填写采购量')
 if(!r.name.trim())reasons.push('缺供应商')
 if(!norm(spec)||norm(spec)!==norm(r.spec))reasons.push('规格待核对')
 if(!Number.isSafeInteger(min)||min<1)reasons.push('缺起订量')
 else if(qty<min)reasons.push('未达起订量')
 let unit=price(r.price)
 if(unit==null){
 const tiers=r.price.normalize('NFKC').split(/[;；\n]+/).filter(Boolean).map(t=>t.replace(/\s|件/g,'').match(/^(?:≥|>=)?(\d+)(?:[-~至](\d+)|\+)?:([¥￥]?[\d.]+元?)$/))
 if(tiers.length&&tiers.every(Boolean)){
 const tier=tiers.filter(t=>qty>=+t[1]&&(!t[2]||qty<=+t[2])).sort((a,b)=>b[1]-a[1])[0]
 if(tier)unit=price(tier[3])
 }
 }
 if(!(unit>0))reasons.push('核对阶梯价')
 if(r.from&&!(qty>=number(r.from))||r.to&&!(qty<=number(r.to)))reasons.push('不在价格区间')
 if(freight==null)reasons.push('运费待补')
 const total=reasons.length?null:unit*qty+freight*(r.per?qty:1)
 const leg=poolFreight({...product,l:r.l,w:r.w,h:r.h,box:r.box})
 const landed=total!=null&&leg.value!=null?total/qty+leg.value:null
 return {leg,landed,i,min,unit,freight,total,cost:total==null?null:total/qty,reason:reasons.join('、')}
 })
 return ranked.sort((a,b)=>(a.landed??Infinity)-(b.landed??Infinity)||(a.total??Infinity)-(b.total??Infinity))
}
function setupSourcing(panel,original,el,esc,update,tab,demo){
 const list=structuredClone(original.supplierList||[])
 let adopted=original.supplierChoice||null
 panel.innerHTML=`<h3>1688 采购助手 · 多供应商比价</h3><p>可导入多份商品或 SKU 表，也可粘贴带表头的 Excel 数据。价格单位为人民币，运费默认按整单填写。</p>
 <div class="spbar"><label>计划采购量 <input type="number" min="1" step="1" id="orderCount" placeholder="件数"></label><button id="loadQuotes">导入 Excel / CSV</button><input hidden type="file" multiple accept=".xls,.xlsx,.csv" id="quoteFiles"><button id="addQuote">补录报价</button></div>
 <details><summary>粘贴报价与阶梯价格式</summary><p>表头示例（按列复制）</p><pre>供应商\t规格\t价格\t起订量\t运费\t商品链接</pre>阶梯价示例　10-49:32;50-99:29;100+:26。单件运费请使用「单件运费」列。<textarea id="quotePaste" placeholder="粘贴含表头的多行报价"></textarea><button id="parseQuotes">加入比价</button></details>
 <small id="quoteMessage"></small><p id="bestQuote"></p><div class="reportTable" id="quoteGrid"></div><p id="quotePicked"></p><small>含运单价 =（单价 × 数量 + 整单运费）÷ 数量。同规格按含头程单价升序。箱规不全按单件包装估算。请核对目的地、报价有效期及包装单位，变更数量后重新核对运费。采用后点击下方保存。</small>`
 const $=k=>panel.querySelector('#'+k)
 const qty=$('orderCount'),msg=$('quoteMessage')
 qty.value=original.orderCount||''
 const fields=['name','spec','price','min','freight','url','from','to','l','w','h','box']
 const key=r=>JSON.stringify([...fields.map(k=>r[k]||''),!!r.per])
 function add(rows){
 const prior=new Set(list.map(key));let n=0
 for(const v of rows){
 if(list.length>=300)break
 const r=Object.fromEntries([...fields,'title','source'].map(k=>[k,String(v[k]??'').trim().slice(0,500)]))
 r.per=!!v.per
 if(prior.has(key(r)))continue
 prior.add(key(r));list.push(r);n++
 }
 msg.textContent='新增 '+n+' 条，跳过 '+(rows.length-n)+' 条重复或超限报价。最多 300 条。'
 draw()
 }
 function parse(matrices){
 const rows=matrices.flatMap(([matrix,name])=>supplierRows(matrix,name))
 if(!rows.length){msg.textContent='无法匹配表头，请按粘贴示例整理。';return}
 add(rows)
 }
 $('parseQuotes').onclick=()=>parse([[$('quotePaste').value.split(/\r?\n/).map(s=>s.split('\t')),'手动粘贴']])
 $('addQuote').onclick=()=>{if(list.length<300){list.push({name:'',spec:'',price:'',min:'',freight:'',source:'手动补录'});draw()}}
 $('loadQuotes').onclick=()=>$('quoteFiles').click()
 $('quoteFiles').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value=''
 if(!files.length)return
 try{
 if(files.reduce((a,f)=>a+f.size,0)>15000000)throw Error('总文件请控制在 15 MB 内')
 if(!window.XLSX)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/vendor/xlsx-0.20.3.full.min.js';s.onload=ok;s.onerror=()=>no(Error('表格模块未加载，可改用粘贴'));document.head.append(s)})
 const matrices=[]
 for(const file of files){
 const book=window.XLSX.read(await file.arrayBuffer(),{type:'array',sheetRows:2000,codepage:65001})
 for(const name of book.SheetNames)matrices.push([window.XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,defval:'',raw:false}),file.name])
 }
 parse(matrices)
 }catch(err){msg.textContent='导入失败，'+err.message}
 }
 function draw(){
 const results=rankSuppliers(list,+qty.value,el('spec').value,{snapshot:original.snapshot,freight:el('freight').value,ship:el('ship').value}),best=results.find(v=>v.total!=null)
 $('bestQuote').textContent='目标规格　'+(el('spec').value||'待填')+'　｜　'+(best?'优选采购含国内运费　'+list[best.i].name+'　¥'+best.cost.toFixed(4)+'/件　合计 ¥'+best.total.toFixed(2):'暂无可比报价')
 $('quotePicked').textContent=adopted?'已采用 '+adopted.name+' · '+adopted.qty+' 件 · ¥'+adopted.cost+' / 件'+(adopted.qty!==+qty.value||adopted.spec!==el('spec').value||+el('cost').value!==adopted.cost||!list.some(v=>key(v)===adopted.key)?'（条件已变化，原采购成本未更新，请重新采用）':''):''
 $('quoteGrid').innerHTML=list.length?'<table><thead><tr>'+['供应商 / 溯源','规格','价格 / 阶梯价','起订量','运费','外箱长宽高 cm / 件数','采购含运 / 总价','头程 / 到岸单价 ¥','操作'].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+results.map(v=>{
 const r=list[v.i],input=(k,label,w=95)=>'<input aria-label="'+label+'" data-field="'+k+'" style="width:'+w+'px" value="'+esc(r[k])+'">'
 const link=/^https:\/\/([\w-]+\.)*1688\.com\//i.test(r.url)?'<a target="_blank" rel="noreferrer" href="'+esc(r.url)+'">原商品</a>':''
 return '<tr data-row="'+v.i+'"><td>'+input('name','供应商',125)+'<small>'+esc(r.title||r.source)+' '+link+'</small><details><summary>链接</summary>'+input('url','链接')+'</details></td><td>'+input('spec','规格',110)+'</td><td>'+input('price','单价',110)+((r.from||r.to)?'<small>'+input('from','起始量',50)+' 至 '+input('to','截止量',50)+'</small>':'')+'</td><td>'+input('min','起订量',64)+'</td><td>'+input('freight','运费',75)+'<small><label><input type="checkbox" data-field="per" '+(r.per?'checked':'')+'>单件</label></small></td><td>'+['l','w','h','box'].map((k,j)=>input(k,['箱长','箱宽','箱高','装箱数'][j],54)).join(' ')+'</td><td>'+(v.reason?esc(v.reason):'<strong>¥'+v.cost.toFixed(4)+'</strong><small>¥'+v.total.toFixed(2)+'</small>')+'</td><td title="'+esc(v.leg.label)+'">'+(v.leg.value==null?'待补':v.leg.value.toFixed(2)+' / '+(v.landed?.toFixed(2)??'—'))+'<small>'+esc(v.leg.label.split(' · ')[0])+'</small></td><td><button data-use '+(v.reason?'disabled':'')+'>采用</button><button data-remove>移除</button></td></tr>'
 }).join('')+'</tbody></table>':''
 }
 panel.addEventListener('input',e=>{
 e.stopPropagation()
 if(e.target===qty)draw()
 const k=e.target.dataset.field
 if(k)list[+e.target.closest('tr').dataset.row][k]=k==='per'?e.target.checked:e.target.value.trim()
 })
 $('quoteGrid').onchange=()=>setTimeout(draw,0)
 $('quoteGrid').onclick=e=>{
 const tr=e.target.closest('tr');if(!tr)return
 const i=+tr.dataset.row
 if(e.target.hasAttribute('data-remove')){list.splice(i,1);draw()}
 if(e.target.hasAttribute('data-use')){
 const v=rankSuppliers(list,+qty.value,el('spec').value,{snapshot:original.snapshot,freight:el('freight').value,ship:el('ship').value}).find(t=>t.i===i)
 if(v.total==null)return draw()
 const r=list[i],cost=+v.cost.toFixed(6)
 if(!confirm('确认 '+r.name+' 的规格、计价单位、整批运费及 '+qty.value+' 件对应价格已核实？将更新采购成本与起订量。'))return
 adopted={key:key(r),qty:+qty.value,name:r.name,cost,spec:el('spec').value}
 for(const k of ['l','w','h','box'])el(k).value=r[k]||'';el('cost').value=cost;el('moq').value=v.min;update();tab(5)
 }
 }
 panel.dataset.target=(demo?'演示库':'正式库')+' · '+(original.name||'新增商品')+' · '+original.id
 panel.addEventListener('supplier-import',()=>{try{const batch=JSON.parse(panel.dataset.batch);delete panel.dataset.batch;if(Array.isArray(batch))add(batch.slice(0,100))}catch{msg.textContent='无法读取采集结果'}})
 return x=>{x.supplierList=list;x.orderCount=+qty.value||null;x.supplierChoice=adopted;draw()}
}

// Read-only detail. Charts and evidence filters operate exclusively on the saved snapshots.
function poolDossier(x,data,params,esc,fmt,pct){
 const m=marketCase(x,params,data),b=data.overview||{},r=data.reviews?.items?data.reviews:null
 const shown=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—'
 const money=v=>v==null?'—':v<=0?'无空间':'¥'+fmt(v)
 const date=t=>t?new Date(t).toLocaleDateString('zh-CN'):'—'
 const price=m.price,gap=price>0&&x.price>0?x.price/price-1:null
 const week=x.week!=null?x.week/7:null,prior=x.month!=null&&week!=null&&x.month>=x.week?(x.month-x.week)/23:null
 const enough=x.snapshot?.first_listed_on&&Date.parse(x.snapshot.first_listed_on)<=(x.capturedAt||x.time)-29*86400000
 const change=enough&&prior>0?week/prior-1:null
 const ratio=change==null?'—':pct(change)
 const risk=r?.tags.find(v=>v.type==='risk')
 const points=[
 change!=null?'近 7 天日均 '+fmt(week)+' 件，比前 23 天'+(change<0?'下降':'增加')+' '+pct(Math.abs(change))+'。':'',
 risk?'有 '+risk.ids.length+' 条评论提及「'+esc(risk.label)+'」，其中 '+risk.positive+' 条给了四星或五星。'+(m.issues.length?'如继续选样，先验证「'+esc(risk.label)+'」是否已解决。':''):''
 ].join('')
 const grade=m.grade
 const tile=(t,v,n)=>'<div><span>'+t+'</span><strong>'+v+'</strong><small>'+n+'</small></div>'
 const start=(id,num,t,n='')=>'<section id="'+id+'" class="prBlock"><div class="prHead"><h3><i>'+num+'</i>'+t+'</h3><span>'+n+'</span></div>'
 const table=(head,rows)=>'<div class="reportTable"><table><thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const title=esc(x.spec&&x.spec!=='规格待核实'?x.spec:x.name)
 const months=b.months||[]
 const flag=grade.grade==='D'||m.issues.length?'caution':''
 const pic=String(x.image||'').startsWith('https://')?'<img src="'+esc(x.image)+'" alt="商品主图" referrerpolicy="no-referrer">':''
 let html='<div class="prReport"><div class="prProduct">'+pic+'<div><div class="prMeta">'+esc(x.mlm||x.sku)+'　/　'+esc(x.snapshot?.brand_label||x.cat)+'　/　墨西哥</div><h2>'+title+'</h2><div class="prMeta">'+esc(data.path||x.cat)+' · '+esc(data.category)+'</div></div><div class="prActions"><button data-pr="feedback">查看评论</button><button class="primary" data-pr="profit">利润测算 ↗</button></div></div>'
 html+='<div class="prConclusion '+flag+'"><div><span>单品初筛 '+grade.grade+' · '+grade.score+' 分</span><strong>'+esc(m.verdict)+'</strong></div><div><p>'+ (points||esc(m.notes.join('。'))||'请先核实代表商品的销量、售价和采购条件。')+'</p><small>'+ (m.issues.length?esc(m.issues.join(' · ')):esc(m.wait.slice(0,2).join(' · ')))+(m.limit.safe>0?'　建议先把含国内运费报价控制在 '+money(m.limit.safe)+' 以内。':'')+'</small></div></div>'
 html+=start('prIndustry','01','类目市场','大麦行业概览 · '+date(b.time))
 html+='<div class="prTiles">'+tile('近 30 天日均销量 · 件',shown(b.daily),b.daily!=null?'按日均折算约 '+shown(Math.round(b.daily*30))+' 件 / 30 天':'未返回日均销量')+
 tile('近 30 天销售额 · MXN',m.gmv==null?'—':fmt(m.gmv/10000)+' 万','月销量环比 '+(b.growth?esc(b.growth.replace(/%$/,''))+'%':'—'))+
 tile('类目成交均价 · MXN',fmt(price),gap==null?'待核实':'本品较均价'+(gap<=0?'低 ':'高 ')+pct(Math.abs(gap)))+
 tile('活跃商品 · 款',shown(m.active),'总商品 '+shown(b.total)+' · 活跃占比 '+(b.total>0&&m.active!=null?pct(m.active/b.total):'—'))+'</div>'
 html+='<div class="prSplit"><div class="prChart">'+(months.length?'<div data-trend></div>':'尚无行业月度数据')+'</div><div class="prCompare"><h4>单品近期表现</h4>'
 const bar=(label,v,other,accent)=>'<div class="prBar"><span>'+label+'</span><div><i style="width:'+Math.min(100,100*v/Math.max(v,other,1))+'%;background:'+accent+'"></i></div><strong>'+fmt(v)+'</strong></div>'
 html+='<small>日均销量 · 件</small>'+bar('前 23 天',enough?prior:null,week,'#90aabf')+bar('近 7 天',week,prior,'#098377')+'<div class="prDuo"><div>7 天销量<strong>'+shown(x.week)+'</strong></div><div>30 天销量<strong>'+shown(x.month)+'</strong></div><div>日均变化<strong>'+ratio+'</strong></div></div><small>近 90 天 '+shown(x.snapshot?.ninety)+' 件 · 库存 '+shown(x.snapshot?.stock)+' 件</small></div></div>'
 const recent=months.at(-1),previous=months.at(-2)
 const lastDelta=previous?.orders>0&&recent?.orders!=null?recent.orders/previous.orders-1:null
 if(lastDelta!=null)html+='<p class="prNote">最近完整月 '+recent.month.slice(0,4)+' 年 '+Number(recent.month.slice(-2))+' 月售出 '+shown(recent.orders)+' 件，较上月'+(lastDelta>=0?'增长 ':'下降 ')+pct(Math.abs(lastDelta))+'。'+(Number(b.growth)<0?'行业概览另报月销量环比 '+esc(b.growth)+'%，与完整月走势不同，不能直接判定需求仍在增长。':'完整月和滚动 30 天分开比较。')+'</p>'
 if(b.daily>0&&b.gmv>0&&price>0&&Math.abs(1-b.gmv/(b.daily*30*price))>.1)html+='<small>口径提示　接口日均销量 × 30 与销售额 ÷ 均价不一致。三项按原值展示，折算量只作量级参考，不用于推算市场份额。</small>'
 html+='<details><summary>展开逐月数据</summary>'+table(['月份','销量 / 件','成交均价 / MXN','销售额 / MXN'],months.map(v=>[v.month,shown(v.orders),fmt(v.average_selling_price),shown(v.revenue)]))+'</details></section>'
 html+=start('prEntry','02','新品能不能进？','同类目样本与单品分开判断')
 const t=data.top,n=data.new
 html+='<div class="prEntry"><div><strong>'+(t?.n?'畅销样本 '+t.n+' 款':'品牌集中度待验证')+'</strong><p>'+(t?.n?'前三链接占 '+pct(t.top3)+'，前三品牌占 '+pct(t.brand.three)+'，前三卖家占 '+pct(t.seller.three)+'。占比限于样本。':'行业概览只给出类目总量，无法推算前三品牌销量占比。')+'</p></div><div><strong>'+(n?.n?'新品达标 '+n.wins+' / '+n.n+' 款':'新品进入机会待验证')+'</strong><p>'+(n?.n?'上架 15–90 天，月销 ≥50、周销 ≥15，覆盖 '+n.winSellers+' 家店铺。':'缺少上架 15–90 天且包含零销量的样本，不能以老链接的销量判断新品能否出单。')+'</p></div></div>'
 if(!t||!n)html+='<button class="prLink" data-pr="sources">查看可补充的数据与调用次数 →</button>'
 if(t?.leaders?.length)html+='<details><summary>类目畅销前十</summary>'+table(['商品编码','标题','品牌','售价 MXN','7 天销量','30 天销量'],t.leaders.map(v=>[esc(v.code),esc(v.name),esc(v.brand),fmt(v.price),shown(v.week),shown(v.sales)]))+'</details>'
 html+='</section>'+start('prFeedback','03','买家评价与改款方向',r?'第 '+r.page+' 页 · '+date(r.time):'未取得评论')
 if(r?.items.length){
 const total=r.items.length,negative=r.stars[0]+r.stars[1],positive=r.stars[3]+r.stars[4]
 const dates=r.items.map(v=>v.date).filter(Boolean).sort()
 const average=r.stars.reduce((a,v,i)=>a+v*(i+1),0)/total
 html+='<div class="prSplit prReviews"><div class="prRatings"><small>样本均分 / 5</small><strong>'+fmt(average)+'</strong><div>好评 '+positive+'　中评 '+r.stars[2]+'　差评 '+negative+'</div>'+
 [5,4,3,2,1].map(v=>'<button data-score="'+v+'"><span>'+v+' 星</span><i><b style="width:'+r.stars[v-1]*100/total+'%"></b></i><span>'+r.stars[v-1]+'</span></button>').join('')+
 '<small>评分来自 '+total+' 条样本，'+r.countText+' 条有文字。点击星级查原文。</small></div><div class="prThemes">'
 if(r.tags.length){
 html+='<div class="prHead"><h4>AI 归纳 · 按提及次数</h4><div class="prSwitch"><button data-kind-view="risk" class="chosen">问题</button><button data-kind-view="plus">优点</button></div></div>'
 html+=r.tags.map((v,i)=>'<details data-theme="'+v.type+'" '+(v.type==='plus'?'hidden':'')+' '+(i===0?'open':'')+'><summary><span>'+esc(v.label)+'</span><b>'+v.ids.length+' 条 · '+(100*v.ids.length/r.countText).toFixed(1)+'%</b></summary><p>'+esc(v.action)+'</p><small>买家反馈摘译　'+esc(v.translation)+'</small><button class="prLink" data-tag="'+i+'">核对 '+v.ids.length+' 条西语原文 →</button></details>').join('')
 }else html+='<p>本次仅统计星级和原文，尚未对这一批评论做主题标注。</p>'
 html+='</div></div><small>样本日期 '+esc(dates[0])+' 至 '+esc(dates.at(-1))+' · 商品快照 '+shown(x.reviews)+' 条评价，评分 '+shown(x.snapshot?.rating)+'。评论接口匹配 '+shown(r.matched)+' 条，本次仅用一页。4–5 星为好评、3 星为中评、1–2 星为差评。主题占比以有文字的评论为分母，一条可涉及多个主题。</small><button class="prLink" data-tag="all">查看全部 '+total+' 条原文 →</button><div data-originals hidden></div>'
 }else html+='<p>暂无有效评论样本。'+esc(r?'仅保留原始数据。':'请在「数据来源」查看查询选项。')+'</p>'
 html+='</section>'+start('prMargin','04','采购报价与利润反推','广告前毛利率 ≥25% · 资金回报率 ≥80%')
 const testPrice=price>0?marketCase({...x,price:+(price*.9).toFixed(2)},params,data).cases[0][1]:null
 const scenarios=[m.cases[0],m.cases[1],['类目均价再降 10%',testPrice],...m.cases.slice(2)].filter(([_,v])=>v?.price)
 html+=table(['定价情景','售价 MXN','采购上限 ¥','安全价 ¥','单件毛利 ¥','毛利率','资金回报率'],scenarios.map(([label,v])=>[label,fmt(v.price),money(v.cap),money(v.safe),fmt(v.gross),pct(v.margin),pct(v.roi)]))
 html+='<p class="prNote">'+(x.cost>0?'当前含国内运费采购价 ¥'+fmt(x.cost)+'。':'还没有供应商报价，实际毛利留空。')+(m.limit.safe>0?'按保守售价 '+fmt(m.limit.price)+' MXN 测算，询价目标 ≤ '+money(m.limit.safe)+'，高于 '+money(m.limit.cap)+' 将无法同时达到两项收益标准。':'请核实费用后再决定是否询价。')+'</p><div class="prQuote"><label>含国内运费采购价 ¥ <input type="number" min="0" step="0.01" placeholder="输入报价试算" value="'+esc(x.cost||'')+'" data-quote-try></label><output data-profit-demo>仅试算，不写入商品</output><button data-pr="profit">进入利润测算</button></div>'
 html+='<small>汇率 '+fmt(m.rate)+' MXN/元 · 佣金、税费与损耗 '+fmt(m.fee)+'% · 尾程与其他 '+fmt(m.fixed)+' MXN · 仓储 '+(x.storage==null?'按售价 1%':fmt(x.storage)+' MXN')+' · 头程 ¥'+fmt(m.ship)+'（'+esc(poolFreight(x).label)+'）。安全价取降价 10%、运价上涨 20%、折算收入减少 5% 三种独立情景中最低采购上限。费用缺失时沿用初筛假设。</small></section>'
 return html+'</div>'
}

function wirePoolDossier(root,x,params,data,esc,fmt,pct,tab){
 const panel=root.querySelector('.prReport')
 if(!panel)return
 const months=data.overview?.months||[],r=data.reviews
 function chart(key){
 const box=panel.querySelector('[data-trend]')
 if(!box)return
 const options={orders:['销量','件'],average_selling_price:['均价','MXN'],revenue:['销售额','MXN']}
 const series=months.map((m,i)=>({...m,i,v:m[key]})).filter(p=>Number.isFinite(p.v))
 const names=Object.entries(options).map(([k,v])=>'<button data-trend-key="'+k+'" class="'+(k===key?'chosen':'')+'">'+v[0]+'</button>').join('')
 box.innerHTML='<div class="prHead"><h4>行业月度趋势</h4><div class="prSwitch">'+names+'</div></div>'
 if(!series.length){box.innerHTML+='<small>无有效数据</small>';return}
 const min=Math.min(...series.map(p=>p.v)),max=Math.max(...series.map(p=>p.v))
 const base=Math.max(0,Math.floor(min*.9)),upper=max*1.05||1
 const tx=p=>65+570*p.i/Math.max(1,months.length-1),ty=p=>16+127*(upper-p.v)/(upper-base)
 const points=series.map(p=>tx(p)+','+ty(p)).join(' ')
 const label=v=>v>=10000?(v/10000).toFixed(1)+'万':Math.round(v)
 let svg='<svg viewBox="0 0 655 176" role="img" aria-label="类目'+options[key][0]+'月度变化"><defs><linearGradient id="prFill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0f9484" stop-opacity=".22"/><stop offset="1" stop-color="#0f9484" stop-opacity=".015"/></linearGradient></defs>'
 for(let i=0;i<=3;i++){
 const y=16+127*i/3
 svg+='<path d="M62 '+y+'H642" stroke="#dee7ef" stroke-dasharray="4 4"/><text x="52" y="'+(y+4)+'" text-anchor="end">'+label(upper-(upper-base)*i/3)+'</text>'
 }
 const continuous=series.length===months.length
 if(continuous)svg+='<polygon points="'+tx(series[0])+',143 '+points+' '+tx(series.at(-1))+',143" fill="url(#prFill)"/><polyline points="'+points+'" stroke="#087d72" fill="none" stroke-width="2.8" stroke-linejoin="round"/>'
 const describe=p=>p.month.slice(0,4)+' 年 '+Number(p.month.slice(-2))+' 月　'+options[key][0]+' '+p.v.toLocaleString('zh-CN')+' '+options[key][1]
 svg+=series.map(p=>'<g data-dot="'+p.i+'" tabindex="0" aria-label="'+esc(describe(p))+'"><circle cx="'+tx(p)+'" cy="'+ty(p)+'" r="4" stroke="#0c8478" stroke-width="2" fill="white"/><text x="'+tx(p)+'" y="166" text-anchor="middle">'+Number(p.month.slice(-2))+'月</text><rect x="'+(tx(p)-19)+'" y="0" width="38" height="170" fill="transparent"/></g>').join('')
 box.innerHTML+=svg+'</svg><div class="prReadout"></div>'
 const pick=p=>{
 box.querySelector('.prReadout').textContent=describe(p)
 box.querySelectorAll('[data-dot]').forEach(dot=>dot.classList.toggle('active',+dot.dataset.dot===p.i))
 }
 box.querySelectorAll('[data-dot]').forEach(g=>{g.onpointerenter=g.onfocus=g.onclick=()=>pick(series.find(p=>p.i===+g.dataset.dot))})
 pick(series.at(-1))
 }
 function evidence(items,label,quote){
 const list=panel.querySelector('[data-originals]')
 const sorted=quote?[...items.filter(i=>i.id===quote),...items.filter(i=>i.id!==quote)]:items
 list.innerHTML='<div class="prHead"><h4>'+esc(label)+' · '+items.length+' 条</h4><button data-pr="fold">收起</button></div>'+sorted.map(v=>'<div><b>'+v.score+' 星</b><span>'+esc(v.date)+'</span><p lang="es">'+esc(v.body||'无文字内容')+'</p></div>').join('')
 list.hidden=false;list.scrollIntoView({block:'nearest'})
 }
 panel.onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.trendKey)chart(d.trendKey)
 if(d.pr==='feedback')panel.querySelector('#prFeedback').scrollIntoView({block:'start'})
 if(d.pr==='profit'){tab(5);root.closest('.fullReport')?.scrollIntoView({block:'start'})}
 if(d.pr==='sources'){const controls=root.parentNode.querySelector('#prSources');controls.open=true;controls.scrollIntoView({block:'center'})}
 if(d.pr==='fold')panel.querySelector('[data-originals]').hidden=true
 if(d.score)evidence(r.items.filter(v=>v.score===+d.score),d.score+' 星')
 if(d.kindView){
  panel.querySelectorAll('[data-kind-view]').forEach(btn=>btn.classList.toggle('chosen',btn===b))
  panel.querySelectorAll('[data-theme]').forEach(item=>item.hidden=item.dataset.theme!==d.kindView)
  const first=panel.querySelector('[data-theme]:not([hidden])')
  if(first)first.open=true
  panel.querySelector('[data-originals]').hidden=true
 }
 if(d.tag==='all')evidence(r.items,'评论原文')
 else if(d.tag!=null){const tag=r.tags[+d.tag];evidence(r.items.filter(v=>tag.ids.includes(v.id)),tag.label,tag.quote)}
 }
 const field=panel.querySelector('[data-quote-try]')
 field.oninput=e=>{
  e.stopPropagation()
  const cost=field.valueAsNumber
  const test=marketCase({...x,cost},params,data).limit
  panel.querySelector('[data-profit-demo]').textContent=cost>0&&test.gross!=null?'按 '+fmt(test.price)+' MXN　毛利 ¥'+fmt(test.gross)+'　毛利率 '+pct(test.margin)+'　回报率 '+pct(test.roi)+(cost<=test.cap?' · 达标':' · 未达标'):'仅试算，不写入商品'
 }
 chart('orders')
}
;(()=>{
 if(typeof document==='undefined')return
 const form=document.querySelector('#shipment-form')
 if(!form||typeof renderTable!=='function')return
 const fields=form.elements, panel=document.querySelector('#linked-shipment-items')
 const hint=document.createElement('small')
 hint.className='fee-info'
 fields.fee.closest('label').append(hint)
 const unit=panel.querySelectorAll('th')[6]
 unit.textContent='单件分摊（元）'
 const total=document.createElement('th')
 total.textContent='SKU 分摊费（元）'
 unit.after(total)
 const price=r=>{
   const v=Number(r.billedVolume)>0?r.billedVolume:r.volume
   if(!(Number(v)>0)||r.quotedCbmRate==null||r.quotedCbmRate===''||!(Number(r.quotedCbmRate)>=0))return null
   return Math.round((Number(v)*Number(r.quotedCbmRate)+1e-9)*100)/100
 }
 const origCalc=renderFormCalc
 renderFormCalc=function(){origCalc();update()}
 const priorEnrich=enrich
 enrich=function(r){return priorEnrich(r.fee==null?{...r,fee:price(r)}:r)}
 const originalTable=renderTable
 renderTable=function(target,headers,rows){
   if(!['#tracking-table','#priority-table'].includes(target))return originalTable(target,headers,rows)
   const groups=new Map()
   for(const r of rows){
     const key=String(r.masterId??'').trim()?JSON.stringify([r.provider,r.masterId]):Symbol()
     if(!groups.has(key))groups.set(key,[])
     groups.get(key).push(r)
   }
   originalTable(target,headers,[...groups.values()].flat())
   const body=document.querySelector(target).tBodies[0],col=headers.findIndex(x=>x.label==='总 Shipment ID')
   let start=0
   for(const group of groups.values()){
     if(group.length>1&&col>=0){
       const row=body.rows[start],cell=row.cells[col]
       row.classList.add('batch-first')
       cell.rowSpan=group.length
       cell.classList.add('batch-group')
       cell.title='同批货件：'+group.map(shipmentDisplayNo).join('、')
       for(let j=1;j<group.length;j++)body.rows[start+j].deleteCell(col)
     }
     start+=group.length
   }
 }
 const oldImages=readCatalogImages
 readCatalogImages=async function(skus){
   const out=await oldImages(skus).catch(()=>Object.create(null))
   const missing=skus.filter(s=>s&&!out[s])
   if(!missing.length)return out
   const aliases=new Map()
   function add(k,id){
     const key=keyOf(k)
     if(!key)return
     if(!aliases.has(key))aliases.set(key,new Set())
     aliases.get(key).add(id)
   }
   try{
     for(const [k,id] of JSON.parse(localStorage.getItem('erp.v1.listing-links')||'[]')){
       const [,site,sku]=JSON.parse(k)
       if(site==='MLM')add(sku,id)
     }
     const blobs=new Map()
     await new Promise((resolve,reject)=>{
       const req=indexedDB.open(productCatalogDatabaseName)
       req.onupgradeneeded=()=>req.transaction.abort()
       req.onerror=()=>reject(req.error)
       req.onsuccess=()=>{
         const db=req.result
         if(!db.objectStoreNames.contains('products')){db.close();resolve();return}
         const tx=db.transaction('products'),cursor=tx.objectStore('products').openCursor()
         cursor.onsuccess=()=>{
           const c=cursor.result
           if(!c)return
           const p=c.value
           add(p.sku,p.sku);add(p.skuCode,p.sku)
           if(p.image instanceof Blob)blobs.set(p.sku,p.image)
           c.continue()
         }
         tx.oncomplete=()=>{db.close();resolve()}
         tx.onabort=()=>{db.close();reject(tx.error)}
       }
     })
     for(const s of missing){
       const matches=aliases.get(keyOf(s))
       if(matches?.size===1)out[s]=blobs.get([...matches][0])
     }
   }catch{}
   return out
 }
 let items=[],auto=false
 const show=showDeclarationItems
 showDeclarationItems=function(list=[],id){
   items=list||[]
   show(items,id)
   const rows=[...panel.querySelectorAll('tbody tr')]
   rows.forEach(row=>row.insertCell(7).className='sku-total')
   if(!items.length)return
   Promise.all([shipmentImageStore(id).catch(()=>null),readCatalogImages(items.map(i=>i.sku))]).then(([saved,images])=>{
     rows.forEach((row,i)=>{
       const sku=list[i].sku,blob=images[sku],cell=row.cells[1]
       if(!cell.isConnected||saved?.[sku] instanceof Blob||!(blob instanceof Blob)||cell.querySelector('img'))return
       const img=new Image()
       img.alt=sku+' 图片';img.className='product-thumbnail';img.src=URL.createObjectURL(blob)
       declarationImageUrls.push(img.src);cell.replaceChildren(img)
     })
   })
 }
 function update(reprice=false){
   const data=formDataObject(),fee=price(data),input=fields.fee
   if(reprice&&fee!==null){input.value=fee.toFixed(2);auto=true}
   if(reprice&&fee===null&&auto){input.value='';auto=false}
   const value=input.value===''?null:Number(input.value)
   hint.textContent=fee===null?'体积 × 每方报价，可手填费用':(Number(data.billedVolume)>0?'账单方数':'体积')+' × 每方报价 = ¥'+fee.toFixed(2)+(value!==fee?'（手填优先）':'')
   const qty=items.reduce((n,x)=>n+Number(x.quantity||0),0)
   if(!qty)return
   const cents=Math.round(value*100)
   let running=0
   panel.querySelectorAll('tbody tr').forEach((row,i)=>{
     const q=Number(items[i]?.quantity||0),prev=running
     running+=q
     row.cells[6].textContent=value==null||!q?'—':(value/qty).toFixed(2)
     row.cells[7].textContent=value==null||!q?'—':((Math.round(cents*running/qty)-Math.round(cents*prev/qty))/100).toFixed(2)
   })
 }
 const fill=fillForm
 fillForm=function(r){
   fill(r)
   if(r.volume!=null)fields.volume.value=r.volume
   auto=r.fee==null||Number(r.fee)===price(r)
   update(auto)
 }
 form.addEventListener('input',e=>{
   if(e.target===fields.fee)auto=false
   update(['volume','billedVolume','quotedCbmRate'].includes(e.target.name))
 })
 form.addEventListener('reset',()=>{auto=false;setTimeout(()=>update(),0)})
 form.addEventListener('click',e=>{if(e.target.dataset.clear||e.target.dataset.today)update(['volume','billedVolume','quotedCbmRate'].includes(e.target.dataset.clear))})
 const rename=el=>{if(el)for(const t of el.childNodes)if(t.nodeType===3&&t.data.includes('送仓时间表'))t.data=t.data.replaceAll('送仓时间表','FULL入仓')}
 rename(document.querySelector('[data-view="dispatch"]'))
 const heading=document.querySelector('#view-title')
 if(heading)new MutationObserver(()=>rename(heading)).observe(heading,{childList:true})
 update()
})()
