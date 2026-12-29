'use strict'
// Read-only Streamable HTTP capability discovery. Only explicit quota verification, no retries.
async function discover(post,verifyQuota=false){
 const ver='2025-06-18'
 let seq=0
 async function rpc(method,params){
 const notification=method==='notifications/initialized'
 const msg={jsonrpc:'2.0',method,params}
 if(!notification)msg.id=++seq
 const answer=await post(msg)
 if(notification)return
 if(answer?.id!==msg.id||answer.jsonrpc!=='2.0'||answer.error||!answer.result)throw Error('MCP 响应无效或请求被拒绝')
 return answer.result
 }
 const hello=await rpc('initialize',{protocolVersion:ver,capabilities:{},clientInfo:{name:'ERP4877',version:'1.0'}})
 if(![ver,'2025-03-26','2025-11-25'].includes(hello.protocolVersion)||!hello.capabilities?.tools)throw Error('版本不支持或没有开放工具发现')
 await rpc('notifications/initialized',{})
 const tools=[],seen=new Set()
 let cursor
 do{
 const page=await rpc('tools/list',cursor?{cursor}:{})
 if(!Array.isArray(page.tools))throw Error('工具清单格式错误')
 for(const t of page.tools)if(typeof t.name==='string')tools.push({name:t.name,fields:Object.keys(t.inputSchema?.properties||{}),required:t.inputSchema?.required||[]})
 cursor=page.nextCursor
 if(cursor&&(seen.has(cursor)||seen.size>=9))throw Error('工具清单分页异常')
 seen.add(cursor)
 }while(cursor)
 const result={version:hello.protocolVersion,tools}
 if(verifyQuota){
 const tool=tools.find(t=>t.name==='get_my_quota_status')
 if(!tool||tool.required.length)throw Error('未发现可直接调用的额度查询工具')
 const answer=await rpc('tools/call',{name:tool.name,arguments:{}})
 if(answer.isError)throw Error('额度查询被拒绝')
 let quota=answer.structuredContent??answer.content?.find(c=>c.type==='text')?.text
 if(typeof quota==='string'){try{quota=JSON.parse(quota)}catch{}}
 if(quota==null||quota===''||quota.error||quota.success===false||Number(quota.errcode)>0||Number(quota.code)>=400)throw Error('额度返回为空或业务验证失败')
 result.quota=quota
 }
 return result
}
function transport(endpoint,token,request,timeout=12000){
 const url=new URL(endpoint)
 if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('需使用已核实的 HTTPS 服务地址')
 let session,version
 return async msg=>{
 const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream'}
 if(token)headers['X-API-Key']=token
 if(session)headers['MCP-Session-Id']=session
 if(version)headers['MCP-Protocol-Version']=version
 const res=await request(url,{method:'POST',headers,redirect:'error',body:JSON.stringify(msg),signal:AbortSignal.timeout(timeout)})
 if(!res.ok)throw Error('MCP HTTP '+res.status)
 if(msg.id===undefined){await res.body?.cancel();return}
 if(msg.method==='initialize')session=res.headers.get('mcp-session-id')
 let response
 if(res.headers.get('content-type')?.includes('text/event-stream')){
 let buf='',size=0
 outer:for await(const part of res.body.pipeThrough(new TextDecoderStream())){
 size+=part.length
 if(size>2000000)throw Error('响应过大')
 buf+=part
 const events=buf.split(/\r?\n\r?\n/);buf=events.pop()
 for(const event of events){
 const data=event.split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5)).join('\n')
 if(!data)continue
 const value=JSON.parse(data)
 if(value.id===msg.id){response=value;break outer}
 }
 }
 }else response=await res.json()
 if(msg.method==='initialize')version=response?.result?.protocolVersion
 return response
 }
}
module.exports={discover,transport}
