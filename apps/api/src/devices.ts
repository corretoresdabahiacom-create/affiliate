/**
 * Rótulo grosseiro do aparelho ("Chrome · Windows"), só para o usuário reconhecer as próprias sessões.
 * Guarda-se o rótulo, nunca o texto completo do user-agent, e nada de IP ou localização (minimização, LGPD art. 6, III).
 * Não é identificação de pessoa nem prova de identidade.
 */
export function deviceLabel(ua: string | null | undefined): string {
  const s = ua ?? "";
  if (!s) return "";
  const browser = /Edg\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\//.test(s) ? "Firefox" : /Chrome\/|CriOS\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : "";
  const os = /Android/.test(s) ? "Android" : /iPhone|iPad|iPod/.test(s) ? "iOS" : /Windows/.test(s) ? "Windows" : /Mac OS X|Macintosh/.test(s) ? "macOS" : /CrOS/.test(s) ? "ChromeOS" : /Linux/.test(s) ? "Linux" : "";
  return [browser, os].filter(Boolean).join(" · ").slice(0, 60);
}
