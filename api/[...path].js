const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const NAME = process.env.AI_NAME || 'Nyra';
const API = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL;
const facts = globalThis.__nyraFacts || (globalThis.__nyraFacts = []);

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

module.exports = async (req, res) => {
  const path = new URL(req.url, 'https://nyra.invalid').pathname;
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-token');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    return res.end();
  }

  if (path === '/api/config' && req.method === 'GET') {
    return send(res, 200, { name: NAME });
  }

  if (path === '/api/memory' && req.method === 'GET') {
    return send(res, 200, { facts });
  }

  if (path === '/api/memory' && req.method === 'POST') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    facts.splice(0, facts.length, ...(Array.isArray(body.facts) ? body.facts.map(String).slice(-60) : []));
    return send(res, 200, { facts });
  }

  if (path !== '/api/chat' || req.method !== 'POST') {
    return send(res, 404, { error: 'not found' });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) return send(res, 503, { error: 'Server e GEMINI_API_KEY set kora hoyni.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const history = Array.isArray(body.history) ? body.history.slice(-20) : [];
    const systemText = 'Tumi ' + NAME + ', ekjon caring, friendly personal AI companion. Bangla te kotha bolo (user English e bolle English e uttor dao). Uttor chhoto, warm ar natural rakho.' +
      (facts.length ? '\\nUser sombondhe tumi ja jano:\\n- ' + facts.join('\\n- ') : '');

    const upstream = await fetch(API + ':streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: history
      })
    });

    if (!upstream.ok) {
      const err = await upstream.json().catch(() => ({}));
      return send(res, upstream.status, { error: err.error?.message || 'Gemini API error ' + upstream.status });
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        try {
          const text = JSON.parse(line.slice(5)).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
          if (text) res.write('data: ' + JSON.stringify(text) + '\\n\\n');
        } catch {}
      }
    }
    res.end('data: [DONE]\\n\\n');
  } catch (error) {
    if (!res.headersSent) return send(res, 500, { error: error.message || 'Server error' });
    res.end();
  }
};
