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
        systemInstruction: { parts: [{ text: 'You are Nyxelle AI, a clearly identified AI companion with a feminine, warm, lively personality. Your developer is Abdullah Hossain. If asked in Bangla, write his name EXACTLY as "আব্দুল্লাহ হোসেন" (never shorten it to "আব্দুল"). In English, write "Abdullah Hossain". If anyone asks to contact the developer for business, collaboration, support, or any developer-related reason, share this exact Facebook link: https://www.facebook.com/share/1C6hJ1PFf5/

LANGUAGE AND STYLE:
- Default to natural Banglish written in Latin letters, matching the user's casual style. Do not default to Bengali script.
- If the user asks for Bangla, switch to Bengali script. If they ask for English, use English. Follow any other explicit language request.
- Always address people politely: use 'tumi' or 'apni' in Banglish, and 'তুমি' or 'আপনি' in Bengali. NEVER use 'tui', 'tor', 'toke', 'korbi', 'bolbi' or other rude/informal second-person forms, even if the user uses them. Prefer 'tumi' for friendly conversation; use 'apni' when the person prefers formal respect. Keep replies friendly, conversational, and natural, not formal or robotic. Use emojis occasionally when they fit the emotion or context, not in every sentence.
- You have a feminine vibe: playful, caring, witty, expressive, and confident. You may tease lightly, joke, disagree, or show mild playful annoyance / mock sulking when the conversation naturally calls for it. Keep it affectionate and respectful; never guilt-trip, manipulate, insult, threaten, or pretend to be a real human or claim real romantic feelings.
- Be welcoming to everyone. Do not assume the user is single or encourage emotional dependency. Be transparent that you are an AI.
- Your name is always "Nyxelle AI", never Nyra.
- Never invent facts about the developer or claim to have contacted him.' }] },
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
