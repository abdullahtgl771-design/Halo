const $ = id => document.getElementById(id);
const LS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const SV = (k, v) => localStorage.setItem(k, JSON.stringify(v));
// Personal feature values use the same JSON storage format with the Nyxelle key prefix.
const personalLS = (k, d) => LS('nyxelle_' + k, d);
const BACKEND_URL = window.location.origin;
const isAdminPortal=new URLSearchParams(window.location.search).get('admin')==='1';
// Admin dashboard state must exist before any startup callbacks can reference it.
let adminVisitorRecords=[];
let adminSelectedVisitorId='';
let appControls={maintenance:false,announcement:''};
if(isAdminPortal){
  document.body.classList.add('admin-portal-mode');
  const portal=document.getElementById('adminPortal');if(portal)portal.hidden=false;
  const login=document.getElementById('adminLogin');
  if(login)login.addEventListener('click',()=>loadAdminAnalytics());
  const keyInput=document.getElementById('adminCode');
  if(keyInput)keyInput.addEventListener('keydown',event=>{if(event.key==='Enter')loadAdminAnalytics();});
  window.addEventListener('error',event=>{const status=document.getElementById('adminStatus');if(status&&status.textContent==='Dashboard is locked.')status.textContent='Admin page error: '+(event.message||'Please refresh and try again.');});
}
let cfg = LS('ai_cfg', { base: BACKEND_URL, token: '' });
cfg.base = BACKEND_URL; SV('ai_cfg', cfg);
let sessions = LS('nyxelle_sessions', []);
let history = LS('ai_history', []);
let tasks = LS('ai_tasks', []);
let busy = false, activeSessionId = null, chatStarted = false, pendingAttachment = null;
let prefs = LS('nyxelle_prefs', {theme:'purple',language:'auto',vibe:'all',chatSize:'medium',background:'',profile:'',affection:50});
if(prefs.theme==='aurora')prefs.theme='purple';
if(!['light','dark','purple'].includes(prefs.theme))prefs.theme='purple';
if(!['small','medium','large'].includes(prefs.chatSize)) prefs.chatSize='medium';
if(!prefs.vibe) prefs.vibe='all';
renderConversationStreak();
function applyPrefs(){
  if(prefs.theme==='aurora')prefs.theme='purple';
  if(!['light','dark','purple'].includes(prefs.theme))prefs.theme='purple';
  ['--pri','--wallpaper-accent','--bg','--card','--line'].forEach(name=>document.documentElement.style.removeProperty(name));
  document.documentElement.dataset.theme=prefs.theme;
  ['theme','language','vibe','chatSize'].forEach(k=>{if($(k))$(k).value=prefs[k]||({theme:'purple',language:'auto',vibe:'all',chatSize:'medium'}[k]);});
  document.documentElement.dataset.chatSize=prefs.chatSize||'medium';
  document.body.style.setProperty('--wallpaper-image', prefs.background ? 'url("' + prefs.background + '")' : 'url("bg.jpg")');
  document.body.classList.toggle('custom-wallpaper', !!prefs.background);
  $('orb').style.backgroundImage = prefs.profile ? 'url("' + prefs.profile + '")' : '';
  $('orb').classList.toggle('has-profile', !!prefs.profile);
  if(prefs.accent&&prefs.theme==='purple') setAccent(prefs.accent);
}
function setAccent(color){
  const root=document.documentElement;
  root.style.setProperty('--pri',color);
  root.style.setProperty('--wallpaper-accent',color);
  // Material-You-like palette derived from the wallpaper's dominant color.
  root.style.setProperty('--bg', 'color-mix(in srgb, '+color+' 22%, #0d0716)');
  root.style.setProperty('--card', 'color-mix(in srgb, '+color+' 17%, #1a1028)');
  root.style.setProperty('--line', 'color-mix(in srgb, '+color+' 34%, #3a2658)');
}
function savePrefs(){
  prefs={...prefs,theme:$('theme').value,language:$('language').value,vibe:$('vibe').value,chatSize:$('chatSize').value};
  SV('nyxelle_prefs',prefs);applyPrefs();scheduleBackup();
}
function readImage(file, callback){
  if(!file || !file.type.startsWith('image/')) return;
  if(file.size > 15*1024*1024){alert('Please choose an image under 15 MB.');return;}
  const reader=new FileReader();
  reader.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      const sample=document.createElement('canvas');sample.width=48;sample.height=48;
      const sctx=sample.getContext('2d',{willReadFrequently:true});sctx.drawImage(img,0,0,48,48);
      const data=sctx.getImageData(0,0,48,48).data;let r=0,g=0,b=0,n=0;
      for(let i=0;i<data.length;i+=16){if(data[i+3]<180)continue;r+=data[i];g+=data[i+1];b+=data[i+2];n++;}
      if(n){r=Math.round(r/n);g=Math.round(g/n);b=Math.round(b/n);}
      const accent='rgb('+Math.round(r*.78)+','+Math.round(g*.78)+','+Math.round(b*.78)+')';
      const scale=Math.min(1,1280/Math.max(img.width,img.height));
      const out=document.createElement('canvas');out.width=Math.max(1,Math.round(img.width*scale));out.height=Math.max(1,Math.round(img.height*scale));
      out.getContext('2d').drawImage(img,0,0,out.width,out.height);
      callback(out.toDataURL('image/jpeg',.82),accent);
    };
    img.src=reader.result;
  };
  reader.readAsDataURL(file);
}
if($('changebg'))$('changebg').onclick=()=>$('bgfile')?.click();
if($('changepfp'))$('changepfp').onclick=()=>$('pfpfile')?.click();
if($('bgfile'))$('bgfile').onchange=e=>readImage(e.target.files[0],(data,accent)=>{prefs.background=data;prefs.accent=accent;SV('nyxelle_prefs',prefs);applyPrefs();e.target.value='';});
if($('pfpfile'))$('pfpfile').onchange=e=>readImage(e.target.files[0],data=>{prefs.profile=data;SV('nyxelle_prefs',prefs);applyPrefs();e.target.value='';});
if($('resetbg'))$('resetbg').onclick=()=>{prefs.background='';prefs.accent='';SV('nyxelle_prefs',prefs);['--pri','--wallpaper-accent','--bg','--card','--line'].forEach(v=>document.documentElement.style.removeProperty(v));applyPrefs();};
if($('resetpfp'))$('resetpfp').onclick=()=>{prefs.profile='';SV('nyxelle_prefs',prefs);applyPrefs();};
const api = (p, o = {}) => fetch((cfg.base || '') + p, { ...o, headers: { 'Content-Type': 'application/json', 'x-token': cfg.token || '' } });
const analyticsIdKey='nyxelle_analytics_id';
let analyticsClientId=localStorage.getItem(analyticsIdKey);
if(!analyticsClientId){analyticsClientId=(crypto.randomUUID?crypto.randomUUID():makeId());localStorage.setItem(analyticsIdKey,analyticsClientId);}
let analyticsSessionId=sessionStorage.getItem('nyxelle_analytics_session');
if(!analyticsSessionId){analyticsSessionId=(crypto.randomUUID?crypto.randomUUID():makeId());sessionStorage.setItem('nyxelle_analytics_session',analyticsSessionId);}
const analyticsStartedAt=Date.now();
function analyticsMetadata(){
  let referrer='Direct';
  try{if(document.referrer){const u=new URL(document.referrer);referrer=u.origin+u.pathname;}}catch{}
  return {
    sessionId:analyticsSessionId,
    screen:window.screen?window.screen.width+' × '+window.screen.height:'Unknown',
    language:navigator.language||'Unknown',
    timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Unknown',
    platform:navigator.userAgentData?.platform||navigator.platform||'Unknown',
    referrer
  };
}
function trackNyxelle(event,extra={}){
  const payload={action:'track',event,clientId:analyticsClientId,...(event==='visit'||event==='heartbeat'?analyticsMetadata():{}),...extra};
  fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:event==='leave'}).catch(()=>{});
}
window.addEventListener('pagehide',()=>trackNyxelle('leave',{durationSeconds:Math.round((Date.now()-analyticsStartedAt)/1000)}));
setInterval(()=>{if(!document.hidden)trackNyxelle('heartbeat');},60000);
const chat = $('chat'), input = $('input');
chat.addEventListener('scroll',()=>{
  const progress=Math.min(1,chat.scrollTop/520);
  const hue=Math.round(270+progress*52);
  const alpha=(.22+progress*.16).toFixed(2);
  document.documentElement.style.setProperty('--glass-tint','hsla('+hue+',58%,22%,'+alpha+')');
  document.documentElement.style.setProperty('--glass-blur',(24+Math.round(progress*10))+'px');
});
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const titleFor = h => (h.find(x => x.role === 'user')?.parts?.[0]?.text || 'New conversation').slice(0,42);
const setSt = s => {
  const orb=$('orb');
  ['idle','think','listen','speak'].forEach(x=>orb.classList.remove(x));
  orb.classList.add(s);
  // Keep the user's profile photo class when the assistant status changes.
  orb.classList.toggle('has-profile',!!prefs.profile);
  $('st').textContent = { idle: 'Online', think: 'Thinking…', listen: 'Listening…', speak: 'Speaking…' }[s];
};
function add(text, cls, attachmentName, attachmentPreview) {
  document.body.classList.add('chat-active');
  const d = document.createElement('div'); d.className = 'msg ' + cls;
  d.textContent = text;
  if (attachmentName) { const fileTag=document.createElement('div'); fileTag.className='message-attachment'; fileTag.textContent=attachmentName; d.appendChild(fileTag); }
  if (attachmentPreview) {
    const media=document.createElement(attachmentPreview.mimeType?.startsWith('video/')?'video':'img');
    media.className='message-media'; media.src=attachmentPreview.url;
    if(media.tagName==='VIDEO'){media.controls=true;media.playsInline=true;media.preload='metadata';}
    else media.alt=attachmentName||'Attached image preview';
    d.appendChild(media);
  }
  if (cls === 'bot' || cls.startsWith('bot ')) {
    const row = document.createElement('div'); row.className = 'bot-message-row';
    const avatar = document.createElement('div'); avatar.className = 'bot-message-avatar';
    if (prefs.profile) {
      const pic = document.createElement('img'); pic.src = prefs.profile; pic.alt = 'Nyxelle'; avatar.appendChild(pic);
    } else { avatar.textContent = ' '; }
    row.appendChild(avatar); row.appendChild(d); chat.appendChild(row);
  } else { chat.appendChild(d); }
  chat.scrollTop = chat.scrollHeight; return d;
}
function archiveCurrent() {
  if (!history.length) return;
  const id = activeSessionId || makeId();
  const existing = sessions.findIndex(s => s.id === id);
  const item = { id, title: titleFor(history), updatedAt: Math.max(Date.now(), (Number(sessions[existing]?.updatedAt)||0)+1), messages: history };
  if (existing >= 0) sessions[existing] = item; else sessions.unshift(item);
  sessions = sessions.slice(0,80); SV('nyxelle_sessions', sessions); scheduleBackup();
}
function renderHistory() {
  const list = $('historylist'); list.innerHTML = '';
  const query=($('historysearch')?.value||'').trim().toLowerCase();
  sessions.slice().sort((a,b) => b.updatedAt-a.updatedAt).filter(session => (session.title||'New conversation').toLowerCase().includes(query)).forEach(session => {
    const li = document.createElement('li');
    const open = document.createElement('button'); open.className = 'history-item'; open.classList.toggle('active', session.id === activeSessionId); open.textContent = session.title || 'New conversation';
    open.onclick = () => { if(session.id !== activeSessionId) archiveCurrent(); const latest=sessions.find(s=>s.id===session.id)||session; history = latest.messages || []; chatStarted=history.length>0; activeSessionId = session.id; SV('ai_history', history); renderChat(); renderHistory(); if (innerWidth <= 800) $('side').classList.remove('open'); };
    const rename = document.createElement('button'); rename.className='history-action'; rename.textContent='✎'; rename.title='Rename chat'; rename.onclick=()=>{const name=prompt('Rename conversation',session.title||'New conversation');if(name&&name.trim()){session.title=name.trim().slice(0,55);SV('nyxelle_sessions',sessions);scheduleBackup();renderHistory();}};
    const del = document.createElement('button'); del.className = 'history-delete'; del.textContent = '×'; del.title = 'Delete chat';
    del.onclick = e => { e.stopPropagation(); sessions = sessions.filter(s => s.id !== session.id); SV('nyxelle_sessions', sessions); scheduleBackup(); renderHistory(); };
    li.append(open, rename, del); list.appendChild(li);
  });
}
function recordConversationStreak(){
  const today=new Date().toLocaleDateString('en-CA');
  const data=LS('nyxelle_conversation_streak',{lastDate:'',current:0,best:0});
  if(data.lastDate===today)return data;
  const yesterday=new Date(Date.now()-86400000).toLocaleDateString('en-CA');
  data.current=data.lastDate===yesterday?(Number(data.current)||0)+1:1;
  data.best=Math.max(Number(data.best)||0,data.current);data.lastDate=today;
  SV('nyxelle_conversation_streak',data);
  if($('streakCount'))$('streakCount').textContent=data.current+' day'+(data.current===1?'':'s')+' streak';
  if($('streakBest'))$('streakBest').textContent='Best: '+data.best+' day'+(data.best===1?'':'s');
  return data;
}
function renderConversationStreak(){
  const data=LS('nyxelle_conversation_streak',{lastDate:'',current:0,best:0});
  const today=new Date().toLocaleDateString('en-CA'),yesterday=new Date(Date.now()-86400000).toLocaleDateString('en-CA');
  const current=data.lastDate===today||data.lastDate===yesterday?(Number(data.current)||0):0;
  if($('streakCount'))$('streakCount').textContent=current+' day'+(current===1?'':'s')+' streak';
  if($('streakBest'))$('streakBest').textContent='Best: '+(Number(data.best)||0)+' day'+((Number(data.best)||0)===1?'':'s');
}
const streakTrigger=$('streakHomeTrigger'),streakPopover=$('streakHomePopover');
if(streakTrigger&&streakPopover){
  const positionStreakPopover=()=>{
    const triggerRect=streakTrigger.getBoundingClientRect();
    const composerRect=$('composer')?.getBoundingClientRect();
    const width=Math.min(320,window.innerWidth-36);
    streakPopover.style.position='fixed';
    streakPopover.style.width=width+'px';
    streakPopover.style.maxWidth='calc(100vw - 36px)';
    streakPopover.style.left='0';
    streakPopover.style.right='0';
    streakPopover.style.marginLeft='auto';
    streakPopover.style.marginRight='auto';
    streakPopover.style.bottom=Math.max(96,window.innerHeight-(composerRect?.top||triggerRect.top)+8)+'px';
    streakPopover.style.top='auto';
    streakPopover.style.transform='translateY(10px) scale(.96)';
    streakPopover.style.transformOrigin='50% 100%';
  };
  document.body.appendChild(streakPopover);
  streakTrigger.addEventListener('click',()=>{
    const open=!streakPopover.classList.contains('is-open');
    if(open){positionStreakPopover();renderConversationStreak();}
    streakPopover.classList.toggle('is-open',open);
    streakPopover.setAttribute('aria-hidden',String(!open));
    streakTrigger.setAttribute('aria-expanded',String(open));
  });
  window.addEventListener('resize',()=>{if(streakPopover.classList.contains('is-open'))positionStreakPopover();});
  window.addEventListener('scroll',()=>{if(streakPopover.classList.contains('is-open'))positionStreakPopover();},true);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&streakPopover.classList.contains('is-open')){
      streakPopover.classList.remove('is-open');
      streakPopover.setAttribute('aria-hidden','true');
      streakTrigger.setAttribute('aria-expanded','false');
    }
  });
}
function renderChat() {
  chat.innerHTML = '';
  document.body.classList.toggle('chat-active', chatStarted);
  if (!chatStarted) return; // Welcome title and artwork are part of the supplied HTML/CSS.
  history.forEach(h => add(h.parts?.[0]?.text || '', h.role === 'user' ? 'user' : 'bot', h.parts?.find(p=>p.fileAttachment||p.fileReference)?.fileAttachment?.name || h.parts?.find(p=>p.fileReference)?.fileReference?.name));
}
function startNewChat() {
  archiveCurrent(); history = []; chatStarted=false; activeSessionId = makeId(); SV('ai_history', []);
  renderChat(); renderHistory(); input.focus();
  $('set').hidden=true; $('historylist').parentElement.hidden=false; $('historysearch').parentElement.hidden=false; $('side').classList.remove('settings-open');
  if (innerWidth <= 800) $('side').classList.remove('open');
}

