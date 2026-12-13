const crypto = require('crypto');
const { put, get } = require('@vercel/blob');
const STORE = 'nyxelle-analytics/usage.json';
const MAX_BYTES = 3 * 1024 * 1024;
function send(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(body));}
function safeEqual(a,b){
  const left=Buffer.from(String(a||''));const right=Buffer.from(String(b||''));
  return left.length===right.length && crypto.timingSafeEqual(left,right);
}
async function readStore(){
  try{
    const result=await get(STORE,{access:'private'});
    if(!result||result.statusCode!==200||!result.stream)return {days:{},messages:0};
    const chunks=[];let size=0;
    for await(const chunk of result.stream){size+=chunk.length;if(size>MAX_BYTES)throw new Error('Analytics store too large.');chunks.push(Buffer.from(chunk));}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }catch(error){if(error.status===404||error.statusCode===404)return {days:{},messages:0};throw error;}
}
async function writeStore(data){
  await put(STORE,JSON.stringify(data),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'});
}
function dayKey(date){return date.toISOString().slice(0,10);}
module.exports=async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, x-admin-code');
  res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
  if(req.method==='OPTIONS'){res.statusCode=204;return res.end();}
  if(req.method!=='POST')return send(res,405,{error:'Method not allowed'});
  try{
    const body=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});
    const data=await readStore();
    const today=dayKey(new Date());
    if(body.action==='track'){
      const clientId=String(body.clientId||'').slice(0,80);
      if(!/^[a-zA-Z0-9-]{12,80}$/.test(clientId))return send(res,400,{error:'Invalid analytics client.'});
      if(!data.days||typeof data.days!=='object')data.days={};
      if(!data.days[today])data.days[today]={visitors:[],messages:0};
      const day=data.days[today];
      if(!Array.isArray(day.visitors))day.visitors=[];
      if(body.event==='visit'&&!day.visitors.includes(clientId))day.visitors.push(clientId);
      if(body.event==='message')day.messages=(Number(day.messages)||0)+1;
      data.messages=(Number(data.messages)||0)+(body.event==='message'?1:0);
      for(const key of Object.keys(data.days).sort().slice(0,-90))delete data.days[key];
      await writeStore(data);return send(res,200,{ok:true});
    }
    if(body.action==='dashboard'){
      const expected=process.env.NYXELLE_ADMIN_CODE||'';
      if(!expected||!safeEqual(req.headers['x-admin-code'],expected))return send(res,401,{error:'Invalid admin key.'});
      const keys=Object.keys(data.days||{}).sort();
      const allVisitors=new Set();const active=new Set();
      for(const key of keys){
        const ids=data.days[key]?.visitors||[];
        ids.forEach(id=>{allVisitors.add(id);if((Date.now()-new Date(key+'T00:00:00Z').getTime())<=7*86400000)active.add(id);});
      }
      const recent=Array.from({length:7},(_,i)=>{
        const d=new Date();d.setUTCDate(d.getUTCDate()-(6-i));const key=dayKey(d);
        return {label:key.slice(5),visitors:(data.days[key]?.visitors||[]).length};
      });
      return send(res,200,{totalVisitors:allVisitors.size,todayVisitors:(data.days[today]?.visitors||[]).length,activeVisitors7d:active.size,totalMessages:Number(data.messages)||0,daily:recent});
    }
    return send(res,400,{error:'Unknown analytics action.'});
  }catch(error){console.error('Nyxelle analytics error:',error.message);return send(res,500,{error:'Analytics service unavailable.'});}
};
