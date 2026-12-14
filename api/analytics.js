const crypto = require('crypto');
const { put, get } = require('@vercel/blob');
const STORE = 'nyxelle-analytics/usage.json';
const CONFIG_STORE = 'nyxelle-analytics/config.json';
const MAX_BYTES = 3 * 1024 * 1024;
function send(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body));}
function safeEqual(a,b){
  const left=Buffer.from(String(a||''));const right=Buffer.from(String(b||''));
  return left.length===right.length && crypto.timingSafeEqual(left,right);
}
async function readStore(){
  try{
    const result=await get(STORE,{access:'private'});
    if(!result||result.statusCode!==200||!result.stream)return {days:{},messages:0,visitorDetails:{},clientAliases:{},securityEvents:[],config:{maintenance:false,announcement:'',geminiEnabled:true,openaiEnabled:true},moderation:{bans:{},warnings:{}},brainEvents:[],qualityEvents:[],errorEvents:[],loginHistory:[],modelUsage:{gemini:0,openai:0,errors:0,latencyTotal:0,requests:0}};
    const chunks=[];let size=0;
    for await(const chunk of result.stream){size+=chunk.length;if(size>MAX_BYTES)throw new Error('Analytics store too large.');chunks.push(Buffer.from(chunk));}
    const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!parsed.days)parsed.days={};
    if(!parsed.visitorDetails)parsed.visitorDetails={};
    if(!parsed.clientAliases)parsed.clientAliases={};
    if(!Array.isArray(parsed.securityEvents))parsed.securityEvents=[];
    if(!parsed.config)parsed.config={maintenance:false,announcement:''};
    if(!parsed.modelUsage)parsed.modelUsage={gemini:0,openai:0,errors:0,latencyTotal:0,requests:0};
    if(!parsed.moderation)parsed.moderation={bans:{},warnings:{}};if(!parsed.moderation.bans)parsed.moderation.bans={};if(!parsed.moderation.warnings)parsed.moderation.warnings={};
    for(const key of ['brainEvents','qualityEvents','errorEvents','loginHistory'])if(!Array.isArray(parsed[key]))parsed[key]=[];
    return parsed;
  }catch(error){if(error.status===404||error.statusCode===404)return {days:{},messages:0,visitorDetails:{},clientAliases:{},securityEvents:[],config:{maintenance:false,announcement:'',geminiEnabled:true,openaiEnabled:true},moderation:{bans:{},warnings:{}},brainEvents:[],qualityEvents:[],errorEvents:[],loginHistory:[],modelUsage:{gemini:0,openai:0,errors:0,latencyTotal:0,requests:0}};throw error;}
}
async function writeStore(data){
  await put(STORE,JSON.stringify(data),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'});
}
async function readConfig(fallback={}) {
  try {
    const result=await get(CONFIG_STORE,{access:'private'});
    if(!result||result.statusCode!==200||!result.stream)throw Object.assign(new Error('Config not found'),{statusCode:404});
    const chunks=[];
    for await(const chunk of result.stream)chunks.push(Buffer.from(chunk));
    const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return {maintenance:!!parsed.maintenance,announcement:String(parsed.announcement||'').slice(0,240),geminiEnabled:parsed.geminiEnabled!==false,openaiEnabled:parsed.openaiEnabled!==false};
  } catch(error) {
    if(error.status===404||error.statusCode===404)return {maintenance:!!fallback.maintenance,announcement:String(fallback.announcement||'').slice(0,240),geminiEnabled:fallback.geminiEnabled!==false,openaiEnabled:fallback.openaiEnabled!==false};
    throw error;
  }
}
async function writeConfig(config) {
  await put(CONFIG_STORE,JSON.stringify({maintenance:!!config.maintenance,announcement:String(config.announcement||'').slice(0,240),geminiEnabled:config.geminiEnabled!==false,openaiEnabled:config.openaiEnabled!==false}),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'});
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
  const screen=String(body.screen||'Unknown').slice(0,40);
  const timezone=String(body.timezone||'Unknown').slice(0,80);
  const deviceKey=crypto.createHash('sha256').update([ip,ua,screen,timezone].join('|')).digest('hex').slice(0,24);
  return {
    ip, country, region:region||'Unknown', city:city||'Unknown', location,
    ...agent, userAgent:ua.slice(0,300),
    screen,
    language:String(body.language||header(req,'accept-language').split(',')[0]||'Unknown').slice(0,40),
    timezone,deviceKey,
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
      if(!['visit','message','leave','heartbeat','usage','api_error','quality'].includes(event))return send(res,400,{error:'Invalid analytics event.'});
      const data=await readStore();
      if(!data.days||typeof data.days!=='object')data.days={};
      if(!data.days[today])data.days[today]={visitors:[],messages:0};
      const day=data.days[today];
      if(!Array.isArray(day.visitors))day.visitors=[];
      if(event==='visit'||event==='heartbeat'){
        const now=Date.now();
        let canonicalId=data.clientAliases[clientId]||clientId;
        if(event==='visit'){
          const fresh=requestDetails(req,body,now);
          // Merge repeat browser profiles only when IP, full user-agent, screen and timezone all match.
          // This is an approximate device grouping, not proof of a unique physical device.
          const matches=[];
          for(const [id,record] of Object.entries(data.visitorDetails)){
            if(!record.deviceKey&&record.ip&&record.userAgent){
              record.deviceKey=crypto.createHash('sha256').update([record.ip,record.userAgent,record.screen||'Unknown',record.timezone||'Unknown'].join('|')).digest('hex').slice(0,24);
            }
            if(record.deviceKey===fresh.deviceKey)matches.push([id,record]);
          }
          if(matches.length)canonicalId=matches[0][0];
          const previous=data.visitorDetails[canonicalId]||fresh;
          for(const [duplicateId,duplicate] of matches.slice(1)){
            previous.visitCount=(Number(previous.visitCount)||0)+(Number(duplicate.visitCount)||0);
            previous.pageViews=(Number(previous.pageViews)||0)+(Number(duplicate.pageViews)||0);
            previous.totalDurationSeconds=(Number(previous.totalDurationSeconds)||0)+(Number(duplicate.totalDurationSeconds)||0);
            previous.firstSeen=Math.min(Number(previous.firstSeen)||now,Number(duplicate.firstSeen)||now);
            previous.sessions=[...new Set([...(previous.sessions||[]),...(duplicate.sessions||[])])].slice(-50);
            data.clientAliases[duplicateId]=canonicalId;
            delete data.visitorDetails[duplicateId];
          }
          data.clientAliases[clientId]=canonicalId;
          previous.visitCount=(Number(previous.visitCount)||0)+1;
          previous.pageViews=(Number(previous.pageViews)||0)+1;
          const sid=String(body.sessionId||'').slice(0,80);
          if(sid){
            previous.lastSessionId=sid;
            if(!Array.isArray(previous.sessions))previous.sessions=[];
            if(!previous.sessions.includes(sid))previous.sessions.push(sid);
            previous.sessions=previous.sessions.slice(-50);
          }
          Object.assign(previous,{
            ip:fresh.ip,country:fresh.country,region:fresh.region,city:fresh.city,location:fresh.location,
            browser:fresh.browser,os:fresh.os,device:fresh.device,deviceName:fresh.deviceName,
            userAgent:fresh.userAgent,screen:fresh.screen,language:fresh.language,timezone:fresh.timezone,
            deviceKey:fresh.deviceKey,referrer:fresh.referrer,firstSeen:Number(previous.firstSeen)||now,lastSeen:now,lastEvent:'visit'
          });
          data.visitorDetails[canonicalId]=previous;
          data.loginHistory.unshift({time:now,visitorId:canonicalId,device:previous.deviceName||previous.device||'Unknown',browser:previous.browser||'Unknown',os:previous.os||'Unknown',ip:previous.ip||'Unknown',location:previous.location||'Unknown'});data.loginHistory=data.loginHistory.slice(0,300);
        }else{
          const previous=data.visitorDetails[canonicalId];
          if(previous){previous.lastSeen=now;previous.lastEvent='heartbeat';}
        }
        if(!day.visitors.includes(canonicalId))day.visitors.push(canonicalId);
      }
      if(event==='leave'){
        const canonicalId=data.clientAliases[clientId]||clientId;
        const record=data.visitorDetails[canonicalId];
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
      if(event==='usage'){
        const provider=String(body.provider||'').toLowerCase();if(provider==='gemini'||provider==='openai')data.modelUsage[provider]=(Number(data.modelUsage[provider])||0)+1;
        data.modelUsage.requests=(Number(data.modelUsage.requests)||0)+1;data.modelUsage.latencyTotal=(Number(data.modelUsage.latencyTotal)||0)+Math.max(0,Math.min(120000,Number(body.latencyMs)||0));
        data.brainEvents.unshift({time:Date.now(),provider:provider||'unknown',model:String(body.model||'unknown').slice(0,80),fallbackReason:String(body.fallbackReason||'').slice(0,240),latencyMs:Math.max(0,Math.min(120000,Number(body.latencyMs)||0))});data.brainEvents=data.brainEvents.slice(0,100);
      }
      if(event==='api_error'){data.modelUsage.errors=(Number(data.modelUsage.errors)||0)+1;data.errorEvents.unshift({time:Date.now(),type:'API error',message:String(body.message||'Request failed').slice(0,240),status:Number(body.status)||0});data.errorEvents=data.errorEvents.slice(0,150);data.qualityEvents.unshift({time:Date.now(),type:'Request failed',detail:String(body.message||'API request failed').slice(0,240)});data.qualityEvents=data.qualityEvents.slice(0,100);}
      if(event==='quality'){data.qualityEvents.unshift({time:Date.now(),type:String(body.type||'Quality signal').slice(0,60),detail:String(body.detail||'').slice(0,240)});data.qualityEvents=data.qualityEvents.slice(0,100);}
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
    if(body.action==='status'){
      const config=await readConfig({maintenance:false,announcement:''});
      return send(res,200,config);
    }
    if(body.action==='control'){
      const expected=process.env.NYXELLE_ADMIN_CODE||'';
      if(!expected||!safeEqual(req.headers['x-admin-code'],expected))return send(res,401,{error:'Invalid admin key.'});
      // Keep app controls isolated from analytics writes so tracking cannot block ON/OFF changes.
      const config=await readConfig({maintenance:false,announcement:''});
      if(typeof body.maintenance==='boolean')config.maintenance=body.maintenance;
      if(typeof body.announcement==='string')config.announcement=body.announcement.slice(0,240);
      if(typeof body.geminiEnabled==='boolean')config.geminiEnabled=body.geminiEnabled;if(typeof body.openaiEnabled==='boolean')config.openaiEnabled=body.openaiEnabled;
      if(!config.geminiEnabled&&!config.openaiEnabled)return send(res,400,{error:'At least one AI provider must remain enabled.'});
      await writeConfig(config);
      return send(res,200,{ok:true,config});
    }
    if(body.action==='manage'){
      const expected=process.env.NYXELLE_ADMIN_CODE||'';if(!expected||!safeEqual(req.headers['x-admin-code'],expected))return send(res,401,{error:'Invalid admin key.'});
      const data=await readStore();const clientId=String(body.clientId||'').slice(0,80);const action=String(body.operation||'');if(!/^[a-zA-Z0-9-]{12,80}$/.test(clientId))return send(res,400,{error:'Select a valid visitor ID.'});
      if(action==='ban')data.moderation.bans[clientId]={time:Date.now(),reason:String(body.reason||'Admin action').slice(0,180)};else if(action==='unban')delete data.moderation.bans[clientId];else if(action==='warn')data.moderation.warnings[clientId]={time:Date.now(),message:String(body.message||'Please follow the app guidelines.').slice(0,240)};else return send(res,400,{error:'Unknown admin operation.'});
      data.securityEvents.unshift({time:Date.now(),event:action==='ban'?'Visitor banned':action==='unban'?'Visitor unbanned':'Warning sent',visitorId:clientId,ip:'Admin action'});data.securityEvents=data.securityEvents.slice(0,200);await writeStore(data);return send(res,200,{ok:true,moderation:data.moderation});
    }
    if(body.action==='dashboard'){
      const expected=process.env.NYXELLE_ADMIN_CODE||'';
      if(!expected||!safeEqual(req.headers['x-admin-code'],expected)){
        const failed=await readStore();
        failed.securityEvents.unshift({time:Date.now(),event:'Failed admin login',ip:header(req,'x-forwarded-for').split(',')[0].trim()||'Unknown'});
        failed.securityEvents=failed.securityEvents.slice(0,200);
        await writeStore(failed);
        return send(res,401,{error:'Invalid admin key.'});
      }
      const data=await readStore();
      const config=await readConfig(data.config||{});
      data.securityEvents.unshift({time:Date.now(),event:'Admin dashboard login',ip:header(req,'x-forwarded-for').split(',')[0].trim()||'Unknown'});
      data.securityEvents=data.securityEvents.slice(0,200);
      await writeStore(data);
      const range=[7,30,90].includes(Number(body.range))?Number(body.range):7;
      const rangeStart=Date.now()-range*86400000;
      const keys=Object.keys(data.days||{}).sort().filter(key=>new Date(key+'T00:00:00Z').getTime()>=rangeStart);
      const allVisitors=new Set();const active=new Set();
      const cutoff=Date.now()-7*86400000;
      const canonical=id=>data.clientAliases?.[id]||id;
      for(const key of keys){
        const ids=[...new Set((data.days[key]?.visitors||[]).map(canonical))];
        ids.forEach(id=>{allVisitors.add(id);if(new Date(key+'T00:00:00Z').getTime()>=cutoff)active.add(id);});
      }
      const recent=Array.from({length:range},(_,i)=>{
        const d=new Date();d.setUTCDate(d.getUTCDate()-(range-1-i));const key=dayKey(d);
        return {label:key.slice(5),visitors:new Set((data.days[key]?.visitors||[]).map(canonical)).size};
      });
      const visitors=Object.entries(data.visitorDetails||{}).map(([id,v])=>({
        visitorId:id,...v,isOnline:Number(v.lastSeen||0)>Date.now()-5*60*1000
      })).sort((a,b)=>(Number(b.lastSeen)||0)-(Number(a.lastSeen)||0)).slice(0,500);
      const countBy=(keyFn)=>{const counts={};visitors.forEach(v=>{const k=keyFn(v)||'Unknown';counts[k]=(counts[k]||0)+1;});return Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([label,count])=>({label,count}));};
      const countries=countBy(v=>v.country);
      const sources=countBy(v=>{try{return new URL(v.referrer).hostname.replace(/^www\./,'');}catch{return v.referrer==='Direct / unknown'?'Direct':v.referrer;}});
      const devices=countBy(v=>v.deviceName||v.device);
      const recentSecurity=(data.securityEvents||[]).slice(0,20);
      const usage=data.modelUsage||{gemini:0,openai:0,errors:0,latencyTotal:0,requests:0};
      return send(res,200,{brainEvents:(data.brainEvents||[]).slice(0,30),qualityEvents:(data.qualityEvents||[]).slice(0,30),errorEvents:(data.errorEvents||[]).slice(0,50),loginHistory:(data.loginHistory||[]).slice(0,100),moderation:data.moderation||{bans:{},warnings:{}},totalVisitors:allVisitors.size,todayVisitors:new Set((data.days[today]?.visitors||[]).map(canonical)).size,activeVisitors7d:active.size,rangeDays:range,totalMessages:Number(data.messages)||0,daily:recent,visitors,countries,sources,devices,securityEvents:recentSecurity,modelUsage:{...usage,averageLatencyMs:usage.requests?Math.round(usage.latencyTotal/usage.requests):0},config,apiHealth:'Operational'});
    }
    return send(res,400,{error:'Unknown analytics action.'});
  }catch(error){console.error('Nyxelle analytics error:',error.message);return send(res,500,{error:'Analytics service unavailable.'});}
};
