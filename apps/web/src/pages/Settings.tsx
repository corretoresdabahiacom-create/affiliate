import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type PrivacyKind, type PrivacyRequestItem, type SessionItem } from "../api";
import { useAuth } from "../auth";
import { ProfileForm } from "../components/ProfileForm";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/messages";

const KINDS: PrivacyKind[] = ["access", "correction", "anonymization", "portability", "sharing_info", "consent_revocation", "other"];

function Sessions() {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<SessionItem[] | null>(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(() => api.sessions().then((r) => setItems(r.items)).catch(() => setItems([])), []);
  useEffect(() => { void load(); }, [load]);
  const fmt = (ts: number) => new Date(ts).toLocaleString(locale);
  return (
    <section className="card" aria-labelledby="sessions-h">
      <h2 id="sessions-h" className="font-medium">{t("settings.sessions")}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("settings.sessionsHelp")}</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {(items ?? []).map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div>
              <div className="font-medium">
                {s.device || t("settings.sessionUnknown")}
                {s.current && <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800">{t("settings.sessionCurrent")}</span>}
              </div>
              <div className="text-xs text-slate-500">{t("settings.sessionLastSeen", { date: fmt(s.lastSeenAt) })}</div>
            </div>
            {!s.current && (
              <button className="btn-secondary" onClick={async () => { await api.endSession(s.id); setMsg(t("settings.sessionEnded")); await load(); }}>
                {t("settings.sessionEnd")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {(items?.length ?? 0) > 1 && (
        <button className="btn-secondary mt-3" onClick={async () => { await api.endOtherSessions(); setMsg(t("settings.sessionsEndedOthers")); await load(); }}>
          {t("settings.sessionEndOthers")}
        </button>
      )}
      {msg && <p role="status" className="mt-3 text-sm text-green-700">{msg}</p>}
    </section>
  );
}

function PrivacyRequests() {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<PrivacyRequestItem[] | null>(null);
  const [days, setDays] = useState(15);
  const [kind, setKind] = useState<PrivacyKind>("access");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => api.privacyRequests().then((r) => { setItems(r.items); setDays(r.deadlineDays); }).catch(() => setItems([])), []);
  useEffect(() => { void load(); }, [load]);
  const day = (ts: number) => new Date(ts).toLocaleDateString(locale);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNote("");
    try {
      const r = await api.createPrivacyRequest(kind, message.trim() || undefined);
      setNote(t("settings.rightsSent", { id: r.id.slice(0, 8).toUpperCase() }));
      setMessage("");
      await load();
    } catch {
      setError(t("settings.rightsTooMany"));
    }
  }
  return (
    <section className="card" aria-labelledby="rights-h">
      <h2 id="rights-h" className="font-medium">{t("settings.rights")}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("settings.rightsHelp", { days })}</p>
      <form onSubmit={send} className="mt-3 space-y-3">
        <label className="block text-sm">
          {t("settings.rightsKind")}
          <select className="input mt-1" value={kind} onChange={(e) => setKind(e.target.value as PrivacyKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{t(`settings.kind.${k}` as MessageKey)}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          {t("settings.rightsMessage")}
          <textarea className="input mt-1" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <button className="btn-primary" type="submit">{t("settings.rightsSend")}</button>
      </form>
      {note && <p role="status" className="mt-3 text-sm text-green-700">{note}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <ul className="mt-4 divide-y divide-slate-100">
        {items && items.length === 0 && <li className="py-2 text-sm text-slate-500">{t("settings.rightsEmpty")}</li>}
        {(items ?? []).map((r) => (
          <li key={r.id} className="py-2 text-sm">
            <div className="font-medium">{t(`settings.kind.${r.kind}` as MessageKey)} · {t(`settings.status.${r.status}` as MessageKey)}</div>
            <div className="text-xs text-slate-500">#{r.id.slice(0, 8).toUpperCase()} · {t("settings.rightsDue", { date: day(r.dueAt) })}</div>
            {r.resolution && <div className="mt-1 text-slate-700">{r.resolution}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Settings() {
  const { t } = useI18n();
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);

  async function exportData() {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "meus-dados.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function deleteAccount() {
    if (!window.confirm(t("settings.deleteConfirm"))) return;
    await api.deleteAccount();
    await refresh();
    navigate("/login", { replace: true });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("settings.title")}</h1>
      <section className="card">
        <ProfileForm
          initial={me?.profile ?? null}
          submitLabel={t("common.save")}
          onSubmit={async (p) => {
            await api.saveProfile(p);
            await refresh();
            setSaved(true);
          }}
        />
        {saved && (
          <p role="status" className="mt-3 text-sm text-green-700">
            {t("common.saved")}
          </p>
        )}
      </section>
      <section className="card">
        <h2 className="font-medium">{t("settings.privacy")}</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <button className="btn-secondary" onClick={exportData}>
            {t("settings.export")}
          </button>
          <button className="btn-danger" onClick={deleteAccount}>
            {t("settings.deleteAccount")}
          </button>
        </div>
      </section>
      <Sessions />
      <PrivacyRequests />
    </div>
  );
}
