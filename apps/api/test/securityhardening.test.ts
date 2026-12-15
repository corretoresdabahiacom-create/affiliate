import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { deviceLabel } from "../src/devices";

let n = 0;
type O = { method?: string; body?: unknown; cookie?: string; ua?: string };
async function call(path: string, o: O = {}) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.60.${Math.floor(n / 250)}.${++n % 250}`, "x-requested-with": "fetch" };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.cookie) headers.cookie = o.cookie;
  if (o.ua) headers["user-agent"] = o.ua;
  const r = await app.request(path, { method: o.method ?? "GET", headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined }, env);
  return { status: r.status, body: (await r.json().catch(() => null)) as any, headers: r.headers };
}
async function login(email: string, ua?: string) {
  const r1 = await call("/api/auth/login", { method: "POST", body: { email, acceptTerms: true } });
  const token = new URL(r1.body.devLink).searchParams.get("token")!;
  const r2 = await call("/api/auth/verify", { method: "POST", body: { token }, ua });
  return r2.headers.get("set-cookie")!.split(";")[0]!;
}
const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const SAFARI_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";

let admin = "", a1 = "", a2 = "", b1 = "";
beforeAll(async () => {
  admin = await login("boss@example.com");
  a1 = await login("hard-a@example.com", CHROME_WIN);
  a2 = await login("hard-a@example.com", SAFARI_IOS);
  b1 = await login("hard-b@example.com");
});

describe("rótulo do aparelho", () => {
  it("guarda só navegador e sistema, nunca o user-agent completo", () => {
    expect(deviceLabel(CHROME_WIN)).toBe("Chrome · Windows");
    expect(deviceLabel(SAFARI_IOS)).toBe("Safari · iOS");
    expect(deviceLabel("")).toBe("");
    expect(deviceLabel("x".repeat(500)).length).toBeLessThanOrEqual(60);
  });
});

describe("sessões do usuário", () => {
  it("lista as próprias sessões, marca a atual e não expõe o hash inteiro", async () => {
    const r = await call("/api/me/sessions", { cookie: a1 });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(2);
    expect(r.body.items.filter((s: any) => s.current)).toHaveLength(1);
    expect(r.body.items.map((s: any) => s.device).sort()).toEqual(["Chrome · Windows", "Safari · iOS"]);
    for (const s of r.body.items) { expect(s.id).toMatch(/^[0-9a-f]{16}$/); expect(JSON.stringify(s)).not.toContain("token_hash"); }
  });
  it("não vê sessões de outro usuário nem as encerra", async () => {
    const mine = (await call("/api/me/sessions", { cookie: a1 })).body.items.find((s: any) => !s.current);
    const del = await call(`/api/me/sessions/${mine.id}`, { method: "DELETE", cookie: b1 });
    expect(del.status).toBe(404);
    expect((await call("/api/me/sessions", { cookie: a1 })).body.items).toHaveLength(2);
    expect((await call("/api/me/sessions", { cookie: b1 })).body.items).toHaveLength(1);
  });
  it("recusa encerrar a sessão atual por este caminho e id inválido", async () => {
    const cur = (await call("/api/me/sessions", { cookie: a1 })).body.items.find((s: any) => s.current);
    expect((await call(`/api/me/sessions/${cur.id}`, { method: "DELETE", cookie: a1 })).status).toBe(400);
    expect((await call("/api/me/sessions/zzz", { method: "DELETE", cookie: a1 })).status).toBe(404);
  });
  it("encerra uma sessão específica: o cookie dela deixa de valer e a auditoria registra", async () => {
    const other = (await call("/api/me/sessions", { cookie: a1 })).body.items.find((s: any) => !s.current);
    expect((await call(`/api/me/sessions/${other.id}`, { method: "DELETE", cookie: a1 })).status).toBe(200);
    expect((await call("/api/me", { cookie: a2 })).status).toBe(401);
    expect((await call("/api/me", { cookie: a1 })).status).toBe(200);
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'auth.session_revoked'").first<{ n: number }>();
    expect(row!.n).toBeGreaterThan(0);
  });
  it("encerra todas as outras e mantém a atual", async () => {
    const x = await login("hard-a@example.com", SAFARI_IOS);
    const r = await call("/api/me/sessions/revoke-others", { method: "POST", cookie: a1, body: {} });
    expect(r.body.revoked).toBe(1);
    expect((await call("/api/me", { cookie: x })).status).toBe(401);
    expect((await call("/api/me", { cookie: a1 })).status).toBe(200);
  });
  it("registra o último uso da sessão", async () => {
    await env.DB.prepare("UPDATE sessions SET last_seen_at = 1 WHERE user_id = (SELECT id FROM users WHERE email = 'hard-b@example.com')").run();
    await call("/api/me", { cookie: b1 });
    const row = await env.DB.prepare("SELECT s.last_seen_at AS t FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = 'hard-b@example.com'").first<{ t: number }>();
    expect(row!.t).toBeGreaterThan(1);
  });
});

describe("limite de tentativas na verificação do link", () => {
  it("bloqueia o 31º pedido do mesmo IP com 429", async () => {
    const ip = "203.0.113.77";
    let last = 0;
    for (let i = 0; i < 31; i++) {
      const r = await app.request("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "fetch", "cf-connecting-ip": ip }, body: JSON.stringify({ token: "a".repeat(40) }) }, env);
      last = r.status;
    }
    expect(last).toBe(429);
  });
});

describe("pedidos do titular (LGPD)", () => {
  it("cria com protocolo e prazo de 15 dias e lista o histórico só do dono", async () => {
    const c = await call("/api/me/privacy-requests", { method: "POST", cookie: a1, body: { kind: "access", message: "Quero cópia dos meus dados" } });
    expect(c.status).toBe(201);
    const list = await call("/api/me/privacy-requests", { cookie: a1 });
    expect(list.body.items).toHaveLength(1);
    const it = list.body.items[0];
    expect(it.status).toBe("open");
    expect(Math.round((it.dueAt - it.createdAt) / 86_400_000)).toBe(15);
    expect((await call("/api/me/privacy-requests", { cookie: b1 })).body.items).toHaveLength(0);
  });
  it("valida o tipo e limita pedidos abertos", async () => {
    expect((await call("/api/me/privacy-requests", { method: "POST", cookie: b1, body: { kind: "hack" } })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await call("/api/me/privacy-requests", { method: "POST", cookie: b1, body: { kind: "other" } })).status).toBe(201);
    expect((await call("/api/me/privacy-requests", { method: "POST", cookie: b1, body: { kind: "other" } })).status).toBe(409);
  });
  it("administrador vê, encerra com justificativa e não reabre", async () => {
    const list = await call("/api/admin/security/privacy-requests", { cookie: admin });
    expect(list.status).toBe(200);
    const first = list.body.items.find((r: any) => r.email === "hard-a@example.com");
    expect(first.overdue).toBe(false);
    expect((await call(`/api/admin/security/privacy-requests/${first.id}`, { method: "PATCH", cookie: admin, body: { status: "resolved" } })).status).toBe(400);
    expect((await call(`/api/admin/security/privacy-requests/${first.id}`, { method: "PATCH", cookie: admin, body: { status: "resolved", resolution: "Dados enviados por e-mail." } })).status).toBe(200);
    expect((await call(`/api/admin/security/privacy-requests/${first.id}`, { method: "PATCH", cookie: admin, body: { status: "in_progress" } })).status).toBe(409);
    const mine = (await call("/api/me/privacy-requests", { cookie: a1 })).body.items[0];
    expect(mine.status).toBe("resolved");
    expect(mine.resolution).toBe("Dados enviados por e-mail.");
  });
  it("usuário comum não acessa as rotas administrativas", async () => {
    expect((await call("/api/admin/security/privacy-requests", { cookie: a1 })).status).toBe(403);
    expect((await call("/api/admin/security/incidents", { cookie: a1 })).status).toBe(403);
  });
  it("o pedido sobrevive sem vínculo quando a conta é excluída", async () => {
    const c = await login("hard-gone@example.com");
    await call("/api/me/privacy-requests", { method: "POST", cookie: c, body: { kind: "correction" } });
    await call("/api/me", { method: "DELETE", cookie: c });
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM privacy_requests WHERE user_id IS NULL AND kind = 'correction'").first<{ n: number }>();
    expect(row!.n).toBe(1);
  });
  it("a exportação da conta inclui os pedidos", async () => {
    const r = await call("/api/me/export", { cookie: a1 });
    expect(r.body.privacyRequests).toHaveLength(1);
  });
});

describe("registro de incidentes", () => {
  let id = "";
  it("registra, atualiza datas de comunicação e lista", async () => {
    const c = await call("/api/admin/security/incidents", { method: "POST", cookie: admin, body: { title: "Teste de incidente", severity: "high", description: "Acesso indevido simulado em teste", affectedCount: 3 } });
    expect(c.status).toBe(201);
    id = c.body.id;
    const t = Date.now();
    expect((await call(`/api/admin/security/incidents/${id}`, { method: "PATCH", cookie: admin, body: { status: "contained", anpdNotifiedAt: t } })).status).toBe(200);
    const list = await call("/api/admin/security/incidents", { cookie: admin });
    const it = list.body.items.find((i: any) => i.id === id);
    expect(it.status).toBe("contained");
    expect(it.anpdNotifiedAt).toBe(t);
    expect(it.notifyBy).toBeGreaterThan(it.detectedAt);
  });
  it("valida entrada e 404 para id inexistente", async () => {
    expect((await call("/api/admin/security/incidents", { method: "POST", cookie: admin, body: { title: "x", severity: "nope", description: "y" } })).status).toBe(400);
    expect((await call("/api/admin/security/incidents/inexistente", { method: "PATCH", cookie: admin, body: { status: "resolved" } })).status).toBe(404);
  });
  it("o banco impede apagar incidentes (guarda mínima de 5 anos)", async () => {
    await expect(env.DB.prepare("DELETE FROM security_incidents WHERE id = ?").bind(id).run()).rejects.toThrow();
  });
  it("não é apagado pela limpeza diária", async () => {
    const { purgeOld } = await import("../src/automation");
    await purgeOld(env);
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM security_incidents WHERE id = ?").bind(id).first<{ n: number }>();
    expect(row!.n).toBe(1);
  });
});

describe("auditoria de acesso privilegiado", () => {
  it("listar usuários como admin fica registrado", async () => {
    await call("/api/admin/users", { cookie: admin });
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'admin.users_listed'").first<{ n: number }>();
    expect(row!.n).toBeGreaterThan(0);
  });
});
