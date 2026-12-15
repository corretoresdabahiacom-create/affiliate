# Repositórios integrados

Código trazido de outros repositórios da conta (lista de stars "Afiliado"), sem alterar o app principal (`apps/`, `packages/`).

| Pasta | Origem | Commit de origem |
|---|---|---|
| `afiliado-pro-max/` | corretoresdabahiacom-create/afiliado-pro-max | 2c6e66b |
| `reel/` | corretoresdabahiacom-create/Reel | 0a06628 |
| (nenhuma) | corretoresdabahiacom-create/Lead | repositório vazio |

Observações:
- `integrados/` não faz parte dos workspaces npm (`apps/*`, `packages/*`), então não afeta build, testes nem deploy atuais.
- O `wrangler.toml` do Reel fica em `integrados/reel/` (publicar a partir dessa pasta, com o Worker próprio).
