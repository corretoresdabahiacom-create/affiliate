# Auditoria de segurança e LGPD — 15/12/2026

Escopo: Cloudflare Workers + D1 (API Hono), frontend React, CI/CD no GitHub. **Não existe Supabase/PostgreSQL/RLS neste projeto**: o isolamento entre usuários é feito por `user_id` em toda consulta e verificado por testes (item "RLS" abaixo).
Este relatório não promete segurança absoluta nem imunidade jurídica. "APROVADO" só aparece onde um teste foi executado (resultado em "Evidência"). O que depende de configuração externa ou de advogado está marcado.

## 1. Diagnóstico original (antes desta rodada)
Pontos fortes já existentes, que **não foram substituídos**: login sem senha por link de uso único (só o hash fica no banco, validade 15 min, consumo atômico); respostas idênticas exista ou não a conta; sessão em cookie HttpOnly/Secure/SameSite=Lax, só o hash no banco; defesa CSRF (cabeçalho + origem); isolamento por usuário testado em todas as rotas; auditoria só-inserção (triggers); proteção SSRF; credenciais de integrações cifradas; exportação e exclusão de conta; limpeza diária de dados; backup cifrado com prova de restauração; sem cookies de rastreio.

## 2. Vulnerabilidades e lacunas encontradas
| # | Achado | Gravidade | Prob. | Impacto | Prioridade | Situação |
|---|---|---|---|---|---|---|
| 1 | Administrador entra só com posse do e-mail (sem MFA) | Alta | Média | Alto | 1 | **Aberto** (decisão sua, ver §6) |
| 2 | Usuário não via nem encerrava sessões/aparelhos | Média | Média | Médio | 2 | Corrigido |
| 3 | Sem protocolo/prazo/histórico para pedidos de titulares | Média (jurídico) | Alta | Médio | 2 | Corrigido |
| 4 | Sem registro de incidentes nem plano de resposta | Média (jurídico) | Baixa | Alto | 3 | Corrigido (registro + doc) |
| 5 | Acesso do admin à lista de usuários não era auditado | Média | Baixa | Médio | 3 | Corrigido |
| 6 | Sem limite de tentativas em `/api/auth/verify` | Baixa (token de 256 bits) | Baixa | Baixo | 4 | Corrigido |
| 7 | Sem Dependabot nem varredura de segredos no CI | Média | Média | Médio | 3 | Corrigido |
| 8 | Sem limite geral por IP (só rotas sensíveis) | Baixa | Média | Baixo | 4 | Aberto: regra WAF da Cloudflare (externo) |
| 9 | `audit_logs` sem prazo de retenção definido | Baixa | — | Baixo | 5 | Aberto: decisão sua/jurídico |
| 10 | Sem alertas automáticos de operação privilegiada | Baixa | Baixa | Médio | 5 | Aberto (planejado) |
| 11 | Pasta `integrados/` (projetos de terceiros/outros repositórios) entrou na `main` sem auditoria própria | Média | — | Médio | 3 | **Aberto**: não auditei esse código; ele não é servido por este Worker |
| 12 | Chave web do Firebase em `integrados/reel/edge/site/config.js` | Baixa | — | Baixo | 4 | Aceita como pública por desenho; conferir restrições da chave no Google Cloud (externo) |
Não aplicável: senhas, recuperação de senha, política de força de senha (login sem senha); banner de cookies (um único cookie essencial; sem analytics/pixels — verificado no código e em `legalText.ts`); crianças: os Termos atuais NÃO mencionam idade mínima e não há verificação de idade — **lacuna jurídica aberta**, decidir com advogado (ex.: exigir 18 anos no aceite).

## 3. Correções implementadas (migração `0016_security_hardening.sql`, aditiva)
- Sessões: coluna `user_agent` (só rótulo "Navegador · Sistema", nunca o texto completo, sem IP) e `last_seen_at` (atualizado no máximo 1×/h). Rotas `GET /api/me/sessions`, `DELETE /api/me/sessions/:id`, `POST /api/me/sessions/revoke-others`. Tela em Configurações.
- Pedidos de titulares: tabela `privacy_requests` (protocolo, prazo de 15 dias, status, resposta), rotas do usuário e do admin (`/api/admin/security/privacy-requests`), tela em Configurações, entra em `/api/me/export`; sobrevive sem vínculo se a conta for excluída (prestação de contas).
- Incidentes: tabela `security_incidents` com trigger que **proíbe DELETE** (guarda ≥ 5 anos); rotas admin `/api/admin/security/incidents`. Não envia nada à ANPD nem a titulares.
- Auditoria: `admin.users_listed`, `auth.session_revoked`, `auth.sessions_revoked`, `privacy.request_*`, `incident.*`.
- `POST /api/auth/verify`: máx. 30 tentativas/hora por IP.
- CI: `scripts/scan-secrets.mjs` (bloqueia o deploy), `scripts/secrets-allowlist.json` (2 itens justificados), `.github/dependabot.yml`.

Arquivos: `apps/api/migrations/0016_security_hardening.sql`, `apps/api/src/{security,devices,middleware,app}.ts`, `apps/api/test/securityhardening.test.ts`, `apps/web/src/{api.ts,i18n/messages.ts,pages/Settings.tsx,pages/securitysettings.test.tsx}`, `scripts/*`, `.github/*`, `docs/*`.
Migração: reversível apenas apagando as tabelas/colunas novas; o CI faz backup cifrado antes de aplicar. Nenhum dado existente é alterado.
Políticas RLS: não se aplica (D1 não tem RLS); nenhuma criada.

