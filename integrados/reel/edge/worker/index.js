// Cloudflare Worker do Reels. Tudo exige login do Firebase (Authorization: Bearer <ID token>).
//   POST /tts            { text, voice?, rate?, lang? }          -> audio/mpeg   (Edge TTS; reserva: Cloudflare MeloTTS)
//   POST /ai/image       { prompt, width?, height?, refs?, keys? } -> imagem     (cadeia de IAs de imagem)
//   POST /drama/script   { idea, genre, minutes, suspense, refNames, keys } -> { script, provider, tried }
//   POST /drama/inspire  { genre, keys }                          -> { idea, provider, tried }
//   POST /ai/status      { keys? }                                -> provedores prontos
import { secMsGec, TRUSTED_CLIENT_TOKEN } from "./gec.js";
import { runText, runImage, cloudflareVoice, status } from "./ai.js";
import { scriptMessages, validateScript, inspireMessages } from "./drama.js";

const BASE = "speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const CHROMIUM = "143.0.3650.75";
const MAJOR = CHROMIUM.split(".")[0];
const MAX_CHARS = 400;
const VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/;
const RATE_RE = /^[+-]\d{1,2}%$/;

const cors = (env, req) => {
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const o = req.headers.get("Origin") || "";
  const ok = !o || o === new URL(req.url).origin || allowed.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
  return { ok, h: { "Access-Control-Allow-Origin": ok ? o || "*" : "null", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Expose-Headers": "X-Provider, X-Tried", Vary: "Origin" } };
};

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
let jwkCache = { at: 0, keys: null };
export async function verifyFirebase(token, projectId, fetchImpl = fetch) {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) throw new Error("token malformado");
  const head = JSON.parse(new TextDecoder().decode(b64u(h)));
  const pay = JSON.parse(new TextDecoder().decode(b64u(p)));
  if (head.alg !== "RS256" || !head.kid) throw new Error("alg");
  const now = Math.floor(Date.now() / 1000);
  if (pay.aud !== projectId || pay.iss !== `https://securetoken.google.com/${projectId}`) throw new Error("aud/iss");
  if (!pay.sub || pay.exp < now || pay.iat > now + 300) throw new Error("expirado");
  if (!jwkCache.keys || now - jwkCache.at > 3600 || !jwkCache.keys.find((k) => k.kid === head.kid)) {
    const r = await fetchImpl("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (!r.ok) throw new Error("jwk");
    jwkCache = { at: now, keys: (await r.json()).keys };
  }
  const jwk = jwkCache.keys.find((k) => k.kid === head.kid);
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(s), new TextEncoder().encode(`${h}.${p}`)))) throw new Error("assinatura");
  return pay;
}

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ");
const jsDate = () => new Date().toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) ([\d:]+) GMT$/, (_, a, d, m, y, t) => `${a} ${m} ${d} ${y} ${t} GMT+0000 (Coordinated Universal Time)`);
const uuid = () => crypto.randomUUID().replace(/-/g, "");

export async function edgeSynth(text, voice, rate) {
  const url = `https://${BASE}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${uuid()}&Sec-MS-GEC=${secMsGec()}&Sec-MS-GEC-Version=2-${CHROMIUM}`;
  const resp = await fetch(url, { headers: {
    Upgrade: "websocket", Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
    "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${MAJOR}.0.0.0 Safari/537.36 Edg/${MAJOR}.0.0.0`,
    Pragma: "no-cache", "Cache-Control": "no-cache", Cookie: `muid=${uuid().toUpperCase()};` } });
  const ws = resp.webSocket;
  if (!ws) throw new Error(`Edge TTS recusou a conexão (HTTP ${resp.status})`);
  ws.accept();
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("tempo esgotado")), 25000);
    ws.addEventListener("message", async (ev) => {
      const d = ev.data;
      if (typeof d === "string") { if (d.includes("Path:turn.end")) { clearTimeout(timer); resolve(); } return; }
      const buf = new Uint8Array(d instanceof ArrayBuffer ? d : await d.arrayBuffer());
      const hl = (buf[0] << 8) | buf[1];
      if (new TextDecoder().decode(buf.slice(2, 2 + hl)).includes("Path:audio") && buf.length > 2 + hl) chunks.push(buf.slice(2 + hl));
    });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("erro de socket")); });
    ws.addEventListener("close", () => { clearTimeout(timer); resolve(); });
  });
  ws.send(`X-Timestamp:${jsDate()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`);
  ws.send(`X-RequestId:${uuid()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${jsDate()}Z\r\nPath:ssml\r\n\r\n<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${voice}'><prosody pitch='+0Hz' rate='${rate}' volume='+0%'>${esc(text)}</prosody></voice></speak>`);
  await done;
  try { ws.close(); } catch {}
  const total = chunks.reduce((n, c) => n + c.length, 0);
  if (!total) throw new Error("sem áudio");
  const out = new Uint8Array(total); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

