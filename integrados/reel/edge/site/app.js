import { GENRES, PREMISES, PROVIDER_HELP } from "./data.js";
import { saveWork, getWork, listWorks, deleteWork } from "./store.js";
import { produce, FORMATS } from "./render.js";

const CFG = window.NEXUS || {}, TEST = window.NEXUS_TEST || null;
const API = (CFG.api || (CFG.ttsUrl || "").replace(/\/tts$/, "")).replace(/\/$/, "");
const root = document.getElementById("root"), tabs = document.getElementById("tabs");
const $ = (s, r = document) => r.querySelector(s);
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

let user = null, getToken = async () => "", authApi = null;
const S = { idea: "", genre: "original", minutes: 1, format: "9:16", aiLabel: true, suspense: true, captions: true, cinematic: true, sheets: true, animate: 0, lipsync: 0, refs: [], refNames: [], cur: null, err: "" };
const loadKeys = () => { try { return JSON.parse(localStorage.getItem("drma.keys") || "{}"); } catch { return {}; } };
const saveKeys = (k) => { try { localStorage.setItem("drma.keys", JSON.stringify(k)); } catch {} };

// ---------- chamadas ao Worker ----------
async function call(path, body, raw) {
  const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await getToken()) }, body: JSON.stringify({ ...body, keys: loadKeys() }) });
  if (!r.ok) { let m = ""; try { const j = await r.clone().json(); m = j.error + " " + JSON.stringify(j.tried || []); } catch { m = (await r.text()).slice(0, 160); } throw new Error(`${path}: ${r.status} ${m}`); }
  return raw ? r : r.json();
}
const api = {
  async image(prompt, refs) {
    let last; for (let k = 0; k < 2; k++) { try { const r = await call("/ai/image", { prompt, refs, width: 576, height: 1024 }, true); return { blob: await r.blob(), provider: r.headers.get("X-Provider") || "IA" }; } catch (e) { last = e; } } throw last;
  },
  async tts(text, voice, rate) {
    let last; for (let k = 0; k < 2; k++) { try { const r = await call("/tts", { text, voice, rate }, true); return { buf: await r.arrayBuffer(), provider: r.headers.get("X-Provider") || "voz" }; } catch (e) { last = e; } } throw last;
  },
};

// ---------- login ----------
async function initAuth() {
  if (TEST) { user = { uid: "t" }; getToken = async () => "t"; return nav("home"); }
  const base = "https://www.gstatic.com/firebasejs/10.12.2/";
  const { initializeApp } = await import(base + "firebase-app.js"); const A = await import(base + "firebase-auth.js");
  const auth = A.getAuth(initializeApp(CFG.firebase)); authApi = { A, auth };
  A.onAuthStateChanged(auth, (u) => { user = u; if (u) { getToken = () => u.getIdToken(); nav("home"); } else nav("login"); });
}
const authMsg = (e) => ({ "auth/invalid-credential": "E-mail ou senha incorretos.", "auth/email-already-in-use": "Esse e-mail já tem conta.", "auth/weak-password": "Senha curta: use 6 caracteres ou mais.",
  "auth/unauthorized-domain": "Este endereço não está autorizado no Firebase (Authentication > Configurações > Domínios autorizados).", "auth/popup-closed-by-user": "Login cancelado." }[e.code] || "Não deu para entrar: " + (e.code || e.message));

// ---------- navegação ----------
const screens = {};
function nav(name, arg) {
  S.err = ""; tabs.hidden = name === "login";
  tabs.querySelectorAll("button").forEach((b) => b.toggleAttribute("aria-current", b.dataset.go === name || (name === "script" || name === "produce") && b.dataset.go === "home"));
  screens[name](arg); window.scrollTo(0, 0);
}
tabs.onclick = (e) => { const g = e.target.dataset?.go; if (g) nav(g); };

screens.login = () => {
  root.innerHTML = `<h1>Reels</h1><p class="mut">Entre para criar seu vídeo.</p><div class="card">
  <button id="google">Entrar com Google</button><p class="small mut" style="margin-top:14px">ou e-mail</p>
  <input id="email" type="email" placeholder="E-mail" autocomplete="email" style="margin-top:6px"><input id="pass" type="password" placeholder="Senha" autocomplete="current-password" style="margin-top:8px">
  <div class="row nofl" style="gap:8px"><button class="sec" id="in" style="flex:1">Entrar</button><button class="sec" id="up" style="flex:1">Criar conta</button></div><div id="e" class="err" role="alert"></div></div>`;
  const run = (fn) => async () => { $("#e").textContent = ""; try { await fn(); } catch (e) { $("#e").textContent = authMsg(e); } };
  const { A, auth } = authApi;
  $("#google").onclick = run(() => A.signInWithPopup(auth, new A.GoogleAuthProvider()));
  $("#in").onclick = run(() => A.signInWithEmailAndPassword(auth, $("#email").value.trim(), $("#pass").value));
  $("#up").onclick = run(() => A.createUserWithEmailAndPassword(auth, $("#email").value.trim(), $("#pass").value));
};

