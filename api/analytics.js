const crypto = require('crypto');
const { put, get } = require('@vercel/blob');
const STORE = 'nyxelle-analytics/usage.json';
const MAX_BYTES = 3 * 1024 * 1024;
function send(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body));}
function safeEqual(a,b){
  const left=Buffer.from(String(a||''));const right=Buffer.from(String(b||''));
  return left.length===right.length && crypto.timingSafeEqual(left,right);
}
async function readStore(){
  try{
    const result=await get(STORE,{access:'private'});
    if(!result||result.statusCode!==200||!result.stream)return {days:{},messages:0,visitorDetails:{}};
    const chunks=[];let size=0;
    for await(const chunk of result.stream){size+=chunk.length;if(size>MAX_BYTES)throw new Error('Analytics store too large.');chunks.push(Buffer.from(chunk));}
    const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!parsed.days)parsed.days={};
    if(!parsed.visitorDetails)parsed.visitorDetails={};
    return parsed;
  }catch(error){if(error.status===404||error.statusCode===404)return {days:{},messages:0,visitorDetails:{}};throw error;}
}
async function writeStore(data){
  await put(STORE,JSON.stringify(data),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'});
}
function dayKey(date){return date.toISOString().slice(0,10);}
function header(req,name){const value=req.headers[name];return Array.isArray(value)?value[0]:String(value||'');}
function decodeHeader(value){try{return decodeURIComponent(value);}catch{return value;}}
function parseAgent(ua,platform){
  const s=String(ua||'');
  let browser='Unknown';
  if(/Edg\//i.test(s))browser='Edge';
  else if(/OPR\//i.test(s))browser='Opera';
  else if(/CriOS\//i.test(s))browser='Chrome (iOS)';
  else if(/FxiOS\//i.test(s))browser='Firefox (iOS)';
  else if(/Chrome\//i.test(s))browser='Chrome';
  else if(/Firefox\//i.test(s))browser='Firefox';
  else if(/Safari\//i.test(s))browser='Safari';
  else if(/MSIE|Trident/i.test(s))browser='Internet Explorer';
  const os=/Android/i.test(s)?'Android':/(iPhone|iPad|iPod)/i.test(s)?'iOS':/Windows/i.test(s)?'Windows':/Mac OS X|Macintosh/i.test(s)?'macOS':/CrOS/i.test(s)?'ChromeOS':/Linux/i.test(s)?'Linux':platform||'Unknown';
  const device=/iPad|Tablet/i.test(s)?'Tablet':/Mobi|Android.*Mobile|iPhone/i.test(s)?'Mobile':'Desktop';
  const deviceName=/iPhone/i.test(s)?'iPhone':/iPad/i.test(s)?'iPad':/Samsung|SM-[A-Z0-9]+/i.test(s)?'Samsung device':/Pixel/i.test(s)?'Google Pixel':/Android/i.test(s)?'Android device':device;
  return {browser,os,device,deviceName};
}
function requestDetails(req,body,now){
  const ua=header(req,'user-agent');
  const agent=parseAgent(ua,String(body.platform||'').slice(0,80));
  const forwarded=header(req,'x-forwarded-for').split(',')[0].trim();
  const ip=(forwarded||header(req,'x-real-ip')||'Unknown').slice(0,64);
  const country=header(req,'x-vercel-ip-country')||'Unknown';
  const region=decodeHeader(header(req,'x-vercel-ip-country-region'));
  const city=decodeHeader(header(req,'x-vercel-ip-city'));
  const location=[city,region,country].filter((v,i,a)=>v&&v!=='Unknown'&&a.indexOf(v)===i).join(', ')||'Unknown';
  const referrer=String(body.referrer||'').slice(0,300);
  return {
    ip, country, region:region||'Unknown', city:city||'Unknown', location,
    ...agent, userAgent:ua.slice(0,300),
    screen:String(body.screen||'Unknown').slice(0,40),
    language:String(body.language||header(req,'accept-language').split(',')[0]||'Unknown').slice(0,40),
    timezone:String(body.timezone||'Unknown').slice(0,80),
    referrer:referrer||'Direct / unknown',
    firstSeen:now,lastSeen:now,visitCount:0,pageViews:0,totalDurationSeconds:0,
    sessions:[],lastSessionId:'',lastEvent:'visit'
  };
}
module.exports=async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, x-admin-code');
  res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
  if(req.method==='OPTIONS'){res.statusCode=204;return res.end();}
  if(req.method!=='POST')return send(res,405,{error:'Method not allowed'});
  try{
    const body=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});
    const today=dayKey(new Date());
    if(body.action==='track'){
      const clientId=String(body.clientId||'').slice(0,80);
      if(!/^[a-zA-Z0-9-]{12,80}$/.test(clientId))return send(res,400,{error:'Invalid analytics client.'});
      const event=String(body.event||'');
      if(!['visit','message','leave','heartbeat'].includes(event))return send(res,400,{error:'Invalid analytics event.'});
      const data=await readStore();
      if(!data.days||typeof data.days!=='object')data.days={};
      if(!data.days[today])data.days[today]={visitors:[],messages:0};
      const day=data.days[today];
      if(!Array.isArray(day.visitors))day.visitors=[];
      if(event==='visit'||event==='heartbeat'){
        if(!day.visitors.includes(clientId))day.visitors.push(clientId);
        const now=Date.now();
        const previous=data.visitorDetails[clientId]||requestDetails(req,body,now);
        if(event==='visit'){
          previous.visitCount=(Number(previous.visitCount)||0)+1;
          previous.pageViews=(Number(previous.pageViews)||0)+1;
          const sid=String(body.sessionId||'').slice(0,80);
          if(sid){
            previous.lastSessionId=sid;
            if(!Array.isArray(previous.sessions))previous.sessions=[];
            if(!previous.sessions.includes(sid))previous.sessions.push(sid);
            previous.sessions=previous.sessions.slice(-50);
          }
          const fresh=requestDetails(req,body,now);
          Object.assign(previous,{
            ip:fresh.ip,country:fresh.country,region:fresh.region,city:fresh.city,location:fresh.location,
            browser:fresh.browser,os:fresh.os,device:fresh.device,deviceName:fresh.deviceName,
            userAgent:fresh.userAgent,screen:fresh.screen,language:fresh.language,timezone:fresh.timezone,
            referrer:fresh.referrer,firstSeen:Number(previous.firstSeen)||now,lastSeen:now,lastEvent:'visit'
          });
        }else{previous.lastSeen=now;previous.lastEvent='heartbeat';}
        data.visitorDetails[clientId]=previous;
      }
      if(event==='leave'){
        const record=data.visitorDetails[clientId];
        if(record){
          const duration=Math.max(0,Math.min(43200,Number(body.durationSeconds)||0));
          record.totalDurationSeconds=(Number(record.totalDurationSeconds)||0)+duration;
          record.lastSeen=Date.now();record.lastEvent='left';
        }
      }
      if(event==='message'){
        day.messages=(Number(day.messages)||0)+1;
        data.messages=(Number(data.messages)||0)+1;
      }
      for(const key of Object.keys(data.days).sort().slice(0,-90))delete data.days[key];
      const cutoff=Date.now()-90*86400000;
      for(const [id,record] of Object.entries(data.visitorDetails)){
        if(Number(record.lastSeen||0)<cutoff)delete data.visitorDetails[id];
      }
      const ids=Object.keys(data.visitorDetails);
      if(ids.length>5000){
        ids.sort((a,b)=>(Number(data.visitorDetails[a].lastSeen)||0)-(Number(data.visitorDetails[b].lastSeen)||0));
        ids.slice(0,ids.length-5000).forEach(id=>delete data.visitorDetails[id]);
      }
      await writeStore(data);return send(res,200,{ok:true});
    }
    if(body.action==='dashboard'){
      const expected=process.env.NYXELLE_ADMIN_CODE||'';
      if(!expected||!safeEqual(req.headers['x-admin-code'],expected))return send(res,401,{error:'Invalid admin key.'});
      const data=await readStore();
      const keys=Object.keys(data.days||{}).sort();
      const allVisitors=new Set();const active=new Set();
      const cutoff=Date.now()-7*86400000;
      for(const key of keys){
        const ids=data.days[key]?.visitors||[];
        ids.forEach(id=>{allVisitors.add(id);if(new Date(key+'T00:00:00Z').getTime()>=cutoff)active.add(id);});
      }
      const recent=Array.from({length:7},(_,i)=>{
        const d=new Date();d.setUTCDate(d.getUTCDate()-(6-i));const key=dayKey(d);
        return {label:key.slice(5),visitors:(data.days[key]?.visitors||[]).length};
      });
      const visitors=Object.entries(data.visitorDetails||{}).map(([id,v])=>({
        visitorId:id,...v,isOnline:Number(v.lastSeen||0)>Date.now()-5*60*1000
      })).sort((a,b)=>(Number(b.lastSeen)||0)-(Number(a.lastSeen)||0)).slice(0,500);
      return send(res,200,{totalVisitors:allVisitors.size,todayVisitors:(data.days[today]?.visitors||[]).length,activeVisitors7d:active.size,totalMessages:Number(data.messages)||0,daily:recent,visitors});
    }
    return send(res,400,{error:'Unknown analytics action.'});
  }catch(error){console.error('Nyxelle analytics error:',error.message);return send(res,500,{error:'Analytics service unavailable.'});}
};
