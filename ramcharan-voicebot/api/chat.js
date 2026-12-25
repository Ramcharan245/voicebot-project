// ============================================================
// MYSIVI AI INTERVIEW CHATBOT
// Candidate: Ramcharan Ekkaluri
// Serverless API - Vercel (/api/chat)
// ============================================================

const PERSONA = `...`; // Keep your full PERSONA string here

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const msgs = rawMessages
      .slice(-10)
      .filter((m) => m && typeof m.content === "string" && m.content.trim().length > 0)
      .map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content.trim().slice(0, 1000),
      }));

    if (!msgs.length || msgs[msgs.length - 1].role !== "user") {
      return res.status(400).json({
        error: "Invalid request. Provide a non-empty messages array ending with a user message.",
      });
    }

    const { GEMINI_API_KEY, GROQ_API_KEY, OPENAI_API_KEY, XAI_API_KEY } = process.env;

    const providers = [];
    if (GROQ_API_KEY) {
      providers.push({
        name: "Groq",
        type: "openai",
        key: GROQ_API_KEY,
        url: "https://api.groq.com/openai/v1/chat/completions",
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      });
    }
    if (GEMINI_API_KEY) {
      providers.push({
        name: "Gemini",
        type: "gemini",
        key: GEMINI_API_KEY,
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      });
    }
    if (XAI_API_KEY) {
      providers.push({
        name: "xAI",
        type: "openai",
        key: XAI_API_KEY,
        url: "https://api.x.ai/v1/chat/completions",
        model: process.env.XAI_MODEL || "grok-3-mini",
      });
    }
    if (OPENAI_API_KEY) {
      providers.push({
        name: "OpenAI",
        type: "openai",
        key: OPENAI_API_KEY,
        url: "https://api.openai.com/v1/chat/completions",
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      });
    }

    if (!providers.length) {
      return res.status(500).json({ error: "No LLM API key configured on the server." });
    }

    const failures = [];

    for (const provider of providers) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);

      try {
        let reply = "";

        if (provider.type === "gemini") {
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent?key=${encodeURIComponent(provider.key)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: PERSONA }] },
                contents: msgs.map((m) => ({
                  role: m.role === "assistant" ? "model" : "user",
                  parts: [{ text: m.content }],
                })),
                generationConfig: {
                  temperature: 0.7,
                  maxOutputTokens: 400,
                  thinkingConfig: { thinkingBudget: 0 },
                },
              }),
            }
          );

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
          }

          const data = await response.json();
          reply =
            data?.candidates?.[0]?.content?.parts
              ?.map((p) => p?.text || "")
              .join("")
              .trim() || "";
        } else {
          const response = await fetch(provider.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${provider.key}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              model: provider.model,
              temperature: 0.7,
              max_tokens: 400,
              messages: [{ role: "system", content: PERSONA }, ...msgs],
            }),
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
          }

          const data = await response.json();
          reply = data?.choices?.[0]?.message?.content?.trim() || "";
        }

        clearTimeout(timeout);
        if (!reply) throw new Error(`${provider.name} returned an empty response.`);

        return res.status(200).json({ reply, provider: provider.name });
      } catch (err) {
        clearTimeout(timeout);
        failures.push({
          provider: provider.name,
          model: provider.model,
          reason: err?.name === "AbortError" ? "Request timed out" : err.message,
        });
      }
    }

    return res.status(502).json({
      error: "All configured AI providers are currently unavailable. Please try again.",
      failures,
    });
  } catch (err) {
    return res.status(500).json({ error: "Something went wrong while generating the response." });
  }
};
