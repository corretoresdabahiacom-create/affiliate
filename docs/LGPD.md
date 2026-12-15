# LGPD — mapa de dados e governança (rascunho para validação jurídica)

Controlador: o operador definido em Admin > Privacidade e termos / `company.ts`. Encarregado: **a designar** (pendente). Bases legais são uma proposta técnica; confirmar com advogado.

| Dado | Finalidade | Necessidade | Base legal (proposta) | Onde | Retenção | Compartilhamento | Exclusão |
|---|---|---|---|---|---|---|---|
| E-mail | Login, contato do serviço | Essencial | Execução de contrato | D1 `users` | Enquanto houver conta | Resend (envio do link) | `DELETE /api/me` (cascata) |
| Aceite de termos (versão, data) | Prestação de contas | Essencial | Obrigação legal / exercício regular de direitos | D1 `users` | Enquanto houver conta | — | Com a conta |
| Perfil (nome, país, experiência, nichos, canais) | Personalizar recomendações | Necessário ao serviço | Execução de contrato | D1 | Enquanto houver conta | — | Com a conta |
| Sessão (hash do token, rótulo do aparelho, último uso) | Manter login e segurança | Essencial | Execução de contrato / legítimo interesse (segurança) | D1 `sessions` | Até 30 dias; limpeza diária | — | Logout, encerramento, expiração |
| Dados operacionais (links, campanhas, comissões, páginas, conteúdo) | Prestar o serviço | Essencial | Execução de contrato | D1 | Enquanto houver conta | — | Com a conta |
| Cliques em links próprios (identificador diário com sal, sem IP) | Métricas | Necessário | Legítimo interesse / contrato | D1 | 400 dias | — | Limpeza diária |
| Credenciais de integrações | Conectar serviços do usuário | Necessário | Execução de contrato | D1, cifradas | Enquanto conectadas | Serviço escolhido pelo usuário | Desconectar / conta |
| Pagamentos (plano, valor, status, referência do provedor) | Cobrança | Essencial | Contrato / obrigação legal (fiscal) | D1 | **A definir** (fiscal) | Provedor de pagamento | Hoje apaga com a conta — avaliar |
| Auditoria (ação, alvo, data) | Segurança e prestação de contas | Essencial | Legítimo interesse / obrigação legal | D1 `audit_logs` (só inserção) | **A definir** | — | Pseudonimizada ao excluir a conta |
| Pedidos de titulares | Atender a LGPD | Essencial | Obrigação legal | D1 `privacy_requests` | Sugestão: 5 anos | — | Fica sem vínculo ao excluir a conta |
| Incidentes | Obrigação regulatória | Essencial | Obrigação legal | D1 `security_incidents` | Mín. 5 anos | ANPD se aplicável | Não apagável |

Cookies/rastreio: um cookie essencial de sessão; sem analytics, pixels ou gravação de sessão. Transferência internacional: Cloudflare e Resend operam fora do Brasil — **verificar contratos/cláusulas** (pendente). Crianças: os Termos atuais não definem idade mínima e não há verificação de idade (lacuna, pendente de decisão jurídica). Direitos do titular: Configurações (baixar, excluir, pedidos com protocolo e prazo de 15 dias).
