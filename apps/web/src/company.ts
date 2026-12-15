/**
 * Dados da empresa que vende e opera o Affiliate Intelligence AI.
 * Único lugar para preencher: aparecem no rodapé de todas as telas, na tela de login e nas páginas de
 * Privacidade e Termos. Troque cada [MARCADOR] pelo dado real antes da operação comercial.
 *
 * O nome e o e-mail informados pelo administrador em Administração > Dados legais (/api/legal) têm
 * prioridade sobre os daqui, para poder corrigi-los sem publicar uma nova versão.
 */
export const COMPANY = {
  /** Razão social, como no cartão do CNPJ. */
  legalName: "[RAZÃO SOCIAL]",
  /** CNPJ no formato 00.000.000/0000-00. */
  cnpj: "[CNPJ]",
  /** Endereço completo da sede: rua, número, bairro, cidade, UF e CEP. */
  address: "[ENDEREÇO COMPLETO]",
  /** E-mail de atendimento, também usado para privacidade e pedidos de reembolso. */
  email: "[E-MAIL DE CONTATO]",
  /** Telefone ou WhatsApp de atendimento (opcional; deixe "" para não mostrar). */
  phone: "[TELEFONE]",
} as const;

/** Prazo do direito de arrependimento (art. 49 do CDC) em dias corridos. */
export const REFUND_WINDOW_DAYS = 7;

/** Verdadeiro enquanto algum campo ainda estiver com marcador entre colchetes. */
export const companyIncomplete = (c: { legalName: string; cnpj: string; address: string; email: string }) =>
  [c.legalName, c.cnpj, c.address, c.email].some((v) => /^\[.*\]$/.test(v.trim()));
