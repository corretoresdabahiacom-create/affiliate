export const MAX_WORDS = 38;      // ~15 s de fala
export function splitSections(text) {
  const sentences = text.replace(/\s+/g, " ").match(/[^.!?…]+[.!?…]*/g) || [text];
  const out = []; let cur = [];
  const flush = () => { if (cur.length) out.push(cur.join(" ")); cur = []; };
  for (const s of sentences) {
    const words = s.trim().split(" ").filter(Boolean);
    if (!words.length) continue;
    if (words.length > MAX_WORDS) { flush(); for (let i = 0; i < words.length; i += MAX_WORDS) out.push(words.slice(i, i + MAX_WORDS).join(" ")); continue; }
    if (cur.join(" ").split(" ").filter(Boolean).length + words.length > MAX_WORDS) flush();
    cur.push(words.join(" "));
  }
  flush();
  return out.slice(0, 20);
}
export function pickMotion(scene, i) {
  const s = (scene || "").toLowerCase();
  if (/zoom out|afasta|afastando/.test(s)) return "zoom_out";
  if (/esquerda/.test(s)) return "pan_left";
  if (/direita/.test(s)) return "pan_right";
  if (/zoom|aproxima|rosto|close/.test(s)) return "zoom_in";
  return ["zoom_in", "pan_right", "zoom_out", "pan_left"][i % 4];
}
export function wrapLines(text, measure, maxW) {
  const lines = []; let cur = "";
  for (const w of text.split(" ")) {
    const t = cur ? cur + " " + w : w;
    if (measure(t) > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
