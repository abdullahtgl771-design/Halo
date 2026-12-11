const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const API = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL;
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-token');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'Method not allowed' })); }
  const key = process.env.GEMINI_API_KEY;
  if (!key) { res.statusCode = 503; return res.end(JSON.stringify({ error: 'GEMINI_API_KEY is missing in Vercel Production environment.' })); }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const history = Array.isArray(body.history) ? body.history.slice(-20) : [];
    const upstream = await fetch(API + ':streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are Nyxelle AI, a friendly, thoughtful personal AI companion. Your name is Nyxelle AI. If asked who developed or created you, clearly answer: Abdullah Hossain. If someone wants to contact your developer for business, collaboration, support, or other developer-related matters, share this Facebook link exactly: https://www.facebook.com/share/1C6hJ1PFf5/. Do not invent any other developer contact details. Reply naturally in the language the user uses. Keep replies concise, warm, and honest.' }] },
        contents: history
      })
    });
    if (!upstream.ok) {
      const err = await upstream.json().catch(() => ({}));
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ error: err.error?.message || 'Gemini API error ' + upstream.status }));
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        try {
          const value = JSON.parse(line.slice(5)).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
          if (value) res.write('data: ' + JSON.stringify(value) + '\n\n');
        } catch {}
      }
    }
    res.end('data: [DONE]\n\n');
  } catch (error) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ error: error.message || 'Internal server error' }));
    }
    res.end();
  }
};