## 4. Matriz de requisitos
| Requisito | Situação | Evidência (executada em 15/12/2026) | Pendência |
|---|---|---|---|
| RLS / isolamento entre usuários | **PARCIAL** (RLS N/A; isolamento por `user_id`) | `security.test.ts`: usuário A não lê/altera dados de B; `securityhardening.test.ts`: não vê nem encerra sessão alheia (404) e não vê pedidos alheios | Isolamento entre organizações: N/A (não há organizações); teste cobre as rotas principais, não cada uma individualmente |
| Senhas | NÃO APLICÁVEL | Não há senhas | — |
| Autenticação / recuperação | APROVADO (para o desenho atual) | Testes: resposta idêntica com/sem conta, token de uso único, limite de login e agora de verificação (429 no 31º) | Segurança depende da caixa de e-mail do usuário |
| Sessões | APROVADO | Cookie HttpOnly/SameSite e logout invalida; lista, encerramento individual e "encerrar outras" testados; último uso gravado | Alertas de "novo acesso" por e-mail não implementados |
| MFA administrativo | **REPROVADO** | Não existe | Plano em §6; aguarda sua aprovação |
| APIs | APROVADO (escopo testado) | Inventário: toda rota exige sessão exceto lista pública; `/api/admin*` 403 para usuário comum (inclui as novas); CSRF; limite de corpo 2 MB; cabeçalhos | Sem teste de invasão externo; sem fuzzing |
| LGPD (direitos do titular) | PARCIAL | Export e exclusão imediatos (testados); pedidos com protocolo/prazo/histórico (testados API e tela) | Atendimento depende de pessoa; sem identificação reforçada do solicitante além da sessão; validação jurídica |
| LGPD (documentos) | PARCIAL | Textos existem e coerem com o código | **Validação por advogado** e preenchimento de CNPJ/endereço (marcadores em `company.ts`) |
| Cookies | APROVADO (por inventário) | Um cookie essencial; sem analytics/pixels no código | Reavaliar se algum dia houver analytics |
| Exclusão de conta | APROVADO | Teste apaga dados e mantém auditoria pseudonimizada | Retenção fiscal de pagamentos a definir com contador |
| Incidentes | PARCIAL | Registro criado e testado; DELETE bloqueado pelo banco; limpeza diária não toca; `docs/INCIDENT_RESPONSE.md` | Alertas automáticos não existem; modelos precisam de validação do encarregado |
| Backups | PARCIAL | Rotina semanal cifrada com prova de restauração existe no CI (não executada nesta rodada) | Rodar o workflow e conferir o resultado |
| Segredos expostos | APROVADO (padrões testados) | `scan-secrets.mjs`: 1043 arquivos, 0 achados após allowlist de 2 itens justificados; histórico git varrido antes | Rotacionar a chave Resend e o `CLICK_SALT` que apareceram em captura de tela (ação sua) |
| Dependências | PARCIAL | `npm audit` no CI (crítica bloqueia); Dependabot adicionado | zod 3→4 adiado (ver SECURITY.md); Dependabot só passa a atuar depois do push |
| Proteção de branch / CodeQL | NÃO VERIFICADO | — | Configuração no GitHub (externo) |
| Produção após o deploy | **NÃO VERIFICADO** | O ambiente de trabalho não alcança a internet | Conferir `GET /api/me/sessions` → 401 em produção |

## 5. Testes executados
shared 127 ✔ · API 279 ✔ (19 novos de segurança) · web 105 ✔ (4 novos) · `tsc --noEmit` limpo · build ✔ · varredura de segredos ✔. Não foram executados: testes OWASP ZAP/fuzzing, teste de restauração de backup, teste em produção.

## 6. Plano e decisões que dependem de você
1. **MFA (TOTP) obrigatório para administradores** (+ códigos de recuperação e reautenticação em ações críticas). Não foi ligado: um erro trancaria o único administrador fora do sistema. Proposta: ativar primeiro como opcional, você cadastra o seu, depois torna obrigatório. Custo: zero (TOTP é nativo).
2. Regra de rate limit por IP no WAF da Cloudflare (o plano gratuito inclui regras básicas).
3. Prazo de retenção do `audit_logs` e retenção fiscal dos pagamentos (contador/advogado).
4. Proteção de branch `main` com revisão obrigatória e ativação de secret scanning/CodeQL no GitHub (grátis em repositório público; verificar o plano).
5. Revisar/remover ou auditar `integrados/` antes de qualquer uso em produção.
6. Alertas por e-mail de novo acesso e de operações privilegiadas (usa o Resend já existente).

## 7. Riscos residuais
Conta = caixa de e-mail; admin sem MFA; sem WAF dedicado; textos jurídicos sem revisão profissional; código de `integrados/` não auditado; sem pentest externo.

## 8. Indicadores e auditoria periódica
Indicadores: nº de pedidos de titulares abertos/vencidos (Admin), incidentes por gravidade, sessões revogadas, achados do `npm audit`, PRs do Dependabot pendentes. Rotina: a cada deploy (CI), mensal (revisar pedidos, usuários privilegiados, Dependabot), trimestral (rodar este checklist e atualizar esta matriz), anual (revisão jurídica e teste de restauração).
