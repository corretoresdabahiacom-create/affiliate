import { Hono } from "hono";
import { z } from "zod";
import { audit } from "./audit";
import { requireRole, requireUser } from "./middleware";
import type { Row } from "./catalog";
import type { AppBindings } from "./types";

/**
 * Segurança da conta e direitos do titular (LGPD).
 * - Sessões: o usuário vê os próprios aparelhos (rótulo grosseiro, sem IP) e encerra os que não reconhece.
 * - Pedidos de titulares: protocolo, prazo de 15 dias (art. 19, II) e histórico. Exportar e excluir seguem imediatos em Configurações.
 * - Incidentes: registro só de inserção (o banco impede apagar), com datas de comunicação à ANPD e aos titulares.
 */

const json = (c: any) => c.req.json().catch(() => null);
const invalid = (c: any, issues: unknown) => c.json({ error: "invalid_input", issues }, 400);
const uid = (c: any) => c.get("user").id as string;

export const REQUEST_KINDS = ["access", "correction", "anonymization", "portability", "sharing_info", "consent_revocation", "other"] as const;
export const REQUEST_DEADLINE_DAYS = 15;
export const MAX_OPEN_REQUESTS = 5;

// ---------- Sessões do próprio usuário ----------
export const sessionRoutes = new Hono<AppBindings>();
sessionRoutes.use("*", requireUser);

sessionRoutes.get("/", async (c) => {
  const cur = c.get("sessionHash");
  const { results } = await c.env.DB.prepare(
    "SELECT substr(token_hash, 1, 16) AS id, token_hash, user_agent, created_at, last_seen_at, expires_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at) DESC LIMIT 50",
  )
    .bind(uid(c), Date.now())
    .all<Row>();
  return c.json({
    items: results.map((r: Row) => ({
      id: r.id as string,
      device: (r.user_agent as string | null) ?? "",
      createdAt: r.created_at as number,
      lastSeenAt: ((r.last_seen_at as number | null) ?? (r.created_at as number)),
      current: r.token_hash === cur,
    })),
  });
});

// Encerra todas as outras sessões (a atual continua).
sessionRoutes.post("/revoke-others", async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(uid(c), c.get("sessionHash")).run();
  await audit(c.env.DB, uid(c), "auth.sessions_revoked", uid(c), { count: res.meta.changes });
  return c.json({ ok: true, revoked: res.meta.changes });
});

sessionRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f]{16}$/.test(id)) return c.json({ error: "not_found" }, 404);
  if (c.get("sessionHash").startsWith(id)) return c.json({ error: "use_logout" }, 400);
  const res = await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND substr(token_hash, 1, 16) = ?").bind(uid(c), id).run();
  if (res.meta.changes < 1) return c.json({ error: "not_found" }, 404);
  await audit(c.env.DB, uid(c), "auth.session_revoked", id);
  return c.json({ ok: true });
});

// ---------- Pedidos do titular ----------
const requestSchema = z.object({ kind: z.enum(REQUEST_KINDS), message: z.string().trim().max(1000).optional() });

export const privacyRoutes = new Hono<AppBindings>();
privacyRoutes.use("*", requireUser);

const requestView = (r: Row) => ({
  id: r.id as string,
  kind: r.kind as (typeof REQUEST_KINDS)[number],
  message: (r.message as string | null) ?? null,
  status: r.status as "open" | "in_progress" | "resolved" | "rejected",
  createdAt: r.created_at as number,
  dueAt: r.due_at as number,
  resolvedAt: (r.resolved_at as number | null) ?? null,
  resolution: (r.resolution as string | null) ?? null,
});

privacyRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM privacy_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").bind(uid(c)).all<Row>();
  return c.json({ items: results.map(requestView), deadlineDays: REQUEST_DEADLINE_DAYS });
});

privacyRoutes.post("/", async (c) => {
  const parsed = requestSchema.safeParse(await json(c));
  if (!parsed.success) return invalid(c, parsed.error.issues);
  const open = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM privacy_requests WHERE user_id = ? AND status IN ('open','in_progress')").bind(uid(c)).first<{ n: number }>();
  if ((open?.n ?? 0) >= MAX_OPEN_REQUESTS) return c.json({ error: "too_many_open", max: MAX_OPEN_REQUESTS }, 409);
  const id = crypto.randomUUID();
  const t = Date.now();
  const dueAt = t + REQUEST_DEADLINE_DAYS * 86_400_000;
  await c.env.DB.prepare("INSERT INTO privacy_requests (id, user_id, kind, message, status, created_at, due_at) VALUES (?, ?, ?, ?, 'open', ?, ?)")
    .bind(id, uid(c), parsed.data.kind, parsed.data.message ?? null, t, dueAt)
    .run();
  await audit(c.env.DB, uid(c), "privacy.request_created", id, { kind: parsed.data.kind });
  return c.json({ ok: true, id, dueAt }, 201);
});

// ---------- Administração: pedidos e incidentes ----------
export const adminSecurity = new Hono<AppBindings>();
adminSecurity.use("*", requireUser, requireRole("admin"));

adminSecurity.get("/privacy-requests", async (c) => {
  const status = c.req.query("status");
  const filter = status && ["open", "in_progress", "resolved", "rejected"].includes(status) ? status : null;
  const { results } = await c.env.DB.prepare(
    `SELECT r.*, u.email AS email FROM privacy_requests r LEFT JOIN users u ON u.id = r.user_id ${filter ? "WHERE r.status = ?" : ""} ORDER BY (r.status IN ('open','in_progress')) DESC, r.due_at ASC LIMIT 100`,
  )
    .bind(...(filter ? [filter] : []))
    .all<Row>();
  const now = Date.now();
  return c.json({
    items: results.map((r: Row) => ({ ...requestView(r), email: (r.email as string | null) ?? null, overdue: (r.status === "open" || r.status === "in_progress") && (r.due_at as number) < now })),
  });
});