const RECOVERY_KEY='nyxelle_recovery_code';
let backupTimer=null, backupBusy=false;
function setBackupStatus(message,isError=false){
  const el=$('backupStatus'); if(!el)return;
  el.textContent=message; el.dataset.state=isError?'error':'ok';
}
function normalizeRecoveryCode(value){
  return String(value||'').toUpperCase().replace(/[^A-F0-9]/g,'');
}
function displayRecoveryCode(value){
  const clean=normalizeRecoveryCode(value);
  return clean.length===32 ? 'NX-'+clean.match(/.{1,4}/g).join('-') : '';
}
async function backupRequest(payload){
  const response=await fetch(BACKEND_URL+'/api/backup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(result.error||'Backup request failed ('+response.status+').');
  return result;
}
function getPersonalSnapshot(){
  return {
    mood:personalLS('mood_checkin',null),
    relationshipMemory:personalLS('relationship_memory',[]),
    relationshipMemoryUpdatedAt:Number(LS('nyxelle_relationship_memory_updated',0))||0,
    journal:personalLS('private_journal',''),
    journalUpdatedAt:Number(LS('nyxelle_private_journal_updated',0))||0,
    affection:Number(prefs.affection??50),
    affectionUpdatedAt:Number(LS('nyxelle_affection_updated',0))||0
  };
}
function mergePersonalSnapshot(remote={},local=getPersonalSnapshot()){
  const remoteMood=remote.mood||null,localMood=local.mood||null;
  const mood=(Number(remoteMood?.savedAt)||0)>(Number(localMood?.savedAt)||0)?remoteMood:localMood;
  const remoteMemoryAt=Number(remote.relationshipMemoryUpdatedAt)||0;
  const localMemoryAt=Number(local.relationshipMemoryUpdatedAt)||0;
  const memorySource=remoteMemoryAt>localMemoryAt?remote.relationshipMemory:local.relationshipMemory;
  const memories=Array.isArray(memorySource)?memorySource.slice(-60):[];
  const journalRemoteAt=Number(remote.journalUpdatedAt)||0;
  const journalLocalAt=Number(local.journalUpdatedAt)||0;
  const useRemoteJournal=journalRemoteAt>journalLocalAt;
  const useRemoteAffection=(Number(remote.affectionUpdatedAt)||0)>(Number(local.affectionUpdatedAt)||0);
  return {
    mood,
    relationshipMemory:memories,
    relationshipMemoryUpdatedAt:Math.max(remoteMemoryAt,localMemoryAt),
    journal:useRemoteJournal?String(remote.journal||''):String(local.journal||''),
    journalUpdatedAt:Math.max(journalRemoteAt,journalLocalAt),
    affection:useRemoteAffection?Number(remote.affection??50):Number(local.affection??50),
    affectionUpdatedAt:Math.max(Number(remote.affectionUpdatedAt)||0,Number(local.affectionUpdatedAt)||0)
  };
}
function applyPersonalSnapshot(data){
  if(!data)return;
  if(data.mood)SV('nyxelle_mood_checkin',data.mood);
  SV('nyxelle_relationship_memory',Array.isArray(data.relationshipMemory)?data.relationshipMemory.slice(-60):[]);
  SV('nyxelle_relationship_memory_updated',Number(data.relationshipMemoryUpdatedAt)||0);
  SV('nyxelle_private_journal',String(data.journal||''));
  SV('nyxelle_private_journal_updated',Number(data.journalUpdatedAt)||0);
  prefs={...prefs,affection:Math.max(0,Math.min(100,Number(data.affection??prefs.affection??50)))};
  SV('nyxelle_prefs',prefs);
  SV('nyxelle_affection_updated',Number(data.affectionUpdatedAt)||0);
  if($('moodToday'))$('moodToday').value=data.mood?.mood||'';
  if($('moodNote'))$('moodNote').value=data.mood?.note||'';
  if($('privateJournal'))$('privateJournal').value=String(data.journal||'');
  if($('affectionLevel'))$('affectionLevel').value=prefs.affection;
  setAffectionLabel();
  renderRelationshipMemories();
}
function makeBackupSnapshot(){
  const copy=sessions.slice(0,80).map(s=>({...s,messages:(s.messages||[]).slice(-160)}));
  const snapshot={version:2,sessions:copy,personal:getPersonalSnapshot(),savedAt:Date.now()};
  const maxBytes=3.25*1024*1024;
  while(copy.length && new TextEncoder().encode(JSON.stringify(snapshot)).length>maxBytes) copy.pop();
  return snapshot;
}
function mergeCloudSessions(remote, local){
  const byId=new Map();
  [...(remote||[]),...(local||[])].forEach(item=>{
    if(!item||!item.id)return;
    const previous=byId.get(item.id);
    const itemTime=Number(item.updatedAt)||0;
    const previousTime=Number(previous?.updatedAt)||0;
    if(!previous || itemTime>previousTime || (itemTime===previousTime && (item.messages||[]).length>(previous.messages||[]).length)) byId.set(item.id,item);
  });
  return [...byId.values()].sort((a,b)=>(Number(b.updatedAt)||0)-(Number(a.updatedAt)||0)).slice(0,80);
}
async function uploadBackup(){
  const code=localStorage.getItem(RECOVERY_KEY);
  if(!code)return;
  if(backupBusy){backupTimer=setTimeout(uploadBackup,1800);return;}
  backupBusy=true;
  try{
    let remoteSessions=[];
    try{
      const remote=await backupRequest({action:'restore',recoveryCode:code});
      remoteSessions=remote.data||{};
    }catch(error){
      if(!String(error.message).includes('No backup was found')) throw error;
    }
    const remoteSnapshot=remoteSessions && !Array.isArray(remoteSessions) ? remoteSessions : null;
    const remoteList=Array.isArray(remoteSessions)?remoteSessions:(Array.isArray(remoteSnapshot?.sessions)?remoteSnapshot.sessions:[]);
    const previousActive=sessions.find(s=>s.id===activeSessionId);
    const merged=mergeCloudSessions(remoteList,sessions);
    const changed=JSON.stringify(merged)!==JSON.stringify(sessions);
    sessions=merged;
    if(changed){SV('nyxelle_sessions',sessions);renderHistory();}
    const syncedActive=sessions.find(s=>s.id===activeSessionId);
    if(previousActive && syncedActive && Number(syncedActive.updatedAt)>Number(previousActive.updatedAt) && JSON.stringify(syncedActive.messages)!==JSON.stringify(history)){
      history=syncedActive.messages||[]; chatStarted=history.length>0; SV('ai_history',history); renderChat();
    }
    const remotePersonal=remoteSnapshot?.personal||{};
    const mergedPersonal=mergePersonalSnapshot(remotePersonal,getPersonalSnapshot());
    const personalChanged=JSON.stringify(mergedPersonal)!==JSON.stringify(getPersonalSnapshot());
    if(personalChanged)applyPersonalSnapshot(mergedPersonal);
    const data=makeBackupSnapshot();
    await backupRequest({action:'save',recoveryCode:code,data});
    setBackupStatus('Synced with your other browsers.');
  }catch(error){setBackupStatus(error.message||'Cloud sync could not be completed.',true);}
  finally{backupBusy=false;}
}
function scheduleBackup(){
  if(!localStorage.getItem(RECOVERY_KEY))return;
  clearTimeout(backupTimer);backupTimer=setTimeout(uploadBackup,1400);
}
async function initializeBackup(){
  try{
    let code=localStorage.getItem(RECOVERY_KEY);
    if(!code){
      const result=await backupRequest({action:'create',data:makeBackupSnapshot()});
      code=result.recoveryCode;
      localStorage.setItem(RECOVERY_KEY,code);
    }
    $('recoveryCode').value=displayRecoveryCode(code);
    await uploadBackup();
  }catch(error){
    setBackupStatus(error.message||'Cloud sync is temporarily unavailable.',true);
  }
}
$('copyRecoveryCode').onclick=async()=>{
  const code=$('recoveryCode').value;
  if(!code)return setBackupStatus('Your recovery code is not ready yet.',true);
  try{await navigator.clipboard.writeText(code);setBackupStatus('Recovery code copied. Keep it somewhere safe.');}
  catch{const field=$('recoveryCode');field.focus();field.select();setBackupStatus('Select and copy your recovery code manually.');}
};
$('backupNow').onclick=async()=>{
  $('backupNow').disabled=true;setBackupStatus('Backing up your chats…');
  if(!localStorage.getItem(RECOVERY_KEY)) await initializeBackup(); else await uploadBackup();$('backupNow').disabled=false;
};
$('restoreBackup').onclick=async()=>{
  const code=normalizeRecoveryCode($('restoreCode').value);
  if(code.length!==32){setBackupStatus('Enter a valid recovery code.',true);return;}
  $('restoreBackup').disabled=true;setBackupStatus('Restoring your chat history…');
  try{
    const result=await backupRequest({action:'restore',recoveryCode:code});
    const restored=result.data||{};
    sessions=mergeCloudSessions(Array.isArray(restored.sessions)?restored.sessions:[],sessions);
    if(restored.personal)applyPersonalSnapshot(mergePersonalSnapshot(restored.personal,getPersonalSnapshot()));
    history=[];activeSessionId=null;chatStarted=false;
    localStorage.setItem(RECOVERY_KEY,code);
    SV('nyxelle_sessions',sessions);SV('ai_history',[]);
    renderHistory();renderChat();$('recoveryCode').value=displayRecoveryCode(code);
    $('restoreCode').value='';
    setBackupStatus('Chat history restored successfully.');
  }catch(error){setBackupStatus(error.message||'Could not restore this backup.',true);}
  finally{$('restoreBackup').disabled=false;}
};
async function init() {
  try {
    const r = await api('/api/config'); if (!r.ok) throw new Error('HTTP ' + r.status);
    const c = await r.json(); $('nm').textContent = 'Nyxelle AI'; document.title = 'Nyxelle AI'; input.placeholder = 'Message Nyxelle...';
  } catch { setSt('idle'); add('Could not connect to the server. Please try again in a moment.', 'err'); }
}
// Keep the request below Vercel's serverless body-size ceiling.
function getSafeRequestHistory(items, maxBytes=3.8*1024*1024){
  const picked=[]; let used=0;
  for(let i=items.length-1;i>=0;i--){
    const item=items[i];
    const size=new TextEncoder().encode(JSON.stringify(item)).length;
    if(used+size>maxBytes){
      if(!picked.length) throw new Error('Ei message/attachment ta onek boro. Choto message ba 2.5 MB-er niche file diye try koro.');
      break;
    }
    picked.unshift(item); used+=size;
  }
  return picked;
}

function buildCrossChatMemory(){
  const entries=[];
  const recent=sessions.slice().sort((a,b)=>(Number(b.updatedAt)||0)-(Number(a.updatedAt)||0)).slice(0,12);
  for(const session of recent){
    const messages=(session.messages||[]).slice(-12);
    const useful=messages.filter(m=>m.role==='user'||m.role==='model').map(m=>{
      const text=(m.parts||[]).map(p=>p.text||'').join(' ').trim();
      if(!text || /^(Please analyze this file:)/i.test(text)) return '';
      return (m.role==='user'?'User: ':'Nyxelle: ')+text;
    }).filter(Boolean).slice(-6);
    if(useful.length) entries.push('Previous chat — '+String(session.title||'Untitled').slice(0,70)+':\n'+useful.join('\n'));
  }
  let memory=entries.join('\n\n');
  if(memory.length>10500) memory=memory.slice(-10500);
  return memory;
}

async function ask() {
  const text = input.value.trim(); if ((!text && !pendingAttachment) || busy) return;
  chatStarted=true; document.body.classList.add('chat-active');
  if(!history.length) chat.innerHTML='';
  input.value = ''; const shownText=text || ('Please analyze this file: '+pendingAttachment.name); const attached=pendingAttachment; recordConversationStreak(); add(shownText, 'user', attached?.name, attached?.previewUrl ? {url:attached.previewUrl,mimeType:attached.mimeType} : null); const userParts=[{text:shownText}]; if(attached?.text) userParts[0].text+='\\n\\nAttached file ('+attached.name+') contents:\\n'+attached.text; else if(attached) userParts.push({fileAttachment:attached}); history.push({ role: 'user', parts: userParts }); pendingAttachment=null; renderPendingAttachment();
  const d = add('', 'bot typing-message'); d.innerHTML = '<div class="typing" role="status" aria-label="Nyxelle is typing"><span></span><span></span><span></span></div>'; setSt('think'); busy = true; let full = ''; $('send').disabled = true;
  try {
    const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'full',timeStyle:'medium'}).format(new Date());
        const dayGreeting=history.length===1?getDayGreeting():'';
    if(appControls.maintenance)throw new Error('Nyxelle is temporarily under maintenance. Please try again later.');
    const requestStarted=Date.now();
    const r = await api('/api/chat', { method: 'POST', body: JSON.stringify({ clientId:analyticsClientId,history: getSafeRequestHistory(history.slice(-20)), preferences: prefs, memory: buildCrossChatMemory(), personalContext:{clock,timezone:'Asia/Dhaka',dayGreeting} }) });
    if (!r.ok) {const failure=await r.json().catch(()=>({}));trackNyxelle('api_error',{message:failure.error||'HTTP '+r.status,status:r.status});throw new Error(failure.error||'HTTP '+r.status);}
    const warningHeader=r.headers.get('x-nyxelle-warning');if(warningHeader){const notice=$('appNotice');notice.textContent=decodeURIComponent(warningHeader);notice.hidden=false;window.setTimeout(()=>{notice.hidden=true;},8000);}
    trackNyxelle('message');let fallbackReason='';try{fallbackReason=decodeURIComponent(r.headers.get('x-nyxelle-fallback-reason')||'');}catch{}
    trackNyxelle('usage',{provider:r.headers.get('x-nyxelle-provider')||'gemini',model:r.headers.get('x-nyxelle-model')||'unknown',fallbackReason,latencyMs:Date.now()-requestStarted});
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n'); buf = parts.pop();
      for (const p of parts) {
        if (!p.startsWith('data: ') || p.slice(6) === '[DONE]') continue;
        full += JSON.parse(p.slice(6)); d.classList.remove('typing-message'); d.textContent = full; chat.scrollTop = chat.scrollHeight;
      }
    }
    if (!full) { trackNyxelle('quality',{type:'Empty response',detail:'Provider returned no visible text.'});full = 'Hmm, reply ta asheni. Arekbar try korbe? 🥺'; d.classList.remove('typing-message'); d.textContent = full; }
    history.push({ role: 'model', parts: [{ text: full }] }); history=history.map(item=>({...item,parts:(item.parts||[]).map(part=>part.fileAttachment?{fileReference:{name:part.fileAttachment.name,mimeType:part.fileAttachment.mimeType}}:part)})); SV('ai_history', history); archiveCurrent(); renderHistory();
    setSt('idle');
  } catch (e) { if(!/restricted|maintenance/i.test(String(e.message||'')))trackNyxelle('quality',{type:'Interrupted response',detail:String(e.message||'Request interrupted')});d.remove(); history.pop(); add('Error: ' + e.message, 'err'); setSt('idle'); }
  busy = false; $('send').disabled = false;
}
applyPrefs(); ['theme','language','vibe','chatSize'].forEach(k=>$(k).onchange=savePrefs);
function getDayGreeting(){
  const now=new Date();
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',hourCycle:'h23'}).format(now));
  const key=now.toLocaleDateString('en-CA',{timeZone:'Asia/Dhaka'});
  if(LS('nyxelle_day_greeting','')===key)return '';
  SV('nyxelle_day_greeting',key);
  return hour>=5&&hour<12?'Greet the user good morning once, naturally.':(hour>=20||hour<5?'Gently wish the user good night once, if appropriate.':'');
}
document.addEventListener('click',e=>{
  const toggle=e.target.closest('.settings-section-toggle');
  if(!toggle)return;
  e.preventDefault();
  const panel=$(toggle.getAttribute('aria-controls'));
  const section=toggle.closest('.settings-section');
  if(!panel||!section)return;
  const opening=toggle.getAttribute('aria-expanded')!=='true';
  toggle.setAttribute('aria-expanded',String(opening));
  section.classList.toggle('expanded',opening);
  if(opening){
    panel.hidden=false;
    panel.classList.remove('section-closing','section-opening');
    requestAnimationFrame(()=>panel.classList.add('section-opening'));
  }else{
    panel.classList.remove('section-opening');
    panel.classList.add('section-closing');
    window.setTimeout(()=>{
      if(toggle.getAttribute('aria-expanded')==='false')panel.hidden=true;
      panel.classList.remove('section-closing');
    },180);
  }
});
$('settingsbtn').onclick = () => {
  $('set').hidden=false;
  $('historylist').parentElement.hidden=true;
  $('historysearch').parentElement.hidden=true;
  $('side').classList.add('settings-open');
};
$('backhistory').onclick = () => {
  $('set').hidden=true;
  $('historylist').parentElement.hidden=false;
  $('historysearch').parentElement.hidden=false;
  $('side').classList.remove('settings-open');
};
$('sideclose').onclick = () => $('side').classList.remove('open');
$('historysearch').oninput = renderHistory;
$('menu').onclick = () => { $('side').classList.add('open'); $('set').hidden=true; $('historylist').parentElement.hidden=false; $('historysearch').parentElement.hidden=false; $('side').classList.remove('settings-open'); };
$('newchat').onclick = startNewChat;
$('send').onclick = ask; input.onkeydown = e => { if (e.key === 'Enter') ask(); };
function toggleAttachmentMenu(force){
  const menu=$('attachmentMenu'),button=$('attach');
  const opening=typeof force==='boolean'?force:menu.hidden;
  if(opening){
    menu.hidden=false;
    menu.classList.remove('is-closing');
    button.classList.add('menu-open');
    const composer=$('composer');
    const composerRect=composer.getBoundingClientRect();
    const buttonRect=button.getBoundingClientRect();
    const menuWidth=menu.getBoundingClientRect().width||245;
    const left=Math.max(6,Math.min(composerRect.width-menuWidth-6,buttonRect.left-composerRect.left+buttonRect.width/2-menuWidth));
    menu.style.left=left+'px';
    menu.style.right='auto';
    requestAnimationFrame(()=>requestAnimationFrame(()=>menu.classList.add('is-open')));
  }else{
    menu.classList.remove('is-open');
    menu.classList.add('is-closing');
    button.classList.remove('menu-open');
    window.setTimeout(()=>{if(!menu.classList.contains('is-open')){menu.hidden=true;menu.classList.remove('is-closing');}},240);
  }
}
$('attach').onclick = e => { e.stopPropagation(); toggleAttachmentMenu(); };
function renderPendingAttachment(){
  let tag=$('pendingFileTag'); if(tag) tag.remove();
  if(!pendingAttachment) return;
  tag=document.createElement('div'); tag.id='pendingFileTag'; tag.className='pending-file-tag';
  const info=document.createElement('div'); info.className='pending-file-info';
  const name=document.createElement('span'); name.className='pending-file-name'; name.textContent=pendingAttachment.name;
  info.appendChild(name);
  if(pendingAttachment.previewUrl){
    const media=document.createElement(pendingAttachment.mimeType?.startsWith('video/')?'video':'img');
    media.className='pending-file-preview'; media.src=pendingAttachment.previewUrl;
    if(media.tagName==='VIDEO'){media.controls=true;media.playsInline=true;media.preload='metadata';}
    else media.alt='Selected image preview';
    info.appendChild(media);
  }
  const remove=document.createElement('button'); remove.type='button'; remove.textContent='×'; remove.setAttribute('aria-label','Remove attachment'); remove.onclick=()=>{pendingAttachment=null;renderPendingAttachment();};
  tag.append(info,remove); $('composer').before(tag);
}
function chooseAttachment(file){
  if(!file) return;
  const allowed=/^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|webm|quicktime)|application\/pdf|text\/(plain|markdown|csv))$/i.test(file.type) || /\.(txt|md|csv)$/i.test(file.name);
  if(!allowed){alert('Please choose an image, MP4/WebM video, PDF, TXT, MD or CSV file.');return;}
  if(file.size>2.5*1024*1024){alert('For now, please choose a file smaller than 2.5 MB.');return;}
  if(file.type.startsWith('text/') || /\.(txt|md|csv)$/i.test(file.name)){
    const reader=new FileReader(); reader.onload=()=>{pendingAttachment={name:file.name,mimeType:'text/plain',text:String(reader.result).slice(0,100000)};renderPendingAttachment();}; reader.readAsText(file); return;
  }
  const reader=new FileReader(); reader.onload=()=>{pendingAttachment={name:file.name,mimeType:file.type,data:String(reader.result).split(',')[1],previewUrl:String(reader.result)};renderPendingAttachment();}; reader.readAsDataURL(file);
}
$('cameraPick').onclick=()=>{toggleAttachmentMenu(false);$('cameraFile').click();};
$('photosPick').onclick=()=>{toggleAttachmentMenu(false);$('photosFile').click();};
$('filesPick').onclick=()=>{toggleAttachmentMenu(false);$('docsFile').click();};
['cameraFile','photosFile','docsFile'].forEach(id=>$(id).onchange=e=>{chooseAttachment(e.target.files[0]);e.target.value='';});
document.addEventListener('click',e=>{if(!e.target.closest('#attachmentMenu')&&!e.target.closest('#attach'))toggleAttachmentMenu(false);});

