#!/usr/bin/env node
/**
 * Seed social de demonstração do Sulco.
 *
 * IMPORTANTE: usuários, audições, resenhas, listas e curtidas criados aqui são
 * DADOS SINTÉTICOS de demonstração — não são opiniões de pessoas reais nem
 * métricas oficiais. O catálogo externo (albums/tracks/artists/genres) não é
 * alterado por este script.
 *
 * Uso:
 *   node scripts/seed-social.mjs            # só popula se ainda não houver usuários
 *   node scripts/seed-social.mjs --force    # recria os dados sociais (mantém o catálogo)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, nowIso } from '../server/sqlite-db.mjs';
import { hashPassword } from '../server/legacy-password.mjs';
import { AVATAR_COLORS } from '../server/constants.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const DEMO_PASSWORD = 'sulco1234';

const USERS = [
  {
    username: 'marina',
    name: 'Marina Duarte',
    color: 'coral',
    bio: 'Colecionadora de discos e de domingos à tarde. MPB, jazz e tudo que caiba entre os dois.',
    entries: [
      ['blue', 3, 5, "Joni gravou o álbum com o coração exposto e sem rede de proteção. 'A Case of You' é daquelas músicas que a gente ouve mil vezes e ainda descobre uma frase nova para se machucar."],
      ['kind-of-blue', 8, 4.5, "Não é à toa que é o ponto de partida de tanta gente no jazz: sobra espaço, sobra silêncio e cada nota parece escolhida a dedo. Ouço de domingo à noite, luz baixa, e o disco sempre cabe.", 1],
      ['construcao', 14, 5, "Chico constrói um país inteiro em pouco mais de quarenta minutos e ainda sobra fôlego para a canção mais bonita do disco. 'Construção' é engenharia poética."],
      ['cartola-1976', 21, 5, "Cartola aos 68 entregando um dos discos mais serenos e machucados da MPB. 'O Mundo é um Moinho' dói de um jeito que só quem viveu consegue cantar."],
      ['hounds-of-love', 27, 4.5, null, 1],
      ['a-love-supreme', 35, 4.5, "Coltrane transforma fé em música sem uma nota desperdiçada. 'Psalm' me desarma toda vez."],
      ['clube-da-esquina', 44, 5, "Uma esquina em BH onde cabe o mundo. Milton, Lô e Beto Guedes constroem uma paisagem que parece sempre ter existido dentro de mim."],
      ['getz-gilberto', 52, 4],
      ['blonde', 61, 4, "Frank Ocean apaga as bordas das músicas até elas virarem névoa. Às vezes é lindo, às vezes me dá sono — talvez sejam a mesma coisa."],
      ['miseducation', 75, 5, "Lauryn chega sozinha e já chega gigante: rap, soul, reggae e sala de aula num só disco. Nenhuma faixa sobra, nenhuma concessão."],
      ['homogenic', 90, 4.5],
      ['os-mutantes', 110, 4],
      ['tabua-de-esmeralda', 130, 4.5, "Jorge Ben brinca de alquimia e sai um disco que parece não ter envelhecido um só dia. 'Zumbi' é um transe."],
      ['acabou-chorare', 150, 4.5],
      ['abbey-road', 180, 4.5],
      ['ok-computer', 240, 4, "O disco que ensinou uma geração a ter medo de máquinas. Admiro demais, mas sempre ouço de longe: é um abraço frio."],
      ['songs-in-the-key-of-life', 300, 5, "Stevie Wonder no auge da generosidade: são quase duas horas de música que abraçam do começo ao fim. 'As' e 'Love's in Need of Love Today' já bastavam; ele ainda nos deu 'Isn't She Lovely'."],
      ['ventura', 380, 4],
      ['amarelo', 420, 4.5, "Emicida transforma uma tragédia familiar em celebração. É raro um disco brasileiro tão grande soar tão íntimo."],
    ],
    favorites: ['blue', 'construcao', 'clube-da-esquina', 'hounds-of-love', 'miseducation', 'cartola-1976', 'a-love-supreme', 'tabua-de-esmeralda'],
    want: ['fetch-the-bolt-cutters', 'renaissance', 'transa', 'tim-maia-1973', 'brat', 'bocanada'],
  },
  {
    username: 'rafa',
    name: 'Rafael Nogueira',
    color: 'amber',
    bio: 'Três prensagens de Kind of Blue e uma opinião forte sobre cada uma. Jazz, rock e discos que fazem barulho.',
    entries: [
      ['kind-of-blue', 2, 5, "Tenho três prensagens e ainda ouço como se fosse a primeira vez. Um milagre de respiração coletiva.", 1],
      ['a-love-supreme', 6, 5, "Quatro partes, uma única prece. Quando 'Acknowledgement' vira 'Resolution' eu já esqueci que existia mundo lá fora."],
      ['getz-gilberto', 11, 4.5, "A bossa nova atravessando o Atlântico sem perder a leveza. João e Stan parecem conversar em dois andares diferentes da mesma casa."],
      ['abbey-road', 19, 4.5],
      ['dark-side-of-the-moon', 25, 4, "Não é meu Floyd favorito, mas ouvir inteiro ainda é uma aula de arquitetura do som."],
      ['rumours', 33, 4],
      ['madvillainy', 41, 5, "DOOM e Madlib fazem um disco de quadrinhos em que cada vinheta é uma página. Difícil de decorar, impossível de largar."],
      ['to-pimp-a-butterfly', 49, 4.5, "Kendrick escreve um ensaio em forma de disco. O sax de Kamasi Washington dá o peso de clássico."],
      ['ok-computer', 58, 5, "O rock dos anos 90 terminando em ponto de interrogação. 'Paranoid Android' ainda soa como um pequeno milagre de raiva e melancolia."],
      ['purple-rain', 70, 4],
      ['brat', 85, 4.5],
      ['el-mal-querer', 100, 4],
      ['transa', 140, 4],
      ['fruto-proibido', 200, 4],
      ['ventura', 260, 4],
      ['homogenic', 330, 4.5],
    ],
    favorites: ['kind-of-blue', 'a-love-supreme', 'ok-computer', 'madvillainy', 'abbey-road', 'getz-gilberto'],
    want: ['cartola-1976', 'os-mutantes', 'sobrevivendo-no-inferno', 'fetch-the-bolt-cutters'],
  },
  {
    username: 'bia',
    name: 'Beatriz Campos',
    color: 'rose',
    bio: 'Playlist de festa é meu documento oficial. Pop, dance e qualquer coisa com um bom refrão.',
    entries: [
      ['renaissance', 2, 5, "Beyoncé prometeu um renascimento e entregou uma pista de dança inteira. A passagem de 'I'm That Girl' para 'Cozy' é puro êxtase."],
      ['brat', 5, 4.5, "Charli entende que o pop pode ser ao mesmo tempo festa e crise de ansiedade. 'Sympathy is a knife' não sai da cabeça.", 1],
      ['thriller', 12, 5, "É o álbum que inventou o videoclipe moderno e ainda tem a cara de pau de ser bom do início ao fim."],
      ['purple-rain', 20, 4.5],
      ['discovery', 28, 5, "Daft Punk fazendo trilha sonora para um anime que nunca existiu. 'One More Time' é batismo; 'Veridis Quo' é segredo."],
      ['songs-in-the-key-of-life', 40, 4.5],
      ['hounds-of-love', 55, 4.5],
      ['el-mal-querer', 66, 4.5],
      ['fetch-the-bolt-cutters', 80, 4],
      ['miseducation', 95, 4.5],
      ['back-to-black', 115, 4.5],
      ['de-primeira', 135, 4.5, "Marina Sena canta como quem dança dentro do próprio corpo. Produção solar, letras afiadas e uma vontade enorme de sorrir."],
      ['amarelo', 170, 4],
      ['blonde', 220, 3.5, "Reconheço a beleza, mas o disco me escorre entre os dedos. Talvez eu precise de mais paciência — ou de menos expectativa."],
      ['homogenic', 280, 4.5],
    ],
    favorites: ['renaissance', 'brat', 'discovery', 'thriller', 'purple-rain', 'de-primeira'],
    want: ['blue', 'cartola-1976', 'os-mutantes', 'getz-gilberto', 'hounds-of-love'],
  },
  {
    username: 'theo',
    name: 'Theo Almeida',
    color: 'lilac',
    bio: 'Hip-hop, R&B e discos que contam histórias. Anoto trechos inteiros no celular.',
    entries: [
      ['to-pimp-a-butterfly', 3, 5, "Kendrick pega a euforia de festa e vai apertando até virar um espelho incômodo. 'u' e 'Alright' no mesmo disco ainda me parecem mágica.", 1],
      ['madvillainy', 9, 5, "Trinta e poucos minutos de quebra-cabeça em que até as falhas fazem parte do desenho."],
      ['sobrevivendo-no-inferno', 16, 5, "É um soco no estômago que deveria ser leitura obrigatória. 'Diário de um Detento' e 'Genesis' ainda soam urgentes demais."],
      ['amarelo', 22, 4.5, "Emicida acerta em cheio ao misturar samba, soul e batida de baile sem soar didático. 'Hoje Ce Sabe' é catarse."],
      ['blonde', 30, 5, "O melhor disco de tristeza ensolarada já feito. 'Nikes' e 'Self Control' são duas portas para o mesmo quarto vazio."],
      ['miseducation', 45, 5],
      ['back-to-black', 60, 4.5],
      ['purple-rain', 77, 4.5],
      ['thriller', 98, 4],
      ['de-primeira', 120, 4],
      ['bocanada', 160, 4],
      ['ok-computer', 210, 3.5, "Entendo o tamanho do disco, mas deixo para os dias em que quero ficar mal. Admiro mais do que gosto."],
      ['clube-da-esquina', 280, 4],
      ['construcao', 350, 4.5],
    ],
    favorites: ['to-pimp-a-butterfly', 'blonde', 'sobrevivendo-no-inferno', 'madvillainy', 'miseducation'],
    want: ['kind-of-blue', 'cartola-1976', 'transa', 'tabua-de-esmeralda'],
  },
  {
    username: 'lua',
    name: 'Luísa Prado',
    color: 'lime',
    bio: 'Cresci ouvindo MPB no carro do meu pai. Hoje estudo cada encarte como quem estuda história.',
    entries: [
      ['os-mutantes', 2, 4.5, "Três garotos de São Paulo pegando a psicodelia e devolvendo em português, com uma ousadia que até hoje impressiona."],
      ['transa', 6, 5, "Caetano no exílio fazendo do desamparo um disco de beleza absurda. 'You Don't Know Me' é coração aberto."],
      ['construcao', 13, 5, "A letra de 'Construção' é um relógio quebrado de tão perfeita. E o resto do disco não deve nada a ela."],
      ['tabua-de-esmeralda', 21, 5, "Jorge Ben entre o místico e o cotidiano, sempre com um sorriso no canto da boca."],
      ['fruto-proibido', 28, 4.5],
      ['acabou-chorare', 36, 5, "Bahia, guitarra elétrica e uma leveza que parece fácil. 'Besta é Tu' e 'Preta Pretinha' são pura alegria."],
      ['cartola-1976', 47, 5],
      ['clube-da-esquina', 59, 5],
      ['tim-maia-1973', 72, 4.5, "Tim Maia canta como se o funk americano tivesse nascido na Tijuca. 'Azul da Cor do Mar' é um abraço."],
      ['de-primeira', 90, 4.5, "Marina Sena chega com personalidade pronta: voz dançante, produção quente e nenhuma pressa."],
      ['getz-gilberto', 110, 4],
      ['blue', 140, 4.5],
      ['a-love-supreme', 190, 4],
      ['dois', 250, 3.5],
      ['ventura', 330, 4],
    ],
    favorites: ['construcao', 'transa', 'acabou-chorare', 'cartola-1976', 'clube-da-esquina', 'tabua-de-esmeralda', 'os-mutantes'],
    want: ['blue', 'hounds-of-love', 'sobrevivendo-no-inferno', 'fetch-the-bolt-cutters', 'getz-gilberto'],
  },
  {
    username: 'caio',
    name: 'Caio Ferraz',
    color: 'sky',
    bio: 'Eletrônica, experimental e discos que soam como o futuro visto do passado.',
    entries: [
      ['discovery', 2, 4.5],
      ['homogenic', 7, 5, "Björk leva o pop para um lugar onde ninguém tinha chegado. As cordas de 'Bachelorette' e o ritmo de 'Jóga' ainda soam como ficção científica."],
      ['brat', 15, 4],
      ['bocanada', 24, 4.5, "Cerati transforma o fim dos anos 90 num aquário de guitarras e madrugada. 'Puente' é uma das músicas mais bonitas já gravadas."],
      ['ok-computer', 34, 4.5],
      ['dark-side-of-the-moon', 48, 4.5],
      ['madvillainy', 64, 4],
      ['blonde', 88, 3.5],
      ['el-mal-querer', 104, 4],
      ['fetch-the-bolt-cutters', 126, 4.5],
      ['hounds-of-love', 150, 4.5],
      ['renaissance', 180, 4],
      ['a-love-supreme', 230, 4],
      ['kind-of-blue', 300, 3.5, "Respeito a importância histórica, mas confesso que sempre me pego prestando mais atenção no silêncio do que nas notas."],
      ['os-mutantes', 400, 4],
    ],
    favorites: ['homogenic', 'bocanada', 'discovery', 'ok-computer', 'fetch-the-bolt-cutters'],
    want: ['transa', 'cartola-1976', 'tim-maia-1973', 'blue'],
  },
  {
    username: 'nina',
    name: 'Nina Sato',
    color: 'mint',
    bio: 'Art pop, vozes femininas e letras que eu queria ter escrito. Sempre com um caderninho ao lado.',
    entries: [
      ['fetch-the-bolt-cutters', 2, 5, "Fiona grava um disco em casa, com as janelas abertas e o mundo inteiro entrando. 'Cosmonauts' e 'Ladies' me pegam pelo pescoço."],
      ['hounds-of-love', 8, 5, "Kate Bush corre atrás de uma nuvem e volta com o disco mais emocionante dos anos 80. O lado A é pop perfeito; o lado B é um quarto escuro.", 1],
      ['homogenic', 17, 5, "Björk parece cantar de dentro de um vulcão. Beats pesados, cordas geladas e uma ternura que desmonta qualquer defesa."],
      ['blue', 26, 5, "Cada música é uma carta que eu não sabia que precisava ler. Joni transforma detalhe pequeno em verdade universal."],
      ['back-to-black', 39, 4.5],
      ['brat', 50, 4.5],
      ['miseducation', 62, 4.5],
      ['blonde', 79, 4.5],
      ['el-mal-querer', 99, 4],
      ['renaissance', 118, 4.5],
      ['ok-computer', 145, 4],
      ['de-primeira', 199, 4],
      ['ventura', 270, 3.5],
      ['a-love-supreme', 360, 4],
    ],
    favorites: ['fetch-the-bolt-cutters', 'hounds-of-love', 'blue', 'homogenic', 'back-to-black', 'brat'],
    want: ['tropicalia', 'transa', 'cartola-1976', 'kind-of-blue', 'os-mutantes'],
  },
  {
    username: 'pedro',
    name: 'Pedro Lins',
    color: 'sand',
    bio: 'Guitarra, baixo e bateria. Se tem refrão e um solo honesto, eu escuto.',
    entries: [
      ['abbey-road', 3, 5, "Os Beatles em estado de graça: 'Something' e 'Here Comes the Sun' no mesmo lado, e ainda a medley final. Inacreditável."],
      ['dark-side-of-the-moon', 10, 5, "Pulsa em sincronia com qualquer coisa que a gente sinta. Um disco que construiu o próprio conceito de 'ouvir inteiro'."],
      ['ok-computer', 18, 5],
      ['rumours', 29, 4.5, "Cinco pessoas se odiando educadamente e fazendo pop perfeito. Cada música é uma confissão com refrão."],
      ['hounds-of-love', 43, 4],
      ['os-mutantes', 57, 4.5],
      ['ventura', 70, 4.5, "Los Hermanos cresceram e fizeram um disco de rock adulto que não pede licença. 'Todo Carnaval Tem Seu Fim' virou clássico instantâneo."],
      ['dois', 86, 4, "Ainda é o Renato escrevendo para adolescentes que se acham adultos demais. E funciona."],
      ['bocanada', 105, 4],
      ['transa', 132, 4],
      ['purple-rain', 160, 4],
      ['thriller', 200, 4],
      ['discovery', 240, 3.5],
      ['to-pimp-a-butterfly', 300, 4],
    ],
    favorites: ['abbey-road', 'dark-side-of-the-moon', 'ok-computer', 'rumours', 'ventura'],
    want: ['blue', 'fetch-the-bolt-cutters', 'cartola-1976', 'hounds-of-love'],
  },
  {
    username: 'duda',
    name: 'Duda Martins',
    color: 'coral',
    bio: 'Rap nacional no fone e MPB na caixa de som. Acredito em disco como ferramenta política.',
    entries: [
      ['sobrevivendo-no-inferno', 2, 5, "Racionais transformam relato em sentença. Ouvir hoje continua sendo necessário — talvez mais do que em 1997.", 1],
      ['amarelo', 8, 5],
      ['construcao', 19, 4.5],
      ['de-primeira', 27, 4],
      ['os-mutantes', 38, 4],
      ['to-pimp-a-butterfly', 52, 4.5],
      ['madvillainy', 68, 4],
      ['cartola-1976', 84, 4.5],
      ['acabou-chorare', 108, 4.5],
      ['tabua-de-esmeralda', 136, 4],
      ['clube-da-esquina', 175, 4.5],
      ['fruto-proibido', 220, 4],
    ],
    favorites: ['sobrevivendo-no-inferno', 'amarelo', 'construcao', 'cartola-1976', 'to-pimp-a-butterfly'],
    want: ['kind-of-blue', 'transa', 'renaissance', 'brat'],
  },
  {
    username: 'malu',
    name: 'Malu Ribeiro',
    color: 'amber',
    bio: 'Soul, funk e discos para dançar descalça na cozinha.',
    entries: [
      ['songs-in-the-key-of-life', 2, 5, "Stevie Wonder inventa um mundo melhor em duas horas e convida todo mundo. 'Pastime Paradise' e 'As' no mesmo disco é generosidade demais."],
      ['thriller', 9, 4.5],
      ['purple-rain', 16, 4.5],
      ['back-to-black', 27, 5, "'Rehab' foi o chamariz, mas é 'Love Is a Losing Game' que faz o disco doer. Amy canta como quem já sabia o final."],
      ['miseducation', 41, 5],
      ['getz-gilberto', 56, 4.5],
      ['clube-da-esquina', 71, 4.5],
      ['tim-maia-1973', 89, 4.5],
      ['tabua-de-esmeralda', 112, 4],
      ['acabou-chorare', 137, 4.5],
      ['renaissance', 166, 4.5],
      ['el-mal-querer', 205, 4],
      ['discovery', 255, 4],
      ['a-love-supreme', 320, 4],
    ],
    favorites: ['songs-in-the-key-of-life', 'back-to-black', 'miseducation', 'purple-rain', 'renaissance', 'clube-da-esquina'],
    want: ['blue', 'fetch-the-bolt-cutters', 'cartola-1976', 'tropicalia'],
  },
  {
    username: 'gustavo',
    name: 'Gustavo Reis',
    color: 'lilac',
    bio: 'Latino-americano por escolha. Cerati, MPB e qualquer disco que pareça uma viagem longa.',
    entries: [
      ['bocanada', 2, 5, "Cerati transforma o fim dos anos 90 num aquário de guitarras e madrugada. 'Puente' é uma das músicas mais bonitas já gravadas.", 1],
      ['el-mal-querer', 9, 4.5, "Rosalía pega o flamenco e o coloca dentro de uma catedral eletrônica. 'Pienso en tu mirá' é hipnótico."],
      ['clube-da-esquina', 17, 5],
      ['construcao', 25, 4.5],
      ['cartola-1976', 37, 4.5],
      ['os-mutantes', 51, 4.5],
      ['transa', 67, 4],
      ['fruto-proibido', 83, 4],
      ['to-pimp-a-butterfly', 102, 4],
      ['blonde', 130, 3.5],
      ['rumours', 170, 4],
      ['kind-of-blue', 215, 4],
      ['hounds-of-love', 280, 4],
      ['de-primeira', 340, 4.5],
    ],
    favorites: ['bocanada', 'el-mal-querer', 'clube-da-esquina', 'cartola-1976', 'os-mutantes'],
    want: ['renaissance', 'sobrevivendo-no-inferno', 'brat', 'discovery'],
  },
  {
    username: 'yasmin',
    name: 'Yasmin Costa',
    color: 'sky',
    bio: 'R&B, pop e madrugadas com fone. Se o disco tem espaço pra respirar, eu fico.',
    entries: [
      ['blonde', 2, 5, "Frank Ocean constrói um disco que parece uma conversa de madrugada: fragmentado, terno e impossível de esquecer. 'Nights' é o centro do mundo."],
      ['renaissance', 7, 5, "Um disco de dancehall, house e ballroom que é também um manifesto. Beyoncé não segue tendência: ela pauta."],
      ['miseducation', 14, 5],
      ['back-to-black', 23, 4.5],
      ['brat', 32, 4.5],
      ['purple-rain', 46, 4],
      ['thriller', 63, 4.5],
      ['to-pimp-a-butterfly', 81, 4.5],
      ['homogenic', 107, 4.5],
      ['el-mal-querer', 138, 4],
      ['fetch-the-bolt-cutters', 168, 4],
      ['de-primeira', 222, 4.5],
      ['amarelo', 274, 4],
      ['hounds-of-love', 350, 4],
    ],
    favorites: ['blonde', 'renaissance', 'miseducation', 'back-to-black', 'brat', 'to-pimp-a-butterfly'],
    want: ['blue', 'cartola-1976', 'kind-of-blue', 'clube-da-esquina'],
  },
];

const FOLLOWS = {
  marina: ['rafa', 'lua', 'nina', 'theo', 'bia'],
  rafa: ['marina', 'pedro', 'nina', 'lua', 'caio'],
  bia: ['marina', 'yasmin', 'malu', 'caio', 'theo'],
  theo: ['marina', 'duda', 'bia', 'yasmin', 'gustavo'],
  lu: ['marina', 'gustavo', 'duda', 'rafa', 'nina'],
  caio: ['rafa', 'nina', 'bia', 'marina'],
  nina: ['marina', 'lua', 'rafa', 'yasmin', 'caio'],
  pedro: ['rafa', 'marina', 'lua', 'bia'],
  duda: ['theo', 'lua', 'marina', 'gustavo', 'bia'],
  malu: ['bia', 'marina', 'theo', 'gustavo', 'yasmin'],
  gustavo: ['lua', 'marina', 'malu', 'theo', 'duda'],
  yasmin: ['bia', 'theo', 'malu', 'marina', 'caio'],
};

const LISTS = [
  {
    owner: 'marina',
    title: 'Discos para começar o dia devagar',
    description: 'Para quando a manhã pede café forte e volume baixo. Nenhum desses discos tem pressa.',
    isRanked: false,
    isPublic: true,
    daysAgo: 12,
    slugs: ['blue', 'kind-of-blue', 'a-love-supreme', 'cartola-1976', 'construcao', 'getz-gilberto', 'clube-da-esquina'],
  },
  {
    owner: 'marina',
    title: 'MPB essencial em dez álbuns',
    description: 'Um recorte afetivo, não uma lista definitiva. Dez discos que explicam por que a música brasileira é gigante.',
    isRanked: true,
    isPublic: true,
    daysAgo: 48,
    slugs: ['construcao', 'clube-da-esquina', 'acabou-chorare', 'cartola-1976', 'tabua-de-esmeralda', 'transa', 'os-mutantes', 'fruto-proibido', 'tim-maia-1973', 'de-primeira'],
  },
  {
    owner: 'marina',
    title: 'Rascunho: discos para o próximo verão',
    description: 'Lista privada de teste — só eu vejo.',
    isRanked: false,
    isPublic: false,
    daysAgo: 4,
    slugs: ['brat', 'renaissance', 'discovery'],
  },
  {
    owner: 'rafa',
    title: 'Jazz que mudou o século',
    description: 'Do modal ao espiritual: três discos que qualquer pessoa deveria ouvir pelo menos uma vez na vida.',
    isRanked: true,
    isPublic: true,
    daysAgo: 20,
    slugs: ['kind-of-blue', 'a-love-supreme', 'getz-gilberto'],
    notes: ['O ponto de partida.', 'Uma prece em quatro movimentos.', 'Bossa nova sem sotaque.'],
  },
  {
    owner: 'bia',
    title: 'Pista de dança infinita',
    description: 'Discos que não deixam ninguém sentado. Testado em festas e cozinhas.',
    isRanked: false,
    isPublic: true,
    daysAgo: 9,
    slugs: ['renaissance', 'brat', 'discovery', 'purple-rain', 'thriller', 'de-primeira', 'songs-in-the-key-of-life', 'back-to-black'],
  },
  {
    owner: 'theo',
    title: 'Hip-hop para ouvir de cabo a rabo',
    description: 'Discos em que a ordem das faixas importa tanto quanto as faixas.',
    isRanked: true,
    isPublic: true,
    daysAgo: 15,
    slugs: ['to-pimp-a-butterfly', 'madvillainy', 'sobrevivendo-no-inferno', 'amarelo', 'blonde'],
    notes: ['Um ensaio em forma de disco.', 'Cada vinheta é uma página.', 'Urgente do início ao fim.', 'Samba, soul e batida de baile.', 'Bônus: R&B para a madrugada.'],
  },
  {
    owner: 'lua',
    title: 'Tropicália e arredores',
    description: 'O Brasil que se reinventou nos anos 1960 e 70, com guitarras elétricas, antopofagia e muita coragem.',
    isRanked: false,
    isPublic: true,
    daysAgo: 31,
    slugs: ['os-mutantes', 'transa', 'construcao', 'tabua-de-esmeralda', 'fruto-proibido', 'acabou-chorare'],
  },
  {
    owner: 'nina',
    title: 'Vozes que reinventaram o pop',
    description: 'Sete artistas que pegaram o formato pop e fizeram dele uma coisa estranha, pessoal e enorme.',
    isRanked: false,
    isPublic: true,
    daysAgo: 23,
    slugs: ['hounds-of-love', 'homogenic', 'blue', 'fetch-the-bolt-cutters', 'back-to-black', 'miseducation', 'brat'],
  },
  {
    owner: 'pedro',
    title: 'Rock clássico em oito discos',
    description: 'Do Abbey Road ao Ventura: guitarras que atravessam gerações sem pedir licença.',
    isRanked: false,
    isPublic: true,
    daysAgo: 40,
    slugs: ['abbey-road', 'dark-side-of-the-moon', 'ok-computer', 'rumours', 'hounds-of-love', 'os-mutantes', 'ventura', 'dois'],
  },
  {
    owner: 'malu',
    title: 'Soul, funk e discos para dançar descalça',
    description: 'Aquele groove que começa no pé e sobe até o peito.',
    isRanked: false,
    isPublic: true,
    daysAgo: 17,
    slugs: ['songs-in-the-key-of-life', 'thriller', 'purple-rain', 'back-to-black', 'miseducation', 'tim-maia-1973', 'renaissance', 'clube-da-esquina'],
  },
  {
    owner: 'gustavo',
    title: 'Latinoamérica em vinil',
    description: 'Uma viagem de Buenos Aires a Havana passando por Minas Gerais e pelo flamenco.',
    isRanked: false,
    isPublic: true,
    daysAgo: 27,
    slugs: ['bocanada', 'el-mal-querer', 'clube-da-esquina', 'construcao', 'cartola-1976', 'os-mutantes', 'transa'],
  },
  {
    owner: 'yasmin',
    title: 'R&B moderno essencial',
    description: 'Discos que mudaram a forma de cantar sobre amor, dinheiro e madrugada.',
    isRanked: true,
    isPublic: true,
    daysAgo: 11,
    slugs: ['blonde', 'miseducation', 'back-to-black', 'to-pimp-a-butterfly', 'renaissance', 'brat'],
    notes: ['Névoa pura.', 'A estreia mais gigante de todas.', 'Soul com unhas e dentes.', 'Rap que virou clássico instantâneo.', 'Renascimento em forma de pista.', 'Pop com crise de ansiedade inclusa.'],
  },
];

const LIST_LIKES = {
  'Discos para começar o dia devagar': ['rafa', 'lua', 'nina', 'malu'],
  'MPB essencial em dez álbuns': ['rafa', 'bia', 'theo', 'lua', 'caio', 'nina', 'pedro', 'duda', 'malu', 'gustavo', 'yasmin'],
  'Jazz que mudou o século': ['marina', 'pedro', 'nina', 'gustavo'],
  'Pista de dança infinita': ['marina', 'theo', 'yasmin', 'caio', 'malu'],
  'Hip-hop para ouvir de cabo a rabo': ['marina', 'bia', 'duda', 'yasmin', 'pedro'],
  'Tropicália e arredores': ['marina', 'rafa', 'nina', 'gustavo', 'duda'],
  'Vozes que reinventaram o pop': ['marina', 'bia', 'yasmin', 'lua', 'caio'],
  'Rock clássico em oito discos': ['marina', 'rafa', 'bia', 'lua'],
  'Soul, funk e discos para dançar descalça': ['marina', 'bia', 'yasmin', 'theo'],
  'Latinoamérica em vinil': ['marina', 'lua', 'nina', 'malu'],
  'R&B moderno essencial': ['marina', 'bia', 'theo', 'caio', 'nina', 'malu'],
};

// Dados reexportados para o seed PostgreSQL/Supabase (scripts/seed-supabase.mjs)
// reutilizar exatamente as mesmas personas e conteúdo sintético.
export const SEED_USERS = USERS;
export const SEED_FOLLOWS = FOLLOWS;
export const SEED_LISTS = LISTS;
export const SEED_LIST_LIKES = LIST_LIKES;
export { mulberry32, dateDaysAgo, timestampDaysAgo };

// ───────────────────────────── utilidades ─────────────────────────────
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261221);

function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function startOfTodayUtc() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** Data (YYYY-MM-DD) de `daysAgo` dias atrás em UTC. */
function dateDaysAgo(daysAgo) {
  return new Date(startOfTodayUtc() - daysAgo * 86400000).toISOString().slice(0, 10);
}

