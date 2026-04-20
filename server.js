require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', hasKey: !!GROQ_API_KEY });
});

// Chat endpoint — proxies to Groq
app.post('/api/chat', async (req, res) => {
  if (!GROQ_API_KEY) {
    return res.status(500).json({ error: 'GROQ_API_KEY missing in .env' });
  }

  const { model, messages, temperature, max_tokens, top_p, stream, system } = req.body;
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

  try {
    const groqResp = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify(body)
    });

    if (!groqResp.ok) {
      const err = await groqResp.json().catch(() => ({}));
      return res.status(groqResp.status).json({ error: err.error?.message || 'Groq error' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Accel-Buffering', 'no');
    groqResp.body.pipe(res);
    groqResp.body.on('error', () => res.end());
    req.on('close', () => groqResp.body.destroy());

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚀 Aivora running at http://localhost:${PORT}`);
  console.log(`   API Key: ${GROQ_API_KEY ? '✅ Set' : '❌ Missing — add to .env'}\n`);
});