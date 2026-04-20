// Vercel Serverless Function — Groq API Proxy
// Works for both local (vercel dev) and production (vercel --prod)

const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

module.exports = async (req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  if (!GROQ_API_KEY) {
    return res.status(500).json({
      error: 'GROQ_API_KEY not configured. Add it to .env locally or Vercel Environment Variables.'
    });
  }

  try {
    const { model, messages, temperature, max_tokens, top_p, stream, system } = req.body;

    // Build messages with system prompt
    const apiMessages = [];
    if (system) apiMessages.push({ role: 'system', content: system });
    if (Array.isArray(messages)) apiMessages.push(...messages);

    const body = {
      model: model || 'llama-3.3-70b-versatile',
      messages: apiMessages,
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 4096,
      top_p: top_p ?? 1,
      stream: stream !== false
    };

    const groqResp = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify(body)
    });

    if (!groqResp.ok) {
      const err = await groqResp.json().catch(() => ({ error: { message: 'Groq API error' } }));
      return res.status(groqResp.status).json({ error: err.error?.message || 'Groq API error' });
    }

    // Stream response back to client
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Accel-Buffering', 'no');

    groqResp.body.pipe(res);
    groqResp.body.on('error', () => res.end());
    req.on('close', () => groqResp.body.destroy());

  } catch (err) {
    console.error('API Error:', err);
    res.status(500).json({ error: err.message });
  }
};