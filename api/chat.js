// Vercel Serverless Function — Groq API Proxy (NON-STREAMING, STABLE)

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

module.exports = async (req, res) => {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Missing GROQ_API_KEY in environment variables",
      });
    }

    const {
      model,
      messages,
      temperature,
      max_tokens,
      top_p,
      system,
    } = req.body || {};

    // Build message array safely
    const apiMessages = [];

    if (system) {
      apiMessages.push({ role: "system", content: system });
    }

    if (Array.isArray(messages)) {
      apiMessages.push(...messages);
    } else {
      return res.status(400).json({
        error: "Invalid 'messages' format (must be array)",
      });
    }

    const body = {
      model: model || "llama-3.3-70b-versatile",
      messages: apiMessages,
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 1024,
      top_p: top_p ?? 1,
      stream: false, // 🚨 IMPORTANT: disable streaming
    };

    const response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Groq API error",
      });
    }

    // Extract reply safely
    const reply =
      data?.choices?.[0]?.message?.content || "No response from model";

    return res.status(200).json({ reply });
  } catch (err) {
    console.error("API ERROR:", err);
    return res.status(500).json({
      error: "Internal server error",
      details: err.message,
    });
  }
};