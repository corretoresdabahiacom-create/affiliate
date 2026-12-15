-- Segurança e LGPD: gestão de sessões/dispositivos, protocolo de pedidos de titulares e registro de incidentes.
-- Tudo aditivo: nenhuma coluna ou tabela existente muda de significado.

-- Sessões: rótulo grosseiro do aparelho (navegador e sistema, sem o texto completo do user-agent) e último uso.
ALTER TABLE sessions ADD COLUMN user_agent TEXT;
ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER;

-- Pedidos de titulares (LGPD art. 18): protocolo, prazo de 15 dias (art. 19, II) e histórico.
-- Se a conta for excluída, o pedido fica sem vínculo (user_id nulo) apenas para prestação de contas.
CREATE TABLE privacy_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('access','correction','anonymization','portability','sharing_info','consent_revocation','other')),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','rejected')),
  created_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolution TEXT
);
CREATE INDEX idx_privacy_requests_user ON privacy_requests (user_id, created_at);
CREATE INDEX idx_privacy_requests_status ON privacy_requests (status, due_at);

-- Registro de incidentes de segurança (guarda mínima de 5 anos, Res. CD/ANPD 15/2024): não pode ser apagado.
CREATE TABLE security_incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low','medium','high','critical')),
  status TEXT NOT NULL DEFAULT 'detected' CHECK (status IN ('detected','contained','investigating','resolved')),
  detected_at INTEGER NOT NULL,
  description TEXT NOT NULL,
  affected_data TEXT,
  affected_count INTEGER,
  measures TEXT,
  anpd_notified_at INTEGER,
  subjects_notified_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_security_incidents_detected ON security_incidents (detected_at DESC);
CREATE TRIGGER security_incidents_no_delete BEFORE DELETE ON security_incidents
BEGIN SELECT RAISE(ABORT, 'security_incidents is append-only'); END;
