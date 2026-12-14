const BASE='https://devsharif-konthora-api.hf.space/api/v1';
const recentCreates=new Map();
function send(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(body));}
function bodyOf(req){return typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});}
function clientIp(req){return String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();}
function limited(req){const ip=clientIp(req),now=Date.now(),state=recentCreates.get(ip)||{start:now,count:0};if(now-state.start>60000){state.start=now;state.count=0;}state.count++;recentCreates.set(ip,state);if(recentCreates.size>3000)recentCreates.clear();return state.count>8;}
async function upstream(path,options={}){const response=await fetch(BASE+path,options);return response;}
module.exports=async(req,res)=>{
  const origin=req.headers.origin||'';
  if(origin&&origin===`https://${req.headers.host}`)res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
  if(req.method==='OPTIONS'){res.statusCode=204;return res.end();}
  if(req.method!=='POST')return send(res,405,{error:'Method not allowed'});
  let body;try{body=bodyOf(req);}catch{return send(res,400,{error:'Invalid request.'});}
  try{
    if(body.action==='create'){
      if(limited(req))return send(res,429,{error:'Voice test limit reached. Please wait a minute.'});
      const text=String(body.text||'').trim();
      if(!text||text.length>2000)return send(res,400,{error:'Voice text must be between 1 and 2000 characters.'});
      const voiceId=String(body.voiceId||'');
      if(voiceId!=='bn-BD-NabanitaNeural')return send(res,400,{error:'Only the Nabanita test voice is enabled.'});
      const response=await upstream('/tts/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,voiceId,engine:'edge',speed:Math.max(.75,Math.min(1.25,Number(body.speed)||.96)),outputFormat:'mp3',normalizeText:true})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)return send(res,response.status,{error:data.errorMessage||data.message||data.error||'Nabanita service is unavailable.'});
      return send(res,200,{jobId:data.jobId,accessToken:data.accessToken,status:data.status});
    }
    if(body.action==='status'||body.action==='audio'){
      const jobId=String(body.jobId||'');
      const token=String(body.accessToken||'');
      if(!/^[a-zA-Z0-9_-]{8,100}$/.test(jobId)||token.length<12||token.length>500)return send(res,400,{error:'Invalid voice job.'});
      const response=await upstream('/tts/jobs/'+encodeURIComponent(jobId)+(body.action==='audio'?'/audio':''),{headers:{Authorization:'Bearer '+token}});
      if(!response.ok){const data=await response.json().catch(()=>({}));return send(res,response.status,{error:data.errorMessage||data.message||data.error||'Voice job request failed.'});}
      if(body.action==='status')return send(res,200,await response.json());
      res.statusCode=200;res.setHeader('Content-Type',response.headers.get('content-type')||'audio/mpeg');res.setHeader('Cache-Control','no-store');
      const bytes=Buffer.from(await response.arrayBuffer());return res.end(bytes);
    }
    return send(res,400,{error:'Unknown voice action.'});
  }catch(error){console.error('Nabanita voice error:',error.message);return send(res,502,{error:'Nabanita voice service is temporarily unavailable.'});}
};