const requestUpdateSchema = z.object({ status: z.enum(["in_progress", "resolved", "rejected"]), resolution: z.string().trim().max(2000).optional() });
adminSecurity.patch("/privacy-requests/:id", async (c) => {
  const parsed = requestUpdateSchema.safeParse(await json(c));
  if (!parsed.success) return invalid(c, parsed.error.issues);
  if (parsed.data.status !== "in_progress" && !parsed.data.resolution) return c.json({ error: "resolution_required" }, 400);
  const id = c.req.param("id");
  const cur = await c.env.DB.prepare("SELECT status FROM privacy_requests WHERE id = ?").bind(id).first<{ status: string }>();
  if (!cur) return c.json({ error: "not_found" }, 404);
  if (cur.status === "resolved" || cur.status === "rejected") return c.json({ error: "already_closed" }, 409);
  const closing = parsed.data.status !== "in_progress";
  await c.env.DB.prepare("UPDATE privacy_requests SET status = ?, resolution = COALESCE(?, resolution), resolved_at = ? WHERE id = ?")
    .bind(parsed.data.status, parsed.data.resolution ?? null, closing ? Date.now() : null, id)
    .run();
  await audit(c.env.DB, uid(c), "privacy.request_updated", id, { status: parsed.data.status });
  return c.json({ ok: true });
});

const incidentSchema = z.object({
  title: z.string().trim().min(3).max(160),
  severity: z.enum(["low", "medium", "high", "critical"]),
  detectedAt: z.number().int().positive().optional(),
  description: z.string().trim().min(3).max(4000),
  affectedData: z.string().trim().max(1000).optional(),
  affectedCount: z.number().int().min(0).max(100_000_000).optional(),
  measures: z.string().trim().max(4000).optional(),
});
const incidentPatchSchema = z.object({
  status: z.enum(["detected", "contained", "investigating", "resolved"]).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  description: z.string().trim().min(3).max(4000).optional(),
  affectedData: z.string().trim().max(1000).optional(),
  affectedCount: z.number().int().min(0).max(100_000_000).optional(),
  measures: z.string().trim().max(4000).optional(),
  anpdNotifiedAt: z.number().int().positive().nullable().optional(),
  subjectsNotifiedAt: z.number().int().positive().nullable().optional(),
});
const incidentView = (r: Row) => ({
  id: r.id as string, title: r.title as string, severity: r.severity as string, status: r.status as string,
  detectedAt: r.detected_at as number, description: r.description as string, affectedData: (r.affected_data as string | null) ?? null,
  affectedCount: (r.affected_count as number | null) ?? null, measures: (r.measures as string | null) ?? null,
  anpdNotifiedAt: (r.anpd_notified_at as number | null) ?? null, subjectsNotifiedAt: (r.subjects_notified_at as number | null) ?? null,
  createdAt: r.created_at as number, updatedAt: r.updated_at as number,
  // Prazo regulamentar de comunicação (3 dias úteis, aproximado em 5 dias corridos) para incidentes de risco relevante: apoio, não parecer jurídico.
  notifyBy: (r.detected_at as number) + 5 * 86_400_000,
});

adminSecurity.get("/incidents", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM security_incidents ORDER BY detected_at DESC LIMIT 200").all<Row>();
  return c.json({ items: results.map(incidentView) });
});

adminSecurity.post("/incidents", async (c) => {
  const parsed = incidentSchema.safeParse(await json(c));
  if (!parsed.success) return invalid(c, parsed.error.issues);
  const b = parsed.data;
  const id = crypto.randomUUID();
  const t = Date.now();
  await c.env.DB.prepare(
    "INSERT INTO security_incidents (id, title, severity, status, detected_at, description, affected_data, affected_count, measures, created_by, created_at, updated_at) VALUES (?, ?, ?, 'detected', ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, b.title, b.severity, b.detectedAt ?? t, b.description, b.affectedData ?? null, b.affectedCount ?? null, b.measures ?? null, uid(c), t, t)
    .run();
  await audit(c.env.DB, uid(c), "incident.created", id, { severity: b.severity });
  return c.json({ ok: true, id }, 201);
});

adminSecurity.patch("/incidents/:id", async (c) => {
  const parsed = incidentPatchSchema.safeParse(await json(c));
  if (!parsed.success) return invalid(c, parsed.error.issues);
  const b = parsed.data;
  const id = c.req.param("id");
  const sets: string[] = [];
  const vals: unknown[] = [];
  const map: [keyof typeof b, string][] = [["status", "status"], ["severity", "severity"], ["description", "description"], ["affectedData", "affected_data"], ["affectedCount", "affected_count"], ["measures", "measures"], ["anpdNotifiedAt", "anpd_notified_at"], ["subjectsNotifiedAt", "subjects_notified_at"]];
  for (const [k, col] of map) if (b[k] !== undefined) (sets.push(`${col} = ?`), vals.push(b[k]));
  if (!sets.length) return c.json({ ok: true });
  sets.push("updated_at = ?");
  vals.push(Date.now());
  const res = await c.env.DB.prepare(`UPDATE security_incidents SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id).run();
  if (res.meta.changes !== 1) return c.json({ error: "not_found" }, 404);
  await audit(c.env.DB, uid(c), "incident.updated", id, b as Record<string, unknown>);
  return c.json({ ok: true });
});
