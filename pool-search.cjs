const {archive,records:unpack,num,count,toId}=require('./pool-market.cjs')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {transport}=require('./damai-discovery.cjs')
function key(){return process.env.DAMAI_API_KEY?.trim()}
async function search(args,tool){
 const token=key()
 if(!token||token.includes('替换'))throw Error('请在正式服务器配置大麦密钥')
 const rpc=transport('https://mcp.damaishuju.com/tools/mcp',token,fetch,60000)
 const init=await rpc({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'ERP4877',version:'2.0'}}})
 if(!init?.result?.protocolVersion)throw Error('连接失败')
 await rpc({jsonrpc:'2.0',method:'notifications/initialized',params:{}})
 const reply=await rpc({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:tool,arguments:args}})
 if(reply?.id!==2||!reply.result||reply.result.isError)throw Error('查询失败')
 return reply.result
}
function candidate(r,id,now){
 const code=String(r?.product_code||'').trim().toUpperCase()
 if(!/^MLM\d+$/.test(code)||typeof r.product_name!=='string'||!r.product_name.trim()||r.currency_code!=='MXN')return
 const listing=String(r.detail_link||"").match(/(?:wid=|item_id%3A|\/)(MLM-?\d{9,})/i)?.[1].replace('-','')
 const cat=String(r.taxonomy_name||(Array.isArray(r.taxonomy_trail)&&r.taxonomy_trail.at(-1))||'待分类')
 const n=num,month=count(r.orders_last_30_days),prev=count(r.orders_last_60_days),week=count(r.orders_last_7_days)
 return {id:'damai-'+code,batch:id,mlm:code,sku:listing||code,model:code,name:r.product_name,cat,spec:'规格待核实',status:'待确认',source:'AI',check:'待核实',price:n(r.selling_price),month,week:month!=null&&week>month?null:week,growth:month!=null&&prev>month?+((month/(prev-month)-1)*100).toFixed(2):null,reviews:n(r.feedback_count),image:r.picture_link,url:r.detail_link,freight:3200,time:now,evidence:'大麦 MLM · '+new Date(now).toLocaleDateString('zh-CN'),snapshot:{...r,taxonomy_trail:Array.isArray(r.taxonomy_trail)?r.taxonomy_trail:[],listing,price:r.selling_price,ninety:r.orders_last_90_days,rating:r.feedback_score,stock:r.available_inventory,brand:r.brand_label}}
}
module.exports=(db,run=search)=>{
 db.exec('CREATE TABLE IF NOT EXISTS pool_runs(id TEXT PRIMARY KEY, scope TEXT, page INTEGER, summary TEXT)')
 const history=()=>db.prepare('SELECT summary FROM pool_runs ORDER BY rowid DESC').all().map(x=>JSON.parse(x.summary))
 const sources=archive(db,run)
 let locked=false
 return {history,...sources,async fetchBatch(opts,rev){
 if(locked)throw Error('正在获取，请勿重复点击')
 const {keyword='',mode='regular'}=opts
 const category=toId(opts.category)
 if(opts.category&&!category||typeof keyword!=='string'||/[\u4e00-\u9fff]/.test(keyword))throw Error('请检查类目 ID 并使用西语关键词')
 if(!/^(MLM\d+|\d+)?$/.test(category)||typeof keyword!=='string'||keyword.length>70||!['regular','new','popular'].includes(mode))throw Error('请检查类目及关键词')
 const scope=JSON.stringify([category,keyword.trim().toLowerCase().replace(/\s+/g,' '),mode])
 const current=()=>db.prepare('SELECT rev,data FROM pool WHERE demo=0').get()||{rev:0,data:'[]'}
 if(rev!==current().rev)throw Error('数据已变化，请刷新')
 const page=db.prepare('SELECT COALESCE(MAX(page),0)+1 AS n FROM pool_runs WHERE scope=?').get(scope).n
 const now=Date.now(),id='run'+now
 const args={market_code:'MLM',product_status:'active',page,limit:100,sales_30d_min:mode==='regular'?100:50,sort_by:mode==='popular'?'sales_30d':'listing_date',sort_order:'desc'}
 if(mode==='new')args.listing_date_min=new Date(now-90*86400000).toISOString().slice(0,10)
 if(category)args.category_id=category
 if(keyword.trim())args.keyword=keyword.trim()
 locked=true
 try{
 const sourceKey='pool:'+scope+':'+page
 const response=await sources.acquire(sourceKey,'search_product_snapshots',args)
 const records=unpack(response.raw)
 db.exec('BEGIN IMMEDIATE')
 const cur=current(),rows=JSON.parse(cur.data),seen=new Set(rows.flatMap(x=>[x.mlm,x.sku,x.id,x.url].filter(Boolean)))
 let added=0,duplicates=0
 for(const r of records){
 const x=candidate(r,id,response.time)
 if(!x)continue
 const ids=[x.mlm,x.sku,x.id,x.url].filter(Boolean)
 if(ids.some(v=>seen.has(v))){duplicates++;continue}
 ids.forEach(v=>seen.add(v));rows.push(x);added++
 }
 const summary={id,sourceKey,time:response.time,category,keyword,mode,page,raw:records.length,added,duplicates}
 db.prepare('INSERT INTO pool_runs VALUES(?,?,?,?)').run(id,scope,page,JSON.stringify(summary))
 db.prepare('INSERT OR REPLACE INTO pool VALUES(0,?,?)').run(cur.rev+1,JSON.stringify(rows))
 db.exec('COMMIT')
 return summary
 }catch(e){if(db.isTransaction)db.exec('ROLLBACK');if(db.prepare('SELECT 1 FROM pool_sources WHERE key=?').get('pool:'+scope+':'+page))throw Error('已存原始响应，清洗未完成。相同查询会复用原数据。');throw Error('查询未完成，请检查大麦配置、网络或额度。未自动重试，请先核对扣费情况。')}
 finally{locked=false}
 }}
}
module.exports.configured=()=>!!key()
