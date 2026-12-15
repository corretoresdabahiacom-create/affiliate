import test from "node:test"; import assert from "node:assert/strict";
import { handle } from "../worker/index.js";
import { runText, runImage, status } from "../worker/ai.js";
import { validateScript, plan } from "../worker/drama.js";

const okAuth = async () => ({ sub: "u" });
const mkScript = (n) => JSON.stringify({ title: "T", logline: "l", synopsis: "s", characters: [{ name: "Ana", gender: "f", look: "x" }],
  scenes: Array.from({ length: n }, (_, i) => ({ place: "Rua", visual: "street at night", motion: "zoom_in", lines: [{ speaker: "Ana", text: "Fala " + i }] })) });
const chat = (content) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const req = (path, body, h = {}) => new Request("https://w.test" + path, { method: "POST", headers: { Authorization: "Bearer x", "Content-Type": "application/json", ...h }, body: JSON.stringify(body) });

test("sem login → 401", async () => {
  const r = await handle(req("/ai/status", {}), {}, { verify: async () => { throw new Error("x"); } });
  assert.equal(r.status, 401);
});

test("roteiro: pula IA sem chave, troca de IA em erro e em JSON inválido, e para na primeira que serve", async () => {
  const calls = [];
  const f = async (url, init) => {
    calls.push(url);
    if (url.includes("generativelanguage")) return new Response("x", { status: 429 });          // gemini: limite
    if (url.includes("mistral")) return chat("isto não é json");                                   // mistral: inválido
    if (url.includes("openrouter")) throw new Error("rede");                                       // openrouter: queda
    if (url.includes("groq")) return chat("```json\n" + mkScript(5) + "\n```");                    // groq: ok (com cerca de código)
    throw new Error("não deveria chegar aqui: " + url);
  };
  const env = { GEMINI_API_KEY: "g", MISTRAL_API_KEY: "m", OPENROUTER_API_KEY: "o", GROQ_API_KEY: "q", FIREBASE_PROJECT_ID: "p" };
  const r = await handle(req("/drama/script", { idea: "CEO disfarçado", genre: "ceo", minutes: 1 }), env, { verify: okAuth, fetch: f });
  const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.provider, "Groq"); assert.equal(j.script.scenes.length, 5);
  assert.deepEqual(j.tried.map((t) => t.id), ["anthropic", "gemini", "mistral", "openrouter", "github"]);
  assert.ok(j.tried[0].skipped && j.tried[1].error && j.tried[2].error && j.tried[3].error && j.tried[4].skipped);
  assert.ok(!calls.some((u) => u.includes("cerebras")));
});

test("cada função usa sua ordem (cena começa pela Groq; roteiro pela Gemini)", async () => {
  const seen = [];
  const f = async (url) => { seen.push(url); return chat("ok"); };
  const env = { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" };
  await runText("scene", { messages: [] }, env, {}, f);
  assert.ok(seen[0].includes("groq"));
  seen.length = 0;
  await runText("script", { messages: [] }, env, {}, async (u) => { seen.push(u); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] })); });
  assert.ok(seen[0].includes("generativelanguage"));
});

test("chave do usuário (keys) tem prioridade e ativa a IA", async () => {
  const f = async (url, init) => { assert.ok(url.includes("groq")); assert.equal(init.headers.Authorization, "Bearer minha"); return chat("oi"); };
  const r = await runText("scene", { messages: [] }, {}, { groq: "minha" }, f);
  assert.equal(r.provider, "groq");
});

test("todas falham → erro com a lista do que foi tentado", async () => {
  await assert.rejects(runText("script", { messages: [] }, { GROQ_API_KEY: "q" }, {}, async () => new Response("", { status: 500 })), (e) => e.tried.some((t) => t.id === "groq" && t.error));
});

test("Cloudflare Workers AI entra como reserva e sem chave", async () => {
  const env = { AI: { run: async (m) => ({ response: "veio do cloudflare" }) } };
  const r = await runText("script", { messages: [] }, env, {}, async () => { throw new Error("nada"); });
  assert.equal(r.provider, "cloudflare"); assert.equal(r.value, "veio do cloudflare");
});