// ---------- 1. ideia + gênero ----------
screens.home = () => {
  const hour = new Date().getHours(), hi = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  root.innerHTML = `<h1>${hi}, diretor</h1><p class="mut">Entregue a história que você imagina ao Reels.</p>
  <div class="card"><textarea id="idea" maxlength="5000" placeholder="Descreva a história que você quer criar…">${h(S.idea)}</textarea>
  <div class="row nofl" style="justify-content:space-between"><button class="sec sm" id="insp">✨ Inspiração</button><span class="small mut" id="cnt">0/5000</span></div></div>
  <h2>Gênero da história</h2><div class="chips" id="genres">${GENRES.map(([id, n]) => `<button class="chip" data-g="${id}" aria-pressed="${id === S.genre}">${n}</button>`).join("")}</div>
  <div id="e" class="err" role="alert"></div><button id="next">Continuar</button>`;
  const ta = $("#idea"), cnt = $("#cnt"), upd = () => { S.idea = ta.value; cnt.textContent = `${ta.value.length}/5000`; }; ta.oninput = upd; upd();
  $("#genres").onclick = (e) => { const g = e.target.dataset.g; if (!g) return; S.genre = g; $("#genres").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.g === g)); };
  $("#insp").onclick = async () => {
    const b = $("#insp"); b.disabled = true; b.textContent = "Pensando…";
    try { const r = await call("/drama/inspire", { genre: S.genre }); ta.value = r.idea; }
    catch { const p = PREMISES[S.genre] || PREMISES.original; ta.value = p[Math.floor(Math.random() * p.length)]; } // sem IA: ideia da biblioteca
    upd(); b.disabled = false; b.textContent = "✨ Inspiração";
  };
  $("#next").onclick = () => { upd(); if (S.idea.trim().length < 15) return ($("#e").textContent = "Escreva a ideia (pelo menos uma frase) ou toque em Inspiração."); nav("settings"); };
};

