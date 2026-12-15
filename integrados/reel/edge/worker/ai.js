// Cadeia de IAs gratuitas com reserva automática.
// Cada tarefa tem a sua ordem de preferência; se um provedor falhar (sem chave, limite, erro, resposta inválida), o próximo assume.
// Chaves: secrets do Worker (env.GROQ_API_KEY ...) OU enviadas pelo usuário na requisição (keys.groq ...), que têm prioridade.
// Modelos podem ser trocados por variável de ambiente (ex.: MODEL_GROQ) sem mexer no código.

export const TEXT_PROVIDERS = {
  anthropic:   { label: "Claude (Anthropic)", keyName: "ANTHROPIC_API_KEY", model: "claude-haiku-4-5" },
  gemini:      { label: "Google Gemini",       keyName: "GEMINI_API_KEY",      model: "gemini-2.5-flash" },
  groq:        { label: "Groq",                keyName: "GROQ_API_KEY",        base: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  mistral:     { label: "Mistral",             keyName: "MISTRAL_API_KEY",     base: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
  cerebras:    { label: "Cerebras",            keyName: "CEREBRAS_API_KEY",    base: "https://api.cerebras.ai/v1", model: "llama-3.3-70b" },
  openrouter:  { label: "OpenRouter (grátis)", keyName: "OPENROUTER_API_KEY",  base: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free" },
  github:      { label: "GitHub Models",       keyName: "GITHUB_MODELS_TOKEN", base: "https://models.github.ai/inference", model: "openai/gpt-4o-mini" },
  huggingface: { label: "Hugging Face",        keyName: "HF_API_KEY",          base: "https://router.huggingface.co/v1", model: "meta-llama/Llama-3.3-70B-Instruct" },
  cloudflare:  { label: "Cloudflare Workers AI", keyName: null,                model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
};
export const IMAGE_PROVIDERS = {
  geminiimg:    { label: "Gemini Imagem",     keyName: "GEMINI_API_KEY", keyRef: "gemini" },
  cloudflare:   { label: "Cloudflare FLUX",   keyName: null },
  huggingface:  { label: "Hugging Face FLUX", keyName: "HF_API_KEY" },
  pollinations: { label: "Pollinations",      keyName: null, open: true }, // funciona sem chave (a chave só tira limite)
};
export const VOICE_PROVIDERS = {
  edge:       { label: "Microsoft Edge TTS", keyName: null, open: true },
  cloudflare: { label: "Cloudflare MeloTTS", keyName: null },
};

// Ordem por função: cada IA entra onde é mais forte; as outras viram reserva.
export const TASK_ORDER = {
  script:    ["anthropic", "gemini", "mistral", "openrouter", "github", "groq", "cerebras", "huggingface", "cloudflare"],
  scene:     ["groq", "cerebras", "gemini", "mistral", "openrouter", "github", "cloudflare", "huggingface"],
  imgprompt: ["mistral", "groq", "gemini", "cerebras", "openrouter", "github", "cloudflare", "huggingface"],
  inspire:   ["groq", "cerebras", "mistral", "gemini", "openrouter", "github", "cloudflare", "huggingface"],
};

const refOf = (id, p) => p.keyRef || id;
const keyFor = (id, p, env, keys) => (keys && keys[refOf(id, p)]) || (p.keyName && env[p.keyName]) || "";
const ready = (id, p, env, keys) => (p.keyName === null ? (id === "cloudflare" ? !!env.AI : true) : !!keyFor(id, p, env, keys));
const modelOf = (id, p, env) => env["MODEL_" + id.toUpperCase()] || p.model;

export function status(env, keys = {}) {
  const f = (obj) => Object.entries(obj).map(([id, p]) => ({ id, label: p.label, ready: ready(id, p, env, keys), needsKey: p.keyName !== null && !p.open, keyId: refOf(id, p) }));
  return { text: f(TEXT_PROVIDERS), image: f(IMAGE_PROVIDERS), voice: f(VOICE_PROVIDERS), order: TASK_ORDER };
}

async function timed(fetchImpl, url, init, ms = 40000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { return await fetchImpl(url, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}
const stripFence = (s) => s.replace(/^\s*```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();

async function callText(id, p, env, keys, { messages, json, temperature }, fetchImpl) {
  const key = keyFor(id, p, env, keys), model = modelOf(id, p, env);
  if (id === "cloudflare") {
    const r = await env.AI.run(model, { messages, temperature, max_tokens: 4096 });
    const out = typeof r === "string" ? r : r?.response ?? r?.choices?.[0]?.message?.content ?? "";
    return typeof out === "string" ? out : JSON.stringify(out); // o Workers AI devolve objeto quando a resposta é JSON
  }
  if (id === "anthropic") {
    const sys = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const body = { model, max_tokens: 4096, temperature: Math.min(1, temperature), messages: messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })), ...(sys ? { system: sys + (json ? "\nResponda somente com JSON válido, sem texto fora do JSON." : "") } : {}) };
    const r = await timed(fetchImpl, "https://api.anthropic.com/v1/messages", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) }, 60000);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return (j.content || []).map((x) => x.text || "").join("");
  }
  if (id === "gemini") {
    const sys = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const contents = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    const body = { contents, generationConfig: { temperature, ...(json ? { responseMimeType: "application/json" } : {}) } };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    const r = await timed(fetchImpl, `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) }, 60000);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return j.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "";
  }
  const body = { model, messages, temperature, ...(json && !["github", "huggingface"].includes(id) ? { response_format: { type: "json_object" } } : {}) };
  const r = await timed(fetchImpl, p.base + "/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: JSON.stringify(body) }, 60000);
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  return j.choices?.[0]?.message?.content || "";
}

// validate(texto) deve lançar erro se a resposta não servir (ex.: JSON inválido) → passa para a próxima IA.
export async function runText(task, { messages, json = false, temperature = 0.8, validate }, env, keys = {}, fetchImpl = fetch) {
  const tried = [];
  for (const id of TASK_ORDER[task] || TASK_ORDER.script) {
    const p = TEXT_PROVIDERS[id];
    if (!ready(id, p, env, keys)) { tried.push({ id, skipped: "sem chave" }); continue; }
    try {
      let text = await callText(id, p, env, keys, { messages, json, temperature }, fetchImpl);
      if (typeof text !== "string") text = JSON.stringify(text ?? "");
      if (json) text = stripFence(text);
      if (!text || !text.trim()) throw new Error("resposta vazia");
      const value = validate ? validate(text) : text;
      return { provider: id, label: p.label, value, tried };
    } catch (e) { tried.push({ id, error: String(e.message || e).slice(0, 80) }); }
  }
  const err = new Error("Nenhuma IA de texto respondeu"); err.tried = tried; throw err;
}

const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const dataUrlParts = (u) => { const m = /^data:([^;]+);base64,(.+)$/.exec(u || ""); return m ? { mime: m[1], data: m[2] } : null; };

export async function runImage({ prompt, width = 576, height = 1024, refs = [] }, env, keys = {}, fetchImpl = fetch) {
  const tried = [];
  const order = refs.length ? ["geminiimg", "cloudflare", "huggingface", "pollinations"] : ["cloudflare", "huggingface", "pollinations", "geminiimg"];
  for (const id of order) {
    const p = IMAGE_PROVIDERS[id];
    if (!ready(id, p, env, keys)) { tried.push({ id, skipped: "sem chave" }); continue; }
    try {
      let bytes, mime = "image/jpeg";
      if (id === "cloudflare") {
        const r = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: prompt.slice(0, 2000), steps: 4 });
        if (!r?.image) throw new Error("sem imagem");
        bytes = b64ToBytes(r.image);
      } else if (id === "geminiimg") {
        const parts = [{ text: prompt }];
        for (const u of refs.slice(0, 4)) { const d = dataUrlParts(u); if (d) parts.push({ inline_data: { mime_type: d.mime, data: d.data } }); }
        const r = await timed(fetchImpl, `https://generativelanguage.googleapis.com/v1beta/models/${modelOf("geminiimg", { model: "gemini-2.5-flash-image" }, env)}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": keyFor(id, p, env, keys) }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ["IMAGE"] } }) }, 60000);
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        const d = j.candidates?.[0]?.content?.parts?.map((x) => x.inlineData || x.inline_data).find(Boolean);
        if (!d) throw new Error("sem imagem");
        bytes = b64ToBytes(d.data); mime = d.mimeType || d.mime_type || "image/png";
      } else if (id === "huggingface") {
        const r = await timed(fetchImpl, "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + keyFor(id, p, env, keys) }, body: JSON.stringify({ inputs: prompt }) }, 60000);
        if (!r.ok) throw new Error("HTTP " + r.status);
        mime = r.headers.get("content-type") || "image/jpeg"; bytes = new Uint8Array(await r.arrayBuffer());
      } else {
        const tok = keys.pollinations || env.POLLINATIONS_TOKEN;
        const u = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}?width=${width}&height=${height}&nologo=true&model=flux&seed=${Math.floor(Math.random() * 1e6)}` + (tok ? `&token=${encodeURIComponent(tok)}` : "");
        const r = await timed(fetchImpl, u, {}, 60000);
        if (!r.ok) throw new Error("HTTP " + r.status);
        mime = r.headers.get("content-type") || "image/jpeg"; bytes = new Uint8Array(await r.arrayBuffer());
      }
      if (!bytes || bytes.length < 2000 || !/^image\//.test(mime)) throw new Error("imagem inválida");
      return { provider: id, label: p.label, bytes, mime, tried };
    } catch (e) { tried.push({ id, error: String(e.message || e).slice(0, 80) }); }
  }
  const err = new Error("Nenhuma IA de imagem respondeu"); err.tried = tried; throw err;
}

// Voz reserva (o Edge TTS é tentado antes, em index.js). MeloTTS fala en/es/fr/zh/jp/kr — não tem português.
export async function cloudflareVoice(text, env, lang = "en") {
  if (!env.AI) throw new Error("sem binding AI");
  const r = await env.AI.run("@cf/myshell-ai/melotts", { prompt: text, lang });
  const a = typeof r === "string" ? r : r?.audio;
  if (!a) throw new Error("sem áudio");
  return b64ToBytes(a);
}
