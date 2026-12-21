/**
 * Curadoria editorial e correções manuais do catálogo Sulco.
 *
 * Cada entrada descreve decisões que NÃO podem ser deduzidas apenas das APIs:
 * título de exibição, artistas, gêneros canônicos com as fontes que os sustentam,
 * nota editorial, conflitos entre fontes, textos de apoio e overrides explícitos.
 *
 * Datas originais, release canônico, selo, país, código de catálogo e código de
 * barras são calculados por `scripts/build-catalog.mjs` a partir das regras de
 * precedência; aqui ficam apenas os ajustes curados (ex.: selo do AmarElo).
 *
 * Fontes de gênero possíveis: 'deezer' | 'itunes' | 'musicbrainz' | 'curadoria'.
 */

export const CURATION = {
  'kind-of-blue': {
    title: 'Kind of Blue',
    artists: ['Miles Davis'],
    genres: {
      Jazz: ['deezer', 'itunes', 'musicbrainz'],
      'Cool Jazz': ['musicbrainz'],
      'Modal Jazz': ['musicbrainz'],
    },
    pick: true,
    note:
      'Gravado em poucas sessões em 1959, o disco em que Miles Davis e seu sexteto trocaram o bebop acelerado por um jazz de poucos acordes e muita respiração. O ponto de partida perfeito para entender por que o modal virou escola.',
    editionNote:
      'Tracklist e capa vêm da edição digital da Deezer (rel. 2021-05-01, selo Columbia); a data de 1959-08-17 é a do lançamento original.',
  },

  'a-love-supreme': {
    title: 'A Love Supreme',
    artists: ['John Coltrane'],
    genres: {
      Jazz: ['deezer', 'itunes', 'musicbrainz'],
      'Free Jazz': ['musicbrainz'],
      'Spiritual Jazz': ['musicbrainz'],
    },
    note:
      'Coltrane transforma uma prece em música: quatro movimentos ao redor de um mesmo tema, gravados em uma única noite de dezembro de 1964. Espiritual e rigoroso, ainda soa como um ritual.',
    editionNote:
      'A Deezer traz a edição com 4 faixas (com "Psalm" separada); o LP original de 1965 tinha 3 faixas (Part I–III, com Psalm no fim de "Pursuance"). O release canônico do MusicBrainz é a edição de 2002 (impulse!, 4 faixas).',
    conflicts: [
      {
        field: 'track_count',
        values: [
          { source: 'deezer', value: '4' },
          { source: 'itunes', value: '4' },
          { source: 'musicbrainz', value: '3 (LP original de 1965)' },
        ],
        resolution:
          'Mantida a tracklist da edição digital da Deezer (4 faixas, com "Psalm" como faixa própria); o LP original trazia 3 faixas.',
      },
    ],
  },

  'abbey-road': {
    title: 'Abbey Road',
    artists: ['The Beatles'],
    genres: {
      Rock: ['deezer', 'itunes', 'musicbrainz'],
      'Pop Rock': ['musicbrainz'],
      'Art Rock': ['musicbrainz'],
    },
    note:
      "O último álbum gravado pelos Beatles tem um lado A quase perfeito e um lado B costurado em medley. 'Come Together', 'Something' e o arranjo final de 'The End' explicam por que o adeus virou lenda.",
    editionNote:
      'Tracklist e capa vêm da edição "Abbey Road (Remastered 2009)" da Deezer (rel. 2015-12-24); os títulos das faixas são exibidos sem o sufixo "(Remastered 2009)".',
    manual: ['tracks'],
    conflicts: [
      {
        field: 'label',
        values: [
          { source: 'deezer', value: 'EMI Catalogue' },
          { source: 'itunes', value: 'Calderstone Productions / Universal (copyright)' },
          { source: 'musicbrainz', value: 'Apple Records (release original de 1969)' },
        ],
        resolution:
          'Adotado o selo do release original de 1969 no MusicBrainz (Apple Records); a Deezer traz o selo da reedição (EMI Catalogue).',
      },
    ],
  },

  blue: {
    title: 'Blue',
    artists: ['Joni Mitchell'],
    genres: {
      Folk: ['musicbrainz'],
      'Singer-Songwriter': ['itunes', 'musicbrainz', 'curadoria'],
      Pop: ['deezer', 'musicbrainz'],
    },
    pick: true,
    note:
      "Joni Mitchell desmonta o próprio casamento e as próprias certezas em dez canções de voz e violão, piano ou dulcimer. 'A Case of You' e 'River' bastam; o resto é herança.",
    editionNote:
      'Tracklist e capa vêm da edição digital da Deezer (rel. 1975-06-30, selo Rhino); a data original adotada é 1971-06-22.',
  },

  'dark-side-of-the-moon': {
    title: 'The Dark Side of the Moon',
    artists: ['Pink Floyd'],
    genres: {
      'Rock Progressivo': ['musicbrainz', 'curadoria'],
      'Art Rock': ['musicbrainz'],
      Rock: ['deezer', 'musicbrainz'],
    },
    note:
      'Pink Floyd usa sintetizadores, fitas e batimentos cardíacos para falar de tempo, dinheiro e loucura. Mais de cinco décadas depois, continua sendo o disco de cabeceira de quem gosta de um bom encarte.',
    editionNote:
      'Edição digital da Deezer (rel. 1973-03-02, selo Pink Floyd Records); a data original adotada é 1973-03-24. Sem correspondência confirmada na iTunes Search API.',
  },

  'songs-in-the-key-of-life': {
    title: 'Songs in the Key of Life',
    artists: ['Stevie Wonder'],
    genres: {
      Soul: ['musicbrainz'],
      'R&B': ['musicbrainz'],
      Funk: ['musicbrainz'],
    },
    note:
      "Stevie Wonder quer dar conta do mundo inteiro em 21 faixas: amor, infância, fé, escravidão e um 'Sir Duke' para Duke Ellington. O equilíbrio entre ambição e leveza é o que faz o disco funcionar.",
    editionNote:
      'Tracklist e capa vêm da edição digital da Deezer com 21 faixas (rel. 2026-11-06, UNI/MOTOWN); o LP original de 1976 tinha 17 faixas e um EP bônus com as outras 4.',
    conflicts: [
      {
        field: 'track_count',
        values: [
          { source: 'deezer', value: '21' },
          { source: 'itunes', value: '21' },
          { source: 'musicbrainz', value: '17 (LP original de 1976) / 21 (edições com EP)' },
        ],
        resolution:
          'Mantida a tracklist da Deezer (21 faixas, inclui as 4 do EP bônus); o LP original de 1976 tinha 17 faixas.',
      },
    ],
  },

  rumours: {
    title: 'Rumours',
    artists: ['Fleetwood Mac'],
    genres: {
      Rock: ['deezer', 'itunes', 'musicbrainz'],
      'Pop Rock': ['musicbrainz'],
      'Soft Rock': ['musicbrainz'],
    },
    note:
      "O disco que transformou rupturas amorosas e brigas internas em hinos: 'Dreams', 'Go Your Own Way' e 'The Chain' nasceram de um estúdio em ebulição.",
    editionNote:
      'A Deezer entrega a edição remasterizada de 2004 (faixas marcadas com "(2004 Remaster)" na origem); os sufixos foram removidos dos títulos de exibição. Data original: 1977-02-04.',
    manual: ['tracks'],
  },

  thriller: {
    title: 'Thriller',
    artists: ['Michael Jackson'],
    genres: {
      Pop: ['deezer', 'itunes', 'musicbrainz'],
      'R&B': ['musicbrainz'],
      Funk: ['musicbrainz'],
      'Dance-Pop': ['musicbrainz'],
    },
    note:
      "Michael Jackson e Quincy Jones uniram funk, rock, disco e baladas em um só bloco, e o pop nunca mais foi o mesmo. Da batida de 'Billie Jean' ao clipe de 'Thriller', aqui cada faixa virou referência.",
    editionNote:
      'Edição digital da Deezer (rel. 1983-08-01, Epic) com a tracklist original de 9 faixas; data original 1982-11-30 (MusicBrainz; o iTunes registra 1982-11-29).',
  },

  'purple-rain': {
    title: 'Purple Rain',
    artists: ['Prince', 'The Revolution'],
    genres: {
      Pop: ['deezer', 'musicbrainz'],
      'R&B': ['musicbrainz'],
      Funk: ['musicbrainz'],
      Rock: ['musicbrainz'],
    },
    note:
      "Prince mistura funk, rock, gospel e baladas de estádio em um disco que também é filme. 'When Doves Cry' e 'Purple Rain' mostram um artista no auge do controle sobre o próprio som.",
    editionNote:
      'Edição digital da Deezer (rel. 2005-05-18, Warner Records) com 9 faixas. Também é o álbum-trilha do filme homônimo (tipo secundário Soundtrack no MusicBrainz e gênero "Soundtrack" no iTunes), mas mantido como "Album".',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Prince' },
          { source: 'itunes', value: 'Prince & The Revolution' },
          { source: 'musicbrainz', value: 'Prince and The Revolution' },
        ],
        resolution:
          'Adotados "Prince" e "The Revolution" como artistas principais (crédito do iTunes e do MusicBrainz, com o nome padronizado).',
      },
      {
        field: 'record_type',
        values: [
          { source: 'deezer', value: 'album' },
          { source: 'itunes', value: 'Soundtrack' },
          { source: 'musicbrainz', value: 'Album (primário) + Soundtrack (secundário)' },
        ],
        resolution:
          'Mantido record_type "Album" (tipo primário no MusicBrainz e na Deezer); a faceta de trilha sonora fica registrada como observação.',
      },
    ],
  },

  'hounds-of-love': {
    title: 'Hounds of Love',
    artists: ['Kate Bush'],
    genres: {
      Pop: ['deezer', 'itunes', 'musicbrainz'],
      'Art Pop': ['musicbrainz'],
      'Synth-Pop': ['musicbrainz'],
      'Baroque Pop': ['musicbrainz'],
    },
    note:
      "Kate Bush emenda hits atrás de hits no lado A e guarda o lado B para 'The Ninth Wave', uma suíte sobre uma mulher à deriva no mar. Pop de arena e experimentalismo convivem sem pedir licença.",
    editionNote:
      'Edição digital da Deezer (rel. 2011-05-16, Fish People) com 12 faixas, a mesma contagem do LP original de 1985. "The Big Sky (Special Single Mix)" e "Running Up That Hill (A Deal With God)" são versões genuinamente distintas e foram mantidas.',
  },

  homogenic: {
    title: 'Homogenic',
    artists: ['Björk'],
    genres: {
      'Eletrônico': ['musicbrainz'],
      'Art Pop': ['musicbrainz'],
      'Trip Hop': ['musicbrainz'],
      Alternativo: ['deezer'],
    },
    note:
      "Björk troca a delicadeza dos discos anteriores por batidas densas, cordas e um vulcão inteiro de sentimentos. 'Jóga' e 'Bachelorette' resumem o disco em que ela se reinventa como artista de estúdio.",
    editionNote:
      'Edição digital da Deezer (rel. 1997-09-22, One Little Indian Records) com 10 faixas; a data original adotada é 1997-09-20.',
  },

  'ok-computer': {
    title: 'OK Computer',
    artists: ['Radiohead'],
    genres: {
      'Rock Alternativo': ['deezer', 'itunes', 'musicbrainz', 'curadoria'],
      'Art Rock': ['musicbrainz'],
      Rock: ['musicbrainz'],
    },
    note:
      "Guitarras, ruído e uma angústia que atravessou gerações: o Radiohead saiu do britpop e encontrou o próprio som em 'Paranoid Android', 'Karma Police' e 'No Surprises'. Um álbum sobre o mal-estar de fim de século que não envelheceu nada.",
    editionNote:
      'Edição digital da Deezer (rel. 1997-06-17, XL Recordings) com 12 faixas; a data original adotada é 1997-05-21. O release canônico do MusicBrainz é a prensagem japonesa de 1997 (EMI, TOCP-50201), usada para selo, país e código de catálogo.',
    conflicts: [
      {
        field: 'label',
        values: [
          { source: 'deezer', value: 'XL Recordings' },
          { source: 'itunes', value: 'XL Recordings Ltd (copyright)' },
          { source: 'musicbrainz', value: 'EMI (prensagem japonesa de 1997, TOCP-50201)' },
        ],
        resolution:
          'Adotado o release canônico do MusicBrainz (prensagem japonesa de 1997, selo EMI, país JP) para selo, país e código de catálogo; Deezer e iTunes trazem XL Recordings.',
      },
    ],
  },

  miseducation: {
    title: 'The Miseducation of Lauryn Hill',
    artists: ['Lauryn Hill'],
    genres: {
      'Neo Soul': ['musicbrainz'],
      'Hip Hop': ['musicbrainz'],
      'R&B': ['musicbrainz'],
      Soul: ['musicbrainz'],
    },
    note:
      "Lauryn Hill alterna rap, soul, reggae e R&B com sobras de talento e letras sobre amor, fé e aprendizado. 'Doo Wop (That Thing)' e 'Ex-Factor' são apenas as portas de entrada.",
    editionNote:
      'Edição digital da Deezer (rel. 2006-03-25, Ruffhouse/Columbia) com 16 faixas; a data original adotada é 1998-08-19.',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Ms. Lauryn Hill' },
          { source: 'itunes', value: 'Lauryn Hill' },
          { source: 'musicbrainz', value: 'Lauryn Hill' },
        ],
        resolution: 'Adotado "Lauryn Hill" (crédito do iTunes e do MusicBrainz).',
      },
    ],
  },

  bocanada: {
    title: 'Bocanada',
    artists: ['Gustavo Cerati'],
    genres: {
      Rock: ['deezer', 'itunes'],
      'Art Pop': ['musicbrainz'],
      'Eletrônico': ['musicbrainz'],
      'Trip Hop': ['musicbrainz'],
    },
    note:
      "Gustavo Cerati troca o rock elétrico dos tempos de Soda Stereo por texturas eletrônicas, cordas e canções de uma melancolia elegante. 'Bocanada' é um disco de transição que soa como obra-prima.",
    editionNote:
      'Edição digital da Deezer (rel. 1999-06-01, Ariola) com 15 faixas; a data original adotada é 1999-06-28.',
  },

  discovery: {
    title: 'Discovery',
    artists: ['Daft Punk'],
    genres: {
      'French House': ['musicbrainz', 'curadoria'],
      'Eletrônico': ['deezer', 'musicbrainz', 'curadoria'],
      Dance: ['itunes', 'musicbrainz', 'curadoria'],
    },
    note:
      "Daft Punk encontram o equilíbrio entre a pista e o quarto: house, synths brilhantes e refrões que parecem brinquedo. 'One More Time', 'Digital Love' e 'Harder, Better, Faster, Stronger' são só o começo.",
    editionNote:
      'Edição digital da Deezer (rel. 2001-03-07, Daft Life Ltd./ADA France) com 14 faixas; a data original adotada é 2001-02-26.',
    conflicts: [
      {
        field: 'label',
        values: [
          { source: 'deezer', value: 'Daft Life Ltd./ADA France' },
          { source: 'itunes', value: 'Daft Life Limited (copyright)' },
          { source: 'musicbrainz', value: 'Parlophone (release australiano de 2001)' },
        ],
        resolution:
          'Adotado o release canônico do MusicBrainz (Parlophone, Austrália, 2001-02-26) para selo, país e código de catálogo.',
      },
    ],
  },

  madvillainy: {
    title: 'Madvillainy',
    artists: ['Madvillain'],
    genres: {
      'Hip Hop': ['deezer', 'musicbrainz'],
      'Jazz Rap': ['musicbrainz'],
      'Underground Hip Hop': ['musicbrainz'],
    },
    pick: true,
    note:
      'MF DOOM e Madlib inventam um vilão e o enchem de rimas internas, samples de desenho e jazz empoeirado. Em 22 faixas curtas, cada piada e cada corte de sample parecem calculados.',
    editionNote:
      'Edição digital da Deezer (rel. 2004-03-24, Stones Throw Records) com 22 faixas; a data original adotada é 2004-03-19. O código de barras é o UPC da Deezer (659457206536), diferente do barcode do release canônico do MusicBrainz (659457206529).',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Madvillain; Madlib; MF DOOM (todos como principais)' },
          { source: 'itunes', value: null },
          { source: 'musicbrainz', value: 'Madvillain' },
        ],
        resolution:
          'Adotado "Madvillain" como artista principal, conforme MusicBrainz e a capa do álbum; a Deezer lista os dois integrantes como principais.',
      },
      {
        field: 'barcode',
        values: [
          { source: 'deezer', value: '659457206536' },
          { source: 'musicbrainz', value: '659457206529' },
        ],
        resolution: 'Adotado o UPC da Deezer; a divergência em relação ao barcode do release do MusicBrainz fica registrada.',
      },
    ],
  },

  'back-to-black': {
    title: 'Back to Black',
    artists: ['Amy Winehouse'],
    genres: {
      Soul: ['itunes', 'musicbrainz'],
      'R&B': ['deezer', 'itunes', 'musicbrainz', 'curadoria'],
      'Pop Soul': ['musicbrainz'],
    },
    note:
      "Amy Winehouse olha para o soul e o doo-wop dos anos 1960 com letras afiadas sobre amor e excesso. 'Rehab' ficou famosa, mas 'Back to Black' e 'Love Is a Losing Game' são o coração do disco.",
    editionNote:
      'Edição digital da Deezer (rel. 2006-10-30, Universal-Island Records) com 11 faixas; a data original adotada é 2006-10-30.',
  },

  'to-pimp-a-butterfly': {
    title: 'To Pimp a Butterfly',
    artists: ['Kendrick Lamar'],
    genres: {
      'Hip Hop': ['deezer', 'itunes', 'musicbrainz'],
      'Jazz Rap': ['musicbrainz'],
      'Conscious Hip Hop': ['musicbrainz'],
    },
    note:
      "Kendrick Lamar transforma culpa, fama e identidade negra em um poema longo, cheio de jazz, funk e vozes que interrompem a narrativa. 'Alright' virou hino e 'Mortal Man' fecha a conversa com Tupac.",
    editionNote:
      'Edição digital da Deezer (rel. 2015-03-16, Aftermath) com 16 faixas; o iTunes lista 17 faixas nessa edição. A tracklist catalogada é a da Deezer.',
    conflicts: [
      {
        field: 'track_count',
        values: [
          { source: 'deezer', value: '16' },
          { source: 'itunes', value: '17' },
          { source: 'musicbrainz', value: '16 (release canônico de 2015-03-15)' },
        ],
        resolution: 'Mantida a tracklist da Deezer (16 faixas), coerente com o release canônico do MusicBrainz.',
      },
    ],
  },

  blonde: {
    title: 'Blonde',
    artists: ['Frank Ocean'],
    genres: {
      'R&B Alternativo': ['musicbrainz'],
      'Art Pop': ['musicbrainz'],
      'Neo Soul': ['musicbrainz'],
    },
    pick: true,
    note:
      "Frank Ocean apaga os limites entre R&B, folk e experimentação em faixas que parecem fitas cassete encontradas por acaso. 'Nights' e 'White Ferrari' mostram um artista mais interessado em atmosfera do que em resposta.",
    editionNote:
      "Edição digital da Deezer (rel. 2016-08-20, Boys Don't Cry) com 17 faixas; a data original adotada é 2016-08-20.",
  },

  'el-mal-querer': {
    title: 'El Mal Querer',
    artists: ['ROSALÍA'],
    genres: {
      Flamenco: ['musicbrainz'],
      'Art Pop': ['musicbrainz'],
      'R&B Alternativo': ['musicbrainz'],
    },
    note:
      "ROSALÍA conta uma história de amor tóxico em capítulos, costurando flamenco, palmas, batidas eletrônicas e samples de motor. 'Malamente' e 'Pienso en tu mirá' provaram que tradição e vanguarda podem ser a mesma coisa.",
    editionNote:
      'Edição digital da Deezer (rel. 2018-11-02, Columbia) com 11 faixas; a data original adotada é 2018-11-02.',
  },

  'fetch-the-bolt-cutters': {
    title: 'Fetch the Bolt Cutters',
    artists: ['Fiona Apple'],
    genres: {
      'Art Pop': ['musicbrainz'],
      'Indie Pop': ['musicbrainz'],
      'Rock Alternativo': ['deezer', 'musicbrainz', 'curadoria'],
    },
    note:
      'Fiona Apple grava em casa, com percussão de objetos e coros de amigas, um disco sobre sobreviver a relacionamentos e expectativas. Solto, estranho e visceral, é o oposto de música polida — de propósito.',
    editionNote:
      'Edição digital da Deezer (rel. 2020-04-17, Epic) com 13 faixas; a data original adotada é 2020-04-17. Sem correspondência confirmada na iTunes Search API.',
  },

  renaissance: {
    title: 'Renaissance',
    artists: ['Beyoncé'],
    genres: {
      Pop: ['deezer', 'itunes', 'musicbrainz'],
      'R&B': ['musicbrainz'],
      'Dance-Pop': ['musicbrainz'],
      House: ['musicbrainz'],
    },
    note:
      "Beyoncé celebra a cultura ballroom e o dance-pop em um álbum feito para ser ouvido sem pausas. 'Break My Soul' abre a pista e 'Cuff It' garante que ninguém fique parado.",
    editionNote:
      'Edição digital da Deezer (rel. 2022-07-29, Parkwood Entertainment/Columbia) com 16 faixas; a data original adotada é 2022-07-29. Título normalizado de "RENAISSANCE" para "Renaissance".',
  },

  brat: {
    title: 'Brat',
    artists: ['Charli xcx'],
    genres: {
      Hyperpop: ['musicbrainz'],
      'Eletrônico': ['deezer', 'musicbrainz', 'curadoria'],
      'Dance-Pop': ['musicbrainz'],
      Club: ['musicbrainz'],
    },
    note:
      "Charli xcx transforma a ressaca de uma festa que não acaba em hinos de hyperpop e club music. '360', 'Von dutch' e 'Apple' são divertidos na superfície e bem mais amargos no fundo.",
    editionNote:
      'Edição digital da Deezer (rel. 2024-06-07, Atlantic Records) com 15 faixas; a data original adotada é 2024-06-07. Título normalizado de "BRAT" para "Brat". Sem correspondência confirmada na iTunes Search API.',
  },

  'getz-gilberto': {
    title: 'Getz/Gilberto',
    artists: ['Stan Getz', 'João Gilberto'],
    featured: ['Antônio Carlos Jobim'],
    genres: {
      'Bossa Nova': ['musicbrainz'],
      Jazz: ['deezer', 'itunes', 'musicbrainz'],
      'Samba-Jazz': ['musicbrainz'],
    },
    pick: true,
    note:
      "Stan Getz, João Gilberto, Antonio Carlos Jobim e Astrud Gilberto levaram a bossa nova ao mundo em pouco mais de meia hora. 'The Girl from Ipanema' e 'Corcovado' são a porta; 'Desafinado' e 'Só Danço Samba' são o resto da casa.",
    editionNote:
      'A Deezer traz a edição "Verve Master Edition" (rel. 2016-10-14, 10 faixas: as 8 do LP original de 1964 mais duas versões alternativas de "The Girl from Ipanema" e "Corcovado"). O release canônico do MusicBrainz é uma edição em CD de 1997 (10 faixas, Europa), usada para selo, país e código de catálogo.',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Stan Getz; João Gilberto' },
          { source: 'itunes', value: 'Stan Getz & João Gilberto' },
          { source: 'musicbrainz', value: 'Stan Getz / João Gilberto featuring Antônio Carlos Jobim' },
        ],
        resolution:
          'Stan Getz e João Gilberto como artistas principais; Antônio Carlos Jobim como convidado (featured_artists), conforme o crédito do MusicBrainz.',
      },
      {
        field: 'track_count',
        values: [
          { source: 'deezer', value: '10' },
          { source: 'itunes', value: '8' },
          { source: 'musicbrainz', value: '8 (LP de 1964) / 10 (CD de 1997)' },
        ],
        resolution:
          'Mantida a tracklist da Deezer (edição Verve Master Edition, 10 faixas, com duas versões alternativas); o LP original e o iTunes têm 8 faixas.',
      },
    ],
  },

  'os-mutantes': {
    title: 'Os Mutantes',
    artists: ['Os Mutantes'],
    genres: {
      Tropicália: ['musicbrainz'],
      'Rock Psicodélico': ['musicbrainz'],
      'Pop Psicodélico': ['musicbrainz'],
      MPB: ['itunes', 'curadoria'],
    },
    note:
      "O trio paulista estreia misturando Beatles, psicodelia e Tropicalismo com ironia e distorção. 'Panis et Circenses', 'A Minha Menina' e 'Bat Macumba' são clássicos instantâneos de um debute que ainda soa impossível.",
    editionNote:
      'Edição digital da Deezer (rel. 1992-04-22, Universal Music Ltda.) com 11 faixas; o título bruto na Deezer vinha entre aspas ("Os Mutantes") e foi limpo. Data original adotada: 1968-06 (MusicBrainz; o iTunes traz 1968-01-01, impreciso).',
    conflicts: [
      {
        field: 'label',
        values: [
          { source: 'deezer', value: 'Universal Music Ltda.' },
          { source: 'itunes', value: 'Universal Music Ltda (copyright)' },
          { source: 'musicbrainz', value: 'Polydor (LP original de 1968)' },
        ],
        resolution: 'Adotado o selo do release original de 1968 (Polydor); a Deezer traz o selo da reedição digital.',
      },
    ],
    releaseDateResolution:
      'MusicBrainz indica apenas mês/ano (1968-06); o iTunes traz 1968-01-01 (início de ano, impreciso) e foi descartado. Data preenchida como 1968-06-01 com precision: month (dia 01 é aproximação).',
  },

  construcao: {
    title: 'Construção',
    artists: ['Chico Buarque'],
    genres: {
      MPB: ['musicbrainz'],
      'Bossa Nova': ['musicbrainz', 'curadoria'],
    },
    pick: true,
    note:
      "Chico Buarque constrói um edifício de canções sobre trabalho, fé e desencanto, com arranjos que beiram a música erudita. 'Construção', 'Cotidiano' e 'Deus lhe Pague' doem de um jeito que só aumenta com o tempo.",
    editionNote:
      'Edição digital da Deezer (rel. 1971-01-01, Universal Music Ltda.) com 10 faixas; data original confirmada apenas no ano (1971). O título "Cordao" da Deezer foi corrigido para "Cordão".',
    manual: ['tracks'],
  },

  'clube-da-esquina': {
    title: 'Clube da Esquina',
    artists: ['Milton Nascimento', 'Lô Borges'],
    genres: {
      MPB: ['deezer', 'itunes', 'musicbrainz', 'curadoria'],
      Rock: ['musicbrainz'],
    },
    pick: true,
    note:
      "Milton Nascimento e Lô Borges reuniram amigos em Minas Gerais para gravar um disco coletivo que virou país. 'Tudo o que você podia ser', 'Cais' e 'Um girassol da cor do seu cabelo' definem o Clube da Esquina.",
    editionNote:
      'A Deezer traz a edição digital com 21 faixas (rel. 2019-07-26); o iTunes lista 15 faixas. A tracklist catalogada é a da Deezer; data original 1972-03 (mês confirmado por MusicBrainz e iTunes).',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Milton Nascimento; Lô Borges' },
          { source: 'itunes', value: 'Milton Nascimento' },
          { source: 'musicbrainz', value: 'Milton Nascimento & Lô Borges' },
        ],
        resolution: 'Adotados Milton Nascimento e Lô Borges como artistas principais, como no MusicBrainz e na Deezer.',
      },
      {
        field: 'track_count',
        values: [
          { source: 'deezer', value: '21' },
          { source: 'itunes', value: '15' },
          { source: 'musicbrainz', value: '21 (release de 1972)' },
        ],
        resolution: 'Mantida a tracklist da Deezer (21 faixas, edição digital de 2019), coerente com o release de 1972 no MusicBrainz; o iTunes lista 15 faixas.',
      },
    ],
  },

  'acabou-chorare': {
    title: 'Acabou Chorare',
    artists: ['Novos Baianos'],
    genres: {
      MPB: ['deezer', 'itunes', 'musicbrainz', 'curadoria'],
      Samba: ['musicbrainz'],
    },
    note:
      "Os Novos Baianos trocaram a cidade pelo sítio em Jacarepaguá e misturaram samba, baião, rock e guitarra elétrica com uma leveza contagiante. 'Brasil Pandeiro', 'Preta Pretinha' e 'Acabou Chorare' soam como domingo à tarde.",
    editionNote:
      'Edição digital da Deezer (rel. 2010-08-10, Som Livre) com 10 faixas, incluindo "Preta Pretinha (versão alternativa)"; data original 1972-02-10 (iTunes; o MusicBrainz traz apenas o ano).',
  },

  transa: {
    title: 'Transa',
    artists: ['Caetano Veloso'],
    genres: {
      MPB: ['itunes', 'musicbrainz'],
      Rock: ['curadoria'],
    },
    note:
      "Exilado em Londres, Caetano Veloso gravou com uma banda inglesa um disco de rock, samba e letras em inglês e português. 'Triste Bahia' e 'You Don't Know Me' mostram um artista em trânsito, longe de casa e afinado com o mundo.",
    editionNote:
      'Edição digital da Deezer (rel. 2006-03-07, Universal Music Ltda.) com 7 faixas; data original 1972-06 (mês confirmado por iTunes e MusicBrainz). O iTunes traz o título "Transa (2012 Remaster)".',
  },

  'tim-maia-1973': {
    title: 'Tim Maia 1973',
    artists: ['Tim Maia'],
    genres: {
      MPB: ['deezer', 'musicbrainz'],
      Soul: ['musicbrainz'],
      Funk: ['musicbrainz'],
    },
    note:
      "O segundo disco de Tim Maia em 1973 (o 'azul') equilibra baladas soul, funk e canções românticas com uma voz que atravessa tudo. 'Réu Confesso', 'Gostava Tanto de Você' e 'Over Again' são a prova de que o Síndico estava no auge.",
    editionNote:
      'Edição digital da Deezer (rel. 2018-09-28, Universal Music Ltda.) com 12 faixas; data original confirmada só no ano (1973) — daí o "(1973)" no título de exibição, para diferenciar do primeiro disco homônimo, de 1970. Sem correspondência confirmada na iTunes Search API.',
  },

  'tabua-de-esmeralda': {
    title: 'A Tábua de Esmeralda',
    artists: ['Jorge Ben Jor'],
    genres: {
      MPB: ['itunes', 'musicbrainz'],
      'Samba Rock': ['musicbrainz'],
      Samba: ['musicbrainz'],
    },
    pick: true,
    note:
      "Jorge Ben mistura alquimia, filosofia e malandragem em canções solares de samba-rock e MPB. 'Os Alquimistas Estão Chegando' e 'Zumbi' fazem parte de um disco que parece não ter data de validade.",
    editionNote:
      'Edição digital da Deezer (rel. 2006-03-07, Universal Music Ltda.) com 12 faixas; data original confirmada só no ano (1974). Título normalizado de "A Tabua De Esmeralda" para "A Tábua de Esmeralda".',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Jorge Ben Jor' },
          { source: 'itunes', value: 'Jorge Ben Jor' },
          { source: 'musicbrainz', value: 'Jorge Ben' },
        ],
        resolution: 'Adotado "Jorge Ben Jor", nome usado pela Deezer e pelo iTunes; o MusicBrainz credita "Jorge Ben" (nome artístico da época).',
      },
    ],
  },

  'fruto-proibido': {
    title: 'Fruto Proibido',
    artists: ['Rita Lee', 'Tutti Frutti'],
    genres: {
      Rock: ['musicbrainz'],
      'Glam Rock': ['musicbrainz'],
      'Pop Rock': ['musicbrainz'],
      'Rock Psicodélico': ['musicbrainz'],
    },
    note:
      "Rita Lee e o Tutti Frutti colocam glam rock, guitarra e muito deboche em letras que incomodaram a censura. 'Ovelha Negra' e 'Agora Só Falta Você' transformaram o disco em marco do rock brasileiro.",
    editionNote:
      "Edição digital da Deezer (rel. 2006-01-06, EMI Brazil) com 9 faixas; data original confirmada só no ano (1975). O selo \"Som Livre\" vem do release original de 1975 no MusicBrainz (a Deezer traz \"EMI Brazil\", da reedição). O iTunes credita \"Rita Lee & Tutti Frutti\".",
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Rita Lee' },
          { source: 'itunes', value: 'Rita Lee & Tutti Frutti' },
          { source: 'musicbrainz', value: 'Rita Lee & Tutti Frutti' },
        ],
        resolution: 'Adotados "Rita Lee" e "Tutti Frutti" como artistas principais, como no iTunes e no MusicBrainz.',
      },
    ],
  },

  'cartola-1976': {
    title: 'Cartola (1976)',
    artists: ['Cartola'],
    genres: {
      Samba: ['deezer', 'itunes', 'musicbrainz'],
      MPB: ['curadoria'],
    },
    pick: true,
    note:
      "O segundo disco solo de Cartola chega com sambas que já nasceram clássicos, como 'As Rosas Não Falam' e 'O Mundo é um Moinho'. A voz rouca e o violão de quem viveu o samba por dentro dão o tom.",
    editionNote:
      'Edição digital da Deezer (rel. 2016-08-12, Universal Music Ltda.) com 12 faixas; data original confirmada só no ano (1976), mantida no título "Cartola (1976)" para diferenciar do disco homônimo de 1974.',
  },

  dois: {
    title: 'Dois',
    artists: ['Legião Urbana'],
    genres: {
      Rock: ['musicbrainz'],
      'Pop Rock': ['musicbrainz'],
      'Rock Alternativo': ['musicbrainz'],
    },
    note:
      "O segundo disco da Legião Urbana aperta o rock com letras que viraram hinos geracionais. 'Eduardo e Mônica', 'Tempo Perdido' e 'Índios' atravessam décadas sem perder força.",
    editionNote:
      'Edição digital da Deezer (rel. 2007-09-01, EMI Brazil) com 12 faixas; data original 1986-07 (mês confirmado por MusicBrainz e iTunes).',
  },

  afrociberdelia: {
    title: 'Afrociberdelia',
    artists: ['Chico Science', 'Nação Zumbi'],
    genres: {
      Rock: ['musicbrainz'],
      'Eletrônico': ['musicbrainz'],
      Afrobeat: ['musicbrainz'],
      Manguebeat: ['curadoria'],
    },
    note:
      "Chico Science & Nação Zumbi misturam maracatu, rock, funk e eletrônica em um disco que soa como manifesto. 'Maracatu Atômico' e 'Manguetown' mostram o manguebeat em sua forma mais ambiciosa.",
    editionNote:
      'Edição digital da Deezer (rel. 1996-05-15, Sony BMG Music Entertainment) com 23 faixas; data original 1996-05-15 (iTunes; o MusicBrainz traz apenas o ano). A Deezer não informa gêneros para este álbum.',
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Chico Science; Nação Zumbi' },
          { source: 'itunes', value: 'Chico Science & Nação Zumbi' },
          { source: 'musicbrainz', value: 'Chico Science & Nação Zumbi' },
        ],
        resolution: 'Adotados "Chico Science" e "Nação Zumbi" como artistas principais, como na Deezer e no MusicBrainz.',
      },
    ],
  },

  'sobrevivendo-no-inferno': {
    title: 'Sobrevivendo no Inferno',
    artists: ["Racionais MC's"],
    genres: {
      'Hip Hop': ['deezer', 'itunes', 'musicbrainz'],
      'Rap Nacional': ['curadoria'],
    },
    pick: true,
    note:
      "Racionais MC's transformam a violência e a fé das periferias de São Paulo em narrativa densa, com beats sombrios e rimas que não pedem desculpas. 'Diário de um Detento' e 'Capítulo 4, Versículo 3' seguem sendo documentos.",
    editionNote:
      'Edição digital da Deezer (rel. 2017-01-27, Cosa Nostra) com 12 faixas; data original 1997-12-20 (iTunes; o MusicBrainz traz apenas o ano). Títulos normalizados em NFC (a Deezer os entrega com acentos decompostos).',
  },

  ventura: {
    title: 'Ventura',
    artists: ['Los Hermanos'],
    genres: {
      'Rock Alternativo': ['musicbrainz'],
      'Indie Rock': ['musicbrainz'],
      MPB: ['itunes', 'curadoria'],
    },
    note:
      "Los Hermanos trocam a urgência dos primeiros discos por canções mais arrumadas e melancólicas, com letras que viraram refrão de uma geração. 'O Vencedor', 'Último Romance' e 'Samba a Dois' resumem o disco.",
    editionNote:
      'Edição digital da Deezer (rel. 2003-07-16, Ariola) com 15 faixas; data original 2003-05-07 (iTunes; o MusicBrainz traz apenas o ano). A Deezer não informa gêneros para este álbum.',
  },

  amarelo: {
    title: 'AmarElo',
    artists: ['Emicida'],
    genres: {
      'Hip Hop': ['deezer', 'itunes', 'musicbrainz'],
      'Rap Nacional': ['curadoria'],
    },
    note:
      "Emicida mistura rap, samba, soul e música popular brasileira para falar de amor, ancestralidade e resistência. 'AmarElo' soa como festa e como aula, sem escolher entre as duas coisas.",
    editionNote:
      "Edição digital da Deezer (rel. 2019-10-30, Sony Music Entertainment) com 12 faixas; o iTunes lista 11. Título de exibição \"AmarElo\" (como na Deezer e no iTunes; o MusicBrainz registra \"Amarelo\" e \"AmarElo\" em releases diferentes). Selo e país foram curados a partir do release \"AmarElo\" de 2019 do MusicBrainz (Laboratório Fantasma, Brasil).",
    overrides: {
      label: 'Laboratório Fantasma',
      country: 'BR',
    },
    conflicts: [
      {
        field: 'track_count',
        values: [
          { source: 'deezer', value: '12' },
          { source: 'itunes', value: '11' },
          { source: 'musicbrainz', value: '12 (release da879515) / 11 (release 558a4093)' },
        ],
        resolution: 'Mantida a tracklist da Deezer (12 faixas); o iTunes e um dos releases do MusicBrainz listam 11.',
      },
      {
        field: 'label',
        values: [
          { source: 'deezer', value: 'Sony Music Entertainment' },
          { source: 'itunes', value: 'Laboratório Fantasma (copyright)' },
          { source: 'musicbrainz', value: "Stern's Music (release canônico da879515) / Laboratório Fantasma (release 558a4093)" },
        ],
        resolution:
          'Selo curado "Laboratório Fantasma", coerente com o copyright do iTunes e com o release "AmarElo" do MusicBrainz; o release canônico de 12 faixas do MusicBrainz trazia o selo/distribuidora "Stern\'s Music".',
      },
      {
        field: 'country',
        values: [
          { source: 'musicbrainz', value: 'sem país no release canônico (da879515); BR no release 558a4093' },
        ],
        resolution: 'Adotado BR a partir do release 558a4093 e do selo curado (Laboratório Fantasma).',
      },
    ],
  },

  'de-primeira': {
    title: 'De Primeira',
    artists: ['Marina Sena'],
    genres: {
      MPB: ['deezer'],
      Pop: ['itunes'],
    },
    pick: true,
    note:
      "Marina Sena estreia com um disco leve e cheio de groove, onde MPB, pop e baladas se encontram sem hierarquia. 'Me Toca', 'Por Supuesto' e 'Voltei Pra Mim' anunciaram uma das vozes mais originais da nova geração.",
    editionNote:
      'Edição digital da Deezer (rel. 2021-08-19, selo Marina Sena) com 10 faixas; o selo "A Quadrilha" e o país "XW" vêm do release canônico do MusicBrainz. Data original 2021-08-19.',
  },

  tropicalia: {
    title: 'Tropicália Ou Panis Et Circensis',
    artists: ['Caetano Veloso', 'Gilberto Gil', 'Gal Costa', 'Os Mutantes', 'Nara Leão'],
    genres: {
      Tropicália: ['curadoria'],
      MPB: ['deezer', 'musicbrainz'],
      'Rock Psicodélico': ['musicbrainz'],
    },
    pick: true,
    note:
      "Um disco-manifesto com Caetano, Gil, Gal, Nara Leão e Os Mutantes juntos: guitarras, arranjos orquestrais, ironia e deboche contra a ditadura. 'Panis et Circenses', 'Geléia Geral' e 'Baby' seguem sendo o mapa do Tropicalismo.",
    editionNote:
      'Edição digital da Deezer (rel. 1968-01-01, Universal Music Ltda.) com 12 faixas; os títulos traziam o sufixo "(Remastered)", removido na exibição. Data original 1968-07 (MusicBrainz; o iTunes não tem correspondência confirmada). O release canônico é o LP brasileiro de 1968 (Philips, R 765.040 L).',
    manual: ['tracks'],
    conflicts: [
      {
        field: 'artists',
        values: [
          { source: 'deezer', value: 'Caetano Veloso; Gilberto Gil; Gal Costa; Os Mutantes; Nara Leão' },
          { source: 'itunes', value: null },
          { source: 'musicbrainz', value: 'Various Artists' },
        ],
        resolution:
          'Mantidos os cinco artistas principais listados pela Deezer, em vez de "Various Artists"; o crédito individual de cada faixa é preservado em tracks[].artists.',
      },
    ],
  },
};

/** Ordem de exibição/importação do catálogo (internacionais e brasileiros entrelaçados por época). */
export const SLUG_ORDER = [
  'kind-of-blue',
  'a-love-supreme',
  'getz-gilberto',
  'os-mutantes',
  'tropicalia',
  'abbey-road',
  'blue',
  'construcao',
  'clube-da-esquina',
  'acabou-chorare',
  'transa',
  'dark-side-of-the-moon',
  'tim-maia-1973',
  'tabua-de-esmeralda',
  'fruto-proibido',
  'cartola-1976',
  'songs-in-the-key-of-life',
  'rumours',
  'thriller',
  'purple-rain',
  'hounds-of-love',
  'dois',
  'homogenic',
  'ok-computer',
  'miseducation',
  'bocanada',
  'afrociberdelia',
  'sobrevivendo-no-inferno',
  'discovery',
  'ventura',
  'madvillainy',
  'back-to-black',
  'to-pimp-a-butterfly',
  'blonde',
  'el-mal-querer',
  'amarelo',
  'fetch-the-bolt-cutters',
  'de-primeira',
  'renaissance',
  'brat',
];