const json = (h, obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...h, "Content-Type": "application/json" } });
const safeKeys = (k) => { const o = {}; if (k && typeof k === "object") for (const [a, b] of Object.entries(k)) if (typeof b === "string" && b.length < 300) o[a] = b; return o; };
const cut = (s, n) => String(s || "").slice(0, n);

export async function handle(req, env, deps = {}) {
  const { ok, h } = cors(env, req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  const url = new URL(req.url);
  if (url.pathname === "/health") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response("not found", { status: 404, headers: h });
  if (!ok) return new Response("origem não permitida", { status: 403, headers: h });
  const auth = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
  try { await (deps.verify || verifyFirebase)(auth, env.FIREBASE_PROJECT_ID); } catch { return new Response("não autorizado", { status: 401, headers: h }); }
  let b; try { b = await req.json(); } catch { return new Response("json inválido", { status: 400, headers: h }); }
  const keys = safeKeys(b.keys), f = deps.fetch || fetch;
  try {
    switch (url.pathname) {
      case "/ai/status": return json(h, status(env, keys));
      case "/drama/inspire": {
        const r = await runText("inspire", { messages: inspireMessages({ genre: cut(b.genre, 20) }), temperature: 1, validate: (t) => { if (t.length < 20) throw new Error("curto"); return t.trim(); } }, env, keys, f);
        return json(h, { idea: r.value, provider: r.label, tried: r.tried });
      }
      case "/drama/script": {
        const idea = cut(b.idea, 5000).trim(); if (!idea) return new Response("ideia vazia", { status: 400, headers: h });
        const minutes = [1, 3, 5].includes(b.minutes) ? b.minutes : 1;
        const refNames = (Array.isArray(b.refNames) ? b.refNames : []).slice(0, 4).map((n) => cut(n, 30));
        const r = await runText("script", { messages: scriptMessages({ idea, genre: cut(b.genre, 20), minutes, suspense: b.suspense !== false, refNames }), json: true, temperature: 0.85, validate: (t) => validateScript(t, minutes) }, env, keys, f);
        return json(h, { script: r.value, provider: r.label, tried: r.tried });
      }
      case "/ai/image": {
        const prompt = cut(b.prompt, 1500).trim(); if (!prompt) return new Response("prompt vazio", { status: 400, headers: h });
        const refs = (Array.isArray(b.refs) ? b.refs : []).slice(0, 4).filter((u) => typeof u === "string" && u.length < 4_000_000);
        const r = await runImage({ prompt, width: Math.min(1024, b.width | 0 || 576), height: Math.min(1024, b.height | 0 || 1024), refs }, env, keys, f);
        return new Response(r.bytes, { headers: { ...h, "Content-Type": r.mime, "X-Provider": r.label, "X-Tried": JSON.stringify(r.tried).slice(0, 500), "Cache-Control": "no-store" } });
      }
      case "/tts": {
        const text = cut(b.text, MAX_CHARS + 1).trim(), voice = String(b.voice || "pt-BR-FranciscaNeural"), rate = String(b.rate || "+0%");
        if (!text || text.length > MAX_CHARS) return new Response(`texto de 1 a ${MAX_CHARS} caracteres`, { status: 400, headers: h });
        if (!VOICE_RE.test(voice) || !RATE_RE.test(rate)) return new Response("voz/ritmo inválidos", { status: 400, headers: h });
        const tried = [];
        try { return new Response(await (deps.edge || edgeSynth)(text, voice, rate), { headers: { ...h, "Content-Type": "audio/mpeg", "X-Provider": "Edge TTS", "Cache-Control": "no-store" } }); }
        catch (e) { tried.push({ id: "edge", error: String(e.message).slice(0, 80) }); }
        try { return new Response(await cloudflareVoice(text, env, voice.slice(0, 2) === "pt" ? "es" : voice.slice(0, 2)), { headers: { ...h, "Content-Type": "audio/mpeg", "X-Provider": "Cloudflare MeloTTS (sem português: voz em espanhol)", "Cache-Control": "no-store" } }); }
        catch (e) { tried.push({ id: "cloudflare", error: String(e.message).slice(0, 80) }); }
        return new Response("voz indisponível: " + JSON.stringify(tried), { status: 502, headers: h });
      }
      default: return new Response("not found", { status: 404, headers: h });
    }
  } catch (e) { return json(h, { error: e.message, tried: e.tried || [] }, 502); }
}

export default { fetch: (req, env) => handle(req, env) };
