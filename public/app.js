const $ = id => document.getElementById(id);
const LS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const SV = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const BACKEND_URL = 'https://nyra-backend-abdullah-hossain.vercel.app';
let cfg = LS('ai_cfg', { base: BACKEND_URL, token: '', tts: false });
if (cfg.base !== BACKEND_URL) { cfg.base = BACKEND_URL; SV('ai_cfg', cfg); }
let history = LS('ai_history', []), tasks = LS('ai_tasks', []), busy = false;
const api = (p, o = {}) => fetch((cfg.base || '') + p, { ...o, headers: { 'Content-Type': 'application/json', 'x-token': cfg.token || '' } });
const chat = $('chat'), input = $('input');
const setSt = s => { $('orb').className = 'orb ' + s; $('st').textContent = { idle: 'online', think: 'bhabche...', listen: 'shunche...', speak: 'bolche...' }[s]; };

function add(text, cls) {
  const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text;
  chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d;
}
history.forEach(h => add(h.parts[0].text, h.role === 'user' ? 'user' : 'bot'));

async function init() {
  try {
    const c = await (await api('/api/config')).json();
    $('nm').textContent = c.name; document.title = c.name + ' AI'; input.placeholder = c.name + ' ke kichu bolo...';
    if (!history.length) add('Hey, ami ' + c.name + '. Kemon acho?', 'bot');
    loadMem();
  } catch { add('Server e connect hoy nai. Settings e Server URL dekho.', 'err'); }
}

async function ask() {
  const text = input.value.trim(); if (!text || busy) return;
  input.value = ''; add(text, 'user'); history.push({ role: 'user', parts: [{ text }] });
  const d = add('…', 'bot'); setSt('think'); busy = true; let full = '';
  try {
    const r = await api('/api/chat', { method: 'POST', body: JSON.stringify({ history: history.slice(-20) }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n'); buf = parts.pop();
      for (const p of parts) {
        if (!p.startsWith('data: ') || p.slice(6) === '[DONE]') continue;
        full += JSON.parse(p.slice(6)); d.textContent = full; chat.scrollTop = chat.scrollHeight;
      }
    }
    if (!full) { full = '(khali reply)'; d.textContent = full; }
    history.push({ role: 'model', parts: [{ text: full }] }); SV('ai_history', history.slice(-40));
    cfg.tts ? speak(full) : setSt('idle');
    setTimeout(loadMem, 5000);
  } catch (e) { d.remove(); history.pop(); add('Error: ' + e.message, 'err'); setSt('idle'); }
  busy = false;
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

// tasks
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

// notes
$('ntext').value = LS('ai_notes', ''); $('ntext').oninput = () => SV('ai_notes', $('ntext').value);

// memory
async function loadMem() {
  try {
    const { facts } = await (await api('/api/memory')).json();
    $('mlist').innerHTML = '';
    facts.forEach(f => {
      const li = document.createElement('li'); li.innerHTML = '<span></span><button>✕</button>';
      li.querySelector('span').textContent = f;
      li.querySelector('button').onclick = async () => {
        await api('/api/memory', { method: 'POST', body: JSON.stringify({ facts: facts.filter(x => x !== f) }) }); loadMem();
      };
      $('mlist').appendChild(li);
    });
  } catch {}
}

// settings + tabs
$('base').value = cfg.base; $('tok').value = cfg.token; $('tts').checked = cfg.tts;
const saveCfg = () => { cfg = { base: $('base').value.trim().replace(/\/$/, ''), token: $('tok').value.trim(), tts: $('tts').checked }; SV('ai_cfg', cfg); };
['base', 'tok'].forEach(i => $(i).onchange = () => { saveCfg(); init(); }); $('tts').onchange = saveCfg;
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  ['tasks', 'notes', 'mem', 'set'].forEach(s => $(s).hidden = s !== b.dataset.t);
});
$('menu').onclick = () => $('side').classList.toggle('open');
$('clear').onclick = () => { history = []; SV('ai_history', []); chat.innerHTML = ''; add('Chat clear hoyeche.', 'bot'); };
$('send').onclick = ask; input.onkeydown = e => { if (e.key === 'Enter') ask(); };
renderTasks(); init();
