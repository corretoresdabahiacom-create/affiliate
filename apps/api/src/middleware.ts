import { getCookie } from "hono/cookie";
import type { Role } from "@ai/shared";
import { sha256Hex } from "./crypto";
import type { Env, SessionUser } from "./types";

export const COOKIE = "ai_session";

/** O "último uso" da sessão é gravado no máximo uma vez por hora (poucas escritas no D1). */
const SEEN_EVERY_MS = 60 * 60 * 1000;

export async function lookupSession(env: Env, token: string): Promise<{ user: SessionUser; hash: string; stale: boolean } | null> {
  const hash = await sha256Hex(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    "SELECT u.id, u.email, u.role, u.plan_id, s.last_seen_at, s.created_at FROM sessions s JOIN users u ON u.id = s.user_id " +
      "WHERE s.token_hash = ? AND s.expires_at > ?",
  )
    .bind(hash, now)
    .first<{ id: string; email: string; role: Role; plan_id: string; last_seen_at: number | null; created_at: number }>();
  if (!row) return null;
  const stale = now - (row.last_seen_at ?? row.created_at) > SEEN_EVERY_MS;
  return { user: { id: row.id, email: row.email, role: row.role, planId: row.plan_id }, hash, stale };
}

export const requireUser = async (c: any, next: any) => {
  const token = getCookie(c, COOKIE);
  if (!token) return c.json({ error: "unauthenticated" }, 401);
  const found = await lookupSession(c.env, token);
  if (!found) return c.json({ error: "unauthenticated" }, 401);
  c.set("user", found.user);
  c.set("sessionHash", found.hash);
  if (found.stale) await c.env.DB.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").bind(Date.now(), found.hash).run().catch(() => undefined);
  await next();
};

export const requireRole =
  (...roles: Role[]) =>
  async (c: any, next: any) => {
    const user = c.get("user") as SessionUser;
    if (!roles.includes(user.role)) return c.json({ error: "forbidden" }, 403);
    await next();
  };

