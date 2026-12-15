#!/usr/bin/env node
// Varredura simples de segredos nos arquivos versionados (sem dependências, roda no CI).
// Não substitui o "secret scanning" do GitHub: pega os padrões mais comuns e bloqueia o deploy.
// Allowlist: chaves públicas por desenho (ex.: apiKey web do Firebase) entram em scripts/secrets-allowlist.json com justificativa.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const PATTERNS = [
  ["Chave privada", /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ["Token GitHub", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["Chave AWS", /\bAKIA[0-9A-Z]{16}\b/],
  ["Chave Google/Firebase", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Chave Stripe live", /\b[sr]k_live_[A-Za-z0-9]{16,}\b/],
  ["Chave Resend", /\bre_[A-Za-z0-9]{24,}\b/],
  ["Token Slack", /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ["Chave de API genérica", /\bsk-[A-Za-z0-9]{32,}\b/],
  ["Token Cloudflare em atribuição", /CLOUDFLARE_API_TOKEN\s*[:=]\s*['"]?[A-Za-z0-9_-]{30,}/],
];
const allow = existsSync("scripts/secrets-allowlist.json") ? JSON.parse(readFileSync("scripts/secrets-allowlist.json", "utf8")) : [];
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
const SKIP = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|mp4|zip|gz|lock)$|package-lock\.json$|scan-secrets\.mjs$|secrets-allowlist\.json$/;
const hits = [];
for (const f of files) {
  if (SKIP.test(f)) continue;
  let text;
  try { text = readFileSync(f, "utf8"); } catch { continue; }
  if (text.length > 2_000_000) continue;
  text.split("\n").forEach((line, i) => {
    for (const [name, re] of PATTERNS) {
      const m = line.match(re);
      if (m && !allow.some((a) => a.file === f && m[0].startsWith(a.prefix))) hits.push(`${f}:${i + 1} ${name} (${m[0].slice(0, 6)}…)`);
    }
  });
}
if (hits.length) {
  console.error("Possíveis segredos versionados:\n" + hits.join("\n"));
  console.error("\nSe for uma chave pública por desenho, justifique em scripts/secrets-allowlist.json. Se for segredo real: revogue e gere outro.");
  process.exit(1);
}
console.log(`OK: ${files.length} arquivos verificados, nenhum padrão de segredo encontrado.`);
