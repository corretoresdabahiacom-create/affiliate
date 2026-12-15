// Produção no navegador: imagens (IA) + vozes (IA) → montagem "de cinema" em canvas + MediaRecorder.
// Linguagem de montagem: plano geral da cena + close de cada personagem que fala (corte na fala, campo/contracampo),
// câmera na mão contínua, fusões entre planos, grão de filme, vinheta e correção de cor.
import { wrapLines } from "./lib.js";
import { VOICES } from "./data.js";
import { animate, lipsync } from "./video.js";
import { assetGet, assetPut, assetPrune, hashStr } from "./store.js";

export const FORMATS = { "9:16": [540, 960], "16:9": [960, 540] };
const FPS = 30, XFADE = 0.28, GAP = 0.22;

export function voiceFor(speaker, characters, cache) {
  const key = speaker.toLowerCase();
  if (cache[key]) return cache[key];
  if (/^narrador/.test(key)) return (cache[key] = { voice: VOICES.n, rate: "+0%" });
  const c = findChar(speaker, characters), g = c ? c.gender : "f";
  const n = Object.values(cache).filter((v) => v.g === g).length;
  return (cache[key] = { voice: VOICES[g], rate: ["+0%", "-8%", "+8%", "-4%"][n % 4], g });
}
export const findChar = (speaker, chars) => { const k = speaker.toLowerCase(); return chars.find((x) => x.name && (x.name.toLowerCase() === k || k.startsWith(x.name.toLowerCase().split(" ")[0]))); };

// ---- plano de planos (shots) de uma cena: [geral, close do 1º falante, close do 2º falante] ----
export function planShots(scene, characters, cinematic = true) {
  const shots = [{ kind: "wide", prompt: scene.visual }];
  const map = {};
  if (cinematic) for (const l of scene.lines) {
    if (/^narrador/i.test(l.speaker) || map[l.speaker] !== undefined || shots.length >= 3) continue;
    const c = findChar(l.speaker, characters);
    map[l.speaker] = shots.length;
    shots.push({ kind: "close", prompt: `Close-up portrait of ${c ? c.look : "the character"}, speaking with strong emotion, shallow depth of field, same setting as: ${scene.place}. ${scene.visual}` });
  }
  return { shots, shotOf: (speaker) => map[speaker] ?? 0 };
}

// ---- câmera: empurra/afasta devagar + tremor de câmera na mão (sempre com margem para não mostrar borda) ----
function camera(shot, t, time) {
  const e = t * t * (3 - 2 * t), s = shot.seed;
  const z = shot.z0 + (shot.z1 - shot.z0) * e;
  const hx = 0.006 * (Math.sin(time * 4.1 + s) + 0.5 * Math.sin(time * 9.7 + s * 2)), hy = 0.005 * (Math.sin(time * 3.3 + s * 3) + 0.5 * Math.sin(time * 8.9 + s));
  return { z, x: shot.px * (e - 0.5) + hx, y: shot.py * (e - 0.5) + hy, r: 0.0045 * Math.sin(time * 2.2 + s) + 0.002 * Math.sin(time * 6.1 + s * 2) };
}
function drawImg(ctx, W, H, img, cam, alpha) {
  if (!img) return;
  const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height; if (!iw) return;
  const s0 = Math.max(W / iw, H / ih) * cam.z;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(W / 2 + cam.x * W, H / 2 + cam.y * H); ctx.rotate(cam.r); ctx.scale(s0, s0);
  ctx.drawImage(img, -iw / 2, -ih / 2); ctx.restore();
}
function card(ctx, W, H, place, alpha) {
  ctx.save(); ctx.globalAlpha = alpha; const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#1b1f3a"); g.addColorStop(1, "#4a2c6b"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffffcc"; ctx.font = "600 30px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(place || "", W / 2, H * 0.4); ctx.restore();
}
function makeFx(W, H) {
  const vg = document.createElement("canvas"); vg.width = W; vg.height = H; const v = vg.getContext("2d");
  const g = v.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, "#0000"); g.addColorStop(1, "#000a"); v.fillStyle = g; v.fillRect(0, 0, W, H);
  const gr = document.createElement("canvas"); gr.width = gr.height = 192; const x = gr.getContext("2d"), d = x.createImageData(192, 192);
  for (let i = 0; i < d.data.length; i += 4) { const n = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = n; d.data[i + 3] = 255; } x.putImageData(d, 0, 0);
  return { vg, gr };
}

