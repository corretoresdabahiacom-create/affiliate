// Gêneros e ideias iniciais (originais, escritas aqui a partir dos tropos comuns do formato — não são roteiros de terceiros).
export const GENRES = [
  ["original", "Original"], ["romance", "Romance"], ["anos80", "Anos 80"], ["heroi", "Herói"], ["vampiro", "Vampiro"], ["zumbi", "Zumbi"],
  ["reino", "Reino arcano"], ["vinganca", "Vingança"], ["ceo", "CEO disfarçado"], ["contrato", "Casamento por contrato"], ["herdeiro", "Herdeiro oculto"], ["misterio", "Mistério"],
];
export const PREMISES = {
  original: ["Uma jornalista recebe todo dia uma carta escrita por ela mesma, datada do dia seguinte, avisando o que vai dar errado.", "Um motorista de aplicativo descobre que a passageira que acabou de deixar no aeroporto é a mulher que sumiu há dez anos."],
  romance: ["Dois vizinhos que se odeiam descobrem que são os autores anônimos das cartas de amor que trocam num clube de leitura.", "Ela volta à cidade natal para vender a padaria da família e encontra o ex dono do prédio, agora dono de tudo."],
  anos80: ["1986: uma locutora de rádio noturna recebe pelo telefone a voz de um garoto que diz estar preso numa fita cassete.", "Dois irmãos escondem uma fita proibida no banco do Opala do pai antes da batida policial na festa."],
  heroi: ["Um entregador de bicicleta ganha o dom de ouvir pedidos de socorro em toda a cidade, mas cada resgate apaga uma lembrança sua.", "A heroína mais famosa do país descobre que o vilão que ela caça usa o rosto dela."],
  vampiro: ["Uma enfermeira do plantão da noite percebe que o paciente do quarto 9 não tem reflexo no vidro e sabe o nome dela.", "O herdeiro de uma corte vampira esconde que está se apaixonando pela caçadora enviada para matá-lo."],
  zumbi: ["Num prédio isolado, só quem escutou o alarme às 3h da manhã sobreviveu, e alguém no andar de cima quer que ninguém saia.", "Uma professora guia seis alunos pelo caminho da escola até o rio, onde dizem que o barco ainda funciona."],
  reino: ["A princesa mais nova descobre que a profecia da coroa diz que o reino cai nas mãos de quem não tem magia: ela.", "Um aprendiz de ferreiro forja por engano a espada que o rei enterrou para esconder um crime."],
  vinganca: ["Ela aceita o emprego na empresa do homem que a destruiu, e cada dia de trabalho é um passo do plano.", "O contador demitido guarda por anos a planilha que prova tudo e escolhe o dia do casamento do chefe para revelar."],
  ceo: ["O CEO de uma empresa de entregas assume uma rota sob nome falso depois de ouvir que os entregadores perdem dinheiro, e uma colega o desafia a explicar um desconto sumido.", "A dona de uma rede de cafés trabalha como atendente anônima para descobrir quem está desviando o caixa."],
  contrato: ["Ele precisa de uma esposa por um ano para herdar a empresa; ela precisa de dinheiro para a cirurgia da mãe. Assinam três regras e quebram as três.", "Casamento de mentira para enganar a família, até que os pais dele pedem para conhecer a cidade onde ela cresceu."],
  herdeiro: ["O garçom da festa é o herdeiro desaparecido da família rival e ninguém na mesa sabe, menos a noiva.", "Ela descobre pelo teste de DNA do trabalho que é a filha perdida do homem mais rico da cidade."],
  misterio: ["Cinco amigos recebem o mesmo convite para um jantar que aconteceu há dez anos, no dia em que um deles desapareceu.", "A síndica encontra no elevador um bilhete com o nome de todos os moradores e um deles está riscado."],
};
export const VOICES = { f: "pt-BR-FranciscaNeural", m: "pt-BR-AntonioNeural", n: "pt-BR-ThalitaNeural" };
export const PROVIDER_HELP = {
  anthropic: ["Claude (roteiro de melhor qualidade; API paga, sem plano grátis)", "https://console.anthropic.com/settings/keys"],
  gemini: ["Google Gemini (texto + imagem com personagem)", "https://aistudio.google.com/apikey"],
  groq: ["Groq (texto rápido)", "https://console.groq.com/keys"],
  mistral: ["Mistral (texto/JSON)", "https://console.mistral.ai/api-keys"],
  cerebras: ["Cerebras (texto rápido)", "https://cloud.cerebras.ai/"],
  openrouter: ["OpenRouter (modelos grátis)", "https://openrouter.ai/keys"],
  github: ["GitHub Models (token pessoal)", "https://github.com/settings/tokens"],
  huggingface: ["Hugging Face (texto + imagem FLUX)", "https://huggingface.co/settings/tokens"],
  pollinations: ["Pollinations (imagem; chave opcional)", "https://auth.pollinations.ai"],
};
