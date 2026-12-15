import { useEffect, useState } from "react";
import { COMPANY, companyIncomplete } from "../company";

export type CompanyInfo = { legalName: string; cnpj: string; address: string; email: string; phone: string; incomplete: boolean };

const fromConfig = (): CompanyInfo => ({ ...COMPANY, incomplete: companyIncomplete(COMPANY) });
let cached: Promise<CompanyInfo> | null = null;

/** Lê /api/legal uma vez por carga da página; o nome e o e-mail do administrador têm prioridade sobre company.ts. */
function load(): Promise<CompanyInfo> {
  cached ??= fetch("/api/legal")
    .then((r) => (r.ok ? r.json() : {}))
    .then((who: { operatorName?: string | null; contactEmail?: string | null }) => {
      const c = { ...COMPANY, legalName: who?.operatorName || COMPANY.legalName, email: who?.contactEmail || COMPANY.email };
      return { ...c, incomplete: companyIncomplete(c) };
    })
    .catch(() => {
      cached = null;
      return fromConfig();
    });
  return cached;
}

export function useCompany(): CompanyInfo {
  const [info, setInfo] = useState<CompanyInfo>(fromConfig);
  useEffect(() => {
    let alive = true;
    load().then((c) => alive && setInfo(c));
    return () => { alive = false; };
  }, []);
  return info;
}

/** Só para testes: esquece a leitura anterior de /api/legal. */
export const resetCompanyCache = () => { cached = null; };
