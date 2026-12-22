// Mount only on the loopback preview server. Keep the SQLite file outside docs.
module.exports = function journal(db, origin) {
  db.exec('CREATE TABLE IF NOT EXISTS ad_journal (field TEXT, id TEXT, revision INTEGER, payload TEXT NOT NULL, PRIMARY KEY(field,id))');
  const all=db.prepare('SELECT payload FROM ad_journal ORDER BY rowid DESC');
  const add=db.prepare('INSERT OR IGNORE INTO ad_journal VALUES(?,?,1,?)');
  const edit=db.prepare('UPDATE ad_journal SET revision=revision+1,payload=? WHERE field=? AND id=? AND revision=?');
  return async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json');
    const fail=code=>{res.statusCode=code;res.end('{}')};
    if(req.headers.host!==new URL(origin).host || req.headers['sec-fetch-site']!=='same-origin')return fail(403);
    try{
      if(req.method==='GET')return res.end(JSON.stringify(all.all().map(r=>JSON.parse(r.payload))));
      if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return fail(403);
      let raw='';
      req.setEncoding('utf8');
      for await(const chunk of req){raw+=chunk;if(raw.length>65536)return fail(413)}
      const {item,migrate}=JSON.parse(raw);
      const {field,id,keys,body,revision=0}=item;
      if(!['problem','action','note'].includes(field)||typeof id!=='string'||!id||!Array.isArray(keys)||!keys.length||
        !keys.every(k=>JSON.parse(k)[0]==='跨境1店')||typeof body!=='string'||!body.trim()||body.length>3000||
        !Number.isSafeInteger(revision)||revision<0||!Number.isFinite(item.created))return fail(400);
      const data=JSON.stringify({...item,revision:revision+1});
      const saved=revision?edit.run(data,field,id,revision):add.run(field,id,data);
      if(!saved.changes && !(migrate&&!revision))return fail(409);
      res.end(data);
    }catch{fail(400)}
  };
};
