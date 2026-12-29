const {DatabaseSync}=require('node:sqlite')
const metrics=require('./selection-ui.js')
async function handle(db,body,action){
 const run=undefined
 const batches=require('./pool-search.cjs')(db,run)
 db.exec('CREATE TABLE IF NOT EXISTS pool (demo INTEGER PRIMARY KEY, rev INTEGER, data TEXT)')
 const read=d=>db.prepare('SELECT rev,data FROM pool WHERE demo=?').get(d)||{rev:0,data:'[]'}
 batches.seed(JSON.parse(read(0).data))
 const send=(code,data)=>process.stdout.write(JSON.stringify({code,data}))
 try{
 if(action==='market'){
    const product=JSON.parse(read(0).data).find(x=>x.id===body.id)
    if(!product||body.demo)return send(404,{error:'未找到已保存商品'})
    try{return send(200,await batches.review(product,body))}catch(e){return send(400,{error:e.message})}
   }
   if(action==='batch'){
    try{
     const summary=await batches.fetchBatch(body,body.rev),state=read(0)
     return send(200,{summary,rows:JSON.parse(state.data),rev:state.rev,runs:batches.history()})
    }catch(e){return send(400,{error:e.message})}
   }
   const {rev,row}=body,d=0,cur=read(d),rows=JSON.parse(cur.data)
   if(row){
    if(rev!==cur.rev)return send(409,{})
    const idx=rows.findIndex(x=>x.id===row.id),old=rows[idx]
    if(!old&&(row.source!=='手动'||typeof row.id!=='string'))return send(400,{})
    if(!['待确认','已确认','已淘汰'].includes(row.status)||!['name','cat','model','spec'].every(k=>typeof row[k]==='string'&&row[k].trim()))return send(400,{})
    if(!old&&metrics(row).errors.length)return send(400,{})
    const key=x=>[x.model,x.spec].map(v=>v.normalize('NFKC').toLowerCase().replace(/\s/g,'')).join('|')
    if(rows.some(x=>x.id!==row.id&&key(x)===key(row)))return send(422,{})
    row.source=old?.source||row.source
    if(old?.snapshot){row.snapshot=old.snapshot;row.batch=old.batch;row.mlm=old.mlm}
    row.capturedAt=old?.capturedAt||old?.time||Date.now();row.time=Date.now()
    row.history=old?.history||[]
    if(!old||old.status!==row.status)row.history.push([new Date().toLocaleString('zh-CN'),row.operator||'正式版操作员',old?.status||'新增',row.status,row.reason||''])
    rows[idx<0?rows.length:idx]=row
    db.prepare('INSERT OR REPLACE INTO pool VALUES(?,?,?)').run(d,++cur.rev,JSON.stringify(rows))
   }
   send(200,{marketVersion:1,rev:cur.rev,rows,runs:d?[]:batches.history()})
  }catch(e){console.error(e.message);send(400,{})}
 }

const input=JSON.parse(require('fs').readFileSync(0,'utf8'))
const db=new DatabaseSync(process.argv[2])
db.exec("PRAGMA busy_timeout=5000")
handle(db,input.body,input.action).finally(()=>db.close())
