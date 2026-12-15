// Imagem → vídeo com IA grátis: Spaces do Hugging Face (ZeroGPU) chamados direto do celular.
// A cota grátis anônima é por IP (≈2 min de GPU/dia); com token grátis do HF são ≈5 min/dia. Se falhar, a montagem usa só a câmera.
// Protocolo Gradio 4/5: upload → POST /gradio_api/call/<api> → SSE com o resultado.
export const SPACES = [
  { id: "linoyts/wan2-2-i2v-rCM", api: "generate_video", name: "Wan 2.2 (rápido)",
    args: (fs, prompt) => [fs[0], prompt, 4, "blurry, static, still image, distorted face, extra fingers, text, watermark", 3.5, 1, 1, Math.floor(Math.random() * 1e6), false], out: pickVideo },
  { id: "KingNish/ltx-video-distilled", api: "generate_video", name: "LTX Video",
    args: (fs, prompt) => [prompt, fs[0], null, null, 3], out: pickVideo },
];
// Sincronia labial (experimental): vídeo com rosto + áudio → vídeo com a boca mexendo. O Space do Wav2Lip roda em CPU (lento) e pode estar pausado.
export const SPACES_LIP = [
  { id: "WeReCooking/wav2lip", api: "process_video", name: "Wav2Lip", args: (fs) => [fs[0], fs[1], true], out: pickVideo },
];
const host = (id) => "https://" + id.replace("/", "-").replace(/[._]/g, "-").toLowerCase() + ".hf.space";
function pickVideo(data, base) {
  const walk = (v) => { if (!v) return null; if (typeof v === "string") return /^https?:|\.mp4|\.webm/.test(v) ? v : null; if (Array.isArray(v)) { for (const x of v) { const r = walk(x); if (r) return r; } return null; }
    if (typeof v === "object") return v.video ? walk(v.video) : v.url || (v.path ? `${base}/gradio_api/file=${v.path}` : null); return null; };
  return walk(data);
}
const sleep = (ms, sig) => new Promise((ok, no) => { const t = setTimeout(ok, ms); sig?.addEventListener("abort", () => { clearTimeout(t); no(new Error("Cancelado.")); }); });

async function runSpace(sp, blobs, prompt, { token, signal, timeoutMs = 170000, fetchImpl = fetch }) {
  const base = host(sp.id), H = token ? { Authorization: "Bearer " + token } : {};
  const ctl = new AbortController(), kill = setTimeout(() => ctl.abort(), timeoutMs); signal?.addEventListener("abort", () => ctl.abort());
  try {
    const files = [];
    for (const [k, blob] of blobs.entries()) {
      const fd = new FormData(); fd.append("files", blob, blob.name || (blob.type.startsWith("audio") ? "voz.mp3" : blob.type.startsWith("video") ? "clip.mp4" : "frame.jpg"));
      const up = await fetchImpl(base + "/gradio_api/upload", { method: "POST", body: fd, headers: H, signal: ctl.signal });
      if (!up.ok) throw new Error("upload " + up.status);
      files.push({ path: (await up.json())[0], meta: { _type: "gradio.FileData" } });
    }
    const go = await fetchImpl(`${base}/gradio_api/call/${sp.api}`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ data: sp.args(files, prompt) }), signal: ctl.signal });
    if (!go.ok) throw new Error("call " + go.status + " " + (await go.text()).slice(0, 120));
    const { event_id } = await go.json();
    const res = await fetchImpl(`${base}/gradio_api/call/${sp.api}/${event_id}`, { headers: H, signal: ctl.signal });
    if (!res.ok) throw new Error("result " + res.status);
    const txt = await res.text(), m = txt.match(/event: (complete|error)\s*\ndata: (.*)/);
    if (!m) throw new Error("sem resposta");
    if (m[1] === "error") throw new Error("Space recusou (cota/fila): " + m[2].slice(0, 100));
    const url = sp.out(JSON.parse(m[2]), base); if (!url) throw new Error("sem vídeo na resposta");
    const v = await fetchImpl(url, { headers: H, signal: ctl.signal }); if (!v.ok) throw new Error("download " + v.status);
    const out = await v.blob(); if (!out.size) throw new Error("vídeo vazio");
    return new Blob([out], { type: out.type && out.type.startsWith("video/") ? out.type : "video/mp4" });
  } finally { clearTimeout(kill); }
}

// Tenta cada Space em ordem; devolve {blob, provider} ou null. `state.dead` evita insistir depois de cota esgotada.
export const animate = (imageBlob, prompt, o = {}) => chain([imageBlob], prompt, { spaces: SPACES, ...o });
export const lipsync = (videoBlob, audioBlob, o = {}) => chain([videoBlob, audioBlob], "", { spaces: SPACES_LIP, timeoutMs: 280000, ...o });
async function chain(blobs, prompt, { token, signal, spaces, fetchImpl, state = {}, timeoutMs } = {}) {
  const tried = [];
  for (const sp of spaces) {
    if (state.dead?.has(sp.id)) continue;
    try { return { blob: await runSpace(sp, blobs, prompt, { token, signal, fetchImpl, timeoutMs }), provider: sp.name }; }
    catch (e) { if (signal?.aborted) throw e; tried.push(sp.name + ": " + e.message); (state.dead ||= new Set()); if (/cota|quota|429|503|504|abort/i.test(e.message)) state.dead.add(sp.id); }
  }
  state.tried = (state.tried || []).concat(tried); return null;
}
export const _t = { host, pickVideo };
