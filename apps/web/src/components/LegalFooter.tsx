import { Link } from "react-router-dom";
import { useI18n } from "../i18n";
import { useCompany } from "./useCompany";

/** Rodapé com os dados da empresa e os links legais. Aparece no app, no login e nas páginas legais. */
export function LegalFooter({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const co = useCompany();
  return (
    <footer className={`space-y-1 text-xs text-slate-500 ${className}`}>
      <p>{t("app.disclaimer")}</p>
      <p>
        <Link className="underline" to="/privacy">{t("legal.privacy")}</Link> · <Link className="underline" to="/terms">{t("legal.terms")}</Link> ·{" "}
        <Link className="underline" to="/terms#reembolso">{t("legal.refundLink")}</Link>
      </p>
      <p data-testid="company-info">
        © {new Date().getFullYear()} {co.legalName} · {t("legal.cnpj")} {co.cnpj} · {co.address} · <a className="underline" href={`mailto:${co.email}`}>{co.email}</a>
        {co.phone ? ` · ${co.phone}` : ""}
      </p>
    </footer>
  );
}
