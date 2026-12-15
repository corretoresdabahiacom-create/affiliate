# Reels — dramas curtos com IA, direto no celular (Cloudflare + Firebase, grátis, sem cartão)

Sem Docker. O site roda no Cloudflare Pages, o login no Firebase Auth, e o **vídeo é montado no navegador**.
Um Worker do Cloudflare faz de ponte com as IAs gratuitas e troca de IA sozinho quando uma falha.

## Fluxo do app
Início (ideia + gênero + ✨Inspiração) → Configurações (1/3/5 min, 9:16 ou 16:9, fotos de referência, etiqueta de IA, legenda, final com suspense)
→ Roteiro (sinopse, personagens e falas editáveis; “gerar de novo” com a sinopse ajustada) → Criar drama completo (imagem + voz por cena, montagem) → Obras (salvas no aparelho).

## IAs e a função de cada uma (ordem de preferência; a seguinte assume se a anterior falhar)
| Função | Ordem |
|---|---|
| Roteiro (JSON longo) | Gemini → Mistral → OpenRouter → GitHub Models → Groq → Cerebras → Hugging Face → Cloudflare |
| Ideias / reescrita rápida | Groq → Cerebras → Mistral/Gemini → … → Cloudflare |
| Imagem | Cloudflare FLUX → Hugging Face FLUX → Pollinations (sem chave) → Gemini. **Com foto de referência: Gemini primeiro.** Se todas falharem, a foto de referência ou um cartão com o nome do local entra no lugar. |
| Voz | Microsoft Edge TTS (pt-BR, vozes masculina/feminina/narradora) → Cloudflare MeloTTS (não tem português: fala em espanhol) |

Sem nenhuma chave, já funcionam: Cloudflare (texto, imagem e voz reserva), Pollinations (imagem) e Edge TTS (voz).
Cada chave grátis adicionada ativa mais uma IA. Duas formas de adicionar:
- **Você (dono)**: `npx wrangler secret put GROQ_API_KEY` (também `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `GITHUB_MODELS_TOKEN`, `HF_API_KEY`, `POLLINATIONS_TOKEN`).
- **Cada usuário**: aba **IAs** do app → cola a chave (fica só no aparelho e vale só para ele).
Modelos podem ser trocados sem mexer no código: variável `MODEL_GROQ`, `MODEL_GEMINI` etc. (os nomes padrão foram escolhidos de memória e de pesquisa em dez/2026: se um provedor aposentar o modelo, o app pula para o próximo e a aba IAs não mostra erro; ajuste a variável).

## Publicar (uma vez) — um só Worker com site + API
O arquivo `wrangler.toml` na **raiz do repositório** publica tudo. Se você conectou o repositório no Cloudflare (Workers & Pages → Create → Import a repository), basta fazer um novo deploy: o comando `npx wrangler deploy` já encontra a configuração. Se o nome do Worker no painel não for `reel`, troque `name` no `wrangler.toml` para o mesmo nome.
1. Firebase (projeto `nexusreel-40050`): Authentication → ative **Google** e **E-mail/senha**; copie `apiKey` e `appId` do app Web para `edge/site/config.js` (e faça commit).
2. Deploy no Cloudflare. O endereço será `https://<nome>.<sua-conta>.workers.dev`.
3. Firebase → Authentication → Configurações → **Domínios autorizados**: adicione esse endereço (sem `https://`).
4. Chaves de IA opcionais: painel do Worker → Settings → Variables and Secrets.

## Testes (rodados)
- `node --test tests/worker.test.mjs` — 12 testes: troca de IA em erro/limite/JSON inválido, ordem por função, chaves do usuário, reserva Cloudflare, imagem com referência, voz Edge→MeloTTS, validação do roteiro, login obrigatório.
- `python3 tests/e2e.py site foto.png saida.mp4` — Chromium real com servidor falso: ideia → roteiro → edição de fala → vídeo (5 cenas, áudio, legenda, etiqueta de IA, cena sem imagem usa a reserva) → Obras.
- Token Sec-MS-GEC do Worker confere com a biblioteca edge-tts 7.3.1 (4 horários).

## O que NÃO foi verificado (seja realista)
- Nenhuma IA real foi chamada daqui (rede bloqueada): formatos de resposta seguem a documentação, mas só o primeiro uso real confirma cada provedor. O app mostra qual IA respondeu e a aba IAs lista as que estão prontas.
- Edge TTS não é oficial: pode recusar IPs da Cloudflare ou mudar.
- Pollinations anônimo limita ~1 imagem a cada 15 s; um drama de 5 min (20 cenas) pode demorar bastante sem as outras IAs.
- Manter o mesmo rosto entre cenas só é possível com a Gemini (e depende da cota grátis dela); com as demais as imagens seguem a descrição, não o rosto.
- iPhone/Safari e vídeos de 5 min não foram testados. A gravação é em tempo real: 5 min de vídeo = 5 min com a tela ligada.
- Roteiro e vozes saem em português do Brasil; outros idiomas não foram implementados.
- A biblioteca de ideias do ✨ é original (tropos comuns do formato), não copia roteiros de terceiros.

## Movimento real com IA (imagem → vídeo)

Opção "Movimento real com IA" nas configurações (2, 4 ou 6 cenas). O celular chama direto Spaces grátis do Hugging Face
(ZeroGPU: Wan 2.2 rápido, depois LTX Video) em `edge/site/video.js`. A cena escolhida anima o plano de quem fala primeiro.
- Cota grátis: ≈2 min de GPU/dia por IP sem login; ≈5 min/dia com token grátis do Hugging Face (aba IAs). Cada clipe leva 1–2 min.
- Se o Space estiver fora, em fila ou sem cota, a cena segue com câmera na mão e cortes (nada quebra).
- Spaces públicos de terceiros podem mudar ou sumir; a lista fica em `SPACES` no `video.js`.
- Não testado com os Spaces reais (o ambiente de desenvolvimento não alcança hf.space); testado com respostas simuladas.

## Consistência, retomada e sincronia labial

- **Ficha de personagem**: antes das cenas, gera um retrato por personagem (até 3) e envia como referência em todos os planos. Só ajuda de verdade com provedor que aceita referência (Gemini, chave grátis).
- **Retomar de onde parou**: imagens, vozes e clipes ficam salvos no aparelho (IndexedDB, 7 dias). Uma nova tentativa só gera o que mudou ou faltou. Editar uma fala refaz só a voz dela.
- **Refazer cena**: caixa "Refazer as imagens desta cena" no roteiro; as outras cenas vêm do cache.
- **Boca sincronizada (experimental)**: Space `WeReCooking/wav2lip` (CPU, 1–2 s por quadro, pode estar pausado). Só a 1ª fala (até 5,5 s) de 1–2 cenas. Qualidade baixa; falha → cena segue sem.
