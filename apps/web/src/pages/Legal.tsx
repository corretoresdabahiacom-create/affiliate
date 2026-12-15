import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { LegalFooter } from "../components/LegalFooter";
import { useCompany } from "../components/useCompany";
import { useI18n } from "../i18n";
import { LEGAL } from "./legalText";

/** Páginas públicas de Privacidade e Termos. {operator} e {contact} vêm de company.ts (ou do administrador, em /api/legal). */
export function Legal({ kind }: { kind: "privacy" | "terms" }) {
  const { t, locale } = useI18n();
  const co = useCompany();
  const { hash } = useLocation();
  const doc = LEGAL[locale][kind];
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView?.();
  }, [hash, kind]);
  const operator = `${co.legalName}, ${t("legal.cnpj")} ${co.cnpj}, ${co.address}`;
  const fill = (s: string) => s.replaceAll("{operator}", operator).replaceAll("{contact}", co.email);
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <nav className="flex flex-wrap gap-3 text-sm"><Link className="underline" to="/">{t("legal.back")}</Link><Link className="underline" to="/privacy">{LEGAL[locale].privacy.title}</Link><Link className="underline" to="/terms">{LEGAL[locale].terms.title}</Link></nav>
      <h1 className="text-2xl font-semibold">{doc.title}</h1>
      <p className="text-sm text-slate-500">{doc.updated}</p>
      {co.incomplete && <p role="note" className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">{t("legal.unset")}</p>}
      {doc.sections.map((s) => (
        <section key={s.h} id={s.id} className="scroll-mt-4 space-y-1">
          <h2 className="font-medium">{s.h}</h2>
          {s.p.map((p, i) => <p key={i} className="text-sm text-slate-700">{fill(p)}</p>)}
        </section>
      ))}
      <LegalFooter className="border-t border-slate-200 pt-4" />
    </main>
  );
}
