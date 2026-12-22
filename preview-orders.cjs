// Private local preview. Only project the fields required by the ERP.
module.exports=function importOrderDay(db,store,date,rows){
  if(store!=='跨境1店'||!Array.isArray(rows)||!rows.length)throw Error('Invalid order batch');
  db.exec(`CREATE TABLE IF NOT EXISTS order_raw(
    store TEXT NOT NULL, day TEXT NOT NULL, order_id TEXT NOT NULL, line INTEGER NOT NULL,
    payload TEXT NOT NULL, PRIMARY KEY(store,day,order_id,line))`);
  const insert=db.prepare('INSERT INTO order_raw VALUES(?,?,?,?,?)');
  const lines=new Map();
  db.exec('BEGIN IMMEDIATE');
  try{
    db.prepare('DELETE FROM order_raw WHERE store=? AND day=?').run(store,date);
    for(const row of rows){
      if(row.store!==store||row.date!==date||!row.orderId||!String(row.sku??'').trim()||
         !Number.isSafeInteger(row.orders)||row.orders<1||!Number.isFinite(row.gmv)||!row.status)
        throw Error('Unexpected order row');
      const index=lines.get(row.orderId)||0;
      insert.run(store,date,row.orderId,index,JSON.stringify(row));
      lines.set(row.orderId,index+1);
    }
    db.exec('COMMIT');
  }catch(err){db.exec('ROLLBACK');throw err}
  const raw=db.prepare('SELECT payload FROM order_raw WHERE store=? AND day=? ORDER BY order_id,line').all(store,date);
  const paid=[];
  for(const record of raw){
    const row=JSON.parse(record.payload);
    if(row.status!=='paid')continue;
    paid.push({date,store,sku:String(row.sku).trim(),product_name:String(row.product_name||'').trim(),
      quantity:row.orders,cents:Math.round(row.gmv*100),orderId:row.orderId});
  }
  return {date,store,paid};
};