test("imagem: cai de IA em IA até Pollinations (sem chave)", async () => {
  const big = new Uint8Array(5000).fill(7);
  const env = { AI: { run: async () => { throw new Error("cota"); } }, HF_API_KEY: "h" };
  const f = async (url) => url.includes("huggingface") ? new Response("no", { status: 503 }) : new Response(big, { headers: { "content-type": "image/jpeg" } });
  const r = await runImage({ prompt: "x" }, env, {}, f);
  assert.equal(r.provider, "pollinations"); assert.deepEqual(r.tried.map((t) => t.id), ["cloudflare", "huggingface"]);
});

test("imagem com personagem de referência prefere Gemini", async () => {
  const d = Buffer.alloc(5000, 1).toString("base64");
  const f = async (url, init) => { assert.ok(url.includes("gemini-2.5-flash-image")); assert.ok(JSON.parse(init.body).contents[0].parts.length === 2); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: d } }] } }] })); };
  const r = await runImage({ prompt: "x", refs: ["data:image/png;base64,AAAA"] }, { GEMINI_API_KEY: "g" }, {}, f);
  assert.equal(r.provider, "geminiimg");
});

test("voz: Edge falha → MeloTTS assume", async () => {
  const env = { FIREBASE_PROJECT_ID: "p", AI: { run: async () => ({ audio: Buffer.from("mp3data").toString("base64") }) } };
  const r = await handle(req("/tts", { text: "Olá" }), env, { verify: okAuth, edge: async () => { throw new Error("403") } });
  assert.equal(r.status, 200); assert.match(r.headers.get("X-Provider"), /MeloTTS/);
});

test("voz: Edge ok", async () => {
  const r = await handle(req("/tts", { text: "Olá" }), {}, { verify: okAuth, edge: async () => new Uint8Array([1, 2, 3]) });
  assert.equal(r.headers.get("X-Provider"), "Edge TTS");
});

test("validação do roteiro e limites de cenas", () => {
  assert.equal(validateScript(mkScript(5), 1).scenes.length, 5);
  assert.equal(validateScript(mkScript(9), 1).scenes.length, 5);   // corta o excesso
  assert.throws(() => validateScript(mkScript(2), 3));             // poucas cenas p/ 3 min
  assert.throws(() => validateScript("{", 1));
  assert.deepEqual([1, 3, 5].map((m) => plan(m).scenes), [5, 15, 20]);
});

test("status mostra quem está pronto", () => {
  const s = status({ GROQ_API_KEY: "q" });
  assert.equal(s.text.find((x) => x.id === "groq").ready, true);
  assert.equal(s.text.find((x) => x.id === "gemini").ready, false);
  assert.equal(s.image.find((x) => x.id === "pollinations").ready, true);
});

test("mesma origem (site e API no mesmo Worker) é aceita; origem estranha é recusada", async () => {
  const mk = (origin) => new Request("https://w.test/ai/status", { method: "POST", headers: { Origin: origin, Authorization: "Bearer x", "Content-Type": "application/json" }, body: "{}" });
  assert.equal((await handle(mk("https://w.test"), {}, { verify: okAuth })).status, 200);
  assert.equal((await handle(mk("https://outro.com"), {}, { verify: okAuth })).status, 403);
});

test("Cloudflare devolve a resposta JSON já como objeto → vira texto e passa na validação", async () => {
  const obj = JSON.parse(mkScript(5));
  const env = { AI: { run: async () => ({ response: obj }) } };
  const r = await runText("script", { messages: [], json: true, validate: (t) => validateScript(t, 1) }, env, {}, async () => { throw new Error("x"); });
  assert.equal(r.provider, "cloudflare"); assert.equal(r.value.scenes.length, 5);
});

test("Claude (Anthropic) com chave do usuário é usado primeiro e responde no formato da API", async () => {
  let seen;
  const f = async (url, init) => { seen = { url, h: init.headers, b: JSON.parse(init.body) }; return new Response(JSON.stringify({ content: [{ type: "text", text: mkScript(5) }] }), { status: 200 }); };
  const r = await runText("script", { messages: [{ role: "system", content: "sys" }, { role: "user", content: "oi" }], json: true }, {}, { anthropic: "sk-ant-x" }, f);
  assert.equal(r.provider, "anthropic");
  assert.equal(seen.url, "https://api.anthropic.com/v1/messages");
  assert.equal(seen.h["x-api-key"], "sk-ant-x"); assert.equal(seen.h["anthropic-version"], "2023-06-01");
  assert.ok(seen.b.system.includes("sys") && seen.b.messages.every((m) => m.role !== "system"));
});
