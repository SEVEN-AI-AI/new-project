// The response archive is committed before validation, parsing or any pool write.
const day=86400000
const text=v=>['number','string'].includes(typeof v)?String(v).trim():''
const norm=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ')
const num=v=>{
 if(typeof v==='string')v=v.trim().replace(/,/g,'')
 return (typeof v==='number'||typeof v==='string'&&v!=='')&&Number.isFinite(+v)&&+v>=0?+v:null
}
const count=v=>Number.isSafeInteger(num(v))?num(v):null
const toId=v=>/^(?:MLM)?\d+$/.test(text(v))?'MLM'+text(v).replace(/^MLM/,''):''
function payload(raw){
 if(raw?.structuredContent!=null&&Object.keys(raw.structuredContent).length)return raw.structuredContent
 if(Array.isArray(raw?.content))return JSON.parse(raw.content.find(v=>v.type==='text')?.text)
 return raw
}
function records(raw){
 const p=payload(raw)
 const arr=[p,p?.records,p?.data?.records,p?.data,p?.items,p?.categories,p?.results,p?.result?.records,p?.data?.categories,p?.data?.items].find(Array.isArray)
 if(!arr)throw Error('已存原始数据，列表字段待核对，禁止重复请求')
 return arr.slice(0,100)
}
function categoryPath(x){
 const r=x.snapshot||{}
 const path=Array.isArray(r.taxonomy_trail)?r.taxonomy_trail.map(text).filter(Boolean):[]
 const leaf=text(r.taxonomy_name)||path.at(-1)||text(x.cat)
 if(leaf!==path.at(-1))path.push(leaf)
 return {leaf,path:path.join(' › '),key:JSON.stringify(path.map(norm))}
}
function info(raw){
 const p=payload(raw)
 const r=p?.industry_summary??p?.data?.industry_summary??p?.data??p
 if(p?.data_available===false)return {unavailable:true}
 if(!r||!['average_daily_orders_last_30_days','orders_last_30_days','average_selling_price','active_listing_count','revenue_last_30_days','monthly_order_trend'].some(k=>k in r))throw Error('行业字段待核实')
 const months=new Map()
 for(const [key,field] of [['monthly_order_trend','orders'],['monthly_average_price_trend','average_selling_price'],['monthly_revenue_trend','revenue']]){
 for(const row of Array.isArray(r[key])?r[key]:[]){
 const month=text(row?.month).replace('-','')
 if(!/^\d{6}$/.test(month))continue
 if(!months.has(month))months.set(month,{month})
 months.get(month)[field]=num(row[field])
 }
 }
 return {category:toId(p?.taxonomy_code),sales:count(r.orders_last_30_days),daily:num(r.average_daily_orders_last_30_days),active:count(r.active_listing_count),total:count(r.total_listing_count),gmv:num(r.revenue_last_30_days),price:num(r.average_selling_price)||null,growth:text(r.monthly_order_growth_rate),months:[...months.values()].sort((a,b)=>a.month.localeCompare(b.month)).slice(-12)}
}
function optionList(raw){
 return records(raw).map(v=>{
 const id=toId(v?.taxonomy_code??v?.category_id)
 const name=text(v?.taxonomy_name??v?.taxonomy_name_localized)
 const trail=v?.taxonomy_trail??v?.taxonomy_trail_localized
 return {id,name,label:(Array.isArray(trail)?trail.join(' › '):text(trail))||name,leaf:v?.is_terminal_taxonomy,
 sales:count(v?.orders_last_30_days),gmv:num(v?.revenue_last_30_days),price:num(v?.average_selling_price)||null,merchants:count(v?.merchant_count),active:count(v?.active_listings_last_30_days)}
 }).filter(v=>v.id)
}
function peer(r,time){
 const code=text(r?.product_code).toUpperCase(),sales=count(r?.orders_last_30_days)
 if(!/^MLM\d+$/.test(code)||r.currency_code!=='MXN'||sales==null||!text(r.product_name))return null
 const date=text(r.first_listed_on).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3').slice(0,10)
 const age=Math.floor(time/day)-Date.parse(date)/day
 const brand=text(r.brand_label)
 const week=count(r.orders_last_7_days)
 return {code,sales,week:week<=sales?week:null,price:num(r.selling_price)||null,age:Number.isInteger(age)&&age>=0?age:null,
 name:text(r.product_name),brand:/^(?:-|gen[eé]ric[ao]?|sin marca|n\/a|null|unknown|no brand)$/i.test(brand)?'':brand,
 seller:text(r.merchant_code)||text(r.merchant_name),reviews:count(r.feedback_count),rating:num(r.feedback_score)}
}
function summarize(raw,kind,time){
 if(kind==='overview')return info(raw)
 if(kind==='categories')return optionList(raw)
 const data=records(raw),seen=new Set(),list=[]
 for(const r of data){
 const x=peer(r,time)
 if(!x||seen.has(x.code)||kind==='new'&&!(x.age>=15&&x.age<=90))continue
 seen.add(x.code);list.push(x)
 }
 list.sort((a,b)=>b.sales-a.sales)
 const sum=a=>a.reduce((n,v)=>n+v.sales,0),sales=sum(list)
 const sold=list.filter(v=>v.sales>0)
 const prices=sold.map(x=>x.price).filter(p=>p>0).sort((a,b)=>a-b)
 const valid=list.filter(v=>v.sales>=100&&v.week>=20)
 const wins=list.filter(v=>v.sales>=50&&v.week>=15)
 const sellers=a=>new Set(a.map(v=>norm(v.seller)).filter(Boolean)).size
 function shares(key){
 const groups=new Map()
 for(const x of sold)if(x[key]){const k=norm(x[key]);groups.set(k,(groups.get(k)||0)+x.sales)}
 const values=Array.from(groups.values()).sort((a,b)=>b-a)
 const coverage=sales?values.reduce((a,b)=>a+b,0)/sales:null
 const part=n=>coverage===1?values.slice(0,n).reduce((a,b)=>a+b,0)/sales:null
 return {coverage,first:part(1),three:part(3),groups:groups.size}
 }
 return {raw:data.length,n:list.length,weekly:list.filter(x=>x.week!=null).length,sold:sold.length,sales,valid:valid.length,validSellers:sellers(valid),wins:wins.length,winSellers:sellers(wins),
 median:prices.length?(prices[Math.floor(prices.length/2)]+prices[Math.floor((prices.length-1)/2)])/2:null,
 mean:prices.length?prices.reduce((a,b)=>a+b,0)/prices.length:null,priced:prices.length,
 top3:sales?sum(list.slice(0,3))/sales:null,top10:sales?sum(list.slice(0,10))/sales:null,
 brand:shares('brand'),seller:shares('seller'),leaders:list.slice(0,10)}
}