/** Timestamp ISO de `daysAgo` dias atrás, no horário informado (sempre no passado). */
function timestampDaysAgo(daysAgo, hour = 21, minute = 0) {
  const safeDays = Math.max(daysAgo, 1);
  return new Date(startOfTodayUtc() - safeDays * 86400000 + hour * 3600000 + minute * 60000).toISOString();
}

function parseRating(value) {
  return value == null ? null : Number(value);
}

export function clearSocialData(db) {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const table of [
      'entry_likes',
      'list_likes',
      'activities',
      'list_items',
      'lists',
      'favorites',
      'want_to_listen',
      'follows',
      'diary_entries',
      'sessions',
      'users',
    ]) {
      db.exec(`DELETE FROM ${table}`);
    }
    db.exec("DELETE FROM sqlite_sequence WHERE name IN ('users','diary_entries','lists','list_items','activities')");
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Popula usuários demo e todo o conteúdo social.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ force?: boolean, log?: (msg: string) => void }} options
 */
export function seedSocial(db, { force = false, log = () => {} } = {}) {
  const existingUsers = Number(db.prepare('SELECT COUNT(*) AS c FROM users').get().c || 0);
  if (existingUsers > 0 && !force) {
    log('Seed social ignorado: já existem usuários no banco (use --force para recriar).');
    return { skipped: true };
  }
  if (existingUsers > 0) clearSocialData(db);

  const albumBySlug = new Map(db.prepare('SELECT id, slug FROM albums').all().map((r) => [r.slug, r.id]));
  if (albumBySlug.size === 0) {
    throw new Error('Catálogo vazio: importe data/albums.json antes de rodar o seed social.');
  }
  const missingSlugs = new Set();

  const stats = { users: 0, entries: 0, reviews: 0, favorites: 0, want: 0, lists: 0, listItems: 0, follows: 0, entryLikes: 0, listLikes: 0 };
  const userIds = new Map();
  const userNames = new Map();
  const entryIds = []; // { id, userId, username, hasReview }

  db.exec('BEGIN IMMEDIATE');
  try {
    // 1) Usuários
    const passwordHash = hashPassword(DEMO_PASSWORD);
    const insertUser = db.prepare(
      'INSERT INTO users (username, email, display_name, password_hash, bio, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    USERS.forEach((user, index) => {
      const createdAt = timestampDaysAgo(520 - index * 24, 10, index * 3);
      const result = insertUser.run(
        user.username,
        `${user.username}@sulco.demo`,
        user.name,
        passwordHash,
        user.bio,
        user.color ?? AVATAR_COLORS[index % AVATAR_COLORS.length],
        createdAt
      );
      const id = Number(result.lastInsertRowid);
      userIds.set(user.username, id);
      userNames.set(id, user.username);
      stats.users += 1;
    });

    // 2) Diário e resenhas
    const insertEntry = db.prepare(
      'INSERT INTO diary_entries (user_id, album_id, listened_on, rating, review, listened_again, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const insertActivity = db.prepare(
      'INSERT INTO activities (user_id, type, album_id, entry_id, list_id, target_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    USERS.forEach((user, userIndex) => {
      const userId = userIds.get(user.username);
      user.entries.forEach(([slug, daysAgo, rating, review = null, relisten = 0], entryIndex) => {
        const albumId = albumBySlug.get(slug);
        if (!albumId) {
          missingSlugs.add(slug);
          return;
        }
        const hour = 19 + (userIndex % 5);
        const createdAt = timestampDaysAgo(daysAgo, hour, (entryIndex * 7 + userIndex * 3) % 60);
        const result = insertEntry.run(
          userId,
          albumId,
          dateDaysAgo(daysAgo),
          parseRating(rating),
          review,
          relisten ? 1 : 0,
          createdAt,
          createdAt
        );
        const entryId = Number(result.lastInsertRowid);
        insertActivity.run(userId, review ? 'reviewed' : 'logged', albumId, entryId, null, null, createdAt);
        entryIds.push({ id: entryId, userId, username: user.username, hasReview: Boolean(review) });
        stats.entries += 1;
        if (review) stats.reviews += 1;
      });
    });

    // 3) Favoritos e "quero ouvir"
    const insertFavorite = db.prepare('INSERT OR IGNORE INTO favorites (user_id, album_id, created_at) VALUES (?, ?, ?)');
    const insertWant = db.prepare('INSERT OR IGNORE INTO want_to_listen (user_id, album_id, created_at) VALUES (?, ?, ?)');
    USERS.forEach((user, userIndex) => {
      const userId = userIds.get(user.username);
      (user.favorites ?? []).forEach((slug, index) => {
        const albumId = albumBySlug.get(slug);
        if (!albumId) return missingSlugs.add(slug);
        insertFavorite.run(userId, albumId, timestampDaysAgo(60 + index * 17 + userIndex * 2, 15, index * 5));
        stats.favorites += 1;
      });
      (user.want ?? []).forEach((slug, index) => {
        const albumId = albumBySlug.get(slug);
        if (!albumId) return missingSlugs.add(slug);
        insertWant.run(userId, albumId, timestampDaysAgo(5 + index * 9 + userIndex, 12, index * 4));
        stats.want += 1;
      });
    });

    // 4) Seguidores e atividades de follow
    const insertFollow = db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)');
    const followActivities = [];
    Object.entries(FOLLOWS).forEach(([follower, following], fIndex) => {
      const followerId = userIds.get(follower);
      following.forEach((target, tIndex) => {
        const targetId = userIds.get(target);
        if (!followerId || !targetId) return;
        const createdAt = timestampDaysAgo(18 + ((fIndex * 13 + tIndex * 29) % 190), 11, (fIndex * 5 + tIndex * 7) % 60);
        insertFollow.run(followerId, targetId, createdAt);
        insertActivity.run(followerId, 'followed', null, null, null, targetId, createdAt);
        followActivities.push(createdAt);
        stats.follows += 1;
      });
    });

    // 5) Listas, itens, atividades e curtidas em listas
    const insertList = db.prepare(
      'INSERT INTO lists (user_id, title, description, is_public, is_ranked, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const insertListItem = db.prepare('INSERT INTO list_items (list_id, album_id, position, note, added_at) VALUES (?, ?, ?, ?, ?)');
    const insertListLike = db.prepare('INSERT OR IGNORE INTO list_likes (list_id, user_id, created_at) VALUES (?, ?, ?)');

    LISTS.forEach((list, listIndex) => {
      const ownerId = userIds.get(list.owner);
      const createdAt = timestampDaysAgo(list.daysAgo, 14, listIndex * 3);
      const updatedAt = timestampDaysAgo(Math.max(list.daysAgo - 1, 1), 16, listIndex * 5);
      const result = insertList.run(
        ownerId,
        list.title,
        list.description ?? '',
        list.isPublic ? 1 : 0,
        list.isRanked ? 1 : 0,
        createdAt,
        updatedAt
      );
      const listId = Number(result.lastInsertRowid);
      stats.lists += 1;
      list.slugs.forEach((slug, index) => {
        const albumId = albumBySlug.get(slug);
        if (!albumId) return missingSlugs.add(slug);
        insertListItem.run(listId, albumId, index + 1, list.notes?.[index] ?? null, createdAt);
        stats.listItems += 1;
      });
      if (list.isPublic) insertActivity.run(ownerId, 'listed', null, null, listId, null, createdAt);
      (LIST_LIKES[list.title] ?? []).forEach((username, index) => {
        const likerId = userIds.get(username);
        if (!likerId || likerId === ownerId) return;
        insertListLike.run(listId, likerId, timestampDaysAgo(Math.max(list.daysAgo - 2 - index, 1), 18, index * 6));
        stats.listLikes += 1;
      });
    });

    // 6) Curtidas em entradas: seguidores do autor + alguns membros da comunidade
    const insertEntryLike = db.prepare('INSERT OR IGNORE INTO entry_likes (entry_id, user_id, created_at) VALUES (?, ?, ?)');
    const followerMap = new Map(
      Object.entries(FOLLOWS).map(([follower, following]) => [follower, new Set(following)])
    );
    entryIds.forEach((entry) => {
      const candidates = USERS.map((u) => u.username).filter((username) => {
        if (username === entry.username) return false;
        const isFollower = followerMap.get(username)?.has(entry.username) ?? false;
        const r = rng();
        return entry.hasReview ? isFollower && r < 0.85 : isFollower && r < 0.3;
      });
      // Garante pelo menos uma curtida em resenhas (exceto em listas/entradas muito antigas).
      if (entry.hasReview && candidates.length === 0) {
        const fallback = entry.username === 'marina' ? 'rafa' : 'marina';
        candidates.push(fallback);
      }
      candidates.forEach((username, index) => {
        const likerId = userIds.get(username);
        if (!likerId) return;
        const created = new Date(Date.parse(timestampDaysAgo(1, 12, 0)) - index * 3600000);
        // Curtida sempre depois da audição; usa data do like como o dia atual da seed.
        insertEntryLike.run(entry.id, likerId, created.toISOString());
        stats.entryLikes += 1;
      });
    });

    // 7) Metadados do seed
    const setMeta = (key, value) =>
      db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
    setMeta('social_seeded_at', nowIso());
    setMeta('social_seed_note', 'Dados sociais sintéticos de demonstração (usuários, audições, resenhas, listas e curtidas). Não representam pessoas reais.');
    setMeta('demo_account', 'marina');

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  if (missingSlugs.size) log(`Aviso: slugs do seed ausentes no catálogo (ignorados): ${[...missingSlugs].sort().join(', ')}`);
  log(
    `Seed social concluído: ${stats.users} usuários · ${stats.entries} audições (${stats.reviews} resenhas) · ${stats.favorites} favoritos · ${stats.want} "quero ouvir" · ${stats.lists} listas (${stats.listItems} itens) · ${stats.follows} follows · ${stats.entryLikes} curtidas em resenhas · ${stats.listLikes} curtidas em listas.`
  );
  return { skipped: false, stats, missingSlugs: [...missingSlugs] };
}

function main() {
  const force = process.argv.includes('--force');
  const db = openDb();
  try {
    const result = seedSocial(db, { force, log: (msg) => console.log(msg) });
    if (!result.skipped) console.log(`Conta demo: marina / ${DEMO_PASSWORD}`);
  } finally {
    db.close();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
