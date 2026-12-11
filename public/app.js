const $ = id => document.getElementById(id);
const LS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const SV = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const BACKEND_URL = window.location.origin;
let cfg = LS('ai_cfg', { base: BACKEND_URL, token: '', tts: false });
cfg.base = BACKEND_URL; SV('ai_cfg', cfg);
let sessions = LS('nyxelle_sessions', []);
let history = LS('ai_history', []);
let tasks = LS('ai_tasks', []);
let busy = false, activeSessionId = null, chatStarted = false;
let prefs = LS('nyxelle_prefs', {theme:'dark',language:'auto',vibe:'all',background:'',profile:''});
if(!prefs.vibe) prefs.vibe='all';
function applyPrefs(){
  document.documentElement.dataset.theme=prefs.theme||'dark';
  ['theme','language','vibe'].forEach(k=>{if($(k))$(k).value=prefs[k]||({theme:'dark',language:'auto',vibe:'all'}[k]);});
  document.body.style.setProperty('--wallpaper-image', prefs.background ? 'url("' + prefs.background + '")' : 'url("bg.jpg")');
  document.body.classList.toggle('custom-wallpaper', !!prefs.background);
  $('orb').style.backgroundImage = prefs.profile ? 'url("' + prefs.profile + '")' : '';
  $('orb').classList.toggle('has-profile', !!prefs.profile);
  if(prefs.accent) setAccent(prefs.accent);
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
  prefs={...prefs,language:$('language').value,vibe:$('vibe').value};
  SV('nyxelle_prefs',prefs);applyPrefs();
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
$('changebg').onclick=()=>$('bgfile').click();
$('changepfp').onclick=()=>$('pfpfile').click();
$('bgfile').onchange=e=>readImage(e.target.files[0],(data,accent)=>{prefs.background=data;prefs.accent=accent;SV('nyxelle_prefs',prefs);applyPrefs();e.target.value='';});
$('pfpfile').onchange=e=>readImage(e.target.files[0],data=>{prefs.profile=data;SV('nyxelle_prefs',prefs);applyPrefs();e.target.value='';});
$('resetbg').onclick=()=>{prefs.background='';prefs.accent='';SV('nyxelle_prefs',prefs);['--pri','--wallpaper-accent','--bg','--card','--line'].forEach(v=>document.documentElement.style.removeProperty(v));applyPrefs();};
$('resetpfp').onclick=()=>{prefs.profile='';SV('nyxelle_prefs',prefs);applyPrefs();};
const api = (p, o = {}) => fetch((cfg.base || '') + p, { ...o, headers: { 'Content-Type': 'application/json', 'x-token': cfg.token || '' } });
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
function add(text, cls) {
  document.body.classList.add('chat-active');
  const d = document.createElement('div'); d.className = 'msg ' + cls;
  d.textContent = text;
  chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d;
}
function archiveCurrent() {
  if (!history.length) return;
  const id = activeSessionId || makeId();
  const existing = sessions.findIndex(s => s.id === id);
  const item = { id, title: titleFor(history), updatedAt: Date.now(), messages: history };
  if (existing >= 0) sessions[existing] = item; else sessions.unshift(item);
  sessions = sessions.slice(0,80); SV('nyxelle_sessions', sessions);
}
function renderHistory() {
  const list = $('historylist'); list.innerHTML = '';
  const query=($('historysearch')?.value||'').trim().toLowerCase();
  sessions.slice().sort((a,b) => b.updatedAt-a.updatedAt).filter(session => (session.title||'New conversation').toLowerCase().includes(query)).forEach(session => {
    const li = document.createElement('li');
    const open = document.createElement('button'); open.className = 'history-item'; open.textContent = session.title || 'New conversation';
    open.onclick = () => { archiveCurrent(); history = session.messages || []; chatStarted=history.length>0; activeSessionId = session.id; SV('ai_history', history); renderChat(); renderHistory(); if (innerWidth <= 800) $('side').classList.remove('open'); };
    const rename = document.createElement('button'); rename.className='history-action'; rename.textContent='✎'; rename.title='Rename chat'; rename.onclick=()=>{const name=prompt('Rename conversation',session.title||'New conversation');if(name&&name.trim()){session.title=name.trim().slice(0,55);SV('nyxelle_sessions',sessions);renderHistory();}};
    const del = document.createElement('button'); del.className = 'history-delete'; del.textContent = '×'; del.title = 'Delete chat';
    del.onclick = e => { e.stopPropagation(); sessions = sessions.filter(s => s.id !== session.id); SV('nyxelle_sessions', sessions); renderHistory(); };
    li.append(open, rename, del); list.appendChild(li);
  });
}
function renderChat() {
  chat.innerHTML = '';
  document.body.classList.toggle('chat-active', chatStarted);
  if (!chatStarted) return; // Welcome title and artwork are part of the supplied HTML/CSS.
  history.forEach(h => add(h.parts?.[0]?.text || '', h.role === 'user' ? 'user' : 'bot'));
}
function startNewChat() {
  archiveCurrent(); history = []; chatStarted=false; activeSessionId = makeId(); SV('ai_history', []);
  renderChat(); renderHistory(); input.focus();
  $('set').hidden=true; $('historylist').parentElement.hidden=false; $('historysearch').parentElement.hidden=false; $('side').classList.remove('settings-open');
  ['tasks','notes','mem','set'].forEach(s => $(s).hidden = true);
  if (innerWidth <= 800) $('side').classList.remove('open');
}
async function init() {
  try {
    const r = await api('/api/config'); if (!r.ok) throw new Error('HTTP ' + r.status);
    const c = await r.json(); $('nm').textContent = 'Nyxelle AI'; document.title = 'Nyxelle AI'; input.placeholder = 'Message Nyxelle...';
    loadMem();
  } catch { setSt('idle'); add('Could not connect to the server. Please try again in a moment.', 'err'); }
}
async function ask() {
  const text = input.value.trim(); if (!text || busy) return;
  chatStarted=true; document.body.classList.add('chat-active');
  if(!history.length) chat.innerHTML='';
  input.value = ''; add(text, 'user'); history.push({ role: 'user', parts: [{ text }] });
  const d = add('', 'bot typing-message'); d.innerHTML = '<div class="typing" role="status" aria-label="Nyxelle is typing"><span></span><span></span><span></span></div>'; setSt('think'); busy = true; let full = ''; $('send').disabled = true;
  try {
    const r = await api('/api/chat', { method: 'POST', body: JSON.stringify({ history: history.slice(-20), preferences: prefs }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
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
    if (!full) { full = 'Hmm, reply ta asheni. Arekbar try korbe? 🥺'; d.classList.remove('typing-message'); d.textContent = full; }
    const reactions=document.createElement('div'); reactions.className='reaction-row'; ['💜','😂','🥹','✨'].forEach(emoji=>{const b=document.createElement('button');b.className='reaction';b.textContent=emoji;b.onclick=()=>{reactions.querySelectorAll('button').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');};reactions.appendChild(b);}); d.after(reactions);
    history.push({ role: 'model', parts: [{ text: full }] }); SV('ai_history', history); archiveCurrent(); renderHistory();
    cfg.tts ? speak(full) : setSt('idle');
    setTimeout(loadMem, 5000);
  } catch (e) { d.remove(); history.pop(); add('Error: ' + e.message, 'err'); setSt('idle'); }
  busy = false; $('send').disabled = false;
}
function speak(t) {
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'bn-BD';
  u.onstart = () => setSt('speak'); u.onend = u.onerror = () => setSt('idle'); speechSynthesis.speak(u);
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const rec = new SR(); rec.lang = 'bn-BD';
  rec.onresult = e => { input.value = e.results[0][0].transcript; ask(); };
  rec.onend = () => { $('mic').classList.remove('on'); if (!busy) setSt('idle'); };
  $('mic').onclick = () => { $('mic').classList.add('on'); setSt('listen'); rec.start(); };
} else $('mic').style.display = 'none';
function renderTasks() {
  $('tlist').innerHTML = '';
  tasks.forEach((t, i) => {
    const li = document.createElement('li'); if (t.d) li.className = 'done';
    li.innerHTML = '<input type="checkbox" ' + (t.d ? 'checked' : '') + '><span></span><button>✕</button>';
    li.querySelector('span').textContent = t.t;
    li.querySelector('input').onchange = () => { t.d = !t.d; SV('ai_tasks', tasks); renderTasks(); };
    li.querySelector('button').onclick = () => { tasks.splice(i, 1); SV('ai_tasks', tasks); renderTasks(); };
    $('tlist').appendChild(li);
  });
}
$('tadd').onclick = () => { const t = $('tin').value.trim(); if (t) { tasks.push({ t, d: false }); $('tin').value = ''; SV('ai_tasks', tasks); renderTasks(); } };
$('tin').onkeydown = e => { if (e.key === 'Enter') $('tadd').click(); };
$('ntext').value = LS('ai_notes', ''); $('ntext').oninput = () => SV('ai_notes', $('ntext').value);
async function loadMem() {
  try {
    const { facts } = await (await api('/api/memory')).json(); $('mlist').innerHTML = '';
    (facts || []).forEach(f => {
      const li = document.createElement('li'); li.innerHTML = '<span></span><button>×</button>';
      li.querySelector('span').textContent = f;
      li.querySelector('button').onclick = async () => { await api('/api/memory', { method: 'POST', body: JSON.stringify({ facts: facts.filter(x => x !== f) }) }); loadMem(); };
      $('mlist').appendChild(li);
    });
  } catch {}
}
$('tts').checked = cfg.tts;
applyPrefs(); ['language','vibe'].forEach(k=>$(k).onchange=savePrefs);
const saveCfg = () => { cfg = { ...cfg, base: BACKEND_URL, tts: $('tts').checked }; SV('ai_cfg', cfg); };
$('tts').onchange = saveCfg;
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
$('clear').onclick = startNewChat;
$('send').onclick = ask; input.onkeydown = e => { if (e.key === 'Enter') ask(); };
$('attach').onclick = () => $('side').classList.toggle('open');
if (history.length) {
  const legacy = { id: makeId(), title: titleFor(history), updatedAt: Date.now(), messages: history };
  if (!sessions.some(s => JSON.stringify(s.messages) === JSON.stringify(history))) sessions.unshift(legacy);
  SV('nyxelle_sessions', sessions.slice(0,80));
}
history = []; activeSessionId = makeId(); SV('ai_history', []);
renderHistory(); renderChat(); renderTasks(); applyPrefs();
new ResizeObserver(()=>document.documentElement.style.setProperty('--dockh', $('bottom').offsetHeight+'px')).observe($('bottom'));
init();