function reviewSample(raw,code,time,topics=[]){
 const p=payload(raw)
 if(!code||p?.product_code!==code||p.market_code!=='MLM'||!Array.isArray(p.reviews))throw Error('评论商品标识或字段不匹配')
 const items=[],seen=new Set(),stars=[0,0,0,0,0]
 for(const r of p.reviews.slice(0,100)){
  const id=text(r?.review_code),score=count(r?.feedback_score)
  if(!id||seen.has(id)||r.product_code&&r.product_code!==code||!(score>=1&&score<=5))continue
  seen.add(id);stars[score-1]++
  items.push({id,score,body:text(r.review_content).slice(0,2400),date:text(r.review_date).slice(0,10)})
 }
 const countText=items.filter(x=>x.body).length
 const tags=topics.map(t=>{
  const tagged=items.filter(x=>x.body&&t.ids.includes(x.id))
  return {...t,ids:tagged.map(x=>x.id),positive:tagged.filter(x=>x.score>=4).length,negative:tagged.filter(x=>x.score<=2).length}
 }).filter(t=>t.ids.length)
 return {time,code,stars,items,tags,countText,matched:count(p.matched_count),page:count(p.page_number)}
}

function archive(db,run){
 db.exec("CREATE TABLE IF NOT EXISTS pool_review_themes (key TEXT PRIMARY KEY, notes TEXT NOT NULL)")
 db.exec("CREATE TABLE IF NOT EXISTS pool_sources (key TEXT PRIMARY KEY,tool TEXT,args TEXT,captured INTEGER,raw TEXT);"+
 "CREATE TABLE IF NOT EXISTS pool_paths (path TEXT PRIMARY KEY,category TEXT);"+
 "CREATE TABLE IF NOT EXISTS pool_market (key TEXT PRIMARY KEY,version INTEGER,summary TEXT)")
 const load=db.prepare('SELECT * FROM pool_sources WHERE key=?')
 const save=db.prepare('INSERT OR IGNORE INTO pool_sources VALUES(?,?,?,?,?)')
 const inflight=new Map()
 function stored(key){const x=load.get(key);return x&&{time:x.captured,raw:JSON.parse(x.raw)}}
 async function acquire(key,tool,args){
 const cached=stored(key)
 if(cached)return cached
 if(inflight.has(key))return inflight.get(key)
 const task=(async()=>{
 const raw=await run(args,tool)
 save.run(key,tool,JSON.stringify(args),Date.now(),JSON.stringify(raw))
 return stored(key)
 })()
 inflight.set(key,task)
 try{return await task}finally{inflight.delete(key)}
 }
 const version=2
 function local(key,kind){
 const saved=db.prepare('SELECT summary FROM pool_market WHERE key=? AND version=?').get(key,version)
 if(saved)return JSON.parse(saved.summary)
 const data=stored(key)
 if(!data)return null
 try{
 const result={time:data.time,...(kind==='categories'?{options:summarize(data.raw,kind,data.time)}:summarize(data.raw,kind,data.time))}
 db.prepare('INSERT OR REPLACE INTO pool_market VALUES(?,?,?)').run(key,version,JSON.stringify(result))
 return result
 }catch{return {time:data.time,error:'原始响应已入库，字段需要核对，请勿重复获取'}}
 }
 function seed(rows){
 for(const x of rows)if(x.snapshot&&x.source==='AI'&&!String(x.batch).startsWith('run')){
 save.run('legacy:'+x.id,'saved_snapshot','{}',x.capturedAt||x.time||Date.now(),JSON.stringify(x.snapshot))
 }
 }
 async function review(row,body){
 const {leaf,path,key}=categoryPath(row)
 const sku=[row.mlm,row.snapshot?.product_code,row.sku].map(text).find(v=>/^MLM[0-9]+$/.test(v))||''
 const reviewKey='MLM:review:'+sku+':1'
 const action=body.action||'read'
 const lookup='MLM:categories:'+norm(leaf)
 const getId=()=>db.prepare('SELECT category FROM pool_paths WHERE path=?').get(key)?.category||toId(row.snapshot?.taxonomy_code||row.snapshot?.taxonomy_id||row.snapshot?.category_id)
 let category=getId()
 let error=''
 if(action==='lookup'){
 if(!leaf||leaf==='待分类')throw Error('请先补充西语类目或填写类目 ID')
 try{await acquire(lookup,'search_categories',{market_code:'MLM',query:leaf,limit:100})}catch{error='类目查询失败，请检查连接或手动填写类目 ID'}
 }else if(action==='bind'){
 category=toId(body.category)
 if(!category||!leaf||leaf==='待分类')throw Error('请检查类目及 ID')
 db.prepare('INSERT OR REPLACE INTO pool_paths VALUES(?,?)').run(key,category)
 }else if(action==='fetch'){
 if(!Array.isArray(body.kinds)||!body.kinds.length||body.kinds.some(k=>k==='reviews'?!sku:!['overview','top','new'].includes(k)||!category||category!==body.category))throw Error('类目已变更或未选择数据，请重新打开详情')
 const today=Date.now()
 for(const kind of new Set(body.kinds)){
 if(kind==='reviews'){
  try{
    const got=await acquire(reviewKey,'review_search',{market_code:'MLM',sku_id:sku,page:1,limit:100})
    reviewSample(got.raw,sku,got.time)
  }catch{error='评论获取或校验未完成，已停止查询。请核对本地记录和额度，不会自动重试。';break}
  continue
 }
 const args={market_code:'MLM',category_id:category}
 if(kind!=='overview')Object.assign(args,{product_status:'active',page:1,limit:100,sort_by:kind==='top'?'sales_30d':'listing_date',sort_order:'desc'})
 if(kind==='new')Object.assign(args,{listing_date_min:new Date(today-90*day).toISOString().slice(0,10),listing_date_max:new Date(today-15*day).toISOString().slice(0,10)})
 try{
 const source='MLM:'+category+':'+kind
 await acquire(source,kind==='overview'?'industry_overview':'search_product_snapshots',args)
 if(local(source,kind)?.error){error='原始数据已存，部分字段无法识别，已停止后续查询';break}
 }catch{error='获取中断，已保留成功部分。请核对大麦额度和连接，未自动重试。';break}
 }
 }else if(action!=='read')throw Error('未知操作')
 const found=local(lookup,'categories')
 const opts=found?.options||[]
 if(!category){
 const matches=opts.filter(v=>norm(v.label)===norm(path)&&v.leaf!==false)
 if(matches.length===1){
 category=matches[0].id
 db.prepare('INSERT OR IGNORE INTO pool_paths VALUES(?,?)').run(key,category)
 }
 }
 const result={path,leaf,category,lookup:found,error,sku,reviewSupport:true}
 const storedReviews=sku&&stored(reviewKey)
 if(storedReviews){
  try{
   const tags=db.prepare('SELECT notes FROM pool_review_themes WHERE key=?').get(reviewKey)
   result.reviews=reviewSample(storedReviews.raw,sku,storedReviews.time,JSON.parse(tags?.notes||'[]'))
  }catch{result.reviews={time:storedReviews.time,error:'评论已保存，字段或商品标识不匹配，已隔离'}}
 }
 if(category){
 const option=opts.find(v=>v.id===category)
 if(option)result.basics={...option,time:found.time}
 }
 if(category)for(const kind of ['overview','top','new'])result[kind]=local('MLM:'+category+':'+kind,kind)
 if(result.overview?.category&&result.overview.category!==category)result.overview={error:"行业返回类目不符，已隔离"}
 return result
 }
 return {seed,acquire,review}
}
module.exports={reviewSample,archive,records,categoryPath,summarize,num,count,toId}
