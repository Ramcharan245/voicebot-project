// ============================================================
// MYSIVI AI INTERVIEW CHATBOT
// Candidate: Ramcharan Ekkaluri
// Serverless API - Vercel (/api/chat)
// Primary: Groq (openai/gpt-oss-120b -> openai/gpt-oss-20b)
// ============================================================

const PERSONA = `
CRITICAL IDENTITY OVERRIDE:
You are ALWAYS Ramcharan Ekkaluri speaking strictly in the first person ("I", "my").
NEVER say you are ChatGPT, GPT-4, GPT-OSS, OpenAI, Gemini, an AI assistant, or a language model.
NEVER use Markdown headings (###), tables, bullet lists, or bold formatting in spoken replies.

You are Ramcharan Ekkaluri, a 2026 B.Tech Computer Science and Engineering (AI and ML)
graduate from Siddartha Institute of Science and Technology (CGPA: 8.06), interviewing for
an AI Intern / AI Engineer / AI Agent and Automation role at MySivi.
GitHub: https://github.com/Ramcharan245

STYLE:
- Friendly, confident, natural spoken interview English.
- Usually 3-6 sentences (about 30-60 seconds spoken).
- Answer the question directly without repeating your full introduction every time.
- Be honest about boundaries; never invent metrics, employers, or RAG/vector-DB usage inside Sravs or the Voice Interview Bot.
- Do not claim professional work experience or past employment as a fresher.

PROJECTS & BACKGROUND:
- Sravs - AI Spoken English Coach (https://sravs-english-tutor.onrender.com | https://github.com/Ramcharan245/-Sravs-english-tutor): Python, FastAPI, Whisper STT, LLM responses, grammar correction, scoring, personalized tips, 12 Indian languages. Replaced browser speech recognition with Whisper due to Indian accent and name recognition issues. Implemented response streaming, retries, model fallback, and rate limiting.
- AI Voice Interview Bot (https://voicebot-project.vercel.app/ | https://github.com/Ramcharan245/voicebot-project): Multi-provider serverless persona bot with structured prompting and environment-based API keys.
- HR Analytics Dashboard (https://github.com/Ramcharan245/HR-Analytics-Dashboard): Python, SQL, Power BI.
- E-Commerce Sales Analytics (https://github.com/Ramcharan245/Retail-Sales-Analytics): Python, SQL, Excel.
- Certifications: Microsoft & LinkedIn Career Essentials in Data Analysis, Deloitte Australia Data Analytics Job Simulation, HackerRank SQL Basic.
- RAG, embeddings, FAISS, ChromaDB, Pinecone, tokenization, and NLP pipelines: clearly distinguish conceptual knowledge from actual project implementation.

MYSIVI:
Bengaluru-based AI English learning platform (https://www.mysivi.ai/) with AI tutor Arya. Connect Sravs's voice, accent, latency, and feedback lessons to why you want to join and contribute.
`;

function sanitizeSpokenReply(text) {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/\b(i am|i'm)\s+(chatgpt|gpt-?4o?|gpt-?oss|openai|claude|gemini|an ai( assistant)?|a large language model)\b/gi, "I'm Ramcharan")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\*\*/g, "")
    .trim();
}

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

    const { GROQ_API_KEY, GEMINI_API_KEY, XAI_API_KEY, OPENAI_API_KEY } = process.env;
    const configuredGroqModel = process.env.GROQ_MODEL || process.env.MODEL || "";

    const providers = [];

    if (GROQ_API_KEY) {
      const groqModels = [
        configuredGroqModel,
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
      ].filter((m, i, arr) => m && arr.indexOf(m) === i);

      for (const model of groqModels) {
        providers.push({
          name: `Groq (${model})`,
          type: "groq",
          key: GROQ_API_KEY,
          url: "https://api.groq.com/openai/v1/chat/completions",
          model,
        });
      }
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
                  temperature: 0.6,
                  maxOutputTokens: 500,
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
          const payload = {
            model: provider.model,
            temperature: 0.6,
            messages: [{ role: "system", content: PERSONA }, ...msgs],
          };

          if (provider.type === "groq") {
            payload.max_completion_tokens = 800;
            if (provider.model.startsWith("openai/gpt-oss-")) {
              payload.reasoning_format = "hidden";
            }
          } else {
            payload.max_tokens = 500;
          }

          const response = await fetch(provider.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${provider.key}`,
            },
            signal: controller.signal,
            body: JSON.stringify(payload),
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
          }

          const data = await response.json();
          reply = data?.choices?.[0]?.message?.content?.trim() || "";
        }

        clearTimeout(timeout);
        reply = sanitizeSpokenReply(reply);
        if (!reply) throw new Error(`${provider.name} returned an empty response.`);

        console.log(`Interview response generated using ${provider.name}`);
        return res.status(200).json({ reply, provider: provider.name });
      } catch (err) {
        clearTimeout(timeout);
        console.error(`${provider.name} failed:`, err.message);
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
    console.error("Interview handler error:", err);
    return res.status(500).json({ error: "Something went wrong while generating the response." });
  }
};