// ---------- 2. ajustes ----------
const downscale = (file) => new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { const s = Math.min(1, 640 / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = i.width * s; c.height = i.height * s; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", 0.85)); URL.revokeObjectURL(u); }; i.onerror = no; i.src = u; });
screens.settings = () => {
  const seg = (key, vals) => `<div class="seg" data-k="${key}">${vals.map(([v, n]) => `<button data-v="${v}" aria-pressed="${String(S[key]) === String(v)}">${n}</button>`).join("")}</div>`;
  root.innerHTML = `<button class="sec sm" id="back" style="margin-bottom:6px">← Voltar</button><h1>Configurações do drama</h1>
  <div class="card"><h2 style="margin-top:0">Duração</h2>${seg("minutes", [[1, "1 min"], [3, "3 min"], [5, "5 min"]])}
  <h2>Formato</h2>${seg("format", [["16:9", "16:9"], ["9:16", "9:16"]])}
  <h2>Personagens de referência <span class="small mut">${S.refs.length}/4</span></h2>
  <div class="refs" id="refs">${S.refs.map((r, i) => `<img src="${r}" alt="Referência ${i + 1}" data-i="${i}">`).join("")}${S.refs.length < 4 ? `<label>＋<input id="file" type="file" accept="image/*" hidden></label>` : ""}</div>
  <p class="small mut">Toque numa foto para remover. Só a Gemini mantém o rosto na imagem; sem ela, a foto aparece como reserva quando a IA de imagem falhar.</p>
  <div class="sw"><div>Etiqueta de IA<div class="small mut">Mostrar “AI-generated” no vídeo</div></div><input type="checkbox" id="aiLabel" ${S.aiLabel ? "checked" : ""}></div>
  <div class="sw"><div>Cortes de câmera<div class="small mut">Plano geral + close de quem fala (usa mais imagens)</div></div><input type="checkbox" id="cinematic" ${S.cinematic ? "checked" : ""}></div>
  <div class="sw"><div>Movimento real com IA<div class="small mut">Anima cenas-chave (grátis, Hugging Face; limite diário). Com a chave do Hugging Face na aba IAs a cota é maior.</div></div><select id="animate"><option value="0">Desligado</option><option value="2">2 cenas</option><option value="4">4 cenas</option><option value="6">6 cenas</option></select></div>
  <div class="sw"><div>Ficha de personagem<div class="small mut">Gera um retrato de cada personagem para manter o rosto igual nas cenas</div></div><input type="checkbox" id="sheets" ${S.sheets ? "checked" : ""}></div>
  <div class="sw"><div>Boca sincronizada (experimental)<div class="small mut">Wav2Lip grátis, lento e a qualidade é baixa; tenta 1ª fala de cenas-chave</div></div><select id="lipsync"><option value="0">Desligado</option><option value="1">1 cena</option><option value="2">2 cenas</option></select></div>
  <div class="sw"><div>Legenda<div class="small mut">Mostrar as falas escritas</div></div><input type="checkbox" id="captions" ${S.captions ? "checked" : ""}></div>
  <div class="sw"><div>Final com suspense<div class="small mut">Termine com um gancho</div></div><input type="checkbox" id="suspense" ${S.suspense ? "checked" : ""}></div></div>
  <div class="small mut">Um vídeo de ${S.minutes} min leva cerca de ${S.minutes} min para ser montado, com a tela ligada.</div><div id="e" class="err" role="alert"></div>
  <button id="gen">Gerar roteiro</button>`;
  $("#back").onclick = () => nav("home");
  root.querySelectorAll(".seg").forEach((sg) => sg.onclick = (e) => { const v = e.target.dataset.v; if (!v) return; S[sg.dataset.k] = sg.dataset.k === "minutes" ? +v : v; sg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v)); screens.settings(); });
  $("#lipsync").value = String(S.lipsync); $("#lipsync").onchange = (e) => (S.lipsync = +e.target.value); $("#animate").value = String(S.animate); $("#animate").onchange = (e) => (S.animate = +e.target.value);
  ["aiLabel", "captions", "suspense", "cinematic", "sheets"].forEach((k) => ($("#" + k).onchange = (e) => (S[k] = e.target.checked)));
  const f = $("#file"); if (f) f.onchange = async (e) => { if (e.target.files[0]) { S.refs.push(await downscale(e.target.files[0])); screens.settings(); } };
  $("#refs").onclick = (e) => { if (e.target.dataset.i) { S.refs.splice(+e.target.dataset.i, 1); screens.settings(); } };
  $("#gen").onclick = () => makeScript(S.idea);
};

