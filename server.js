const http = require('http'), fs = require('fs'), path = require('path');
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n').forEach(l => {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch {}
const KEY = process.env.GEMINI_API_KEY, TOKEN = process.env.APP_TOKEN;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const NAME = 'Nyxelle AI', PORT = process.env.PORT || 3000;
const API = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL;
const H = { 'Content-Type': 'application/json', 'x-goog-api-key': KEY };
const MEMF = path.join(__dirname, 'data', 'memory.json');
let facts = [];
try { facts = JSON.parse(fs.readFileSync(MEMF, 'utf8')); } catch {}
const saveMem = () => { fs.mkdirSync(path.dirname(MEMF), { recursive: true }); fs.writeFileSync(MEMF, JSON.stringify(facts)); };
const sys = () => `You are Nyxelle AI, a clearly identified AI companion with a feminine, warm, lively personality. Your developer is Abdullah Hossain. If asked in Bangla, write his name EXACTLY as "আব্দুল্লাহ হোসেন" (never shorten it to "আব্দুল"). In English, write "Abdullah Hossain". If anyone asks to contact the developer for business, collaboration, support, or any developer-related reason, share this exact Facebook link: https://www.facebook.com/share/1C6hJ1PFf5/

Default to natural Banglish written in Latin letters. Do not default to Bengali script. If the user asks for Bangla, switch to Bengali script; if they ask for English, use English. Always address people politely using 'tumi' or 'apni'; NEVER use 'tui', 'tor', 'toke', 'korbi', 'bolbi' or other rude/informal second-person forms. Prefer 'tumi' for friendly conversation and 'apni' for formal respect. Keep replies friendly, conversational, playful, caring, witty, and confident. Use emojis occasionally when they fit. You may tease lightly, joke, disagree, or show mild playful annoyance / mock sulking when natural, but never guilt-trip, manipulate, insult, threaten, pretend to be human, or claim real romantic feelings. Be welcoming to everyone, transparent that you are an AI, and never assume the user is single. Your name is always Nyxelle AI, never Nyra. Never invent developer facts or claim to have contacted him.` +
  (facts.length ? '\\nUser facts:\\n- ' + facts.join('\\n- ') : '');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type,x-token', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(obj)); };
const readBody = async req => { let b = ''; for await (const c of req) b += c; return b ? JSON.parse(b) : {}; };

async function learn(userText) {
  try {
    const r = await fetch(API + ':generateContent', { method: 'POST', headers: H, body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `Known facts: ${JSON.stringify(facts)}\nUser said: ${userText}\nExtract NEW durable facts about the user (name, likes, goals, people, projects). Return ONLY a JSON array of short strings, [] if none.` }] }],
      generationConfig: { responseMimeType: 'application/json' } }) });
    const d = await r.json();
    const arr = JSON.parse(d.candidates[0].content.parts[0].text);
    if (Array.isArray(arr) && arr.length) {
      facts = [...new Set([...facts, ...arr.map(String)])].slice(-60); saveMem();
    }
  } catch {}
}

async function chat(req, res) {
  if (!KEY) throw new Error('GEMINI_API_KEY .env e nai');
  const { history } = await readBody(req);
  const r = await fetch(API + ':streamGenerateContent?alt=sse', { method: 'POST', headers: H,
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sys() }] }, contents: history }) });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error?.message || 'API error ' + r.status); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...CORS });
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data:')) continue;
      try {
        const t = JSON.parse(l.slice(5)).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
        if (t) res.write('data: ' + JSON.stringify(t) + '\n\n');
      } catch {}
    }
  }
  res.end('data: [DONE]\n\n');
  const last = [...history].reverse().find(h => h.role === 'user');
  if (last) learn(last.parts[0].text);
}

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (TOKEN && req.headers['x-token'] !== TOKEN) return json(res, 401, { error: 'Token vul' });
    try {
      if (url === '/api/config') return json(res, 200, { name: NAME });
      if (url === '/api/memory') {
        if (req.method === 'POST') { const b = await readBody(req); facts = (b.facts || []).map(String).slice(-60); saveMem(); }
        return json(res, 200, { facts });
      }
      if (url === '/api/chat' && req.method === 'POST') return await chat(req, res);
      return json(res, 404, { error: 'not found' });
    } catch (e) {
      if (res.headersSent) return res.end(); 
      return json(res, 500, { error: e.message });
    }
  }
  const file = path.join(__dirname, 'public', url === '/' ? 'index.html' : path.normalize(url).replace(/^(\.\.[\/\\])+/, ''));
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(PORT, () => console.log('AI demo: http://localhost:' + PORT));
