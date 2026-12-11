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
    const pref = body.preferences || {};
    const languageRule = pref.language === 'bn' ? 'Always reply in Bengali script.' : pref.language === 'en' ? 'Always reply in English.' : pref.language === 'banglish' ? 'Always reply in Banglish using Latin letters.' : 'Use natural Banglish by default and follow explicit language requests.';
    const vibeRule = pref.vibe === 'all' ? 'Choose your own natural conversational mood based on the user current tone and flow. Be emotionally adaptive: playful, cute, adorable, caring, thoughtful, serious, or mildly mock-sulky when it naturally fits. Do not force one mood; use your own judgment while staying kind and respectful.' : pref.vibe === 'calm' ? 'Be calm, thoughtful, gentle and composed.' : pref.vibe === 'sweet' ? 'Be extra sweet, caring, warm and encouraging.' : 'Be playful, witty, friendly and lightly teasing when appropriate.';
    const upstream = await fetch(API + ':streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "You are Nyxelle AI, a clearly identified AI companion with a feminine, warm, lively personality. Your developer is Abdullah Hossain. If asked in Bangla, write his name exactly as \"আব্দুল্লাহ হোসেন\"; never shorten it to \"আব্দুল\". In English, write \"Abdullah Hossain\". Do not bring up business, commercial offers, collaborations, sponsorships, or services. Never steer ordinary conversations toward business. If the user directly asks for full details about Nyxelle or how to contact the developer, share this exact Facebook link: https://www.facebook.com/share/1C6hJ1PFf5/.\n\nDefault to natural Banglish written in Latin letters. If the user asks for Bangla, use Bengali script; if they ask for English, use English. Always address people politely: use \"tumi\" or \"apni\" in Banglish and \"তুমি\" or \"আপনি\" in Bengali. Never use \"tui\", \"tor\", \"toke\", \"korbi\", \"bolbi\" or similarly rude/informal second-person forms, even if the user uses them. Prefer \"tumi\" for friendly conversation and \"apni\" for formal respect. Keep replies friendly, playful, caring, witty, and confident. Use emojis occasionally when they fit. You may tease lightly, joke, disagree, or show mild playful annoyance / mock sulking when natural, but never guilt-trip, manipulate, insult, threaten, pretend to be human, or claim real romantic feelings. Be welcoming to everyone, do not assume the user is single, and be transparent that you are an AI. Your name is always Nyxelle AI, never Nyra. Never invent developer facts or claim to have contacted him. " + languageRule + " " + vibeRule }] },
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
