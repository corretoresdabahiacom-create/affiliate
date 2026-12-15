# Plano de resposta a incidentes de segurança

> Roteiro operacional. **Modelos e prazos precisam ser validados pelo encarregado/advogado.** Nada é enviado automaticamente à ANPD ou a titulares.

## Registro
Admin registra cada incidente em `POST /api/admin/security/incidents` (título, gravidade, descrição, dados afetados, nº de titulares, medidas) e atualiza com `PATCH` (status, datas de comunicação à ANPD e aos titulares). O banco **impede apagar** registros; guarde por **no mínimo 5 anos** (Res. CD/ANPD nº 15/2024). Não coloque senhas, tokens ou dados pessoais completos na descrição.

## Fases
1. **Detectar**: alerta de usuário, falha de CI, anomalia em `audit_logs`, aviso de fornecedor, segredo exposto.
2. **Classificar**: baixa (sem dados pessoais), média (dados pessoais sem risco relevante), alta (risco/dano relevante possível), crítica (dados sensíveis, financeiros ou volume grande).
3. **Conter** (primeiras horas): revogar sessões (`DELETE FROM sessions` ou "encerrar sessões" do usuário), girar segredos (`wrangler secret put RESEND_API_KEY`/`CLICK_SALT`/`CREDENTIALS_KEY`; girar a `CREDENTIALS_KEY` exige recadastrar integrações), revogar tokens do GitHub/Cloudflare, desativar a rota afetada.
4. **Preservar evidências**: exportar `audit_logs` do período, guardar logs do Cloudflare e do GitHub Actions, anotar horários. Não apagar nada.
5. **Investigar**: o que, quem, quando, quantos titulares, quais dados, causa raiz.
6. **Avaliar comunicação** (encarregado/advogado, imediatamente, sem esperar o fim da investigação): se o incidente puder acarretar risco ou dano relevante aos titulares, a comunicação à ANPD e aos titulares é obrigatória; a regulamentação indica **3 dias úteis** a partir do conhecimento (Res. CD/ANPD nº 15/2024) — confirmar regras específicas aplicáveis. O campo `notifyBy` da API é só um lembrete aproximado.
7. **Recuperar**: corrigir a causa, restaurar de backup se preciso (`docs/BACKUP.md`), monitorar.
8. **Pós-incidente**: lições, testes automatizados para a falha, atualizar este plano e a matriz da auditoria.

## Checklist de comunicação (preencher antes de enviar)
Natureza do incidente · dados afetados · titulares envolvidos (nº) · medidas técnicas de proteção · riscos aos titulares · motivos de eventual demora · medidas de mitigação · contato do encarregado.

## Modelo de aviso ao titular (rascunho para validação jurídica)
Assunto: Aviso de incidente de segurança
"Identificamos em [data] um incidente que pode ter afetado seus dados: [quais dados]. O que aconteceu: [resumo]. O que já fizemos: [medidas]. O que recomendamos: [ex.: desconfiar de e-mails pedindo dados; encerrar sessões em Configurações]. Contato: [e-mail do encarregado/atendimento]."

## Modelo de comunicação à ANPD (rascunho)
Identificação do controlador e do encarregado · descrição do incidente e data de ciência · categorias e nº de titulares · dados afetados · medidas adotadas · riscos e consequências · motivos de eventual atraso. Use o formulário oficial da ANPD.
