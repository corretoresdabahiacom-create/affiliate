// Roteiro de microdrama vertical: prompt, regras e validação.
// Regras vêm da prática do formato (episódios curtos, gancho logo no começo, cada cena cria um problema novo,
// diálogo curto, closes funcionam melhor no 9:16, final em gancho).
export const GENRES = {
  original: "história original, o gênero que melhor servir à ideia",
  romance: "romance (tensão, enemies-to-lovers, segredo entre o casal)",
  anos80: "anos 80 (neon, fitas cassete, carros e roupas da época)",
  heroi: "super-herói urbano (identidade secreta, custo do poder)",
  vampiro: "vampiros (corte antiga, sede, lealdades perigosas)",
  zumbi: "apocalipse zumbi (sobrevivência, escolhas morais)",
  reino: "fantasia de reino arcano (magia, tronos, profecias)",
  vinganca: "vingança (traição, plano paciente, reviravolta)",
  ceo: "CEO bilionário disfarçado (descobre corrupção, amor inesperado)",
  contrato: "casamento por contrato (regras, ciúmes, sentimento de verdade)",
  herdeiro: "herdeiro oculto (identidade revelada, família rival)",
  misterio: "mistério/suspense (pistas, suspeitos, virada final)",
};
export const LIMITS = { minutes: { 1: { scenes: 5, sec: 12 }, 3: { scenes: 15, sec: 12 }, 5: { scenes: 20, sec: 15 } } };

export function plan(minutes) { return LIMITS.minutes[minutes] || LIMITS.minutes[1]; }

export function scriptMessages({ idea, genre = "original", minutes = 1, suspense = true, lang = "pt-BR", refNames = [] }) {
  const { scenes, sec } = plan(minutes);
  const maxWords = Math.round(sec * 2.3);
  const sys = `Você é roteirista de microdrama vertical (formato 9:16, estilo ReelShort/DramaBox). Escreva em ${lang}.
Regras do formato:
- O gancho vem na PRIMEIRA cena: comece perto do conflito, sem apresentação longa.
- Cada cena faz algo acontecer ou complica a situação; a próxima cena mostra a consequência.
- Cada cena termina num ponto de tensão ou revelação que cria um problema NOVO (não repita a mesma pergunta).
- Diálogos curtos, diretos, emocionais. Close em rostos e reações funcionam melhor que ação complexa.
- Máximo ${maxWords} palavras de fala por cena (cada cena dura cerca de ${sec} segundos).
${suspense ? "- O final deve deixar um gancho de suspense forte." : "- O final deve fechar a história com resolução."}
Gênero: ${GENRES[genre] || GENRES.original}.
${refNames.length ? `Personagens de referência (use estes nomes como protagonistas, na ordem): ${refNames.join(", ")}.` : ""}
Responda SOMENTE com JSON válido neste formato exato:
{"title":"...","logline":"1 frase","synopsis":"2 a 4 frases","characters":[{"name":"...","gender":"f|m","look":"aparência e roupa em inglês, 1 frase"}],
"scenes":[{"place":"local curto em ${lang}","visual":"descrição visual da cena em INGLÊS para gerador de imagem, cinematográfica, vertical, sem texto na imagem, mencione aparência dos personagens","motion":"zoom_in|zoom_out|pan_left|pan_right","lines":[{"speaker":"nome do personagem ou Narrador","text":"fala"}]}]}
Gere exatamente ${scenes} cenas.`;
  return [{ role: "system", content: sys }, { role: "user", content: `Ideia do usuário: ${idea}` }];
}

export function validateScript(text, minutes = 1) {
  const { scenes: want } = plan(minutes);
  let j; try { j = JSON.parse(text); } catch { throw new Error("JSON inválido"); }
  if (!j || typeof j.title !== "string" || !Array.isArray(j.scenes)) throw new Error("estrutura inválida");
  const MOT = ["zoom_in", "zoom_out", "pan_left", "pan_right"];
  const scenes = j.scenes.map((s, i) => ({
    place: String(s.place || "").slice(0, 80),
    visual: String(s.visual || s.place || "").slice(0, 600),
    motion: MOT.includes(s.motion) ? s.motion : MOT[i % 4],
    lines: (Array.isArray(s.lines) ? s.lines : []).map((l) => ({ speaker: String(l.speaker || "Narrador").slice(0, 40), text: String(l.text || "").trim().slice(0, 260) })).filter((l) => l.text),
  })).filter((s) => s.lines.length);
  if (scenes.length < Math.max(2, Math.ceil(want * 0.6))) throw new Error("poucas cenas");
  return {
    title: String(j.title).slice(0, 120), logline: String(j.logline || "").slice(0, 300), synopsis: String(j.synopsis || "").slice(0, 900),
    characters: (Array.isArray(j.characters) ? j.characters : []).slice(0, 8).map((c) => ({ name: String(c.name || "").slice(0, 40), gender: c.gender === "m" ? "m" : "f", look: String(c.look || "").slice(0, 200) })),
    scenes: scenes.slice(0, want),
  };
}

export function inspireMessages({ genre = "original", lang = "pt-BR" }) {
  return [
    { role: "system", content: `Você cria ideias originais de microdrama vertical em ${lang}. Responda com 1 a 3 frases: personagens, conflito e uma reviravolta. Nada além disso.` },
    { role: "user", content: `Gênero: ${GENRES[genre] || GENRES.original}. Dê UMA ideia nova e específica.` },
  ];
}