// ---------- 3. roteiro ----------
const STEPS = ["Entender a história", "Definir o gênero", "Desenvolver os personagens", "Moldar o arco da história", "Escrever o roteiro", "Revisar o roteiro"];
async function makeScript(idea) {
  root.innerHTML = `<h1>Criando o roteiro…</h1><div class="card"><ul class="steps" id="st">${STEPS.map((s) => `<li>${s}</li>`).join("")}</ul><p class="small mut" id="who">Consultando as IAs…</p></div>`;
  let k = 0; const items = root.querySelectorAll("#st li"), tm = setInterval(() => { items.forEach((li, i) => (li.className = i < k ? "done" : i === k ? "now" : "")); if (k < 5) k++; }, 1800); items[0].className = "now";
  try {
    const r = await call("/drama/script", { idea, genre: S.genre, minutes: S.minutes, suspense: S.suspense, refNames: S.refNames });
    clearInterval(tm);
    S.cur = { id: S.cur?.id || uid(), idea: S.idea, script: r.script, settings: { genre: S.genre, minutes: S.minutes, format: S.format, aiLabel: S.aiLabel, captions: S.captions, cinematic: S.cinematic, sheets: S.sheets, animate: S.animate, lipsync: S.lipsync, suspense: S.suspense, refs: S.refs }, status: "pending", created: S.cur?.created || Date.now(), provider: r.provider, tried: r.tried };
    await saveWork(S.cur); nav("script");
  } catch (e) { clearInterval(tm); root.innerHTML = `<h1>Não deu para escrever</h1><div class="err" role="alert">${h(e.message)}</div><button id="b">Tentar de novo</button><button class="sec" id="p">Ver / adicionar IAs</button>`; $("#b").onclick = () => makeScript(idea); $("#p").onclick = () => nav("providers"); }
}
const linesToText = (ls) => ls.map((l) => `${l.speaker}: ${l.text}`).join("\n");
const textToLines = (t) => t.split("\n").map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^([^:]{1,40}):\s*(.+)$/.exec(x); return m ? { speaker: m[1].trim(), text: m[2].trim() } : { speaker: "Narrador", text: x }; });
screens.script = () => {
  const w = S.cur, sc = w.script;
  root.innerHTML = `<h1>${h(sc.title)}</h1><p class="small mut">${w.settings.minutes} min · ${w.settings.format} · roteiro por ${h(w.provider)}</p>
  <div class="card"><b>Sinopse</b><textarea id="syn" style="margin-top:6px">${h(sc.synopsis)}</textarea><button class="sec sm" id="regen" style="margin-top:8px">Editar a história e gerar de novo</button></div>
  <div class="card"><b>Personagens</b>${sc.characters.map((c) => `<p>${h(c.name)} <span class="badge">${c.gender === "m" ? "voz masculina" : "voz feminina"}</span></p>`).join("") || "<p class='mut'>—</p>"}</div>
  <div class="card"><b>Cenas (${sc.scenes.length})</b>${sc.scenes.map((s, i) => `<details class="scene"><summary>${i + 1}. ${h(s.place)}</summary><textarea data-i="${i}" aria-label="Falas da cena ${i + 1}">${h(linesToText(s.lines))}</textarea><label class="small" style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" data-regen="${i}"> Refazer as imagens desta cena (as outras são reaproveitadas)</label></details>`).join("")}<p class="small mut">Edite as falas no formato “Nome: fala”.</p></div>
  <div id="e" class="err" role="alert"></div><button id="go">Criar drama completo</button><button class="sec" id="save">Salvar e confirmar depois</button>`;
  const grab = () => { root.querySelectorAll("textarea[data-i]").forEach((t) => { const ls = textToLines(t.value); if (ls.length) sc.scenes[+t.dataset.i].lines = ls; }); sc.synopsis = $("#syn").value; };
  $("#regen").onclick = () => { grab(); S.idea = `${S.idea}\n\nSinopse ajustada pelo usuário (siga esta): ${sc.synopsis}`; makeScript(S.idea); };
  $("#save").onclick = async () => { grab(); await saveWork(w); nav("works"); };
  $("#go").onclick = async () => { grab(); const sl = (w.settings.salts ||= {}); root.querySelectorAll("input[data-regen]:checked").forEach((c) => (sl[c.dataset.regen] = (sl[c.dataset.regen] || 0) + 1)); await saveWork(w); nav("produce"); };
};

// ---------- 4. produção ----------
let abort = null;
screens.produce = async () => {
  const w = S.cur;
  root.innerHTML = `<h1>${h(w.script.title)}</h1><div class="card"><p id="st">Preparando…</p><progress id="bar" max="100" value="0"></progress>
  <p class="small mut">Mantenha esta tela aberta e o aparelho ligado até terminar (a gravação é em tempo real).</p><button class="sec" id="stop">Cancelar</button></div><div id="e" class="err" role="alert"></div><div id="out"></div>`;
  abort = new AbortController(); $("#stop").onclick = () => abort.abort();
  try {
    const refImgs = await Promise.all((w.settings.refs || []).map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => createImageBitmap(i).then(ok); i.onerror = () => ok(null); i.src = u; })));
    const settings = { ...w.settings, refImgs: refImgs.filter(Boolean), hfToken: loadKeys().huggingface || "" };
    const r = await produce({ script: w.script, settings }, api, (t, p) => { $("#st") && ($("#st").textContent = t); $("#bar") && ($("#bar").value = p); }, abort.signal);
    w.status = "ready"; w.video = r.blob; w.videoType = r.type; w.providers = r.providers; w.seconds = r.seconds; await saveWork(w);
    const url = URL.createObjectURL(r.blob), ext = r.type.includes("mp4") ? "mp4" : "webm";
    $("#out").innerHTML = `<div class="card"><video controls playsinline src="${url}"></video><p class="small mut">Imagens: ${h(r.providers.image.join(", ") || "sem IA (cartões)")} · Vozes: ${h(r.providers.voice.join(", "))} · ${r.reused ? "Reaproveitado do aparelho: " + r.reused + " arquivos · " : ""}${r.lips ? "Boca sincronizada: " + r.lips + " cena(s) · " : ""}Movimento IA: ${r.clips ? h(r.providers.motion.join(", ")) + " (" + r.clips + " cenas)" : "não" + (w.settings.animate ? " — " + h((r.vtried[0] || "sem resposta").slice(0, 90)) : "")}</p><a download="${h(w.script.title)}.${ext}" href="${url}"><button>Salvar no aparelho</button></a></div>`;
    $("#st").textContent = "Pronto!"; $("#bar").value = 100; $("#stop").hidden = true; window.__done = { type: r.type, providers: r.providers };
  } catch (e) { $("#e").textContent = e.message; $("#stop").hidden = true; $("#out").innerHTML = `<button id="again">Tentar de novo</button><button class="sec" id="rs">Voltar ao roteiro</button>`; $("#again").onclick = () => nav("produce"); $("#rs").onclick = () => nav("script"); }
};

// ---------- 5. obras ----------
screens.works = async () => {
  root.innerHTML = `<h1>Obras</h1><div id="l" class="grid"></div>`;
  const ws = await listWorks(); if (!ws.length) return ($("#l").outerHTML = `<p class="mut">Nada por aqui ainda. Crie seu primeiro drama na aba Início.</p>`);
  $("#l").innerHTML = ws.map((w) => `<div class="work"><b>${h(w.script.title)}</b><span class="badge">${w.status === "ready" ? "Pronto" : "Pendente"}</span><span class="small mut">${new Date(w.created).toLocaleString("pt-BR")}</span>
    <button class="sm" data-a="${w.status === "ready" ? "play" : "open"}" data-id="${w.id}">${w.status === "ready" ? "Assistir" : "Confirmar roteiro"}</button><button class="sm sec" data-a="del" data-id="${w.id}">Excluir</button></div>`).join("");
  $("#l").onclick = async (e) => { const { a, id } = e.target.dataset; if (!a) return; const w = await getWork(id);
    if (a === "del") { await deleteWork(id); return screens.works(); }
    if (a === "open") { S.cur = w; return nav("script"); }
    const url = URL.createObjectURL(w.video), ext = w.videoType.includes("mp4") ? "mp4" : "webm";
    root.innerHTML = `<button class="sec sm" id="b">← Obras</button><h1>${h(w.script.title)}</h1><div class="card"><video controls playsinline src="${url}"></video><a download="${h(w.script.title)}.${ext}" href="${url}"><button>Salvar no aparelho</button></a></div>`; $("#b").onclick = () => nav("works"); };
};

// ---------- 6. IAs ----------
screens.providers = async () => {
  const keys = loadKeys();
  root.innerHTML = `<h1>IAs gratuitas</h1><p class="mut">Todas entram no jogo, cada uma na função em que é melhor. Se uma falha, a próxima assume sozinha. Cole aqui uma chave gratuita para ativar mais IAs (fica só neste aparelho).</p><div class="card" id="st"><p class="mut">Verificando…</p></div><div class="card"><b>Suas chaves</b><div id="k"></div></div>`;
  $("#k").innerHTML = Object.entries(PROVIDER_HELP).map(([id, [n, link]]) => `<p style="margin:12px 0 4px">${h(n)} <a class="small" href="${link}" target="_blank" rel="noopener">pegar chave</a></p><input type="password" data-k="${id}" autocomplete="off" placeholder="chave" value="${h(keys[id] || "")}">`).join("");
  $("#k").oninput = (e) => { const k = e.target.dataset.k; if (!k) return; const cur = loadKeys(); if (e.target.value.trim()) cur[k] = e.target.value.trim(); else delete cur[k]; saveKeys(cur); };
  $("#k").onchange = () => screens.providers.refresh();
  screens.providers.refresh = async () => {
    try { const s = await call("/ai/status", {}), row = (x) => `<div class="prov"><span>${h(x.label)}</span><span class="${x.ready ? "ok" : "mut"}">${x.ready ? "pronta" : x.needsKey ? "falta chave" : "indisponível"}</span></div>`;
      $("#st").innerHTML = `<b>Texto / roteiro</b>${s.text.map(row).join("")}<b style="display:block;margin-top:12px">Imagem</b>${s.image.map(row).join("")}<b style="display:block;margin-top:12px">Voz</b>${s.voice.map(row).join("")}`;
    } catch (e) { $("#st").innerHTML = `<p class="err">Não consegui falar com o servidor: ${h(e.message)}</p>`; }
  };
  screens.providers.refresh();
};

initAuth().catch((e) => { root.innerHTML = `<p class="err">Falha ao carregar o login: ${h(e.message)}</p>`; });