export function drawFrame(ctx, W, H, st, time, fx) {
  // st: { a:{shot,t,place}, b?:{...}, mix, caption, label }
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  ctx.filter = "contrast(1.08) saturate(1.06)";
  const one = (p, alpha) => { const sh = p.shot, v = sh.vid;
    if (v && v.readyState >= 2) { if (v.paused && !v.ended) v.play().catch(() => {}); st.live?.add(v); drawImg(ctx, W, H, v, { z: 1.05 + 0.03 * p.t, x: 0, y: 0, r: 0 }, alpha); }
    else if (sh.img) drawImg(ctx, W, H, sh.img, camera(sh, p.t, time), alpha); else card(ctx, W, H, p.place, alpha); };
  one(st.a, 1); if (st.b) one(st.b, st.mix);
  ctx.filter = "none"; ctx.drawImage(fx.vg, 0, 0);
  ctx.save(); ctx.globalAlpha = 0.07; ctx.globalCompositeOperation = "overlay";
  const ox = Math.floor(Math.random() * 192), oy = Math.floor(Math.random() * 192);
  for (let y = -oy; y < H; y += 192) for (let x = -ox; x < W; x += 192) ctx.drawImage(fx.gr, x, y); ctx.restore();
  if (st.caption) {
    const fs = Math.round(W * (W > H ? 0.04 : 0.062)); ctx.font = `700 ${fs}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const all = wrapLines(st.caption, (s) => ctx.measureText(s).width, W - 60), pages = Math.ceil(all.length / 3), pg = Math.min(pages - 1, Math.floor(st.capT * pages));
    const lines = all.slice(pg * 3, pg * 3 + 3), lh = fs * 1.3, y0 = H - H * 0.1 - (lines.length - 1) * lh;
    lines.forEach((l, i) => { ctx.lineWidth = 8; ctx.strokeStyle = "#000"; ctx.strokeText(l, W / 2, y0 + i * lh); ctx.fillStyle = "#fff"; ctx.fillText(l, W / 2, y0 + i * lh); });
  }
  if (st.label) { ctx.font = "600 16px system-ui,sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = "#ffffffcc"; ctx.fillText("AI-generated", 14, 14); }
}

const pickMime = () => ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
const rnd = (a, b) => a + Math.random() * (b - a);
const newShot = (img, kind, i) => { const inn = i % 2 === 0, close = kind === "close"; return { img, kind, seed: rnd(0, 100), z0: (close ? 1.14 : 1.16) + (inn ? 0 : 0.14), z1: (close ? 1.14 : 1.16) + (inn ? (close ? 0.16 : 0.12) : 0), px: rnd(-0.05, 0.05), py: close ? 0.02 : rnd(-0.03, 0.03) }; };

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const toDataURL = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(null); r.readAsDataURL(blob); });
async function loadVideo(blob, loop) {
  const v = document.createElement("video"); v.muted = true; v.loop = loop; v.playsInline = true; v.preload = "auto"; v.src = URL.createObjectURL(blob);
  await new Promise((ok) => { v.onloadeddata = ok; v.onerror = ok; setTimeout(ok, 4000); });
  if (v.readyState >= 2) return v; URL.revokeObjectURL(v.src); return null;
}
// vídeo "parado" de uma imagem (rosto) para servir de entrada à sincronia labial
async function stillVideo(blob, seconds) {
  const bmp = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = 384; c.height = 672; const x = c.getContext("2d");
  const draw = (k) => { const s = Math.max(c.width / bmp.width, c.height / bmp.height) * (1 + 0.004 * k); x.drawImage(bmp, (c.width - bmp.width * s) / 2, (c.height - bmp.height * s) / 2, bmp.width * s, bmp.height * s); };
  const mt = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp8", "video/webm"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mt) return null; draw(0);
  const rec = new MediaRecorder(c.captureStream(25), { mimeType: mt }), ch = []; rec.ondataavailable = (e) => e.data.size && ch.push(e.data); const done = new Promise((ok) => (rec.onstop = ok));
  rec.start(); const t0 = performance.now(); while (performance.now() - t0 < seconds * 1000) { draw(Math.floor((performance.now() - t0) / 400)); await sleep(40); } rec.stop(); await done;
  return new Blob(ch, { type: mt.split(";")[0] });
}
const spread = (n, total) => { const set = new Set(), m = Math.max(0, Math.min(total, n || 0)); for (let k = 0; k < m; k++) set.add(m === 1 ? 0 : Math.round((k * (total - 1)) / (m - 1))); return set; };

// api: { image(prompt, refs) -> {blob, provider}, tts(text, voice, rate) -> {buf, provider} }
export async function produce(work, api, onProgress, signal) {
  const { script, settings } = work, [W, H] = FORMATS[settings.format] || FORMATS["9:16"], cinematic = settings.cinematic !== false;
  const ac = new (window.AudioContext || window.webkitAudioContext)(); await ac.resume();
  const used = { image: new Set(), voice: new Set(), motion: new Set() }, voiceCache = {}, total = script.scenes.length, scenes = [];
  const check = () => { if (signal?.aborted) throw new Error("Cancelado."); };
  const style = "cinematic film still, dramatic lighting, natural skin, realistic, vertical composition, no text, no watermark";
  const look = script.characters.map((c) => `${c.name}: ${c.look}`).join("; ");
  let imgCount = 0, clips = 0, lips = 0; const vstate = {}, salts = settings.salts || {}, reuse = { n: 0 };
  const clipScenes = spread(settings.animate, total), lipScenes = spread(settings.lipsync, total);
  await assetPrune();
  // ---- cache: o que já foi gerado (e não mudou) não é gerado de novo ----
  const cget = async (k) => { const b = await assetGet(k); if (b) reuse.n++; return b; };
  const image = async (prompt, refs, salt = 0) => { const k = "img|" + hashStr(`${prompt}|${salt}|${refs.map((r) => r.length).join(",")}`), c = await cget(k); if (c) return { blob: c, provider: "" };
    const r = await api.image(prompt, refs); used.image.add(r.provider); assetPut(k, r.blob); return r; };
  const speak = async (text, voice, rate) => { const k = "tts|" + hashStr(`${text}|${voice}|${rate}`), c = await cget(k); if (c) return { buf: await c.arrayBuffer(), provider: "" };
    const r = await api.tts(text, voice, rate); used.voice.add(r.provider); assetPut(k, new Blob([r.buf.slice(0)], { type: "audio/mpeg" })); return r; };
  const cachedVideo = async (key, make) => { const c = await cget(key); if (c) return { blob: c, provider: "" }; const r = await make(); if (r) assetPut(key, r.blob); return r; };

  // ---- fichas de personagem: um retrato de referência por personagem, reaproveitado em todos os planos (mantém o rosto) ----
  const sheetRefs = [];
  if (settings.sheets !== false) for (const [k, c] of script.characters.slice(0, 3).entries()) {
    check(); onProgress(`Ficha do personagem ${c.name || k + 1}…`, 1 + k);
    try { const r = await image(`Character reference portrait, head and shoulders, plain neutral background, facing camera: ${c.look}. ${style}`, settings.refs || [], 0); const u = await toDataURL(r.blob); if (u) sheetRefs.push(u); } catch {}
  }
  const refsAll = [...(settings.refs || []), ...sheetRefs].slice(0, 4);

  for (let i = 0; i < total; i++) {
    check(); onProgress(`Cena ${i + 1} de ${total}: planos de câmera e vozes…`, 4 + (i / total) * 51);
    const s = script.scenes[i], plan = planShots(s, script.characters, cinematic), blobs = [], salt = salts[i] || 0;
    const imgs = await Promise.all(plan.shots.map((sh, k) => image(`${sh.prompt}. Characters: ${look}. ${style}`, refsAll, salt).then(async (r) => { blobs[k] = r.blob; return await createImageBitmap(r.blob); }).catch(() => null)));
    const wide = imgs[0] || imgs.find(Boolean) || (settings.refImgs?.length ? settings.refImgs[i % settings.refImgs.length] : null);
    const shots = plan.shots.map((sh, k) => newShot(imgs[k] || wide, sh.kind, i + k));
    const lines = [], blobAudio = [];
    for (const l of s.lines) {
      check(); const v = voiceFor(l.speaker, script.characters, voiceCache), r = await speak(l.text, v.voice, v.rate);
      blobAudio.push(new Blob([r.buf.slice(0)], { type: "audio/mpeg" }));
      lines.push({ text: l.text, buf: await ac.decodeAudioData(r.buf), shot: plan.shotOf(l.speaker) });
    }
    const ci = plan.shotOf(s.lines[0]?.speaker || ""), cb = blobs[ci];
    let clipBlob = null;
    if (clipScenes.has(i) && cb) {
      onProgress(`Cena ${i + 1} de ${total}: IA gerando movimento real (pode levar 1–2 min)…`, 4 + (i / total) * 51);
      const prompt = `${plan.shots[ci].prompt}. Natural human motion: breathing, blinking, subtle head and body movement, hair and clothes moving, slow cinematic camera push-in, realistic, film.`;
      const r = await cachedVideo("clip|" + hashStr(`${prompt}|${cb.size}|${salt}`), () => animate(cb, prompt, { token: settings.hfToken, signal, state: vstate })).catch((e) => { if (signal?.aborted) throw e; return null; });
      if (r) { const v = await loadVideo(r.blob, true); if (v) { shots[ci].vid = v; clipBlob = r.blob; if (r.provider) used.motion.add(r.provider); clips++; } }
    }
    if (lipScenes.has(i) && cb && lines[0] && lines[0].buf.duration <= 5.5) {
      onProgress(`Cena ${i + 1} de ${total}: IA sincronizando a boca com a fala (experimental, pode demorar)…`, 4 + (i / total) * 51);
      const r = await cachedVideo("lip|" + hashStr(`${blobAudio[0].size}|${cb.size}|${salt}`), async () => {
        const src = clipBlob || (await stillVideo(cb, lines[0].buf.duration + 0.3)); if (!src) return null;
        return lipsync(src, blobAudio[0], { token: settings.hfToken, signal, state: vstate });
      }).catch((e) => { if (signal?.aborted) throw e; return null; });
      if (r) { const v = await loadVideo(r.blob, false); if (v) { if (shots[ci].vid) { shots[ci].vid.pause(); URL.revokeObjectURL(shots[ci].vid.src); } else clips += 0; shots[ci].vid = v; if (r.provider) used.motion.add(r.provider); lips++; } }
    }
    scenes.push({ shots, lines, place: s.place }); imgCount += imgs.filter(Boolean).length;
  }
  // linha do tempo absoluta: cada fala = um segmento; falas seguidas no mesmo plano formam um "span" (câmera contínua)
  const segs = []; let t = 0.15;
  scenes.forEach((sc, si) => sc.lines.forEach((l, li) => { segs.push({ si, li, start: t, end: t + l.buf.duration + GAP, line: l, shot: sc.shots[l.shot], place: sc.place }); t += l.buf.duration + GAP + (li === sc.lines.length - 1 ? 0.12 : 0); }));
  const totalDur = t + 0.3;
  segs.forEach((g, i) => { const p = segs[i - 1]; g.spanStart = p && p.shot === g.shot && p.si === g.si ? p.spanStart : g.start; });
  segs.forEach((g, i) => { let e = g.end; for (let j = i + 1; j < segs.length && segs[j].spanStart === g.spanStart; j++) e = segs[j].end; g.spanEnd = e; });

  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const ctx = cv.getContext("2d"), fx = makeFx(W, H);
  const dest = ac.createMediaStreamDestination(), stream = cv.captureStream(FPS); dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
  const mime = pickMime(), rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3_500_000 } : undefined), chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); const stopped = new Promise((ok) => (rec.onstop = ok));
  let wake = null; try { wake = await navigator.wakeLock?.request("screen"); } catch {}
  const T0 = ac.currentTime + 0.4;
  segs.forEach((g) => { const src = ac.createBufferSource(); src.buffer = g.line.buf; src.connect(dest); src.start(T0 + g.start); });
  const par = (g, time) => ({ shot: g.shot, place: g.place, t: Math.min(1, Math.max(0, (time - g.spanStart) / Math.max(0.5, g.spanEnd - g.spanStart))) });
  drawFrame(ctx, W, H, { a: par(segs[0], 0), mix: 0, caption: "", label: settings.aiLabel }, 0, fx); rec.start(500);
  await new Promise((ok) => { const tick = () => {
    const time = ac.currentTime - T0; if (time >= totalDur || signal?.aborted) return ok();
    const tt = Math.max(0, time); let i = segs.findIndex((g) => tt >= g.start && tt < g.end + (g.si === (segs[segs.indexOf(g) + 1]?.si) ? 0 : 0.12)); if (i < 0) i = tt < segs[0].start ? 0 : segs.length - 1;
    const g = segs[i], prev = segs[i - 1], st = { a: par(g, tt), mix: 0, label: settings.aiLabel, caption: settings.captions ? g.line.text : "", capT: Math.min(1, Math.max(0, (tt - g.start) / (g.end - g.start))) };
    if (prev && prev.shot !== g.shot && tt - g.start < XFADE) { st.a = par(prev, tt); st.b = par(g, tt); st.mix = (tt - g.start) / XFADE; }
    st.live = new Set(); drawFrame(ctx, W, H, st, tt, fx);
    for (const sc of scenes) for (const sh of sc.shots) if (sh.vid && !st.live.has(sh.vid) && !sh.vid.paused) sh.vid.pause();
    onProgress(`Montando o vídeo… ${Math.round(tt)}s de ${Math.round(totalDur)}s`, 55 + (tt / totalDur) * 45); setTimeout(tick, 1000 / FPS); }; tick(); });
  rec.stop(); await stopped; try { wake?.release(); } catch {} ac.close(); scenes.forEach((sc) => sc.shots.forEach((sh) => { if (sh.vid) { sh.vid.pause(); URL.revokeObjectURL(sh.vid.src); } }));
  const type = (rec.mimeType || mime || "video/webm").split(";")[0];
  return { blob: new Blob(chunks, { type }), type, providers: { image: [...used.image], voice: [...used.voice], motion: [...used.motion] }, clips, lips, reused: reuse.n, vtried: vstate.tried || [], seconds: totalDur, images: imgCount };
}