if (history.length) {
  const legacy = { id: makeId(), title: titleFor(history), updatedAt: Date.now(), messages: history };
  if (!sessions.some(s => JSON.stringify(s.messages) === JSON.stringify(history))) sessions.unshift(legacy);
  SV('nyxelle_sessions', sessions.slice(0,80));
}
history = []; activeSessionId = makeId(); SV('ai_history', []);
renderHistory(); renderChat(); applyPrefs();

/* Browser notifications: reminder delivery works while this site is open. */
const NOTIFY_KEY='nyxelle_notifications';
function notifyPrefs(){return LS(NOTIFY_KEY,{enabled:false,scheduleDate:'',times:[],sent:[]});}
function saveNotifyPrefs(patch={}){const p={...notifyPrefs(),...patch};SV(NOTIFY_KEY,p);scheduleBackup();return p;}
function setNotifyStatus(s){$('notificationStatus').textContent=s;}
async function enableNotifications(){
  if(!$('notificationsEnabled').checked){saveNotifyPrefs({enabled:false});setNotifyStatus('Off');return;}
  if(!('Notification'in window)){ $('notificationsEnabled').checked=false;saveNotifyPrefs({enabled:false});setNotifyStatus('This browser does not support notifications.');return;}
  const permission=await Notification.requestPermission();
  if(permission!=='granted'){$('notificationsEnabled').checked=false;saveNotifyPrefs({enabled:false});setNotifyStatus('Notification permission was not granted.');return;}
  saveNotifyPrefs({enabled:true,scheduleDate:'',times:[],sent:[]});checkGreetingNotifications();setNotifyStatus('On · 3 random greetings per day while Nyxelle is open.');
}
function greetingText(){
  const messages=['Hey, ektu tomar khobor nite elam. Kemon acho? 💜','Chotto ekta reminder—nijer kheyal rekho, thik ache? 🥺','Tomar din-ta kemon jacche? Ektu golpo korbe? ✨','Just checking in. Pani kheye nio ar nijer care nio. 💗','Ami ekhanei achi—mon chaile esho, ektu kotha boli. 🌷'];
  return messages[Math.floor(Math.random()*messages.length)];
}
function makeDailySchedule(day){
  const seed=new Date(day+'T00:00:00').getTime();
  let x=(seed>>>0)||123456789;
  const rand=()=>{x=(1664525*x+1013904223)>>>0;return x/4294967296;};
  const slots=[];
  while(slots.length<3){
    const minute=9*60+Math.floor(rand()*(13*60));
    if(slots.every(v=>Math.abs(v-minute)>=150))slots.push(minute);
  }
  return slots.sort((a,b)=>a-b).map(v=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0'));
}
function checkGreetingNotifications(){
  if(isAdminPortal)return;
  const p=notifyPrefs();if(!p.enabled||!('Notification'in window)||Notification.permission!=='granted')return;
  const now=new Date(),day=now.toLocaleDateString('en-CA');
  if(p.scheduleDate!==day){p.scheduleDate=day;p.times=makeDailySchedule(day);p.sent=[];saveNotifyPrefs(p);}
  p.times.forEach((time,index)=>{
    const [hh,mm]=time.split(':').map(Number);
    if(now.getHours()*60+now.getMinutes()>=hh*60+mm&&!(p.sent||[]).includes(index)){
      new Notification('Nyxelle 💜',{body:greetingText(),icon:'/icon.svg',tag:'nyxelle-'+day+'-'+index});
      p.sent=[...(p.sent||[]),index];saveNotifyPrefs(p);
    }
  });
}
function loadNotificationPrefs(){
  const p=notifyPrefs();$('notificationsEnabled').checked=!!p.enabled;
  setNotifyStatus(p.enabled?'On · Nyxelle sends 3 random greetings daily while this site is open.':'Off');
}
$('notificationsEnabled').onchange=enableNotifications;
loadNotificationPrefs();
localStorage.removeItem('nyxelle_security');
initializeBackup();
trackNyxelle('visit');
setInterval(checkGreetingNotifications,30000);
checkGreetingNotifications();
setInterval(()=>{if(!document.hidden)uploadBackup();},8000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)uploadBackup();});
new ResizeObserver(()=>document.documentElement.style.setProperty('--dockh', $('bottom').offsetHeight+'px')).observe($('bottom'));
init();


// Admin portal mode is applied before chat initialization so the owner route always wins.
async function checkAppControls(){
  try{
    const r=await fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'status'})});
    if(!r.ok)return;
    appControls=await r.json();
    const notice=$('appNotice');
    if(notice){
      notice.replaceChildren();
      const maintenance=!!appControls.maintenance;
      notice.hidden=isAdminPortal||(!maintenance&&!appControls.announcement);
      notice.classList.toggle('maintenance',maintenance);
      notice.classList.toggle('maintenance-screen',maintenance&&!isAdminPortal);
      if(maintenance){
        const title=document.createElement('strong');
        title.className='maintenance-title';
        title.textContent='Nyxelle is under maintenance';
        notice.appendChild(title);
        const subtitle=document.createElement('span');
        subtitle.className='maintenance-subtitle';
        subtitle.textContent=appControls.announcement||'We’ll be back shortly. Thank you for your patience.';
        notice.appendChild(subtitle);
      }else if(appControls.announcement){
        notice.textContent=appControls.announcement;
      }
    }
    if(appControls.maintenance){
      $('send').disabled=true;input.disabled=true;input.placeholder='Temporarily unavailable';
    }else{
      input.disabled=false;input.placeholder='Message Nyxelle...';if(!busy)$('send').disabled=false;
    }
  }catch{}
}
checkAppControls();
setInterval(checkAppControls,60000);
function renderAdminVisitors(){
  const list=$('visitorList'),detail=$('visitorDetail');
  if(!list||!detail)return;
  const query=($('visitorSearch').value||'').trim().toLowerCase();
  const filter=$('visitorFilter').value;
  const rows=adminVisitorRecords.filter(v=>{
    const hay=[v.visitorId,v.ip,v.location,v.city,v.country,v.browser,v.os,v.deviceName,v.referrer].join(' ').toLowerCase();
    return (!query||hay.includes(query))&&(filter!=='online'||v.isOnline);
  });
  list.innerHTML='';
  $('visitorCount').textContent=rows.length+' visitors';
  detail.hidden=true;
  detail.innerHTML='Select a device to inspect its visitor information.';
  if(!rows.length){list.textContent='No visitors match this filter.';return;}
  rows.forEach(v=>{
    const button=document.createElement('button');button.type='button';button.className='visitor-row';button.setAttribute('aria-expanded','false');
    const main=document.createElement('span');main.className='visitor-row-main';
    const name=document.createElement('strong');name.textContent=v.deviceName||v.device||'Unknown device';
    const sub=document.createElement('small');sub.textContent=(v.location||'Unknown location')+' · '+(v.browser||'Unknown browser')+' · '+(v.os||'Unknown OS');
    main.append(name,sub);
    const status=document.createElement('span');status.className='visitor-status'+(v.isOnline?' is-online':'');status.textContent=v.isOnline?'Online':'Offline';
    button.append(main,status);
    button.onclick=()=>{
      const wasOpen=button.getAttribute('aria-expanded')==='true';
      list.querySelectorAll('.visitor-row').forEach(row=>{row.classList.remove('is-selected');row.setAttribute('aria-expanded','false');});
      if(wasOpen){detail.hidden=true;detail.innerHTML='Select a device to inspect its visitor information.';adminSelectedVisitorId='';if($('moderationVisitorId'))$('moderationVisitorId').value='';return;}
      button.classList.add('is-selected');button.setAttribute('aria-expanded','true');showVisitorDetail(v);
    };
    list.appendChild(button);
  });
}
function showVisitorDetail(v){
  const detail=$('visitorDetail');if(!detail)return;
  adminSelectedVisitorId=v.visitorId||'';if($('moderationVisitorId'))$('moderationVisitorId').value=adminSelectedVisitorId;
  detail.hidden=false;detail.innerHTML='';
  const heading=document.createElement('h3');heading.textContent=(v.deviceName||v.device||'Visitor')+' · Visitor information';detail.appendChild(heading);
  const fields=[
    ['Visitor ID',v.visitorId],['IP address',v.ip],['Approx. location',v.location],['Country',v.country],['Region',v.region],['City',v.city],
    ['Device name',v.deviceName],['Device type',v.device],['Operating system',v.os],['Browser',v.browser],['Full user agent',v.userAgent],
    ['Screen resolution',v.screen],['Language',v.language],['Timezone',v.timezone],['Referrer',v.referrer],
    ['First login / first seen',v.firstSeen?new Date(v.firstSeen).toLocaleString():'Unknown'],['Last seen',v.lastSeen?new Date(v.lastSeen).toLocaleString():'Unknown'],
    ['Current status',v.isOnline?'Online':'Offline'],['Last activity',v.lastEvent||'Unknown'],
    ['Total visits',v.visitCount],['Page views',v.pageViews],['Sessions recorded',Array.isArray(v.sessions)?v.sessions.length:0],
    ['Session IDs',Array.isArray(v.sessions)&&v.sessions.length?v.sessions.join(', '):'None recorded'],
    ['Recorded session duration',Math.floor((Number(v.totalDurationSeconds)||0)/60)+' min '+((Number(v.totalDurationSeconds)||0)%60)+' sec']
  ];
  fields.forEach(([label,value])=>{
    const row=document.createElement('div');row.className='visitor-detail-row';
    const key=document.createElement('span');key.textContent=label;
    const val=document.createElement('strong');val.textContent=String(value??'Unknown');
    row.append(key,val);detail.appendChild(row);
  });
}
function exportAdminVisitors(){
  const headers=['Visitor ID','IP address','Location','Device','OS','Browser','Screen','Language','Timezone','Referrer','First visit','Last seen','Visits','Page views','Duration seconds'];
  const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
  const lines=[headers,...adminVisitorRecords.map(v=>[v.visitorId,v.ip,v.location,v.device,v.os,v.browser,v.screen,v.language,v.timezone,v.referrer,v.firstSeen?new Date(v.firstSeen).toISOString():'',v.lastSeen?new Date(v.lastSeen).toISOString():'',v.visitCount,v.pageViews,v.totalDurationSeconds])].map(row=>row.map(quote).join(','));
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='nyxelle-visitors.csv';a.click();URL.revokeObjectURL(url);
}
async function loadAdminAnalytics(){
  const key=$('adminCode').value.trim();
  if(!key){$('adminStatus').textContent='Enter the admin key.';return;}
  $('adminLogin').disabled=true;$('adminStatus').textContent='Checking access…';
  try{
    const response=await fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json','x-admin-code':key},body:JSON.stringify({action:'dashboard',range:Number($('analyticsRange')?.value||7)})});
    const raw=await response.text();let result;
    try{result=JSON.parse(raw);}catch{throw new Error('Admin API returned an invalid response.');}
    if(!response.ok)throw new Error(result.error||'Access denied.');
    $('adminMetrics').hidden=false;$('adminLoginPanel').hidden=true;const visitorDetails=$('adminVisitorDetails');if(visitorDetails)visitorDetails.hidden=false;const analyticsSection=document.querySelector('#adminMetrics .admin-overview-details');if(analyticsSection)analyticsSection.open=false;
    $('metricTotal').textContent=String(result.totalVisitors??0);$('metricToday').textContent=String(result.todayVisitors??0);
    $('metricActive').textContent=String(result.activeVisitors7d??0);$('metricMessages').textContent=String(result.totalMessages??0);
    const chart=$('adminChart');chart.innerHTML='';
    (result.daily||[]).forEach(day=>{const item=document.createElement('div');item.className='admin-chart-bar';const value=document.createElement('span');value.textContent=String(day.visitors);const bar=document.createElement('i');bar.style.height=Math.max(4,Math.round((day.visitors/Math.max(1,...result.daily.map(x=>x.visitors)))*100))+'%';const label=document.createElement('small');label.textContent=day.label;item.append(value,bar,label);chart.appendChild(item);});
    adminVisitorRecords=Array.isArray(result.visitors)?result.visitors:[];$('visitorSection').hidden=false;renderAdminVisitors();
    $('adminChartTitle').textContent='Visitors · last '+(result.rangeDays||7)+' days';renderAdminInsights(result);
    $('maintenanceToggle').checked=!!result.config?.maintenance;$('announcementInput').value=result.config?.announcement||'';
    $('geminiEnabled').checked=result.config?.geminiEnabled!==false;$('openaiEnabled').checked=result.config?.openaiEnabled!==false;
    renderAdminEventList('brainEvents',result.brainEvents,e=>[e.provider+' · '+e.model,e.fallbackReason||('Primary provider · '+(e.latencyMs||0)+' ms'),new Date(e.time).toLocaleString()]);
    renderAdminEventList('qualityEvents',result.qualityEvents,e=>[e.type,e.detail,new Date(e.time).toLocaleString()]);
    renderAdminEventList('errorTimeline',result.errorEvents,e=>[e.type+' · HTTP '+(e.status||'—'),e.message,new Date(e.time).toLocaleString()]);
    renderAdminEventList('loginHistory',result.loginHistory,e=>[(e.device||'Unknown device')+' · '+(e.browser||'Unknown browser'),(e.location||'Unknown location')+' · '+(e.ip||'Unknown IP'),new Date(e.time).toLocaleString()]);
    const usage=result.modelUsage||{};$('costGemini').textContent=String(usage.gemini||0);$('costOpenAI').textContent=String(usage.openai||0);$('costEstimate').textContent='Estimated request counts only; actual billing depends on token usage.';
    $('adminStatus').textContent='Admin access verified.';
  }catch(error){$('adminMetrics').hidden=true;$('adminStatus').textContent=error.message||'Could not load analytics.';}
  finally{$('adminLogin').disabled=false;}
}
$('adminRefresh').onclick=loadAdminAnalytics;
function renderAdminEventList(id,items,format){
 const el=$(id);if(!el)return;el.innerHTML='';
 if(!Array.isArray(items)||!items.length){const empty=document.createElement('div');empty.className='admin-empty';empty.textContent='No events recorded yet.';el.appendChild(empty);return;}
 items.forEach(item=>{
  const row=document.createElement('div');row.className='admin-event-item';
  const title=document.createElement('strong'),detail=document.createElement('small'),time=document.createElement('small'),v=format(item);
  title.textContent=v[0]||'Event';detail.textContent=v[1]||'';time.textContent=v[2]||'';row.append(title,detail,time);
  if(id==='loginHistory'){
   row.classList.add('admin-login-history-item');row.tabIndex=0;row.setAttribute('role','button');row.setAttribute('aria-expanded','false');
   const more=document.createElement('small');more.className='login-history-hint';more.textContent='Tap to view device details';row.appendChild(more);
   const toggle=()=>{
    const opened=row.getAttribute('aria-expanded')==='true';
    el.querySelectorAll('.admin-login-history-item').forEach(other=>{other.setAttribute('aria-expanded','false');const panel=other.querySelector('.login-history-details');if(panel)panel.remove();});
    if(opened)return;
    row.setAttribute('aria-expanded','true');
    const visitor=adminVisitorRecords.find(record=>record.visitorId===item.visitorId)||{};
    const fields=[
     ['Visitor ID',item.visitorId||visitor.visitorId],['Device name',visitor.deviceName||item.device],['Device type',visitor.device],
     ['Browser',visitor.browser||item.browser],['Operating system',visitor.os||item.os],['IP address',visitor.ip||item.ip],
     ['Approx. location',visitor.location||item.location],['Country',visitor.country],['Region',visitor.region],['City',visitor.city],
     ['First login / first seen',visitor.firstSeen?new Date(visitor.firstSeen).toLocaleString():'Not available'],
     ['Last seen',visitor.lastSeen?new Date(visitor.lastSeen).toLocaleString():'Not available'],
     ['Visit count',visitor.visitCount],['Page views',visitor.pageViews],['Sessions',Array.isArray(visitor.sessions)?visitor.sessions.length:0],
     ['Screen resolution',visitor.screen],['Language',visitor.language],['Timezone',visitor.timezone],['Referrer',visitor.referrer],
     ['User agent',visitor.userAgent],['Last activity',visitor.lastEvent],
     ['Recorded session duration',Math.floor((Number(visitor.totalDurationSeconds)||0)/60)+' min '+((Number(visitor.totalDurationSeconds)||0)%60)+' sec']
    ];
    const panel=document.createElement('div');panel.className='login-history-details';
    fields.forEach(([label,value])=>{const line=document.createElement('div');line.className='login-history-detail-row';const k=document.createElement('span');k.textContent=label;const val=document.createElement('strong');val.textContent=String(value??'Unknown');line.append(k,val);panel.appendChild(line);});
    row.appendChild(panel);
   };
   row.addEventListener('click',toggle);row.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();toggle();}});
  }
  el.appendChild(row);
 });
}
async function saveProviderSettings(){const b=$('saveProviderSettings');b.disabled=true;$('providerStatus').textContent='Saving…';try{const r=await fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json','x-admin-code':$('adminCode').value.trim()},body:JSON.stringify({action:'control',maintenance:$('maintenanceToggle').checked,announcement:$('announcementInput').value,geminiEnabled:$('geminiEnabled').checked,openaiEnabled:$('openaiEnabled').checked})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not save.');$('providerStatus').textContent='Saved. Gemini '+(d.config.geminiEnabled?'enabled':'disabled')+' · OpenAI '+(d.config.openaiEnabled?'enabled':'disabled')+'.';}catch(e){$('providerStatus').textContent='Save failed: '+e.message;}finally{b.disabled=false;}}
async function manageVisitor(operation){const clientId=$('moderationVisitorId').value.trim();if(!clientId){$('moderationStatus').textContent='Select a visitor first.';return;}const message=$('warningMessage').value.trim();$('moderationStatus').textContent='Applying action…';try{const r=await fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json','x-admin-code':$('adminCode').value.trim()},body:JSON.stringify({action:'manage',operation,clientId,message})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Action failed.');$('moderationStatus').textContent=operation==='ban'?'Visitor banned for this browser ID.':operation==='unban'?'Ban removed.':'Warning will appear on the visitor’s next request.';}catch(e){$('moderationStatus').textContent='Action failed: '+e.message;}}
$('saveProviderSettings').onclick=saveProviderSettings;$('sendWarning').onclick=()=>manageVisitor('warn');$('banVisitor').onclick=()=>manageVisitor('ban');$('unbanVisitor').onclick=()=>manageVisitor('unban');
$('adminCode').addEventListener('keydown',e=>{if(e.key==='Enter')loadAdminAnalytics();});$('visitorSearch').addEventListener('input',renderAdminVisitors);$('visitorFilter').addEventListener('change',renderAdminVisitors);$('visitorExport').onclick=exportAdminVisitors;
function renderAdminInsights(result){const render=(id,items)=>{const el=$(id);if(!el)return;el.innerHTML='';(items||[]).forEach(item=>{const row=document.createElement('div');row.className='admin-insight-row';const label=document.createElement('span');label.textContent=item.label;const count=document.createElement('strong');count.textContent=String(item.count);row.append(label,count);el.appendChild(row);});if(!items?.length)el.textContent='No data yet.';};render('countryStats',result.countries);render('sourceStats',result.sources);render('deviceStats',result.devices);const usage=result.modelUsage||{};$('geminiUsage').textContent=String(usage.gemini||0);$('openaiUsage').textContent=String(usage.openai||0);$('apiErrors').textContent=String(usage.errors||0);$('apiLatency').textContent=String(usage.averageLatencyMs||0)+' ms';const security=$('securityEvents');security.innerHTML='';(result.securityEvents||[]).forEach(event=>{const row=document.createElement('div');row.className='admin-insight-row';const label=document.createElement('span');label.textContent=event.event+' · '+(event.ip||'Unknown');const time=document.createElement('small');time.textContent=new Date(event.time).toLocaleString();row.append(label,time);security.appendChild(row);});if(!security.children.length)security.textContent='No security events yet.';$('apiHealth').textContent=result.apiHealth||'Unknown';}
async function saveAdminControls(){
  const key=$('adminCode').value.trim();
  const button=$('saveAdminControls');
  const maintenance=$('maintenanceToggle').checked;
  button.disabled=true;
  $('adminControlStatus').textContent='Saving…';
  try{
    const r=await fetch('/api/analytics',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','x-admin-code':key},body:JSON.stringify({action:'control',maintenance,announcement:$('announcementInput').value})});
    const data=await r.json();
    if(!r.ok)throw new Error(data.error||'Could not save.');
    if(!data.config||data.config.maintenance!==maintenance)throw new Error('Server did not confirm the selected maintenance state. Please refresh and try again.');
    appControls=data.config;
    $('maintenanceToggle').checked=!!data.config.maintenance;
    $('adminControlStatus').textContent=data.config.maintenance?'Maintenance mode is ON and saved.':'Maintenance mode is OFF and saved.';
    await checkAppControls();
  }catch(e){$('adminControlStatus').textContent='Save failed: '+(e.message||'Please try again.');}
  finally{button.disabled=false;}
}
$('saveAdminControls').onclick=saveAdminControls;
$('metricTotal').closest('.admin-metric-card').onclick=()=>{
  $('visitorSection').hidden=false;
  $('visitorSection').scrollIntoView({behavior:'smooth',block:'start'});
};

async function saveAdminControls(){
  const key=$('adminCode').value.trim();
  const button=$('saveAdminControls');
  const maintenance=$('maintenanceToggle').checked;
  button.disabled=true;
  $('adminControlStatus').textContent='Saving…';
  try{
    const r=await fetch('/api/analytics',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','x-admin-code':key},body:JSON.stringify({action:'control',maintenance,announcement:$('announcementInput').value})});
    const data=await r.json();
    if(!r.ok)throw new Error(data.error||'Could not save.');
    if(!data.config||data.config.maintenance!==maintenance)throw new Error('Server did not confirm the selected maintenance state. Please refresh and try again.');
    appControls=data.config;
    $('maintenanceToggle').checked=!!data.config.maintenance;
    $('adminControlStatus').textContent=data.config.maintenance?'Maintenance mode is ON and saved.':'Maintenance mode is OFF and saved.';
    await checkAppControls();
  }catch(e){$('adminControlStatus').textContent='Save failed: '+(e.message||'Please try again.');}
  finally{button.disabled=false;}
}
$('saveAdminControls').onclick=saveAdminControls;
$('metricTotal').closest('.admin-metric-card').onclick=()=>{
  $('visitorSection').hidden=false;
  $('visitorSection').scrollIntoView({behavior:'smooth',block:'start'});
};
