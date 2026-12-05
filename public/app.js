// Interface do App Mídia Otaku (JavaScript puro, sem frameworks).

const NOMES_TIPO = { filme: 'Filme', serie: 'Série', anime: 'Anime', hentai: 'Hentai', nsfw: 'NSFW' };
// Tipos de conteúdo adulto: somem do app quando "Mostrar conteúdo adulto" está desmarcado.
const TIPOS_ADULTOS = new Set(['hentai', 'nsfw']);
const ehAdulto = (tipo) => TIPOS_ADULTOS.has(tipo);
// Vídeos e wallpapers em pastas com esses nomes também são tratados como conteúdo adulto.
const PASTA_ADULTA = /hentai|nsfw|porn|\+18/i;

// Gêneros sugeridos no formulário, por tipo. Também dá para digitar outros.
const GENEROS = {
  filme: ['Ação', 'Aventura', 'Animação', 'Biografia', 'Comédia', 'Crime', 'Documentário', 'Drama',
    'Esporte', 'Família', 'Fantasia', 'Faroeste', 'Ficção científica', 'Guerra', 'Histórico',
    'Mistério', 'Musical', 'Romance', 'Suspense', 'Terror'],
  serie: ['Ação', 'Aventura', 'Animação', 'Comédia', 'Crime', 'Documentário', 'Drama', 'Fantasia',
    'Ficção científica', 'Histórico', 'Juvenil', 'Médica', 'Mistério', 'Policial', 'Reality show',
    'Romance', 'Sitcom', 'Super-heróis', 'Suspense', 'Terror'],
  anime: ['Ação', 'Aventura', 'Comédia', 'Drama', 'Ecchi', 'Esporte', 'Fantasia', 'Ficção científica',
    'Gourmet', 'Harém', 'Histórico', 'Idol', 'Isekai', 'Josei', 'Magia', 'Mecha', 'Militar', 'Mistério',
    'Musical', 'Psicológico', 'Romance', 'Seinen', 'Shoujo', 'Shounen', 'Slice of life', 'Sobrenatural',
    'Super poderes', 'Terror', 'Vida escolar', 'Yaoi / BL', 'Yuri'],
  hentai: ['BDSM', 'Comédia', 'Elfas', 'Escritório', 'Fantasia', 'Ficção científica', 'Futanari', 'Harém',
    'Histórico', 'Isekai', 'MILF', 'Monster girl', 'NTR', 'Romance', 'Súcubos e demônias', 'Tentáculos',
    'Vanilla', 'Yaoi', 'Yuri'],
  nsfw: ['Amador', 'BDSM', 'Casal', 'Cosplay', 'Fetiche', 'Gay', 'Grupo', 'Lésbico', 'MILF', 'Massagem', 'POV',
    'Profissional', 'Romântico', 'Softcore', 'Solo', 'Trans', 'Vintage'],
};
const NOMES_STATUS = {
  quero_ver: 'Quero ver',
  assistindo: 'Assistindo',
  concluido: 'Concluído',
  abandonado: 'Abandonado',
};
const ICONES_TIPO = { filme: '🎬', serie: '📺', anime: '🌸', hentai: '🔞', nsfw: '💋' };

let midias = [];
let videos = [];          // vídeos encontrados nas pastas do PC
let config = null;        // { pastas: [{ caminho, existe }], mostrarHentai, pastaVideosAntiga }
let editandoId = null;
let selecionados = new Set(); // vídeos marcados no formulário
let generosSelecionados = new Set(); // gêneros marcados no formulário
let playlists = [];

const $ = (sel) => document.querySelector(sel);
const lista = $('#lista');
const vazio = $('#vazio');
const contador = $('#contador');
const busca = $('#busca');
const filtroTipo = $('#filtro-tipo');
const filtroStatus = $('#filtro-status');
const filtroGenero = $('#filtro-genero');
const dialogo = $('#dialogo');
const form = $('#formulario');
const erroForm = $('#erro-form');
const camposEpisodios = $('#campos-episodios');

// Espera a pessoa parar de digitar um instante antes de refazer listas grandes (evita travadinhas).
function aposDigitar(funcao, espera = 120) {
  let timer;
  return () => { clearTimeout(timer); timer = setTimeout(funcao, espera); };
}

const ordemNatural = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });
const nomeArquivo = (caminho) => caminho.split(/[\\/]/).pop();
const urlVideo = (caminho) => `/video?c=${encodeURIComponent(caminho)}`;

// Caminho mais curto para mostrar: "Anime\Serie\ep 1.mp4" em vez de "D:\Videos\Anime\Serie\ep 1.mp4".
function caminhoCurto(caminho) {
  const raiz = (config?.pastas ?? []).map((p) => p.caminho.replace(/[\\/]+$/, ''))
    .filter((p) => caminho.toLowerCase() === p.toLowerCase()
      || caminho.toLowerCase().startsWith(p.toLowerCase() + '\\') || caminho.startsWith(p + '/'))
    .sort((a, b) => b.length - a.length)[0];
  if (!raiz) return caminho;
  const nomeRaiz = nomeArquivo(raiz) || raiz;
  return nomeRaiz + caminho.slice(raiz.length);
}

// ---------- Mostrar / esconder hentai ----------

const mostrandoHentai = () => config?.mostrarHentai !== false;
const midiaVisivel = (m) => mostrandoHentai() || !ehAdulto(m.tipo);
const midiasVisiveis = () => midias.filter(midiaVisivel);

// Com o hentai escondido, some também o vídeo ligado a um item hentai ou que fica numa pasta "Hentai".
let cacheHentai = { midias: null, caminhos: new Set() };
function videoOculto(caminho) {
  if (mostrandoHentai()) return false;
  if (PASTA_ADULTA.test(caminho)) return true;
  // Monta a lista de vídeos ligados a itens hentai só quando a biblioteca muda (fica rápido com muitos vídeos).
  if (cacheHentai.midias !== midias) {
    cacheHentai = { midias, caminhos: new Set(midias.filter((m) => ehAdulto(m.tipo)).flatMap((m) => m.arquivos ?? [])) };
  }
  return cacheHentai.caminhos.has(caminho);
}
const videosVisiveis = () => videos.filter((v) => !videoOculto(v.caminho));


const statusIcones = { quero_ver: '◷', assistindo: '▶', concluido: '✓', abandonado: '⊘' };
const ordem = $('#ordenacao');
let carregado = false;
let offline = false;
let reconexao;
let carregamento;
function ler(chave) {
  try { return localStorage.getItem('midia:' + chave); } catch { return null; }
}
function guardar(chave, valor) {
  try { localStorage.setItem('midia:' + chave, valor); } catch { /* armazenamento indisponível */ }
}
const MODOS_VISUALIZACAO = ['prateleiras', 'grade', 'lista'];
let modoVisualizacao = MODOS_VISUALIZACAO.includes(ler('visualizacao')) ? ler('visualizacao')
  : ler('lista') === 'true' ? 'lista' : 'prateleiras';

function notificar(texto) {
  const janela = [...document.querySelectorAll('dialog[open]')].pop();
  let area = $('#notificacoes');
  if (janela) {
    area = janela.querySelector('.notificacoes') || criar('div', 'notificacoes');
    area.setAttribute('aria-live', 'polite');
    if (!area.isConnected) janela.append(area);
  }
  const aviso = criar('div', 'toast', texto);
  area.append(aviso);
  setTimeout(() => aviso.remove(), 4500);
}

// ---------- API ----------

const MSG_SEM_SERVIDOR = 'O servidor do app não está rodando. Dê dois cliques em "iniciar.bat" '
  + '(ou rode "npm start" na pasta do app) e depois abra http://localhost:3000';

function mostrarAvisoServidor(mostrar) {
  offline = mostrar;
  $('#aviso-servidor').hidden = !mostrar;
  $('#btn-adicionar').disabled = mostrar || !carregado;
  $('#acao-vazio').disabled = mostrar && !midias.length;
  if (mostrar && !reconexao && location.protocol !== 'file:') {
    reconexao = setTimeout(() => {
      reconexao = null;
      recarregar();
    }, 3000);
  }
}

async function api(metodo, url, corpo) {
  if (location.protocol === 'file:') {
    mostrarAvisoServidor(true);
    throw new Error(MSG_SEM_SERVIDOR);
  }
  let resp;
  try {
    resp = await fetch(url, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    mostrarAvisoServidor(true);
    throw new Error(MSG_SEM_SERVIDOR);
  }
  if (resp.status === 204) return null;
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(dados.erro || `Erro ${resp.status}`);
  return dados;
}

function recarregar() {
  if (!carregamento) carregamento = carregarBiblioteca().finally(() => { carregamento = null; });
  return carregamento;
}

async function carregarBiblioteca() {
  try {
    // A configuração vem junto na primeira vez: ela diz se o hentai deve aparecer.
    const [lista, cfg] = await Promise.all([api('GET', '/api/midias'), config ? null : api('GET', '/api/config')]);
    midias = lista;
    if (cfg) aplicarConfig(cfg);
    carregado = true;
    clearTimeout(reconexao);
    reconexao = null;
    mostrarAvisoServidor(false);
    renderizar();
  } catch (err) {
    if (err.message !== MSG_SEM_SERVIDOR) {
      notificar('Não foi possível carregar as mídias: ' + err.message);
      if (offline) mostrarAvisoServidor(true);
    }
  } finally {
    $('#carregando').hidden = true;
  }
}

async function carregarVideos() {
  try {
    const [cfg, lista] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/videos')]);
    aplicarConfig(cfg);
    videos = lista;
  } catch {
    videos = [];
  }
}

const temPastaDisponivel = () => (config?.pastas ?? []).some((p) => p.existe);

function aplicarConfig(cfg) {
  config = cfg;
  migrarPosicoesAntigas();
  atualizarBotaoHentai();
}

// Antes, "onde você parou" em cada vídeo era guardado pelo caminho relativo à única pasta de vídeos.
// Agora os vídeos usam o caminho completo; copia as posições antigas para o formato novo (uma vez só).
function migrarPosicoesAntigas() {
  const antiga = config?.pastaVideosAntiga;
  if (!antiga || ler('posicoes-migradas')) return;
  try {
    const prefixo = 'midia:posicao:' + antiga + ':';
    const base = antiga.replace(/[\\/]+$/, '');
    const separador = base.includes('\\') ? '\\' : '/';
    for (const chave of Object.keys(localStorage)) {
      if (!chave.startsWith(prefixo)) continue;
      const relativo = chave.slice(prefixo.length).split('/').join(separador);
      localStorage.setItem('midia:posicao:' + base + separador + relativo, localStorage.getItem(chave));
      localStorage.removeItem(chave);
    }
  } catch { /* armazenamento indisponível */ }
  guardar('posicoes-migradas', 'true');
}

// Salva um item já existente com algumas mudanças (usado pelo +1 ep e pelo player).
let filaAtualizacoes = Promise.resolve();
function atualizarItem(m, obterMudancas) {
  const operacao = filaAtualizacoes.then(async () => {
    const atual = midias.find((item) => item.id === m.id);
    if (!atual) return;
    const mudancas = obterMudancas(atual);
    if (!mudancas) return;
    const atualizado = await api('PUT', '/api/midias/' + encodeURIComponent(m.id), { ...atual, ...mudancas });
    const indice = midias.findIndex((item) => item.id === m.id);
    // Lista nova (em vez de mudar a antiga) para os caches perceberem a mudança.
    if (indice !== -1) midias = midias.map((item, i) => (i === indice ? atualizado : item));
    renderizar();
  });
  filaAtualizacoes = operacao.catch(() => {});
  return operacao;
}

// ---------- Busca e filtros ----------

function normalizar(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const maisRecente = (a, b) =>
  (b.atualizadoEm ?? b.criadoEm ?? '').localeCompare(a.atualizadoEm ?? a.criadoEm ?? '');
function progresso(m) {
  if (m.status === 'concluido') return 1;
  return m.totalEpisodios ? Math.min(1, (m.episodioAtual ?? 0) / m.totalEpisodios) : 0;
}
function itensFiltrados() {
  const termo = normalizar(busca.value.trim());
  return midiasVisiveis()
    .filter((m) => !termo || normalizar(m.titulo).includes(termo))
    .filter((m) => !filtroTipo.value || m.tipo === filtroTipo.value)
    .filter((m) => !filtroStatus.value || m.status === filtroStatus.value)
    .filter((m) => !filtroGenero.value || (m.generos ?? []).includes(filtroGenero.value))
    .sort((a, b) => {
      const comparadores = {
        titulo: () => ordemNatural(a.titulo, b.titulo),
        nota: () => (b.nota ?? 0) - (a.nota ?? 0),
        progresso: () => progresso(b) - progresso(a),
        recente: () => 0,
      };
      return comparadores[ordem.value]() || maisRecente(a, b);
    });
}

// ---------- Renderização ----------

function criar(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function imagemCapa(url) {
  const img = criar('img');
  img.alt = '';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => img.remove();
  img.src = url;
  return img;
}

// Capa do cartão: clicar abre a página da obra; o botão ▶ começa a assistir direto.
function criarCapa(m, arquivos = m.arquivos ?? []) {
  const capa = criar('div', 'capa');
  const icone = criar('span', 'capa-icone', ICONES_TIPO[m.tipo]);
  icone.setAttribute('aria-hidden', 'true');
  capa.append(icone);
  if (m.capaUrl) capa.append(imagemCapa(m.capaUrl));
  const abrir = criar('button', 'capa-abrir');
  abrir.setAttribute('aria-label', 'Ver detalhes de ' + m.titulo);
  abrir.onclick = () => abrirObra(m);
  capa.append(abrir);
  if (arquivos.length) {
    const play = criar('button', 'play-capa', '▶');
    play.setAttribute('aria-label', 'Assistir ' + m.titulo);
    play.title = 'Assistir';
    play.onclick = () => continuarItem(m);
    capa.append(play);
  }
  return capa;
}

function criarCartao(m) {
  const cartao = criar('article', 'cartao');
  cartao.dataset.id = m.id;
  const arquivos = m.arquivos ?? [];

  cartao.dataset.tipo = m.tipo;
  const capa = criarCapa(m, arquivos);

  const info = criar('div', 'info');
  const titulo = criar('h3');
  const link = criar('button', 'titulo-link', m.titulo);
  link.onclick = () => abrirObra(m);
  titulo.append(link);
  info.append(titulo);

  const etiquetas = criar('div', 'etiquetas');
  etiquetas.append(
    criar('span', `etiqueta tipo-${m.tipo}`, NOMES_TIPO[m.tipo]),
    criar('span', `etiqueta st-${m.status}`, statusIcones[m.status] + ' ' + NOMES_STATUS[m.status]),
  );
  if (arquivos.length) {
    etiquetas.append(criar('span', 'etiqueta', `🎞️ ${arquivos.length} ${arquivos.length === 1 ? 'vídeo' : 'vídeos'}`));
  }
  info.append(etiquetas);

  const generos = m.generos ?? [];
  if (generos.length) {
    const caixaGeneros = criar('div', 'etiquetas');
    for (const g of generos.slice(0, 3)) caixaGeneros.append(criar('span', 'etiqueta genero', g));
    if (generos.length > 3) {
      const mais = criar('span', 'etiqueta genero', '+' + (generos.length - 3));
      mais.title = generos.slice(3).join(', ');
      caixaGeneros.append(mais);
    }
    info.append(caixaGeneros);
  }

  const nota = criar('span', m.nota ? 'nota' : 'detalhe', m.nota ? '★ ' + m.nota + '/100' : 'Sem nota');
  if (m.nota) nota.style.backgroundColor = 'hsl(' + Math.round(m.nota * 1.2) + ' 66% 76%)';
  info.append(nota);

  if (m.tipo !== 'filme' && (m.episodioAtual !== null || m.totalEpisodios !== null)) {
    const atual = m.episodioAtual ?? 0;
    const total = m.totalEpisodios ?? '?';
    info.append(criar('span', 'detalhe', `Episódio ${atual} de ${total}`));
    if (m.totalEpisodios) {
      const barra = criar('div', 'progresso');
      const preenchido = criar('div');
      preenchido.style.width = `${Math.min(100, (atual / m.totalEpisodios) * 100)}%`;
      barra.append(preenchido);
      info.append(barra);
    }
  }

  const botoes = criar('div', 'botoes-cartao');


  if (m.tipo !== 'filme' && m.status !== 'concluido'
      && (m.totalEpisodios === null || (m.episodioAtual ?? 0) < m.totalEpisodios)) {
    const mais = criar('button', 'btn pequeno', '+1 ep');
    mais.title = 'Marcar próximo episódio como visto';
    mais.onclick = async () => {
      mais.disabled = true;
      try { await avancarEpisodio(m); } finally { mais.disabled = false; }
    };
    botoes.append(mais);
  }
  const lista = botaoMinhaLista(m, 'btn pequeno');
  lista.textContent = naMinhaLista(m) ? '✓ Lista' : '＋ Lista';
  lista.setAttribute('aria-label', (naMinhaLista(m) ? 'Tirar ' : 'Pôr ') + m.titulo + (naMinhaLista(m) ? ' da Minha lista' : ' na Minha lista'));
  lista.dataset.foco = 'lista:' + m.id;
  const paraPlaylist = criar('button', 'btn pequeno', '≡');
  paraPlaylist.title = 'Adicionar a outra playlist';
  paraPlaylist.setAttribute('aria-label', 'Adicionar ' + m.titulo + ' a uma playlist');
  paraPlaylist.onclick = () => abrirAdicionarPlaylist([itemObra(m)], m.titulo);
  botoes.append(lista, paraPlaylist);
  const editar = criar('button', 'btn pequeno', 'Editar');
  editar.onclick = () => abrirFormulario(m);
  const remover = criar('button', 'btn pequeno perigo', 'Remover');
  remover.onclick = () => removerItem(m);
  botoes.append(editar, remover);
  info.append(botoes);

  cartao.append(capa, info);
  return cartao;
}

function renderizarPainel() {
  const estatisticas = $('#estatisticas');
  const visiveis = midiasVisiveis();
  const notas = visiveis.map((item) => item.nota).filter((nota) => nota != null);
  const media = notas.length ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
    .format(notas.reduce((soma, nota) => soma + nota, 0) / notas.length) : '—';
  const dados = Object.entries(NOMES_STATUS).map(([status, rotulo]) =>
    [rotulo, visiveis.filter((item) => item.status === status).length]);
  dados.push(['Nota média', media]);
  estatisticas.replaceChildren(...dados.map(([rotulo, valor]) => {
    const bloco = criar('div');
    bloco.append(criar('dt', '', rotulo), criar('dd', '', valor));
    return bloco;
  }));
  estatisticas.hidden = false;

  // "Continuar assistindo": a obra mais recente ganha destaque grande; as outras ficam embaixo.
  const assistindo = visiveis.filter((item) => item.status === 'assistindo').sort(maisRecente);
  $('#continuar').hidden = !assistindo.length;
  const [principal, ...outros] = assistindo;
  $('#destaque').replaceChildren(...(principal ? [criarDestaque(principal)] : []));
  $('#recentes').replaceChildren(...outros.slice(0, 6).map((item) => {
    const botao = criar('button', 'btn retoma');
    botao.dataset.tipo = item.tipo;
    botao.dataset.foco = 'retoma:' + item.id;
    const textos = criar('span', 'retoma-texto');
    textos.append(criar('strong', '', item.titulo), criar('span', 'detalhe', textoProximo(item)));
    botao.append(miniCapa(item), textos);
    botao.onclick = () => item.arquivos?.length ? continuarItem(item) : abrirObra(item);
    return botao;
  }));
}

// Próximo episódio sugerido: o primeiro que ainda não foi visto (ou o primeiro, se já viu todos).
function proximoEpisodio(m) {
  const fila = [...(m.arquivos ?? [])].sort(ordemNatural);
  const vistos = m.episodioAtual ?? 0;
  const indice = m.tipo === 'filme' || vistos >= fila.length ? 0 : vistos;
  return { fila, indice, caminho: fila[indice] ?? null };
}

function formatarTempo(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

const posicaoSalva = (caminho) => Number(ler(chavePosicao(caminho))) || 0;

function textoProximo(m) {
  if (!m.arquivos?.length) return 'Sem vídeos ligados';
  const { fila, indice, caminho } = proximoEpisodio(m);
  const parou = posicaoSalva(caminho);
  const onde = parou > 5 ? ` · parou em ${formatarTempo(parou)}` : '';
  if (m.tipo === 'filme' || fila.length === 1) return (parou > 5 ? '▶ Continuar' : '▶ Assistir') + onde;
  return `▶ Ep. ${indice + 1} de ${m.totalEpisodios ?? fila.length}` + onde;
}

function rotuloContinuar(m) {
  const { fila, indice, caminho } = proximoEpisodio(m);
  const parou = posicaoSalva(caminho);
  if (m.tipo === 'filme' || fila.length === 1) return parou > 5 ? `▶ Continuar de ${formatarTempo(parou)}` : '▶ Assistir';
  const viuTudo = (m.episodioAtual ?? 0) >= fila.length;
  const comeco = viuTudo && parou <= 5 ? '▶ Rever ep. '
    : !(m.episodioAtual ?? 0) && parou <= 5 ? '▶ Começar ep. ' : '▶ Continuar ep. ';
  return comeco + (indice + 1) + (parou > 5 ? ` (de ${formatarTempo(parou)})` : '');
}

function criarDestaque(m) {
  const bloco = criar('article', 'destaque-cartao');
  bloco.dataset.tipo = m.tipo;
  if (m.capaUrl) {
    const fundo = criar('div', 'destaque-fundo');
    fundo.setAttribute('aria-hidden', 'true');
    fundo.append(imagemCapa(m.capaUrl));
    bloco.append(fundo);
  }
  const capa = criarCapa(m);
  capa.classList.add('destaque-capa');
  const info = criar('div', 'destaque-info');
  info.append(criar('span', 'destaque-rotulo', NOMES_TIPO[m.tipo] + (m.nota ? ' · ★ ' + m.nota : '')));
  info.append(criar('h3', 'destaque-titulo', m.titulo));
  if (m.tipo !== 'filme') {
    const total = m.totalEpisodios ?? (m.arquivos?.length || null);
    const vistos = m.episodioAtual ?? 0;
    info.append(criar('span', 'detalhe', total ? `${vistos} de ${total} episódios vistos` : `${vistos} episódio(s) visto(s)`));
    if (total) {
      const barra = criar('div', 'progresso');
      const cheio = criar('div');
      cheio.style.width = Math.min(100, (vistos / total) * 100) + '%';
      barra.append(cheio);
      info.append(barra);
    }
  }
  const botoes = criar('div', 'linha');
  if (m.arquivos?.length) {
    const continuar = criar('button', 'btn primario', rotuloContinuar(m));
    continuar.dataset.foco = 'destaque-continuar';
    continuar.onclick = () => continuarItem(m);
    botoes.append(continuar);
  }
  const detalhes = criar('button', 'btn', 'Detalhes');
  detalhes.dataset.foco = 'destaque-detalhes';
  detalhes.onclick = () => abrirObra(m);
  botoes.append(detalhes);
  info.append(botoes);
  bloco.append(capa, info);
  return bloco;
}

// Abre o player já tocando o próximo episódio (sem passar pela lista de episódios).
function continuarItem(m, indice = null) {
  if (!m.arquivos?.length) return abrirObra(m);
  abrirPlayerItem(m);
  if (!tocando) return;
  if (indice !== null) tocar(indice);
  else if (tocando.escolhendo) tocar(tocando.indice);
}

// ---------- Prateleiras (fileiras por categoria, como num streaming) ----------

function criarCartaoPequeno(m) {
  const cartao = criar('article', 'cartao pequeno');
  cartao.dataset.id = m.id;
  cartao.dataset.tipo = m.tipo;
  const info = criar('div', 'info');
  const link = criar('button', 'titulo-link', m.titulo);
  link.onclick = () => abrirObra(m);
  const titulo = criar('h3');
  titulo.append(link);
  const partes = [statusIcones[m.status] + ' ' + NOMES_STATUS[m.status]];
  if (m.nota) partes.push('★ ' + m.nota);
  info.append(titulo, criar('span', 'detalhe', partes.join(' · ')));
  if (m.tipo !== 'filme' && m.totalEpisodios) {
    const barra = criar('div', 'progresso');
    const cheio = criar('div');
    cheio.style.width = progresso(m) * 100 + '%';
    barra.append(cheio);
    info.append(barra);
  }
  cartao.append(criarCapa(m), info);
  return cartao;
}

function renderizarPrateleiras(itens) {
  const fileiras = [];
  const adicionar = (titulo, obras, verTodos = null) => { if (obras.length) fileiras.push({ titulo, obras, verTodos }); };
  const porStatus = (status) => itens.filter((m) => m.status === status).sort(maisRecente);
  const verStatus = (status) => () => { filtroStatus.value = status; renderizar(); };

  adicionar('▶ Assistindo', porStatus('assistindo'), verStatus('assistindo'));
  adicionar('◷ Quero ver', porStatus('quero_ver'), verStatus('quero_ver'));
  adicionar('★ Maiores notas', itens.filter((m) => m.nota != null).sort((a, b) => b.nota - a.nota).slice(0, 20));
  adicionar('✨ Adicionados recentemente',
    [...itens].sort((a, b) => (b.criadoEm ?? '').localeCompare(a.criadoEm ?? '')).slice(0, 20));

  // Uma fileira por gênero (os que têm pelo menos 2 obras, dos mais comuns para os menos).
  const contagem = new Map();
  for (const m of itens) for (const g of m.generos ?? []) contagem.set(g, (contagem.get(g) ?? 0) + 1);
  const generos = [...contagem].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || ordemNatural(a[0], b[0])).slice(0, 10);
  for (const [genero] of generos) {
    adicionar(genero, itens.filter((m) => (m.generos ?? []).includes(genero)),
      () => { filtroGenero.value = genero; renderizar(); });
  }
  adicionar('✓ Concluídos', porStatus('concluido'), verStatus('concluido'));
  adicionar('⊘ Abandonados', porStatus('abandonado'), verStatus('abandonado'));

  $('#prateleiras').replaceChildren(...fileiras.map(({ titulo, obras, verTodos }) => {
    const secao = criar('section', 'prateleira');
    const topo = criar('header', 'prateleira-topo');
    const h3 = criar('h3', '', titulo);
    h3.append(criar('span', 'detalhe', ' ' + obras.length));
    topo.append(h3);
    if (verTodos) {
      const ver = criar('button', 'btn pequeno', 'Ver todos');
      ver.onclick = verTodos;
      topo.append(ver);
    }
    const fileira = criar('div', 'fileira');
    // No máximo 30 por fileira (com biblioteca grande, desenhar tudo deixaria a tela lenta).
    fileira.append(...obras.slice(0, 30).map(criarCartaoPequeno));
    secao.append(topo, fileira);
    return secao;
  }));
}

// Preenche o filtro de gênero com os gêneros que existem na biblioteca.
function atualizarFiltroGenero() {
  const atual = filtroGenero.value;
  const todos = [...new Set(midiasVisiveis().flatMap((m) => m.generos ?? []))].sort(ordemNatural);
  const opcoes = [new Option('Todos os gêneros', '')];
  for (const g of todos) opcoes.push(new Option(g, g));
  filtroGenero.replaceChildren(...opcoes);
  filtroGenero.value = todos.includes(atual) ? atual : '';
  filtroGenero.hidden = todos.length === 0;
}

function renderizar() {
  if (!carregado) return;
  atualizarFiltroGenero();
  // Guarda onde estava o foco do teclado, para devolver depois de redesenhar a tela.
  const foco = document.activeElement;
  const cartao = foco?.closest('main .cartao');
  const indiceBotao = cartao ? [...cartao.querySelectorAll('button')].indexOf(foco) : -1;
  const prateleiraFoco = cartao ? [...document.querySelectorAll('.prateleira')].indexOf(cartao.closest('.prateleira')) : -1;
  const chaveFoco = foco?.closest?.('main') ? foco.dataset.foco : undefined;
  const itens = itensFiltrados();
  // Prateleiras só sem busca/filtros; com filtro, volta para a grade (fica mais fácil de achar).
  const filtrando = Boolean(busca.value.trim() || filtroTipo.value || filtroStatus.value || filtroGenero.value);
  const comPrateleiras = modoVisualizacao === 'prateleiras' && !filtrando && itens.length > 0;
  lista.classList.toggle('modo-lista', modoVisualizacao === 'lista');
  lista.hidden = comPrateleiras;
  $('#prateleiras').hidden = !comPrateleiras;
  lista.replaceChildren(...(comPrateleiras ? [] : itens.map(criarCartao)));
  if (comPrateleiras) renderizarPrateleiras(itens);
  else $('#prateleiras').replaceChildren();
  const total = midiasVisiveis().length;
  contador.textContent = itens.length + ' de ' + total + (total === 1 ? ' item' : ' itens');
  $('#estado-vazio').hidden = itens.length > 0;
  vazio.textContent = total ? 'Nenhuma mídia corresponde aos filtros.'
    : 'Sua biblioteca está vazia.';
  const acao = $('#acao-vazio');
  acao.textContent = total ? 'Limpar filtros' : 'Adicionar mídia';
  acao.disabled = !midias.length && offline;
  renderizarPainel();
  if (dialogoObra.open) renderizarObra();
  if (document.querySelector('dialog[open]')) return;
  if (chaveFoco) {
    const destino = document.querySelector(`main [data-foco="${CSS.escape(chaveFoco)}"]`);
    if (destino) return destino.focus({ preventScroll: true });
  }
  if (indiceBotao >= 0) {
    const area = prateleiraFoco >= 0 ? document.querySelectorAll('.prateleira')[prateleiraFoco] : lista;
    const novo = area && [...area.querySelectorAll('.cartao')].find((el) => el.dataset.id === cartao.dataset.id);
    const destino = novo?.querySelectorAll('button')[indiceBotao] || busca;
    destino.focus({ preventScroll: true });
  }
}

// ---------- Formulário ----------

function atualizarCamposEpisodios() {
  camposEpisodios.hidden = form.tipo.value === 'filme';
}

// Mostra os gêneros sugeridos para o tipo escolhido, mais os que já estiverem marcados.
function renderizarGeneros() {
  const sugeridos = GENEROS[form.tipo.value] ?? [];
  const extras = [...generosSelecionados].filter((g) => !sugeridos.includes(g)).sort(ordemNatural);
  const caixa = $('#generos-lista');
  caixa.replaceChildren(...[...sugeridos, ...extras].map((genero) => {
    const rotulo = criar('label', 'chip');
    const marcar = document.createElement('input');
    marcar.type = 'checkbox';
    marcar.checked = generosSelecionados.has(genero);
    marcar.onchange = () => {
      if (marcar.checked) generosSelecionados.add(genero); else generosSelecionados.delete(genero);
      atualizarContagemGeneros();
    };
    rotulo.append(marcar, criar('span', '', genero));
    return rotulo;
  }));
  atualizarContagemGeneros();
}

function atualizarContagemGeneros() {
  $('#generos-contagem').textContent = generosSelecionados.size ? `(${generosSelecionados.size} marcado(s))` : '';
}

function adicionarGeneroDigitado() {
  const campo = $('#genero-novo');
  const genero = campo.value.trim().slice(0, 40);
  if (!genero) return;
  // Se já existir com outra grafia (maiúsculas/acentos), usa a existente.
  const existente = [...(GENEROS[form.tipo.value] ?? []), ...generosSelecionados]
    .find((g) => normalizar(g) === normalizar(genero));
  generosSelecionados.add(existente ?? genero);
  campo.value = '';
  renderizarGeneros();
  campo.focus();
}

function renderizarArquivos() {
  const aviso = $('#arquivos-aviso');
  const caixa = $('#arquivos-lista');
  $('#arquivos-contagem').textContent = selecionados.size ? `(${selecionados.size} selecionado(s))` : '';

  if (!temPastaDisponivel()) {
    aviso.textContent = 'Nenhuma pasta de vídeos configurada ainda. Use os botões acima, ou escolha as pastas em "⚙ Configurações".';
    aviso.hidden = false;
  } else if (!videos.length) {
    aviso.textContent = 'Nenhum vídeo encontrado nas pastas escolhidas.';
    aviso.hidden = false;
  } else {
    aviso.hidden = true;
  }

  const termo = normalizar($('#arquivos-busca').value.trim());
  // Vídeos já vinculados aparecem primeiro (inclusive os que sumiram da pasta).
  const caminhos = [...new Set([...[...selecionados].sort(ordemNatural), ...videosVisiveis().map((v) => v.caminho)])];
  const visiveis = caminhos.filter((c) => !termo || normalizar(caminhoCurto(c)).includes(termo));
  const existentes = new Set(videos.map((v) => v.caminho));

  const fragmento = document.createDocumentFragment();
  for (const caminho of visiveis) {
    const rotulo = criar('label', 'arquivo');
    const marcar = document.createElement('input');
    marcar.type = 'checkbox';
    marcar.checked = selecionados.has(caminho);
    marcar.onchange = () => {
      if (marcar.checked) selecionados.add(caminho); else selecionados.delete(caminho);
      $('#arquivos-contagem').textContent = selecionados.size ? `(${selecionados.size} selecionado(s))` : '';
    };
    const texto = criar('span', '', caminhoCurto(caminho));
    texto.title = caminho;
    rotulo.append(marcar, texto);
    if (!existentes.has(caminho)) rotulo.append(criar('span', 'erro', ' (arquivo não encontrado)'));
    fragmento.append(rotulo);
  }
  caixa.replaceChildren(fragmento);
  caixa.hidden = visiveis.length === 0;
  caixa.dataset.visiveis = JSON.stringify(visiveis);
}

// Transforma "[SubsPlease] Sousou no Frieren (1080p)" em "Sousou no Frieren".
function tituloDoNome(nome) {
  const limpo = nome
    .replace(/\.[a-z0-9]{2,4}$/i, '') // extensão do arquivo
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ') // [grupo], (1080p), {tags}
    .replace(/[._]+/g, ' ')
    .replace(/\b(1080p|720p|480p|2160p|4k|x264|x265|hevc|web-?dl|bluray|bdrip|dual audio)\b/gi, ' ')
    .replace(/\s+-\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo || nome;
}

// "📂 Escolher vídeos no PC" / "📁 Escolher pasta inteira": abre a janela do Windows (pelo servidor).
async function escolherNoPc(modo) {
  const botoes = [$('#escolher-videos'), $('#escolher-pasta')];
  const status = $('#escolher-status');
  for (const b of botoes) b.disabled = true;
  status.textContent = 'Escolha na janela do Windows… (se ela não aparecer, procure na barra de tarefas)';
  try {
    const r = await api('POST', '/api/escolher-videos', { modo });
    if (r.cancelado) { status.textContent = ''; return; }
    if (!r.videos.length) {
      status.textContent = modo === 'pasta' ? 'Nenhum vídeo nessa pasta.' : 'Nenhum vídeo entre os arquivos escolhidos.';
      return;
    }
    const antes = selecionados.size;
    for (const v of r.videos) selecionados.add(v.caminho);
    const novos = selecionados.size - antes;
    // Título vazio: sugere a partir do nome da pasta (ou do arquivo, se for um vídeo só).
    if (!form.titulo.value.trim()) {
      const nome = r.videos.length === 1 && modo === 'arquivos' ? r.videos[0].nome : r.pasta.split(/[\\/]/).filter(Boolean).pop();
      form.titulo.value = tituloDoNome(nome ?? '');
      if (!editandoId && r.videos.length > 1 && form.tipo.value === 'filme') {
        form.tipo.value = 'anime';
        atualizarCamposEpisodios();
      }
    }
    for (const p of r.pastasAdicionadas ?? []) notificar(`A pasta “${p}” entrou nas suas pastas de vídeos.`);
    status.textContent = novos
      ? `✓ ${novos} ${novos === 1 ? 'vídeo ligado' : 'vídeos ligados'} a esta obra. É só salvar.`
      : 'Esses vídeos já estavam ligados a esta obra.';
    if (r.incompleto) status.textContent += ' A pasta é muito grande: nem todos os vídeos entraram. Escolha uma pasta mais específica.';
    await carregarVideos();
    if (dialogo.open) {
      $('#arquivos-manual').open = true; // mostra os vídeos marcados (eles vêm primeiro na lista)
      renderizarArquivos();
    }
  } catch (err) {
    status.textContent = err.message;
  } finally {
    for (const b of botoes) b.disabled = false;
  }
}
$('#escolher-videos').onclick = () => escolherNoPc('arquivos');
$('#escolher-pasta').onclick = () => escolherNoPc('pasta');

async function abrirFormulario(m = null, preencher = {}) {
  editandoId = m ? m.id : null;
  $('#titulo-dialogo').textContent = m ? 'Editar mídia' : 'Adicionar mídia';
  form.reset();
  erroForm.hidden = true;
  $('#arquivos-busca').value = '';
  $('#escolher-status').textContent = '';
  const dados = { ...(m ?? {}), ...preencher };
  form.titulo.value = dados.titulo ?? '';
  if (dados.tipo) form.tipo.value = dados.tipo;
  if (dados.status) form.status.value = dados.status;
  form.nota.value = dados.nota ?? '';
  form.episodioAtual.value = dados.episodioAtual ?? '';
  form.totalEpisodios.value = dados.totalEpisodios ?? '';
  form.capaUrl.value = dados.capaUrl ?? '';
  form.anotacao.value = dados.anotacao ?? '';
  $('#capa-resultados').hidden = true;
  selecionados = new Set(dados.arquivos ?? []);
  $('#arquivos-manual').open = selecionados.size > 0;
  generosSelecionados = new Set(dados.generos ?? []);
  $('#genero-novo').value = '';
  atualizarCamposEpisodios();
  renderizarGeneros();
  renderizarArquivos();
  dialogo.showModal();
  form.titulo.focus();
  await carregarVideos(); // atualiza a lista caso novos vídeos tenham sido baixados
  if (dialogo.open) renderizarArquivos();
}

function dadosDoFormulario() {
  const arquivos = [...selecionados].sort(ordemNatural);
  const dados = {
    titulo: form.titulo.value,
    tipo: form.tipo.value,
    status: form.status.value,
    nota: form.nota.value,
    episodioAtual: form.episodioAtual.value,
    totalEpisodios: form.totalEpisodios.value,
    capaUrl: form.capaUrl.value,
    generos: [...generosSelecionados].sort(ordemNatural),
    arquivos,
    anotacao: form.anotacao.value,
  };
  // Se for série/anime com vários vídeos e o total estiver vazio, usa a quantidade de vídeos.
  if (dados.tipo !== 'filme' && !dados.totalEpisodios && arquivos.length > 1) {
    dados.totalEpisodios = arquivos.length;
  }
  return dados;
}

async function salvarFormulario(evento) {
  evento.preventDefault();
  const botao = form.querySelector('[type="submit"]');
  if (botao.disabled) return;
  botao.disabled = true;
  erroForm.hidden = true;
  try {
    const dados = dadosDoFormulario();
    if (editandoId) await api('PUT', `/api/midias/${editandoId}`, dados);
    else await api('POST', '/api/midias', dados);
    dialogo.close();
    await recarregar();
    notificar('Mídia salva.');
  } catch (err) {
    erroForm.textContent = err.message;
    erroForm.hidden = false;
  } finally {
    botao.disabled = false;
  }
}

// Diálogo de confirmação reutilizável. Retorna true se a pessoa confirmar.
async function confirmar({ titulo, texto, detalhe, botao = 'Remover' }) {
  const confirmacao = $('#confirmacao');
  confirmacao.querySelector('button[value="remover"]').textContent = botao;
  $('#titulo-confirmacao').textContent = titulo;
  $('#texto-confirmacao').textContent = texto;
  $('#detalhe-confirmacao').textContent = detalhe;
  confirmacao.returnValue = '';
  const resposta = new Promise((resolver) => {
    confirmacao.addEventListener('close', () => resolver(confirmacao.returnValue), { once: true });
  });
  confirmacao.showModal();
  return await resposta === 'remover';
}

async function removerItem(m) {
  const ok = await confirmar({
    titulo: 'Remover mídia',
    texto: 'Remover “' + m.titulo + '” da biblioteca?',
    detalhe: 'O item sai da biblioteca. Seus vídeos continuam na pasta do PC.',
  });
  if (!ok) return;

  try {
    await api('DELETE', `/api/midias/${m.id}`);
    await recarregar();
  } catch (err) {
    notificar('Erro ao remover: ' + err.message);
  }
}

function mudancasAoAssistir(m, episodiosVistos) {
  const mudancas = {};
  if (m.tipo === 'filme') {
    mudancas.status = 'concluido';
    return mudancas;
  }
  mudancas.episodioAtual = Math.max(m.episodioAtual ?? 0, episodiosVistos);
  if (m.totalEpisodios && mudancas.episodioAtual > m.totalEpisodios) mudancas.totalEpisodios = mudancas.episodioAtual;
  if (m.status === 'quero_ver' || m.status === 'abandonado') mudancas.status = 'assistindo';
  const total = mudancas.totalEpisodios ?? m.totalEpisodios;
  if (total && mudancas.episodioAtual >= total) mudancas.status = 'concluido';
  return mudancas;
}

async function avancarEpisodio(m) {
  try {
    await atualizarItem(m, (atual) => {
      if (atual.status === 'concluido') return null;
      if (atual.totalEpisodios && (atual.episodioAtual ?? 0) >= atual.totalEpisodios) return null;
      return mudancasAoAssistir(atual, (atual.episodioAtual ?? 0) + 1);
    });
  } catch (err) {
    notificar('Erro ao atualizar: ' + err.message);
  }
}

// ---------- Player ----------

const player = $('#player');
const video = $('#video');
let tocando = null;
let contagem;
let ultimoSegundo = -1;
let restaurado = false;

function limparContagem() {
  clearInterval(contagem);
  contagem = null;
  $('#contagem-player').hidden = true;
}

function chavePosicao(caminho) {
  return 'posicao:' + caminho;
}

function guardarPosicao() {
  if (!tocando || !restaurado || video.ended || !Number.isFinite(video.currentTime)) return;
  guardar(tocando.chave, String(video.currentTime));
}

// ---------- Tempo assistido (para as Estatísticas) ----------
// Conta só o tempo em que o vídeo realmente tocou (pular para frente não conta).

let tempoAnterior = null;
let segundosAcumulados = 0;
let contextoAssistindo = null; // de qual obra é o vídeo que está tocando

const doisDigitos = (n) => String(n).padStart(2, '0');
const dataLocal = (d = new Date()) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;

function contextoDoVideo(item, caminho) {
  const m = item ?? midias.find((x) => (x.arquivos ?? []).includes(caminho));
  if (m) return { chave: m.id, hentai: ehAdulto(m.tipo) };
  const hentai = PASTA_ADULTA.test(caminho);
  return { chave: hentai ? '_avulso_h' : '_avulso', hentai };
}

function enviarHistorico({ episodio = false, beacon = false } = {}) {
  const contexto = contextoAssistindo;
  const segundos = Math.min(7200, Math.round(segundosAcumulados * 10) / 10);
  segundosAcumulados = 0;
  if (!contexto || (segundos < 1 && !episodio)) return;
  const corpo = { data: dataLocal(), chave: contexto.chave, segundos, episodios: episodio ? 1 : 0, hentai: contexto.hentai };
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon('/api/historico', new Blob([JSON.stringify(corpo)], { type: 'application/json' }));
  } else {
    api('POST', '/api/historico', corpo).catch(() => {});
  }
}

video.addEventListener('timeupdate', () => {
  if (!restaurado || !contextoAssistindo) return;
  const agora = video.currentTime;
  if (tempoAnterior !== null) {
    const passo = agora - tempoAnterior;
    if (passo > 0 && passo < 3) segundosAcumulados += passo;
  }
  tempoAnterior = agora;
  if (segundosAcumulados >= 60) enviarHistorico();
  atualizarPularAbertura();
});
video.addEventListener('seeking', () => { tempoAnterior = null; });
video.addEventListener('pause', () => enviarHistorico());
window.addEventListener('pagehide', () => enviarHistorico({ beacon: true }));

// ---------- Pular abertura ----------

const ABERTURA_SEGUNDOS = 90;
function podePularAbertura() {
  return Boolean(tocando && !tocando.escolhendo && tocando.item?.tipo !== 'filme' && tocando.fila.length > 1
    && Number.isFinite(video.duration) && video.duration > 5 * 60 && video.currentTime >= 2 && video.currentTime < 180);
}
function atualizarPularAbertura() {
  const mostrar = podePularAbertura();
  if ($('#pular-abertura').hidden === mostrar) $('#pular-abertura').hidden = !mostrar;
}
function pularAbertura() {
  if (!Number.isFinite(video.duration)) return;
  video.currentTime = Math.min(video.duration - 1, video.currentTime + ABERTURA_SEGUNDOS);
  $('#pular-abertura').hidden = true;
}
$('#pular-abertura').onclick = pularAbertura;

// ---------- Modo cinema ----------
// O player ocupa a tela toda e os botões somem quando o mouse fica parado.

let timerOcioso;
const emCinema = () => player.classList.contains('cinema');
function mudarCinema(ligar = !emCinema()) {
  player.classList.toggle('cinema', ligar);
  const botao = $('#player-cinema');
  botao.setAttribute('aria-pressed', String(ligar));
  botao.textContent = ligar ? '🎬 Sair do cinema' : '🎬 Modo cinema';
  acordarPlayer();
}
function acordarPlayer() {
  player.classList.remove('ocioso');
  clearTimeout(timerOcioso);
  if (emCinema()) {
    timerOcioso = setTimeout(() => {
      if (emCinema() && !video.paused && !tocando?.escolhendo) player.classList.add('ocioso');
    }, 2500);
  }
}
$('#player-cinema').onclick = () => mudarCinema();
player.addEventListener('mousemove', acordarPlayer);
player.addEventListener('keydown', acordarPlayer);
video.addEventListener('pause', acordarPlayer);
video.addEventListener('play', acordarPlayer);
// Esc no modo cinema primeiro sai do modo cinema; o segundo Esc fecha o player.
player.addEventListener('cancel', (evento) => {
  if (emCinema()) {
    evento.preventDefault();
    mudarCinema(false);
  }
});

// aoTerminar e prefixo são usados pela playlist (para passar à próxima obra e mostrar onde está).
function abrirPlayerItem(m, { aoTerminar = null, prefixo = '' } = {}) {
  const fila = [...(m.arquivos ?? [])].sort(ordemNatural);
  if (!fila.length) return;
  const vistos = m.episodioAtual ?? 0;
  const indice = m.tipo === 'filme' || vistos >= fila.length ? 0 : vistos;
  abrirPlayer({ item: m, fila, indice, titulo: prefixo + m.titulo, aoTerminar });
  if (m.status === 'quero_ver') {
    atualizarItem(m, (atual) => atual.status === 'quero_ver' ? { status: 'assistindo' } : null)
      .catch((err) => notificar(err.message));
  }
}

// Com vários vídeos (série, anime ou pasta), o player abre mostrando a lista de episódios
// e só começa a tocar quando a pessoa escolher. Com um vídeo só, toca direto.
function abrirPlayer({ item = null, fila, indice = 0, titulo, aoTerminar = null }) {
  if (player.open) { // trocando de item sem fechar o player (playlist)
    guardarPosicao();
    enviarHistorico();
    limparContagem();
    restaurado = false;
  }
  tocando = { item, fila, indice, chave: '', escolhendo: fila.length > 1, aoTerminar };
  $('#player-titulo').textContent = titulo;
  if (!player.open) player.showModal();
  if (tocando.escolhendo) mostrarEscolha();
  else tocar(indice);
}

function mostrarModoEscolha(escolhendo) {
  tocando.escolhendo = escolhendo;
  player.classList.toggle('escolhendo', escolhendo); // no modo cinema, a lista de episódios aparece só aqui
  $('#player-escolha').hidden = !escolhendo;
  video.hidden = escolhendo;
  $('.player-controles').hidden = escolhendo;
}

function mostrarEscolha() {
  limparContagem();
  restaurado = false;
  video.pause();
  video.removeAttribute('src'); // garante que nenhum vídeo anterior continue tocando escondido
  video.load();
  mostrarModoEscolha(true);
  $('#player-erro').hidden = true;
  const { fila, indice, item } = tocando;
  const vistos = item?.tipo === 'filme' ? 0 : Math.min(item?.episodioAtual ?? 0, fila.length);
  $('#escolha-progresso').textContent = item
    ? `${fila.length} episódios · ${vistos} ${vistos === 1 ? 'visto' : 'vistos'}`
    : `${fila.length} vídeos nesta pasta`;
  const continuar = $('#player-continuar');
  const rotulo = item && vistos > 0 ? '▶ Continuar: ' : '▶ Começar: ';
  continuar.textContent = rotulo + nomeArquivo(fila[indice]);
  continuar.onclick = () => tocar(indice);
  renderizarListaPlayer();
  continuar.focus();
}

function tocar(indice) {
  if (!tocando || indice < 0 || indice >= tocando.fila.length) return;
  guardarPosicao();
  enviarHistorico();
  limparContagem();
  mostrarModoEscolha(false);
  tocando.indice = indice;
  const caminho = tocando.fila[indice];
  tocando.chave = chavePosicao(caminho);
  contextoAssistindo = contextoDoVideo(tocando.item, caminho);
  tempoAnterior = null;
  $('#pular-abertura').hidden = true;
  restaurado = false;
  ultimoSegundo = -1;
  $('#player-erro').hidden = true;
  video.src = urlVideo(caminho);
  video.play().catch(() => {});
  $('#player-anterior').disabled = indice === 0;
  $('#player-proximo').disabled = indice >= tocando.fila.length - 1;
  const varios = tocando.fila.length > 1;
  $('#player-anterior').hidden = !varios;
  $('#player-proximo').hidden = !varios;
  $('#player-episodio').textContent = (indice + 1) + ' de ' + tocando.fila.length + ' · ' + nomeArquivo(caminho);
  renderizarListaPlayer();
}

function renderizarListaPlayer() {
  const listaEl = $('#player-lista');
  const atual = midias.find((item) => item.id === tocando.item?.id);
  const foco = listaEl.contains(document.activeElement) ? Number(document.activeElement.dataset.indice) : null;
  listaEl.hidden = tocando.fila.length <= 1;
  listaEl.replaceChildren(...tocando.fila.map((caminho, indice) => {
    const li = criar('li');
    const visto = atual?.tipo === 'filme' ? atual.status === 'concluido' : indice < (atual?.episodioAtual ?? 0);
    const botao = criar('button', 'btn pequeno', (visto ? '✓ ' : '') + nomeArquivo(caminho));
    botao.title = caminho;
    botao.dataset.indice = indice;
    if (visto) botao.setAttribute('aria-label', 'Visto: ' + nomeArquivo(caminho));
    if (indice === tocando.indice) {
      // Na escolha, só destaca o episódio sugerido; tocando, marca o atual.
      if (tocando.escolhendo) botao.classList.add('sugerido');
      else botao.setAttribute('aria-current', 'true');
    }
    botao.onclick = () => tocar(indice);
    li.append(botao);
    return li;
  }));
  if (foco !== null) listaEl.children[foco]?.firstElementChild.focus();
  else listaEl.querySelector('[aria-current], .sugerido')?.scrollIntoView({ block: 'nearest' });
}

video.addEventListener('loadedmetadata', () => {
  if (!tocando) return;
  if (Number.isFinite(video.duration) && video.duration > 0 && tocando.fila[tocando.indice]) {
    guardar('duracao:' + tocando.fila[tocando.indice], String(Math.round(video.duration)));
  }
  const posicao = Number(ler(tocando.chave));
  if (posicao > 0 && posicao < video.duration - 1) video.currentTime = posicao;
  restaurado = true;
});
video.addEventListener('timeupdate', () => {
  if (!restaurado) return;
  const segundo = Math.floor(video.currentTime / 5);
  if (segundo !== ultimoSegundo) {
    ultimoSegundo = segundo;
    guardarPosicao();
  }
});
video.addEventListener('pause', guardarPosicao);
window.addEventListener('pagehide', guardarPosicao);

video.addEventListener('ended', () => {
  const sessao = tocando;
  if (!sessao || !player.open) return;
  const indice = sessao.indice;
  guardar(sessao.chave, '0');
  enviarHistorico({ episodio: true });
  if (sessao.item) {
    atualizarItem(sessao.item, (atual) => mudancasAoAssistir(atual, indice + 1))
      .then(() => { if (tocando === sessao && player.open) renderizarListaPlayer(); })
      .catch((err) => notificar('Não foi possível salvar o progresso: ' + err.message));
  }
  const ultimo = indice + 1 >= sessao.fila.length;
  // No último vídeo, só continua se estiver tocando uma playlist (vai para o próximo item dela).
  if (ultimo && !sessao.aoTerminar) return;
  limparContagem();
  const prazo = performance.now() + 5000;
  const texto = (segundos) => (ultimo ? 'Próximo da playlist em ' : 'Próximo episódio em ') + segundos + '…';
  $('#tempo-restante').textContent = texto(5);
  $('#contagem-player').hidden = false;
  contagem = setInterval(() => {
    const segundos = Math.ceil((prazo - performance.now()) / 1000);
    if (segundos <= 0) {
      limparContagem();
      if (tocando !== sessao || !player.open || sessao.indice !== indice) return;
      if (ultimo) sessao.aoTerminar();
      else tocar(indice + 1);
    } else if ($('#tempo-restante').textContent !== texto(segundos)) {
      $('#tempo-restante').textContent = texto(segundos);
    }
  }, 200);
});

video.addEventListener('play', limparContagem);
// Vídeos que mudaram de pasta: o servidor procura um arquivo com o mesmo nome nas pastas de vídeos
// e atualiza as obras e playlists. Aqui o "onde você parou" vai junto para o caminho novo.
async function reencontrarMovidos() {
  const { movidos = {} } = await api('POST', '/api/reencontrar-videos');
  const pares = Object.entries(movidos);
  if (!pares.length) return movidos;
  for (const [antigo, novo] of pares) {
    const posicao = ler(chavePosicao(antigo));
    if (posicao !== null && ler(chavePosicao(novo)) === null) guardar(chavePosicao(novo), posicao);
  }
  if (carregamento) await carregamento;
  await Promise.all([carregarBiblioteca(), carregarPlaylists().catch(() => {})]);
  notificar(pares.length === 1 ? '📂 Um vídeo mudou de pasta: o app achou e atualizou o caminho.'
    : `📂 ${pares.length} vídeos mudaram de pasta: o app achou e atualizou os caminhos.`);
  return movidos;
}

let ultimoReencontro = '';
video.addEventListener('error', async () => {
  if (!video.getAttribute('src') || !tocando) return;
  const caminho = tocando.fila[tocando.indice];
  if (ultimoReencontro !== caminho) { // tenta uma vez por vídeo: ele pode ter mudado de pasta
    ultimoReencontro = caminho;
    try {
      const movidos = await reencontrarMovidos();
      if (movidos[caminho] && tocando?.fila[tocando.indice] === caminho) {
        tocando.fila = tocando.fila.map((c) => movidos[c] ?? c);
        return tocar(tocando.indice);
      }
    } catch { /* sem servidor: mostra o aviso abaixo */ }
  }
  if (!video.error || tocando?.fila[tocando.indice] !== caminho) return;
  const erro = $('#player-erro');
  erro.textContent = 'Não foi possível tocar este vídeo. Se você mudou ele de pasta ou de nome, '
    + 'confira se a pasta nova está em ⚙ Configurações, ou edite o item e escolha o vídeo de novo. '
    + 'O Edge também pode não reconhecer alguns formatos, como certos arquivos MKV.';
  erro.hidden = false;
});

function limparPlayer() {
  guardarPosicao();
  enviarHistorico();
  contextoAssistindo = null;
  limparContagem();
  mudarCinema(false);
  $('#pular-abertura').hidden = true;
  tocando = null;
  restaurado = false;
  video.pause();
  video.removeAttribute('src');
  video.load();
}
$('#player-fechar').onclick = () => player.close();
player.addEventListener('close', () => {
  if (player.open) return;
  limparPlayer();
  renderizar(); // atualiza "parou em" e o destaque de continuar assistindo
});
$('#cancelar-proximo').onclick = () => {
  limparContagem();
  $('#player-proximo').focus();
};
$('#player-anterior').onclick = () => tocar(tocando.indice - 1);
$('#player-proximo').onclick = () => tocar(tocando.indice + 1);

// ---------- Galeria ----------

const galeria = $('#galeria');

function formatarTamanho(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

// ---------- Miniaturas e durações dos vídeos ----------
// Um <video> escondido abre cada arquivo, um de cada vez: lê a duração e, para a Galeria,
// tira uma "foto" de um quadro, que fica guardada no servidor (data/miniaturas).

const sonda = document.createElement('video');
sonda.muted = true;
sonda.preload = 'metadata';
const filaSonda = [];
const jaPedidos = new Set();
let sondando = false;

function pedirSonda(caminho, { miniatura = false, aoTerminar = null } = {}) {
  const chave = (miniatura ? 'mini:' : 'dur:') + caminho;
  if (jaPedidos.has(chave)) return;
  jaPedidos.add(chave);
  filaSonda.push({ caminho, miniatura, aoTerminar });
  proximaSonda();
}

function proximaSonda() {
  if (sondando || !filaSonda.length) return;
  sondando = true;
  const { caminho, miniatura, aoTerminar } = filaSonda.shift();
  let feito = false;
  const terminar = (resultado = null) => {
    if (feito) return;
    feito = true;
    clearTimeout(limite);
    sonda.onloadedmetadata = sonda.onseeked = sonda.onerror = null;
    sonda.removeAttribute('src');
    sonda.load();
    sondando = false;
    if (aoTerminar) aoTerminar(resultado);
    proximaSonda();
  };
  const limite = setTimeout(() => terminar(), 15000);
  sonda.onerror = () => terminar();
  sonda.onloadedmetadata = () => {
    const duracao = sonda.duration;
    if (Number.isFinite(duracao) && duracao > 0) guardar('duracao:' + caminho, String(Math.round(duracao)));
    if (!miniatura) return terminar(duracao);
    // Um quadro a 15% do vídeo (no máximo 1min30), para fugir da tela preta do começo.
    sonda.currentTime = Number.isFinite(duracao) && duracao > 0 ? Math.min(90, duracao * 0.15) : 1;
  };
  sonda.onseeked = () => {
    try {
      const largura = 256;
      const altura = Math.round(largura * (sonda.videoHeight / sonda.videoWidth || 9 / 16));
      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      canvas.getContext('2d').drawImage(sonda, 0, 0, largura, altura);
      const imagem = canvas.toDataURL('image/jpeg', 0.72);
      api('POST', '/api/miniaturas', { caminho, imagem }).catch(() => {});
      terminar(imagem);
    } catch {
      terminar();
    }
  };
  sonda.src = urlVideo(caminho);
}

function criarMiniatura(caminho) {
  const caixa = criar('span', 'miniatura');
  caixa.setAttribute('aria-hidden', 'true');
  caixa.append(criar('span', '', '🎞️'));
  const img = criar('img');
  img.alt = '';
  img.loading = 'lazy';
  img.onerror = () => {
    img.remove();
    // Ainda não tem miniatura: gera agora (só para os vídeos que aparecem na tela).
    pedirSonda(caminho, {
      miniatura: true,
      aoTerminar: (imagem) => {
        if (!imagem || !caixa.isConnected) return;
        const nova = criar('img');
        nova.alt = '';
        nova.src = imagem;
        caixa.append(nova);
      },
    });
  };
  img.src = '/miniatura?c=' + encodeURIComponent(caminho);
  caixa.append(img);
  return caixa;
}

function renderizarGaleria() {
  const caixa = $('#galeria-lista');
  const disponiveis = videosVisiveis();
  const pastas = config?.pastas ?? [];
  const desligadas = pastas.filter((p) => !p.existe).length;
  $('#galeria-pasta').textContent = temPastaDisponivel()
    ? `${disponiveis.length} vídeo(s) em ${pastas.length} ${pastas.length === 1 ? 'pasta' : 'pastas'}`
      + (desligadas ? ` · ${desligadas} pasta(s) não encontrada(s), talvez num HD desligado` : '')
    : 'Nenhuma pasta de vídeos configurada. Clique em "⚙ Configurações" no topo para escolher.';

  const termo = normalizar($('#galeria-busca').value.trim());
  const visiveis = disponiveis.filter((v) => !termo || normalizar(caminhoCurto(v.caminho)).includes(termo));
  const vinculos = new Map();
  for (const m of midias) for (const a of m.arquivos ?? []) vinculos.set(a, m);

  // Agrupa por pasta.
  const grupos = new Map();
  for (const v of visiveis) {
    if (!grupos.has(v.pasta)) grupos.set(v.pasta, []);
    grupos.get(v.pasta).push(v);
  }

  const blocos = [];
  for (const [pasta, itens] of grupos) {
    const bloco = criar('section', 'grupo-galeria');
    const cabecalho = criar('div', 'cabecalho-grupo');
    const nomePasta = nomeArquivo(pasta) || pasta;
    const tituloPasta = criar('h3', '', caminhoCurto(pasta));
    tituloPasta.title = pasta;
    cabecalho.append(tituloPasta);
    const assistirPasta = criar('button', 'btn pequeno', '▶ Assistir pasta');
    assistirPasta.onclick = () => abrirPlayer({ fila: itens.map((v) => v.caminho), titulo: nomePasta });
    const criarItem = criar('button', 'btn pequeno', '+ Criar item com a pasta');
    criarItem.onclick = () => {
      galeria.close();
      abrirFormulario(null, {
        titulo: tituloDoNome(nomePasta),
        tipo: itens.length > 1 ? 'anime' : 'filme',
        arquivos: itens.map((v) => v.caminho),
      });
    };
    const pastaPlaylist = criar('button', 'btn pequeno', '≡ Adicionar à playlist');
    pastaPlaylist.onclick = () => {
      // Vídeos que já são de uma obra entram como a obra inteira.
      const daPasta = itensDosVideos(itens.map((v) => v.caminho));
      const obrasDaPasta = [...new Set(daPasta.filter((i) => i.tipo === 'obra').map((i) => obraDoItem(i)?.titulo))];
      const soltos = daPasta.filter((i) => i.tipo === 'video').length;
      const partes = [];
      if (obrasDaPasta.length) partes.push(obrasDaPasta.map((t) => `“${t}”`).join(', '));
      if (soltos) partes.push(`${soltos} ${soltos === 1 ? 'vídeo avulso' : 'vídeos avulsos'}`);
      abrirAdicionarPlaylist(daPasta, `Da pasta “${nomePasta}”: ${partes.join(' e ')}.`);
    };
    cabecalho.append(assistirPasta, criarItem, pastaPlaylist);
    bloco.append(cabecalho);

    const ul = criar('ul', 'videos-galeria');
    for (const v of itens) {
      const li = criar('li');
      const tocar1 = criar('button', 'btn pequeno', '▶');
      tocar1.setAttribute('aria-label', 'Assistir ' + v.nome);
      tocar1.onclick = () => abrirPlayer({ fila: [v.caminho], titulo: v.nome });
      const duracao = Number(ler('duracao:' + v.caminho));
      const detalhes = formatarTamanho(v.tamanho) + (duracao ? ' · ' + formatarTempo(duracao) : '');
      li.append(tocar1, criarMiniatura(v.caminho), criar('span', 'nome-video', v.nome), criar('span', 'detalhe', detalhes));
      const m = vinculos.get(v.caminho);
      if (m) li.append(criar('span', 'etiqueta', `em: ${m.titulo}`));
      const paraPlaylist = criar('button', 'btn pequeno', '≡ +');
      paraPlaylist.title = 'Adicionar à playlist';
      paraPlaylist.setAttribute('aria-label', 'Adicionar ' + v.nome + ' à playlist');
      paraPlaylist.onclick = () => abrirAdicionarPlaylist([itemVideo(v.caminho)], `${v.nome} (vídeo avulso)`);
      li.append(paraPlaylist);
      ul.append(li);
    }
    bloco.append(ul);
    blocos.push(bloco);
  }
  caixa.replaceChildren(...blocos);
  if (!blocos.length) {
    const mensagem = disponiveis.length ? 'Nenhum vídeo encontrado com essa busca.' :
      temPastaDisponivel() ? 'Nenhum vídeo encontrado nas pastas escolhidas.' : 'Escolha as pastas de vídeos nas configurações.';
    caixa.append(criar('p', 'vazio', mensagem));
    if (!disponiveis.length) {
      const configurar = criar('button', 'btn', 'Escolher pastas de vídeos');
      configurar.onclick = abrirConfig;
      caixa.append(configurar);
    }
  }
}

async function abrirGaleria() {
  $('#galeria-busca').value = '';
  $('#galeria-lista').replaceChildren(criar('p', 'detalhe', 'Carregando vídeos...'));
  if (!galeria.open) galeria.showModal();
  await carregarVideos();
  renderizarGaleria();
}

$('#galeria-fechar').onclick = () => galeria.close();
$('#galeria-busca').addEventListener('input', aposDigitar(renderizarGaleria));

// ---------- Playlists ----------
// Uma playlist guarda "itens": obras da Biblioteca ({ tipo: 'obra', id }), como a "Minha lista"
// de um streaming, ou vídeos avulsos da Galeria ({ tipo: 'video', caminho }).

const dialogoPlaylists = $('#playlists');
let playlistAtualId = null;

const itemObra = (m) => ({ tipo: 'obra', id: m.id });
const itemVideo = (caminho) => ({ tipo: 'video', caminho });
const chaveItem = (item) => (item.tipo === 'obra' ? 'obra:' + item.id : 'video:' + item.caminho);
const obraDoItem = (item) => (item.tipo === 'obra' ? midias.find((m) => m.id === item.id) : null);
const contarItens = (n) => `${n} ${n === 1 ? 'item' : 'itens'}`;

// Itens que aparecem agora (some o que for hentai, quando ele está escondido).
function itemVisivel(item) {
  if (item.tipo === 'video') return !videoOculto(item.caminho);
  const m = obraDoItem(item);
  return !m || midiaVisivel(m);
}
const itensVisiveis = (p) => p.itens.filter(itemVisivel);

async function carregarPlaylists() {
  playlists = await api('GET', '/api/playlists');
  return playlists;
}

async function salvarPlaylist(p, mudancas) {
  // Usa sempre a versão mais recente (os botões podem ter uma cópia antiga da playlist).
  const atual = playlists.find((x) => x.id === p.id) ?? p;
  const atualizada = await api('PUT', '/api/playlists/' + encodeURIComponent(p.id), { ...atual, ...mudancas });
  const i = playlists.findIndex((x) => x.id === p.id);
  if (i !== -1) playlists[i] = atualizada;
  return atualizada;
}

async function criarPlaylist(nome, itensIniciais = []) {
  const nova = await api('POST', '/api/playlists', { nome, itens: itensIniciais });
  playlists.push(nova);
  return nova;
}

function miniCapa(m) {
  const capa = criar('span', 'mini-capa');
  capa.dataset.tipo = m?.tipo ?? '';
  capa.setAttribute('aria-hidden', 'true');
  capa.append(criar('span', '', m ? ICONES_TIPO[m.tipo] : '🎞️'));
  if (m?.capaUrl) {
    const img = criar('img');
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.remove();
    img.src = m.capaUrl;
    capa.append(img);
  }
  return capa;
}

function textoEpisodios(m) {
  const n = (m.arquivos ?? []).length;
  if (!n) return 'sem vídeos ligados';
  if (m.tipo === 'filme') return n === 1 ? 'filme' : `${n} vídeos`;
  return `${n} ${n === 1 ? 'episódio' : 'episódios'}`;
}

function nomeNovaPlaylist() {
  let n = playlists.length;
  while (playlists.some((p) => p.nome === 'Playlist ' + n)) n++;
  return 'Playlist ' + n;
}

const minhaLista = () => playlists.find((p) => p.fixa);
const naMinhaLista = (m) => Boolean(minhaLista()?.itens.some((i) => i.tipo === 'obra' && i.id === m.id));

// "＋ Minha lista" / "✓ Na minha lista": um clique põe ou tira a obra da lista fixa.
async function alternarMinhaLista(m) {
  if (!minhaLista()) {
    try { await carregarPlaylists(); } catch (err) { notificar(err.message); return; }
  }
  const p = minhaLista();
  if (!p) return;
  const tinha = naMinhaLista(m);
  const naObra = dialogoObra.contains(document.activeElement);
  await alterarItensPlaylist(p, (itens) => (tinha
    ? itens.filter((i) => !(i.tipo === 'obra' && i.id === m.id))
    : [...itens, itemObra(m)]));
  if (naObra && dialogoObra.open) $('#obra-botoes [data-foco="obra-lista"]')?.focus();
  if (naMinhaLista(m) === tinha) return; // não salvou (o erro já foi avisado)
  notificar(tinha ? `“${m.titulo}” saiu da Minha lista.` : `“${m.titulo}” entrou na Minha lista.`);
}

function botaoMinhaLista(m, classe) {
  const esta = naMinhaLista(m);
  const botao = criar('button', classe + (esta ? ' na-lista' : ''), esta ? '✓ Na minha lista' : '＋ Minha lista');
  botao.setAttribute('aria-pressed', String(esta));
  botao.title = esta ? 'Tirar da Minha lista' : 'Pôr na Minha lista';
  botao.onclick = () => alternarMinhaLista(m);
  return botao;
}

// Capa da playlist: as capas de até 4 obras dela, como nos apps de streaming.
function criarMosaico(p, classe = 'mosaico') {
  const mosaico = criar('div', classe);
  mosaico.setAttribute('aria-hidden', 'true');
  const capas = itensVisiveis(p).map(obraDoItem).filter((m) => m?.capaUrl).map((m) => m.capaUrl);
  const usadas = capas.length >= 4 ? capas.slice(0, 4) : capas.slice(0, 1);
  mosaico.dataset.n = String(usadas.length);
  if (!usadas.length) mosaico.append(criar('span', 'mosaico-icone', p.fixa ? '★' : '≡'));
  for (const url of usadas) mosaico.append(imagemCapa(url));
  return mosaico;
}

// Soma a duração conhecida dos vídeos (as que o app já mediu ao tocar ou ao fazer as miniaturas).
function duracaoPlaylist(p) {
  let total = 0;
  for (const item of itensVisiveis(p)) {
    const caminhos = item.tipo === 'video' ? [item.caminho] : obraDoItem(item)?.arquivos ?? [];
    for (const c of caminhos) total += Number(ler('duracao:' + c)) || 0;
  }
  return total;
}

function resumoPlaylist(p) {
  const n = itensVisiveis(p).length;
  if (!n) return 'Vazia';
  const duracao = duracaoPlaylist(p);
  return contarItens(n) + (duracao >= 60 ? ' · ' + formatarHoras(duracao) : '');
}

function textoProgressoObra(m) {
  if (m.tipo === 'filme') return m.status === 'concluido' ? '✓ Assistido' : m.arquivos?.length ? 'Filme' : 'Filme · sem vídeo ligado';
  const total = m.totalEpisodios ?? ((m.arquivos ?? []).length || '?');
  const vistos = m.episodioAtual ?? 0;
  if (m.status === 'concluido' || (m.totalEpisodios && vistos >= m.totalEpisodios)) return `✓ Concluído · ${total} episódios`;
  return `ep. ${vistos} de ${total}`;
}

// Tela inicial: um cartão grande por playlist (a "Minha lista" sempre primeiro).
function renderizarGradePlaylists() {
  const cartoes = playlists.map((p) => {
    const cartao = criar('article', 'playlist-cartao' + (p.fixa ? ' fixa' : ''));
    const capa = criar('div', 'playlist-capa');
    capa.append(criarMosaico(p));
    const abrir = criar('button', 'pl-abrir');
    abrir.setAttribute('aria-label', 'Abrir a playlist ' + p.nome);
    abrir.onclick = () => abrirPaginaPlaylist(p.id);
    capa.append(abrir);
    if (itensVisiveis(p).some(podeTocar)) {
      const play = criar('button', 'pl-tocar', '▶');
      play.setAttribute('aria-label', 'Tocar a playlist ' + p.nome);
      play.title = 'Tocar';
      play.onclick = () => tocarPlaylist(p);
      capa.append(play);
    }
    const nome = criar('button', 'titulo-link pl-nome', p.nome);
    nome.onclick = () => abrirPaginaPlaylist(p.id);
    cartao.append(capa, nome, criar('span', 'detalhe', resumoPlaylist(p)));
    return cartao;
  });
  const nova = criar('button', 'playlist-cartao nova');
  nova.dataset.foco = 'playlist-nova';
  nova.append(criar('span', 'playlist-capa nova-capa', '＋'), criar('span', 'pl-nome', 'Nova playlist'));
  nova.onclick = criarNovaPlaylist;
  $('#playlists-grade').replaceChildren(...cartoes, nova);
}

function abrirPaginaPlaylist(id) {
  playlistAtualId = id;
  fecharMenuPlaylist();
  $('#playlist-adicionar').hidden = true;
  $('#playlist-adicionar-btn').setAttribute('aria-expanded', 'false');
  $('#playlist-busca').value = '';
  renderizarPlaylists();
  dialogoPlaylists.scrollTop = 0;
  $('#playlist-tocar').focus();
}

function voltarParaPlaylists() {
  const id = playlistAtualId;
  playlistAtualId = null;
  fecharMenuPlaylist();
  renderizarPlaylists();
  const abrir = [...$('#playlists-grade').querySelectorAll('.pl-abrir')][playlists.findIndex((p) => p.id === id)];
  (abrir ?? $('#playlists-grade').querySelector('button'))?.focus();
}

let arrastando = null; // chave do item que está sendo arrastado

function renderizarPlaylistAtual() {
  const p = playlists.find((x) => x.id === playlistAtualId);
  $('#playlists-inicio').hidden = Boolean(p);
  $('#playlist-pagina').hidden = !p;
  if (!p) return;

  $('#playlist-mosaico').replaceWith(Object.assign(criarMosaico(p, 'mosaico grande'), { id: 'playlist-mosaico' }));
  const primeiraCapa = itensVisiveis(p).map(obraDoItem).find((m) => m?.capaUrl)?.capaUrl;
  $('#playlist-fundo').replaceChildren(...(primeiraCapa ? [imagemCapa(primeiraCapa)] : []));

  const nome = $('#playlist-nome');
  if (document.activeElement !== nome) nome.value = p.nome;
  nome.readOnly = Boolean(p.fixa);
  $('#playlist-mais').parentElement.hidden = Boolean(p.fixa);
  const existentes = new Set(videos.map((v) => v.caminho));
  const visiveis = itensVisiveis(p);
  $('#playlist-resumo').textContent = visiveis.length ? resumoPlaylist(p)
    : p.fixa ? 'Vazia. Use o botão "＋ Minha lista" nas obras da Biblioteca, ou "＋ Adicionar obras" aqui.'
      : 'Vazia. Clique em "＋ Adicionar obras" para escolher o que entra nela.';
  const tocaveis = visiveis.filter(podeTocar).length;
  $('#playlist-tocar').disabled = !tocaveis;
  $('#playlist-aleatorio').disabled = tocaveis < 2;
  document.querySelector('.dica-arrastar').hidden = visiveis.length < 2;

  // Itens da playlist: arraste para mudar a ordem; tocar e tirar aparecem ao passar o mouse.
  $('#playlist-videos').replaceChildren(...p.itens.map((item, i) => {
    if (!itemVisivel(item)) return null; // conteúdo adulto escondido
    const m = obraDoItem(item);
    const chave = chaveItem(item);
    const titulo = m?.titulo ?? (item.tipo === 'video' ? nomeArquivo(item.caminho) : 'Obra removida da Biblioteca');
    const li = criar('li', 'playlist-linha');
    li.dataset.chave = chave;
    if (m) li.dataset.tipo = m.tipo;
    li.draggable = true;
    li.tabIndex = 0;
    li.setAttribute('aria-label', `${titulo}, posição ${i + 1}. Alt + seta para cima ou para baixo muda a ordem.`);

    const textos = criar('span', 'linha-textos');
    if (m) {
      const link = criar('button', 'titulo-link', titulo);
      link.onclick = () => abrirObra(m);
      textos.append(link, criar('span', 'detalhe', textoProgressoObra(m)));
    } else if (item.tipo === 'video') {
      const nomeVideo = criar('strong', '', titulo);
      nomeVideo.title = item.caminho;
      textos.append(nomeVideo, criar('span', existentes.has(item.caminho) ? 'detalhe' : 'erro detalhe',
        existentes.has(item.caminho) ? 'vídeo avulso' : 'vídeo avulso · não encontrado'));
    } else {
      textos.append(criar('strong', '', titulo));
    }

    const tocarDaqui = criar('button', 'btn pequeno', '▶');
    tocarDaqui.setAttribute('aria-label', 'Tocar a partir de ' + titulo);
    tocarDaqui.title = 'Tocar a partir daqui';
    tocarDaqui.disabled = !podeTocar(item);
    tocarDaqui.onclick = () => tocarPlaylist(p, i);
    const tirar = criar('button', 'btn pequeno perigo', '✕');
    tirar.setAttribute('aria-label', 'Tirar ' + titulo + ' da playlist');
    tirar.title = 'Tirar da playlist';
    tirar.onclick = () => alterarItensPlaylist(p, (itens) => itens.filter((x) => chaveItem(x) !== chave));
    const acoes = criar('span', 'linha-acoes');
    acoes.append(tocarDaqui, tirar);

    const alca = criar('span', 'alca', '⠿');
    alca.setAttribute('aria-hidden', 'true');
    li.append(alca, criar('span', 'numero', String(i + 1)), miniCapa(m), textos, acoes);

    li.addEventListener('keydown', (evento) => {
      if (evento.target !== li || !evento.altKey || !['ArrowUp', 'ArrowDown'].includes(evento.key)) return;
      evento.preventDefault();
      moverNaPlaylist(p, item, evento.key === 'ArrowUp' ? -1 : 1);
    });
    li.addEventListener('dragstart', (evento) => {
      arrastando = chave;
      evento.dataTransfer.effectAllowed = 'move';
      evento.dataTransfer.setData('text/plain', titulo);
      li.classList.add('arrastando');
    });
    li.addEventListener('dragend', () => {
      arrastando = null;
      li.classList.remove('arrastando');
      for (const x of document.querySelectorAll('.playlist-linha.antes, .playlist-linha.depois')) x.classList.remove('antes', 'depois');
    });
    li.addEventListener('dragover', (evento) => {
      if (!arrastando || arrastando === chave) return;
      evento.preventDefault();
      const caixa = li.getBoundingClientRect();
      const depois = evento.clientY > caixa.top + caixa.height / 2;
      li.classList.toggle('depois', depois);
      li.classList.toggle('antes', !depois);
    });
    li.addEventListener('dragleave', () => li.classList.remove('antes', 'depois'));
    li.addEventListener('drop', (evento) => {
      if (!arrastando || arrastando === chave) return;
      evento.preventDefault();
      const depois = li.classList.contains('depois');
      li.classList.remove('antes', 'depois');
      const movido = arrastando;
      alterarItensPlaylist(p, (lista) => {
        const de = lista.findIndex((x) => chaveItem(x) === movido);
        if (de === -1) return lista;
        const [tirado] = lista.splice(de, 1);
        let para = lista.findIndex((x) => chaveItem(x) === chave);
        if (para === -1) return [...lista, tirado];
        if (depois) para++;
        lista.splice(para, 0, tirado);
        return lista;
      });
    });
    return li;
  }).filter(Boolean));

  if (!$('#playlist-adicionar').hidden) renderizarAdicionarObras(p);
}

// "＋ Adicionar obras": as capas da Biblioteca numa grade; clicar põe ou tira da playlist.
function renderizarAdicionarObras(p) {
  const termo = normalizar($('#playlist-busca').value.trim());
  const naPlaylist = new Set(p.itens.map(chaveItem));
  const obras = midiasVisiveis()
    .filter((m) => !termo || normalizar(m.titulo).includes(termo))
    .sort((a, b) => ordemNatural(a.titulo, b.titulo));
  const grade = $('#playlist-obras');
  grade.replaceChildren(...obras.map((m) => {
    const esta = naPlaylist.has(chaveItem(itemObra(m)));
    const botao = criar('button', 'adicionar-obra' + (esta ? ' escolhida' : ''));
    botao.dataset.tipo = m.tipo;
    botao.dataset.foco = 'adicionar:' + m.id;
    botao.setAttribute('aria-pressed', String(esta));
    botao.setAttribute('aria-label', (esta ? 'Tirar ' : 'Adicionar ') + m.titulo + (esta ? ' da playlist' : ' à playlist'));
    const capa = criar('span', 'adicionar-capa');
    capa.append(criar('span', 'capa-icone', ICONES_TIPO[m.tipo]));
    if (m.capaUrl) capa.append(imagemCapa(m.capaUrl));
    capa.append(criar('span', 'adicionar-marca', esta ? '✓' : '＋'));
    botao.append(capa, criar('span', 'adicionar-titulo', m.titulo));
    botao.onclick = () => alterarItensPlaylist(p, (itens) => (esta
      ? itens.filter((x) => chaveItem(x) !== chaveItem(itemObra(m)))
      : [...itens, itemObra(m)]));
    return botao;
  }));
  if (!obras.length) {
    grade.append(criar('p', 'detalhe', termo ? 'Nenhuma obra com esse nome.' : 'Sua Biblioteca ainda não tem obras.'));
  }

  // Vídeos avulsos (que não são de nenhuma obra) que ainda não estão na playlist.
  const deObras = new Set(midias.flatMap((m) => m.arquivos ?? []));
  const disponiveis = videosVisiveis()
    .filter((v) => !deObras.has(v.caminho) && !naPlaylist.has(chaveItem(itemVideo(v.caminho)))
      && (!termo || normalizar(caminhoCurto(v.caminho)).includes(termo)));
  const ul = $('#playlist-disponiveis');
  ul.replaceChildren(...disponiveis.slice(0, 300).map((v) => {
    const li = criar('li');
    const adicionar = criar('button', 'btn pequeno', '＋');
    adicionar.setAttribute('aria-label', 'Adicionar ' + v.nome + ' à playlist');
    adicionar.onclick = () => alterarItensPlaylist(p, (itens) => [...itens, itemVideo(v.caminho)]);
    const nomeVideo = criar('span', 'nome-video', caminhoCurto(v.caminho));
    nomeVideo.title = v.caminho;
    li.append(adicionar, nomeVideo, criar('span', 'detalhe', formatarTamanho(v.tamanho)));
    return li;
  }));
  if (!disponiveis.length) {
    ul.append(criar('li', 'detalhe', videos.length ? 'Nenhum outro vídeo encontrado.' : 'Nenhum vídeo encontrado. Escolha as pastas de vídeos nas Configurações.'));
  }
}

function renderizarPlaylists() {
  // Guarda o foco para devolvê-lo ao mesmo botão depois de redesenhar.
  const ativo = document.activeElement;
  const foco = dialogoPlaylists.contains(ativo)
    ? ativo.dataset?.foco ?? (ativo.classList?.contains('playlist-linha') ? 'linha:' + ativo.dataset.chave : null) : null;
  renderizarGradePlaylists();
  renderizarPlaylistAtual();
  if (foco && !ativo.isConnected) {
    const alvo = foco.startsWith('linha:')
      ? dialogoPlaylists.querySelector(`.playlist-linha[data-chave="${CSS.escape(foco.slice(6))}"]`)
      : dialogoPlaylists.querySelector(`[data-foco="${CSS.escape(foco)}"]`);
    alvo?.focus();
  }
}

// As mudanças na playlist são salvas uma de cada vez, sempre em cima da versão mais nova.
// Assim, vários cliques rápidos (adicionar, tirar, mover) não se atropelam.
let filaPlaylists = Promise.resolve();
function alterarItensPlaylist(p, transformar) {
  filaPlaylists = filaPlaylists.then(async () => {
    const atual = playlists.find((x) => x.id === p.id);
    if (!atual) return;
    try {
      await salvarPlaylist(atual, { itens: transformar([...atual.itens]) });
    } catch (err) {
      notificar('Não foi possível salvar a playlist: ' + err.message);
    }
    if (dialogoPlaylists.open) renderizarPlaylists();
    if (atual.fixa) { // os botões "Minha lista" da Biblioteca e da página da obra
      renderizar();
      if (dialogoObra.open) renderizarObra();
    }
  });
  return filaPlaylists;
}

function moverNaPlaylist(p, item, direcao) {
  alterarItensPlaylist(p, (lista) => {
    const i = lista.findIndex((x) => chaveItem(x) === chaveItem(item));
    // Pula itens escondidos, para mover em relação ao vizinho que aparece na tela.
    let j = i + direcao;
    while (j >= 0 && j < lista.length && !itemVisivel(lista[j])) j += direcao;
    if (i === -1 || j < 0 || j >= lista.length) return lista;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    return lista;
  });
}

// Um item só toca se tiver vídeo: obra com vídeos ligados ou vídeo avulso.
function podeTocar(item) {
  if (item.tipo === 'video') return true;
  return Boolean(obraDoItem(item)?.arquivos?.length);
}

// Toca a playlist item por item. Cada obra abre como no botão "Assistir" da Biblioteca
// (continuando de onde parou); quando a obra acaba, vai para a próxima.
// No modo aleatório, a ordem das obras é sorteada (os episódios de cada obra seguem em ordem).
function tocarPlaylist(p, inicio = null, { aleatorio = false } = {}) {
  const fila = p.itens.map((item, i) => ({ item, i })).filter(({ item }) => itemVisivel(item) && podeTocar(item));
  if (aleatorio) {
    for (let k = fila.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [fila[k], fila[j]] = [fila[j], fila[k]];
    }
  }
  const posicao = inicio === null ? 0 : fila.findIndex(({ i }) => i === inicio);
  if (posicao === -1 || !fila.length) return;
  dialogoPlaylists.close();

  // A primeira obra abre na lista de episódios; as seguintes já começam a tocar sozinhas.
  const abrirPosicao = (k, automatico = false) => {
    const { item } = fila[k];
    const proximo = k + 1 < fila.length ? () => abrirPosicao(k + 1, true) : null;
    const prefixo = `${p.nome}${aleatorio ? ' 🔀' : ''} (${k + 1}/${fila.length}) · `;
    if (item.tipo === 'obra') abrirPlayerItem(obraDoItem(item), { aoTerminar: proximo, prefixo });
    else abrirPlayer({ fila: [item.caminho], titulo: prefixo + nomeArquivo(item.caminho), aoTerminar: proximo });
    if (automatico && tocando?.escolhendo) tocar(tocando.indice);
  };
  abrirPosicao(posicao);
}

async function abrirPlaylists(selecionar = null) {
  try {
    await Promise.all([carregarPlaylists(), carregarVideos()]);
  } catch (err) {
    notificar('Não foi possível carregar as playlists: ' + err.message);
    return;
  }
  playlistAtualId = selecionar && playlists.some((p) => p.id === selecionar) ? selecionar : null;
  $('#playlist-busca').value = '';
  $('#playlist-adicionar').hidden = true;
  fecharMenuPlaylist();
  renderizarPlaylists();
  if (!dialogoPlaylists.open) dialogoPlaylists.showModal();
}

async function criarNovaPlaylist() {
  try {
    const nova = await criarPlaylist(nomeNovaPlaylist());
    abrirPaginaPlaylist(nova.id);
    $('#playlist-nome').select();
  } catch (err) {
    notificar(err.message);
  }
}

// Renomeia ao sair do campo ou apertar Enter.
async function renomearPlaylist() {
  const p = playlists.find((x) => x.id === playlistAtualId);
  const campo = $('#playlist-nome');
  const nome = campo.value.trim();
  if (!p || p.fixa || nome === p.nome) return;
  if (!nome) { campo.value = p.nome; return; }
  try {
    await salvarPlaylist(p, { nome });
    renderizarGradePlaylists();
  } catch (err) {
    notificar(err.message);
    campo.value = p.nome;
  }
}
$('#playlist-nome').addEventListener('change', renomearPlaylist);
$('#playlist-nome').addEventListener('keydown', (evento) => {
  if (evento.key === 'Enter') { evento.preventDefault(); evento.target.blur(); }
});
$('#playlist-busca').addEventListener('input', aposDigitar(() => {
  const p = playlists.find((x) => x.id === playlistAtualId);
  if (p) renderizarAdicionarObras(p);
}));
$('#playlist-voltar').onclick = voltarParaPlaylists;
$('#playlist-tocar').onclick = () => {
  const p = playlists.find((x) => x.id === playlistAtualId);
  if (p) tocarPlaylist(p);
};
$('#playlist-aleatorio').onclick = () => {
  const p = playlists.find((x) => x.id === playlistAtualId);
  if (p) tocarPlaylist(p, null, { aleatorio: true });
};
$('#playlist-adicionar-btn').onclick = () => {
  const painel = $('#playlist-adicionar');
  painel.hidden = !painel.hidden;
  $('#playlist-adicionar-btn').setAttribute('aria-expanded', String(!painel.hidden));
  if (!painel.hidden) {
    const p = playlists.find((x) => x.id === playlistAtualId);
    if (p) renderizarAdicionarObras(p);
    $('#playlist-busca').focus();
  }
};

// Menu "⋯" (renomear e excluir).
function fecharMenuPlaylist() {
  $('#playlist-menu').hidden = true;
  $('#playlist-mais').setAttribute('aria-expanded', 'false');
}
$('#playlist-mais').onclick = () => {
  const abrir = $('#playlist-menu').hidden;
  $('#playlist-menu').hidden = !abrir;
  $('#playlist-mais').setAttribute('aria-expanded', String(abrir));
  if (abrir) $('#playlist-renomear').focus();
};
dialogoPlaylists.addEventListener('click', (evento) => {
  if (!evento.target.closest('.menu-mais')) fecharMenuPlaylist();
});
$('#playlist-menu').addEventListener('keydown', (evento) => {
  if (evento.key !== 'Escape') return;
  evento.preventDefault(); // fecha só o menu, não a janela
  fecharMenuPlaylist();
  $('#playlist-mais').focus();
});
$('#playlist-renomear').onclick = () => {
  fecharMenuPlaylist();
  $('#playlist-nome').focus();
  $('#playlist-nome').select();
};
$('#playlist-excluir').onclick = async () => {
  fecharMenuPlaylist();
  const p = playlists.find((x) => x.id === playlistAtualId);
  if (!p || p.fixa) return;
  const ok = await confirmar({
    titulo: 'Excluir playlist',
    texto: 'Excluir a playlist “' + p.nome + '”?',
    detalhe: 'Só a playlist é apagada. As obras continuam na Biblioteca e os vídeos continuam no PC.',
    botao: 'Excluir',
  });
  if (!ok) return;
  try {
    await api('DELETE', '/api/playlists/' + encodeURIComponent(p.id));
    playlists = playlists.filter((x) => x.id !== p.id);
    playlistAtualId = null;
    renderizarPlaylists();
    $('#playlists-grade').querySelector('button')?.focus();
    notificar('Playlist excluída.');
  } catch (err) {
    notificar(err.message);
  }
};
$('#playlists-fechar').onclick = () => dialogoPlaylists.close();

// "Adicionar à playlist" (cartão da Biblioteca e Galeria): escolhe uma playlist existente ou cria uma nova.
const dialogoAddPlaylist = $('#add-playlist');
const formAddPlaylist = $('#form-add-playlist');
let itensParaAdicionar = [];

// Vídeos que pertencem a uma obra entram como a obra inteira; os outros, como vídeos avulsos.
function itensDosVideos(caminhos) {
  const itens = [];
  for (const caminho of caminhos) {
    const m = midias.find((x) => (x.arquivos ?? []).includes(caminho));
    itens.push(m ? itemObra(m) : itemVideo(caminho));
  }
  return itens;
}

async function abrirAdicionarPlaylist(itens, descricao) {
  try { await carregarPlaylists(); } catch (err) { notificar(err.message); return; }
  itensParaAdicionar = itens;
  $('#add-playlist-texto').textContent = descricao;
  $('#erro-add-playlist').hidden = true;
  const select = formAddPlaylist.playlist;
  select.replaceChildren(
    ...playlists.map((p) => new Option(`${p.nome} (${itensVisiveis(p).length})`, p.id)),
    new Option('＋ Nova playlist…', ''),
  );
  select.value = playlists[0]?.id ?? '';
  formAddPlaylist.nome.value = '';
  atualizarCampoNomeNova();
  dialogoAddPlaylist.showModal();
}

function atualizarCampoNomeNova() {
  const nova = formAddPlaylist.playlist.value === '';
  $('#add-playlist-nome-rotulo').hidden = !nova;
  formAddPlaylist.nome.required = nova;
}

formAddPlaylist.playlist.addEventListener('change', atualizarCampoNomeNova);
$('#add-playlist-cancelar').onclick = () => dialogoAddPlaylist.close();
formAddPlaylist.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  try {
    let p = playlists.find((x) => x.id === formAddPlaylist.playlist.value);
    if (!p) p = await criarPlaylist(formAddPlaylist.nome.value.trim(), []);
    const jaTem = new Set(p.itens.map(chaveItem));
    const novos = [];
    for (const item of itensParaAdicionar) {
      if (jaTem.has(chaveItem(item))) continue;
      jaTem.add(chaveItem(item));
      novos.push(item);
    }
    await salvarPlaylist(p, { itens: [...p.itens, ...novos] });
    dialogoAddPlaylist.close();
    if (p.fixa) {
      renderizar();
      if (dialogoObra.open) renderizarObra();
    }
    notificar(novos.length
      ? `${contarItens(novos.length)} ${novos.length === 1 ? 'adicionado' : 'adicionados'} à playlist “${p.nome}”.`
      : `Isso já estava na playlist “${p.nome}”.`);
  } catch (err) {
    $('#erro-add-playlist').textContent = err.message;
    $('#erro-add-playlist').hidden = false;
  }
});

// ---------- Configurações ----------

const dialogoConfig = $('#config');
const formConfigPasta = $('#form-config-pasta');
let pastasMudaram = false;

function mostrarErroConfig(mensagem) {
  $('#erro-config').textContent = mensagem;
  $('#erro-config').hidden = !mensagem;
}

// Salva as configurações no servidor (cada mudança é salva na hora, sem botão "Salvar").
async function salvarConfig(mudancas) {
  mostrarErroConfig('');
  try {
    aplicarConfig(await api('PUT', '/api/config', mudancas));
    if (mudancas.pastas) pastasMudaram = true;
    renderizarConfig();
    return true;
  } catch (err) {
    mostrarErroConfig(err.message);
    return false;
  }
}

const caminhosPastas = () => (config?.pastas ?? []).map((p) => p.caminho);
const caminhosWallpapers = () => (config?.pastasWallpapers ?? []).map((p) => p.caminho);

function renderizarConfig() {
  const ul = $('#config-pastas');
  const pastas = config?.pastas ?? [];
  ul.replaceChildren(...pastas.map((p) => {
    const li = criar('li');
    li.append(criar('span', 'nome-video', p.caminho));
    if (!p.existe) li.append(criar('span', 'erro detalhe', '(não encontrada, talvez num HD desligado)'));
    const tirar = criar('button', 'btn pequeno perigo', '✕ Tirar');
    tirar.type = 'button';
    tirar.setAttribute('aria-label', 'Tirar a pasta ' + p.caminho);
    tirar.onclick = () => salvarConfig({ pastas: caminhosPastas().filter((c) => c !== p.caminho) });
    li.append(tirar);
    return li;
  }));
  if (!pastas.length) ul.append(criar('li', 'detalhe', 'Nenhuma pasta escolhida ainda. Use o botão abaixo para procurar.'));

  // Pastas de wallpapers
  const pastasWp = config?.pastasWallpapers ?? [];
  const ulWp = $('#config-pastas-wallpapers');
  ulWp.replaceChildren(...pastasWp.map((p) => {
    const li = criar('li');
    li.append(criar('span', 'nome-video', p.caminho));
    if (!p.existe) li.append(criar('span', 'erro detalhe', '(não encontrada, talvez num HD desligado)'));
    const tirar = criar('button', 'btn pequeno perigo', '✕ Tirar');
    tirar.type = 'button';
    tirar.setAttribute('aria-label', 'Tirar a pasta de wallpapers ' + p.caminho);
    tirar.onclick = () => salvarConfig({ pastasWallpapers: caminhosWallpapers().filter((c) => c !== p.caminho) });
    li.append(tirar);
    return li;
  }));
  if (!pastasWp.length) ulWp.append(criar('li', 'detalhe', 'Nenhuma pasta de wallpapers ainda.'));
  const imagens = config?.pastaImagens;
  $('#config-usar-imagens').hidden = !imagens || caminhosWallpapers().includes(imagens);
  $('#config-mostrar-hentai').checked = mostrandoHentai();
}

async function abrirConfig() {
  mostrarErroConfig('');
  pastasMudaram = false;
  $('#config-sugestoes').hidden = true;
  try { aplicarConfig(await api('GET', '/api/config')); } catch { /* usa o que tiver */ }
  renderizarConfig();
  dialogoConfig.showModal();
}

formConfigPasta.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const pasta = formConfigPasta.pasta.value.trim();
  if (await salvarConfig({ pastas: [...caminhosPastas(), pasta] })) {
    formConfigPasta.reset();
    notificar('Pasta adicionada.');
  }
});

$('#config-procurar').onclick = async () => {
  const botao = $('#config-procurar');
  botao.disabled = true;
  $('#config-procurando').hidden = false;
  $('#config-sugestoes').hidden = true;
  mostrarErroConfig('');
  try {
    const resultado = await api('POST', '/api/procurar-pastas');
    const jaTem = new Set(caminhosPastas());
    const novas = resultado.pastas.filter((s) => !jaTem.has(s.caminho)
      && !caminhosPastas().some((c) => s.caminho.toLowerCase().startsWith(c.toLowerCase().replace(/[\\/]+$/, '') + '\\')));
    const total = resultado.pastas.reduce((soma, s) => soma + s.quantidade, 0);
    $('#config-sugestoes-resumo').textContent = !resultado.pastas.length
      ? 'Não encontrei vídeos no PC (fora das pastas do sistema).'
      : !novas.length
        ? `Encontrei ${total} vídeo(s), e todas as pastas já estão na sua lista.`
        : `Encontrei vídeos em ${novas.length} pasta(s) que ainda não estão na lista. Desmarque as que não quiser:`
          + (resultado.completo ? '' : ' (a busca parou no tempo limite; alguns discos podem não ter sido vistos por inteiro)');
    $('#config-sugestoes-lista').replaceChildren(...novas.map((s) => {
      const li = criar('li');
      const rotulo = criar('label', 'config-opcao');
      const marcar = document.createElement('input');
      marcar.type = 'checkbox';
      marcar.checked = true;
      marcar.value = s.caminho;
      rotulo.append(marcar, criar('span', 'nome-video', s.caminho),
        criar('span', 'detalhe', `${s.quantidade} ${s.quantidade === 1 ? 'vídeo' : 'vídeos'}`));
      li.append(rotulo);
      return li;
    }));
    $('#config-adicionar-sugestoes').hidden = !novas.length;
    $('#config-sugestoes').hidden = false;
  } catch (err) {
    mostrarErroConfig('Não foi possível procurar: ' + err.message);
  } finally {
    botao.disabled = false;
    $('#config-procurando').hidden = true;
  }
};

$('#config-adicionar-sugestoes').onclick = async () => {
  const marcadas = [...$('#config-sugestoes-lista').querySelectorAll('input:checked')].map((i) => i.value);
  if (!marcadas.length) return mostrarErroConfig('Marque pelo menos uma pasta.');
  if (await salvarConfig({ pastas: [...caminhosPastas(), ...marcadas] })) {
    $('#config-sugestoes').hidden = true;
    notificar(`${marcadas.length} pasta(s) adicionada(s).`);
  }
};

$('#form-config-wallpaper').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const campo = evento.target.pasta;
  if (await salvarConfig({ pastasWallpapers: [...caminhosWallpapers(), campo.value.trim()] })) {
    evento.target.reset();
    notificar('Pasta de wallpapers adicionada.');
  }
});
$('#config-usar-imagens').onclick = async () => {
  if (await salvarConfig({ pastasWallpapers: [...caminhosWallpapers(), config.pastaImagens] })) {
    notificar('Pasta Imagens adicionada.');
  }
};
$('#config-mostrar-hentai').addEventListener('change', (evento) => mudarMostrarHentai(evento.target.checked));
$('#config-fechar').onclick = () => dialogoConfig.close();
dialogoConfig.addEventListener('close', async () => {
  if (dialogoWallpapers.open) carregarWallpapers(); // as pastas podem ter mudado
  if (!pastasMudaram) return;
  pastasMudaram = false;
  await carregarVideos();
  if (galeria.open) renderizarGaleria();
});

// ---------- Mostrar / esconder hentai (opção nas Configurações) ----------

function atualizarBotaoHentai() {
  const mostrar = mostrandoHentai();
  // Some também das opções de tipo (filtro e formulário).
  for (const opcao of document.querySelectorAll('#filtro-tipo option[value="hentai"], #filtro-tipo option[value="nsfw"], #formulario select[name="tipo"] option[value="hentai"], #formulario select[name="tipo"] option[value="nsfw"]')) {
    opcao.hidden = !mostrar;
    opcao.disabled = !mostrar;
  }
  if (!mostrar && ehAdulto(filtroTipo.value)) filtroTipo.value = '';
}

async function mudarMostrarHentai(mostrar) {
  const anterior = config?.mostrarHentai;
  if (config) config.mostrarHentai = mostrar; // muda na hora; desfaz se não conseguir salvar
  atualizarTudoHentai();
  try {
    aplicarConfig(await api('PUT', '/api/config', { mostrarHentai: mostrar }));
  } catch (err) {
    if (config) config.mostrarHentai = anterior;
    notificar('Não foi possível salvar: ' + err.message);
  }
  atualizarTudoHentai();
}

function atualizarTudoHentai() {
  atualizarBotaoHentai();
  renderizar();
  if (dialogoConfig.open) renderizarConfig();
  if (galeria.open) renderizarGaleria();
  if (dialogoPlaylists.open) renderizarPlaylists();
  if (dialogoEstatisticas.open) abrirEstatisticas();
  if (dialogoWallpapers.open) renderizarWallpapers();
  if (dialogoVerWallpaper.open) dialogoVerWallpaper.close();
}

// ---------- Página da obra ----------

const dialogoObra = $('#obra');
let obraAbertaId = null;
const atualizarObraDepois = aposDigitar(() => { if (dialogoObra.open) renderizarObra(); }, 200);

function abrirObra(m) {
  obraAbertaId = m.id;
  $('#obra-anotacao').value = m.anotacao ?? '';
  $('#obra-anotacao-status').textContent = '';
  renderizarObra();
  if (!dialogoObra.open) dialogoObra.showModal();
  dialogoObra.scrollTop = 0;
}

function renderizarObra() {
  const m = midias.find((x) => x.id === obraAbertaId);
  if (!m || !midiaVisivel(m)) {
    if (dialogoObra.open) dialogoObra.close();
    return;
  }
  dialogoObra.dataset.tipo = m.tipo;
  dialogoObra.querySelector('.obra-fundo').replaceChildren(...(m.capaUrl ? [imagemCapa(m.capaUrl)] : []));
  const icone = criar('span', 'capa-icone', ICONES_TIPO[m.tipo]);
  $('#obra-capa').replaceChildren(icone, ...(m.capaUrl ? [imagemCapa(m.capaUrl)] : []));
  $('#obra-titulo').textContent = m.titulo;

  const etiquetas = [
    criar('span', `etiqueta tipo-${m.tipo}`, NOMES_TIPO[m.tipo]),
    criar('span', `etiqueta st-${m.status}`, statusIcones[m.status] + ' ' + NOMES_STATUS[m.status]),
  ];
  const nota = criar('span', m.nota ? 'nota' : 'etiqueta', m.nota ? '★ ' + m.nota + '/100' : 'Sem nota');
  if (m.nota) nota.style.backgroundColor = 'hsl(' + Math.round(m.nota * 1.2) + ' 66% 76%)';
  etiquetas.push(nota);
  $('#obra-etiquetas').replaceChildren(...etiquetas);
  $('#obra-generos').replaceChildren(...(m.generos ?? []).map((g) => criar('span', 'etiqueta genero', g)));

  const fila = [...(m.arquivos ?? [])].sort(ordemNatural);
  const vistos = m.episodioAtual ?? 0;
  const total = m.totalEpisodios ?? (fila.length || null);
  const barra = $('#obra-progresso');
  if (m.tipo === 'filme') {
    $('#obra-progresso-texto').textContent = m.status === 'concluido' ? '✓ Já assistido' : '';
    barra.hidden = true;
  } else {
    $('#obra-progresso-texto').textContent = total ? `${vistos} de ${total} episódios vistos` : `${vistos} episódio(s) visto(s)`;
    barra.hidden = !total;
    barra.firstElementChild.style.width = progresso(m) * 100 + '%';
  }

  // Botões
  const botoes = [];
  if (fila.length) {
    const continuar = criar('button', 'btn primario', rotuloContinuar(m));
    continuar.onclick = () => continuarItem(m);
    botoes.push(continuar);
  }
  if (m.tipo !== 'filme' && m.status !== 'concluido' && (m.totalEpisodios === null || vistos < m.totalEpisodios)) {
    const mais = criar('button', 'btn', '+1 ep');
    mais.title = 'Marcar próximo episódio como visto';
    mais.onclick = () => avancarEpisodio(m);
    botoes.push(mais);
  }
  const minha = botaoMinhaLista(m, 'btn');
  minha.dataset.foco = 'obra-lista';
  const paraPlaylist = criar('button', 'btn', '≡ Playlist');
  paraPlaylist.onclick = () => abrirAdicionarPlaylist([itemObra(m)], m.titulo);
  const editar = criar('button', 'btn', 'Editar');
  editar.onclick = () => abrirFormulario(m);
  const remover = criar('button', 'btn perigo', 'Remover');
  remover.onclick = () => removerItem(m);
  botoes.push(minha, paraPlaylist, editar, remover);
  $('#obra-botoes').replaceChildren(...botoes);

  // Episódios
  const sugerido = proximoEpisodio(m).indice;
  $('#obra-episodios-titulo').textContent = m.tipo === 'filme'
    ? (fila.length > 1 ? `Vídeos (${fila.length})` : 'Vídeo')
    : `Episódios (${fila.length})`;
  const existentes = new Set(videos.map((v) => v.caminho));
  const lista = $('#obra-episodios');
  if (!fila.length) {
    lista.replaceChildren(criar('li', 'detalhe', 'Nenhum vídeo ligado a esta obra. Clique em "Editar" e marque os vídeos do PC.'));
    return;
  }
  lista.replaceChildren(...fila.map((caminho, i) => {
    const li = criar('li');
    const visto = m.tipo === 'filme' ? m.status === 'concluido' : i < vistos;
    if (visto) li.classList.add('visto');
    if (i === sugerido && m.status !== 'concluido') li.classList.add('sugerido');
    const tocarEp = criar('button', 'btn pequeno ep-tocar', '▶');
    tocarEp.setAttribute('aria-label', 'Assistir ' + nomeArquivo(caminho));
    tocarEp.onclick = () => continuarItem(m, i);
    const numero = criar('span', 'numero', String(i + 1));
    const nome = criar('span', 'nome-video', nomeArquivo(caminho));
    nome.title = caminho;
    const duracao = Number(ler('duracao:' + caminho)) || 0;
    if (!duracao) pedirSonda(caminho, { aoTerminar: atualizarObraDepois });
    const parou = posicaoSalva(caminho);
    let estado = '';
    if (visto) estado = '✓ Visto';
    else if (parou > 5) estado = `Parou em ${formatarTempo(parou)}` + (duracao ? ` de ${formatarTempo(duracao)}` : '');
    else if (duracao) estado = formatarTempo(duracao);
    if (videos.length && !existentes.has(caminho)) estado = 'Arquivo não encontrado';
    const textos = criar('span', 'ep-textos');
    textos.append(nome, criar('span', 'detalhe', estado));
    if (!visto && parou > 5 && duracao) {
      const mini = criar('div', 'progresso');
      const cheio = criar('div');
      cheio.style.width = Math.min(100, (parou / duracao) * 100) + '%';
      mini.append(cheio);
      textos.append(mini);
    }
    li.append(numero, tocarEp, textos);
    if (m.tipo !== 'filme') {
      const marcar = criar('button', 'btn pequeno', visto ? 'Desmarcar' : '✓ Visto');
      marcar.title = visto ? 'Marcar este e os seguintes como não vistos' : 'Marcar até este episódio como visto';
      marcar.onclick = () => marcarVistoAte(m, i, !visto);
      li.append(marcar);
    }
    return li;
  }));
}

async function marcarVistoAte(m, indice, visto) {
  try {
    await atualizarItem(m, (atual) => {
      if (visto) return { ...mudancasAoAssistir(atual, indice + 1), episodioAtual: indice + 1 };
      return { episodioAtual: indice, status: atual.status === 'concluido' ? 'assistindo' : atual.status };
    });
  } catch (err) {
    notificar('Erro ao atualizar: ' + err.message);
  }
}

$('#obra-fechar').onclick = () => dialogoObra.close();
dialogoObra.addEventListener('close', () => { obraAbertaId = null; });
$('#obra-anotacao').addEventListener('change', async (evento) => {
  const m = midias.find((x) => x.id === obraAbertaId);
  if (!m) return;
  const texto = evento.target.value;
  try {
    await atualizarItem(m, (atual) => (atual.anotacao ?? '') === texto.trim() ? null : { anotacao: texto });
    $('#obra-anotacao-status').textContent = 'Anotação salva ✓';
  } catch (err) {
    $('#obra-anotacao-status').textContent = 'Não foi possível salvar: ' + err.message;
  }
});

// ---------- Buscar capa na internet (só quando a pessoa clica) ----------
// Animes, hentais e filmes de anime: AniList. Séries: TVmaze (as duas são gratuitas e sem cadastro).
// Só o título digitado é enviado para esses sites.

async function buscarAnilist(titulo, adulto, soFilmes = false) {
  const consulta = `query ($q: String, $adulto: Boolean) {
    Page(perPage: 8) { media(search: $q, type: ANIME, isAdult: $adulto${soFilmes ? ', format: MOVIE' : ''}) {
      title { romaji english } coverImage { extraLarge large } episodes seasonYear } } }`;
  const resp = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: consulta, variables: { q: titulo, adulto } }),
  });
  if (!resp.ok) throw new Error('AniList respondeu ' + resp.status);
  const dados = await resp.json();
  return (dados.data?.Page?.media ?? []).map((x) => ({
    titulo: x.title.english || x.title.romaji, ano: x.seasonYear, episodios: x.episodes,
    capa: x.coverImage.extraLarge || x.coverImage.large, previa: x.coverImage.large, fonte: 'AniList',
  }));
}

async function buscarTvmaze(titulo) {
  const resp = await fetch('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(titulo));
  if (!resp.ok) throw new Error('TVmaze respondeu ' + resp.status);
  return (await resp.json()).filter((x) => x.show?.image).slice(0, 8).map(({ show }) => ({
    titulo: show.name, ano: show.premiered?.slice(0, 4), capa: show.image.original || show.image.medium,
    previa: show.image.medium || show.image.original, fonte: 'TVmaze',
  }));
}

let buscaCapaAtual = 0;
async function buscarCapa() {
  const titulo = form.titulo.value.trim();
  const caixa = $('#capa-resultados');
  const status = $('#capa-status');
  const opcoes = $('#capa-opcoes');
  caixa.hidden = false;
  opcoes.replaceChildren();
  if (!titulo) {
    status.textContent = 'Digite o título primeiro.';
    form.titulo.focus();
    return;
  }
  if (form.tipo.value === 'nsfw') {
    status.textContent = 'A busca de capa não funciona para NSFW. Cole a URL de uma imagem no campo acima.';
    return;
  }
  const botao = $('#buscar-capa');
  botao.disabled = true;
  status.textContent = `Procurando capas para “${titulo}”…`;
  const tipo = form.tipo.value;
  const buscas = tipo === 'serie' ? [buscarTvmaze(titulo)]
    : tipo === 'filme' ? [buscarAnilist(titulo, false, true)]
      : [buscarAnilist(titulo, tipo === 'hentai')];
  const minhaBusca = ++buscaCapaAtual;
  const respostas = await Promise.allSettled(buscas);
  botao.disabled = false;
  // Se outra busca começou nesse meio-tempo (ou o formulário fechou), ignora esta resposta.
  if (minhaBusca !== buscaCapaAtual || !dialogo.open) return;
  const resultados = respostas.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (!resultados.length) {
    status.textContent = respostas.every((r) => r.status === 'rejected')
      ? 'Não foi possível buscar agora (sem internet?). Você ainda pode colar a URL de uma imagem.'
      : tipo === 'filme'
        ? 'Nenhuma capa encontrada. A busca de filmes só acha filmes de anime; para outros filmes, cole a URL de uma imagem.'
        : 'Nenhuma capa encontrada. Tente o título em inglês ou japonês.';
    return;
  }
  status.textContent = 'Clique na capa certa (ela só é guardada quando você clicar em Salvar):';
  opcoes.replaceChildren(...resultados.map((r) => {
    const botaoCapa = criar('button', 'capa-opcao');
    botaoCapa.type = 'button';
    botaoCapa.title = `${r.titulo}${r.ano ? ' (' + r.ano + ')' : ''} · ${r.fonte}`;
    botaoCapa.append(imagemCapa(r.previa || r.capa), criar('span', 'capa-opcao-titulo', r.titulo + (r.ano ? ` (${r.ano})` : '')));
    botaoCapa.onclick = () => {
      form.capaUrl.value = r.capa;
      if (tipo !== 'filme' && r.episodios && !form.totalEpisodios.value) form.totalEpisodios.value = r.episodios;
      for (const outro of opcoes.children) outro.removeAttribute('aria-pressed');
      botaoCapa.setAttribute('aria-pressed', 'true');
      status.textContent = `Capa escolhida: ${r.titulo}. Clique em Salvar para guardar.`;
    };
    return botaoCapa;
  }));
}
$('#buscar-capa').onclick = buscarCapa;

// ---------- Estatísticas ----------

const dialogoEstatisticas = $('#estatisticas-dialogo');

function formatarHoras(segundos) {
  if (segundos < 3600) return Math.round(segundos / 60) + ' min';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(segundos / 3600) + ' h';
}

function calcularEstatisticas(historico) {
  const mostrar = mostrandoHentai();
  const porId = new Map(midias.map((m) => [m.id, m]));
  const porDia = new Map();
  const porObra = new Map();
  let totalSegundos = 0;
  let totalEpisodios = 0;
  for (const [data, itens] of Object.entries(historico.dias ?? {})) {
    let s = 0;
    let e = 0;
    for (const [chave, valor] of Object.entries(itens)) {
      if (!mostrar && (valor.h || ehAdulto(porId.get(chave)?.tipo))) continue;
      s += valor.s ?? 0;
      e += valor.e ?? 0;
      porObra.set(chave, (porObra.get(chave) ?? 0) + (valor.s ?? 0));
    }
    porDia.set(data, { s, e });
    totalSegundos += s;
    totalEpisodios += e;
  }
  // Sequência: dias seguidos com pelo menos 1 minuto assistido (até hoje ou ontem).
  const dia = new Date();
  if ((porDia.get(dataLocal(dia))?.s ?? 0) < 60) dia.setDate(dia.getDate() - 1);
  let sequencia = 0;
  while ((porDia.get(dataLocal(dia))?.s ?? 0) >= 60) {
    sequencia++;
    dia.setDate(dia.getDate() - 1);
  }
  // Gênero favorito: o que você mais assistiu; sem histórico, o mais comum na biblioteca.
  const pesos = new Map();
  for (const [chave, s] of porObra) for (const g of porId.get(chave)?.generos ?? []) pesos.set(g, (pesos.get(g) ?? 0) + s);
  if (!pesos.size) for (const m of midiasVisiveis()) for (const g of m.generos ?? []) pesos.set(g, (pesos.get(g) ?? 0) + 1);
  const generoFavorito = [...pesos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const datas = [...porDia.keys()].filter((d) => porDia.get(d).s > 0 || porDia.get(d).e > 0).sort();
  return { porDia, porObra, porId, totalSegundos, totalEpisodios, sequencia, generoFavorito, desde: datas[0] ?? null };
}

function renderizarEstatisticas(historico) {
  const est = calcularEstatisticas(historico);
  const hoje = est.porDia.get(dataLocal()) ?? { s: 0, e: 0 };
  const visiveis = midiasVisiveis();
  const notas = visiveis.map((m) => m.nota).filter((n) => n != null);
  const media = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : '—';

  $('#estatisticas-desde').textContent = est.desde
    ? `Contando desde ${new Date(est.desde + 'T12:00').toLocaleDateString('pt-BR')}. Só conta o que foi assistido pelo app.`
    : 'Ainda não há nada registrado. Assista alguma coisa pelo app e volte aqui! (Só conta o que for assistido a partir de agora.)';

  const cartoes = [
    ['⏱', 'Tempo assistido', formatarHoras(est.totalSegundos)],
    ['📅', 'Hoje', formatarHoras(hoje.s)],
    ['🎞️', 'Vídeos até o fim', String(est.totalEpisodios)],
    ['🔥', 'Sequência', est.sequencia + (est.sequencia === 1 ? ' dia' : ' dias')],
    ['💖', 'Gênero favorito', est.generoFavorito ?? '—'],
    ['★', 'Nota média', String(media)],
  ];
  $('#estatisticas-cartoes').replaceChildren(...cartoes.map(([icone, rotulo, valor]) => {
    const bloco = criar('div', 'estat-cartao');
    const i = criar('span', 'estat-icone', icone);
    i.setAttribute('aria-hidden', 'true');
    bloco.append(i, criar('strong', '', valor), criar('span', 'detalhe', rotulo));
    return bloco;
  }));

  // Gráfico dos últimos 7 dias
  const dias = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dias.push({ d, s: est.porDia.get(dataLocal(d))?.s ?? 0 });
  }
  const maximo = Math.max(...dias.map((x) => x.s), 1);
  const grafico = $('#estatisticas-grafico');
  grafico.setAttribute('aria-label', 'Tempo assistido por dia: ' + dias.map((x) =>
    x.d.toLocaleDateString('pt-BR', { weekday: 'long' }) + ' ' + formatarHoras(x.s)).join(', '));
  grafico.replaceChildren(...dias.map(({ d, s }, i) => {
    const coluna = criar('div', 'estat-coluna');
    const barra = criar('div', 'estat-barra');
    barra.style.height = Math.max(s ? 4 : 0, (s / maximo) * 100) + '%';
    if (i === 6) barra.classList.add('hoje');
    const valor = criar('span', 'detalhe', s ? formatarHoras(s) : '');
    const rotulo = criar('span', 'detalhe', i === 6 ? 'Hoje' : d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''));
    const area = criar('div', 'estat-area');
    area.append(barra);
    coluna.append(valor, area, rotulo);
    return coluna;
  }));

  // Mais assistidos
  const top = [...est.porObra].filter(([, s]) => s >= 30).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('#estatisticas-top').replaceChildren(...top.map(([chave, s]) => {
    const m = est.porId.get(chave);
    const li = criar('li');
    const nome = m ? m.titulo : chave.startsWith('_avulso') ? 'Vídeos avulsos' : 'Obra removida';
    li.append(miniCapa(m), criar('span', 'nome-video', nome), criar('span', 'detalhe', formatarHoras(s)));
    return li;
  }));
  if (!top.length) $('#estatisticas-top').append(criar('li', 'detalhe', 'Nada ainda.'));

  // Biblioteca
  const linhas = [
    ...Object.entries(NOMES_TIPO).filter(([t]) => !ehAdulto(t) || mostrandoHentai())
      .map(([t, nome]) => [ehAdulto(t) ? nome : nome + 's', visiveis.filter((m) => m.tipo === t).length]),
    ['Episódios marcados como vistos', visiveis.reduce((soma, m) => soma + (m.tipo === 'filme' ? 0 : m.episodioAtual ?? 0), 0)],
    ['Concluídos', visiveis.filter((m) => m.status === 'concluido').length],
  ];
  $('#estatisticas-biblioteca').replaceChildren(...linhas.map(([rotulo, valor]) => {
    const bloco = criar('div');
    bloco.append(criar('dt', '', rotulo), criar('dd', '', String(valor)));
    return bloco;
  }));
}

async function abrirEstatisticas() {
  enviarHistorico();
  let historico;
  try {
    historico = await api('GET', '/api/historico');
  } catch (err) {
    notificar('Não foi possível carregar as estatísticas: ' + err.message);
    return;
  }
  renderizarEstatisticas(historico);
  if (!dialogoEstatisticas.open) dialogoEstatisticas.showModal();
}
$('#estatisticas-fechar').onclick = () => dialogoEstatisticas.close();

// ---------- Wallpapers ----------
// Imagens das pastas de wallpapers, com um botão que troca o wallpaper do Windows.

const dialogoWallpapers = $('#wallpapers');
const dialogoVerWallpaper = $('#wallpaper-ver');
let wallpapers = [];
let wallpapersNaTela = [];
let indiceWallpaper = -1;

const urlWallpaper = (caminho) => '/wallpaper?c=' + encodeURIComponent(caminho);
// Com o conteúdo adulto escondido, somem os wallpapers de pastas "hentai", "nsfw", etc.
const wallpapersVisiveis = () => wallpapers.filter((w) => mostrandoHentai() || !PASTA_ADULTA.test(w.caminho));
const chaveDoCaminho = (c) => c.toLowerCase();
const ehWallpaperAtual = (c) => Boolean(config?.wallpaperAtual) && chaveDoCaminho(config.wallpaperAtual) === chaveDoCaminho(c);

async function carregarWallpapers() {
  $('#wallpapers-grade').replaceChildren(criar('p', 'detalhe', 'Carregando wallpapers...'));
  try {
    const [cfg, lista] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/wallpapers')]);
    aplicarConfig(cfg);
    wallpapers = lista;
  } catch (err) {
    wallpapers = [];
    notificar('Não foi possível carregar os wallpapers: ' + err.message);
  }
  renderizarWallpapers();
}

function renderizarWallpapers() {
  const pastas = config?.pastasWallpapers ?? [];
  const visiveis = wallpapersVisiveis();
  const termo = normalizar($('#wallpapers-busca').value.trim());
  wallpapersNaTela = visiveis.filter((w) => !termo || normalizar(caminhoCurtoWallpaper(w.caminho)).includes(termo));
  $('#wallpapers-info').textContent = pastas.length
    ? `${visiveis.length} ${visiveis.length === 1 ? 'imagem' : 'imagens'} em ${pastas.length} ${pastas.length === 1 ? 'pasta' : 'pastas'}`
      + ' · clique numa imagem para ver grande'
    : 'Escolha uma pasta com seus wallpapers para começar.';

  const grade = $('#wallpapers-grade');
  if (!wallpapersNaTela.length) {
    const vazioWp = criar('div', 'vazio');
    vazioWp.append(criar('p', '', !pastas.length ? 'Nenhuma pasta de wallpapers escolhida.'
      : visiveis.length ? 'Nenhum wallpaper com esse nome.' : 'Nenhuma imagem encontrada nas pastas escolhidas.'));
    if (!visiveis.length) {
      const botao = criar('button', 'btn primario', '⚙ Escolher pasta de wallpapers');
      botao.onclick = abrirConfigWallpapers;
      vazioWp.append(botao);
    }
    grade.replaceChildren(vazioWp);
    return;
  }
  grade.replaceChildren(...wallpapersNaTela.slice(0, 600).map((w, i) => {
    const cartao = criar('article', 'wallpaper-cartao');
    if (ehWallpaperAtual(w.caminho)) cartao.classList.add('atual');
    const ver = criar('button', 'wallpaper-miniatura');
    ver.setAttribute('aria-label', 'Ver ' + w.nome);
    const img = criar('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    // Miniatura pequena guardada no servidor; se ainda não existir, é gerada agora.
    img.onerror = () => gerarMiniaturaImagem(w.caminho, img);
    img.src = '/miniatura?c=' + encodeURIComponent(w.caminho);
    ver.append(img);
    if (ehWallpaperAtual(w.caminho)) ver.append(criar('span', 'wallpaper-selo', '✓ Em uso'));
    ver.onclick = () => verWallpaper(i);
    const rodape = criar('div', 'wallpaper-rodape');
    const nome = criar('span', 'nome-video', w.nome);
    nome.title = w.caminho;
    const definir = criar('button', 'btn pequeno', '🖥️ Definir');
    definir.title = 'Definir como wallpaper do PC';
    definir.setAttribute('aria-label', 'Definir ' + w.nome + ' como wallpaper do PC');
    definir.onclick = () => definirWallpaper(w, definir);
    rodape.append(nome, definir);
    cartao.append(ver, rodape);
    return cartao;
  }));
  if (wallpapersNaTela.length > 600) {
    grade.append(criar('p', 'detalhe', `Mostrando 600 de ${wallpapersNaTela.length}. Use a busca para achar os outros.`));
  }
}

// Abrir um wallpaper 4K inteiro só para mostrar a miniatura gastaria uns 30 MB de memória por imagem.
// Então cada um é reduzido uma vez (480 px de largura), uma imagem por vez, e guardado no servidor.
let filaMiniImagens = Promise.resolve();
function gerarMiniaturaImagem(caminho, img) {
  img.onerror = () => { img.onerror = null; img.src = urlWallpaper(caminho); }; // último recurso: a imagem inteira
  filaMiniImagens = filaMiniImagens.then(async () => {
    if (!img.isConnected) return; // a aba foi fechada antes de chegar a vez desta imagem
    try {
      const resp = await fetch(urlWallpaper(caminho));
      if (!resp.ok) throw new Error('imagem indisponível');
      const bitmap = await createImageBitmap(await resp.blob(), { resizeWidth: 480, resizeQuality: 'high' });
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();
      const imagem = canvas.toDataURL('image/jpeg', 0.82);
      img.src = imagem;
      api('POST', '/api/miniaturas', { caminho, imagem }).catch(() => {});
    } catch {
      img.src = urlWallpaper(caminho);
    }
  });
}

function caminhoCurtoWallpaper(caminho) {
  const raiz = caminhosWallpapers().map((p) => p.replace(/[\\/]+$/, ''))
    .filter((p) => caminho.toLowerCase().startsWith(p.toLowerCase()))
    .sort((a, b) => b.length - a.length)[0];
  return raiz ? (nomeArquivo(raiz) || raiz) + caminho.slice(raiz.length) : caminho;
}

async function definirWallpaper(w, botao = null) {
  if (botao) botao.disabled = true;
  try {
    const resposta = await api('POST', '/api/definir-wallpaper', { caminho: w.caminho });
    if (config) config.wallpaperAtual = resposta.wallpaperAtual;
    notificar(`Pronto! “${w.nome}” agora é o wallpaper do seu PC.`);
    if (dialogoWallpapers.open) renderizarWallpapers();
    if (dialogoVerWallpaper.open) atualizarVisualizador();
  } catch (err) {
    notificar(err.message);
  } finally {
    if (botao?.isConnected) botao.disabled = false;
  }
}

function verWallpaper(indice) {
  indiceWallpaper = indice;
  atualizarVisualizador();
  if (!dialogoVerWallpaper.open) dialogoVerWallpaper.showModal();
}

function atualizarVisualizador() {
  const w = wallpapersNaTela[indiceWallpaper];
  if (!w) { dialogoVerWallpaper.close(); return; }
  $('#wallpaper-ver-titulo').textContent = w.nome;
  const img = $('#wallpaper-imagem');
  if (img.dataset.caminho !== w.caminho) {
    img.dataset.caminho = w.caminho;
    img.removeAttribute('src');
    $('#wallpaper-detalhes').textContent = formatarTamanho(w.tamanho);
    img.onload = () => {
      $('#wallpaper-detalhes').textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${formatarTamanho(w.tamanho)}`;
    };
    img.src = urlWallpaper(w.caminho);
  }
  const atual = ehWallpaperAtual(w.caminho);
  const definir = $('#wallpaper-definir');
  definir.textContent = atual ? '✓ Este já é o seu wallpaper' : '🖥️ Definir como wallpaper do PC';
  definir.disabled = atual;
  definir.onclick = () => definirWallpaper(w, definir);
  $('#wallpaper-anterior').disabled = indiceWallpaper <= 0;
  $('#wallpaper-proximo').disabled = indiceWallpaper >= wallpapersNaTela.length - 1;
}

async function abrirWallpapers() {
  $('#wallpapers-busca').value = '';
  if (!dialogoWallpapers.open) dialogoWallpapers.showModal();
  await carregarWallpapers();
}

function abrirConfigWallpapers() {
  abrirConfig().then(() => $('#form-config-wallpaper').pasta.focus());
}

$('#btn-wallpapers').onclick = abrirWallpapers;
$('#wallpapers-fechar').onclick = () => dialogoWallpapers.close();
$('#wallpapers-pastas').onclick = abrirConfigWallpapers;
$('#wallpapers-busca').addEventListener('input', aposDigitar(renderizarWallpapers));
$('#wallpaper-ver-fechar').onclick = () => dialogoVerWallpaper.close();
$('#wallpaper-anterior').onclick = () => verWallpaper(indiceWallpaper - 1);
$('#wallpaper-proximo').onclick = () => verWallpaper(indiceWallpaper + 1);
dialogoVerWallpaper.addEventListener('keydown', (evento) => {
  if (evento.key === 'ArrowLeft' && indiceWallpaper > 0) verWallpaper(indiceWallpaper - 1);
  if (evento.key === 'ArrowRight' && indiceWallpaper < wallpapersNaTela.length - 1) verWallpaper(indiceWallpaper + 1);
});

// ---------- Ajuda de atalhos ----------

const dialogoAtalhos = $('#atalhos');
function abrirAtalhos() { if (!dialogoAtalhos.open) dialogoAtalhos.showModal(); }
$('#atalhos-fechar').onclick = () => dialogoAtalhos.close();

// ---------- Eventos ----------

$('#btn-estatisticas').onclick = abrirEstatisticas;
$('#btn-atalhos').onclick = abrirAtalhos;

$('#btn-adicionar').onclick = () => abrirFormulario();
$('#btn-galeria').onclick = abrirGaleria;
$('#btn-playlists').onclick = () => abrirPlaylists();
$('#btn-config').onclick = abrirConfig;
$('#btn-cancelar').onclick = () => dialogo.close();
form.addEventListener('submit', salvarFormulario);
form.tipo.addEventListener('change', () => { atualizarCamposEpisodios(); renderizarGeneros(); });
$('#genero-adicionar').onclick = adicionarGeneroDigitado;
$('#genero-novo').addEventListener('keydown', (evento) => {
  if (evento.key === 'Enter') { evento.preventDefault(); adicionarGeneroDigitado(); }
});
filtroGenero.addEventListener('change', renderizar);
$('#arquivos-busca').addEventListener('input', aposDigitar(renderizarArquivos));
$('#arquivos-todos').onclick = () => {
  for (const c of JSON.parse($('#arquivos-lista').dataset.visiveis || '[]')) selecionados.add(c);
  renderizarArquivos();
};
$('#arquivos-nenhum').onclick = () => { selecionados.clear(); renderizarArquivos(); };
busca.addEventListener('input', aposDigitar(renderizar)); // com biblioteca grande, não trava a digitação
filtroTipo.addEventListener('change', renderizar);
filtroStatus.addEventListener('change', renderizar);

function aplicarTema(claro) {
  document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
  $('#tema').textContent = claro ? '☾ Tema escuro' : '☀ Tema claro';
}
$('#tema').onclick = () => {
  const claro = document.documentElement.dataset.tema !== 'claro';
  aplicarTema(claro);
  guardar('tema', claro ? 'claro' : 'escuro');
};
aplicarTema(ler('tema') === 'claro');

$('#visualizacao').value = modoVisualizacao;
$('#visualizacao').addEventListener('change', (evento) => {
  modoVisualizacao = evento.target.value;
  guardar('visualizacao', modoVisualizacao);
  renderizar();
});
ordem.addEventListener('change', renderizar);

$('#acao-vazio').onclick = () => {
  if (midias.length && !midiasVisiveis().length) return abrirFormulario();
  if (!midias.length) {
    if (!$('#btn-adicionar').disabled) abrirFormulario();
    return;
  }
  busca.value = filtroTipo.value = filtroStatus.value = filtroGenero.value = '';
  renderizar();
  busca.focus();
};

document.addEventListener('keydown', (evento) => {
  if (evento.defaultPrevented || evento.ctrlKey || evento.altKey || evento.metaKey) return;
  if (evento.target.closest?.('input, select, textarea, [contenteditable]')) return;
  const tecla = evento.key.toLowerCase();
  if (tecla === '?' && !evento.repeat) {
    evento.preventDefault();
    if (dialogoAtalhos.open) dialogoAtalhos.close(); else abrirAtalhos();
    return;
  }
  if (dialogoAtalhos.open) return;
  if (player.open) {
    if (tecla === 'c' && !evento.repeat) { evento.preventDefault(); mudarCinema(); return; }
    if (tocando?.escolhendo) return; // na lista de episódios, os atalhos do vídeo não valem
    if (tecla === 's' && !evento.repeat) { evento.preventDefault(); pularAbertura(); return; }
    if (tecla === 'n' && !evento.repeat) { evento.preventDefault(); tocar(tocando.indice + 1); return; }
    if (tecla === 'p' && !evento.repeat) { evento.preventDefault(); tocar(tocando.indice - 1); return; }
    if (tecla === ' ' && !evento.target.closest?.('button, video')) {
      evento.preventDefault();
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    } else if (['arrowleft', 'arrowright'].includes(tecla) && Number.isFinite(video.duration)) {
      evento.preventDefault();
      const salto = tecla === 'arrowleft' ? -10 : 10;
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + salto));
    } else if (tecla === 'f' && !evento.repeat) {
      evento.preventDefault();
      const mudarTela = document.fullscreenElement ? document.exitFullscreen() : video.requestFullscreen();
      mudarTela.catch(() => notificar('Não foi possível mudar para tela cheia.'));
    }
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  if (tecla === '/') {
    evento.preventDefault();
    busca.focus();
  } else if (tecla === 'n' && !evento.repeat && !$('#btn-adicionar').disabled) {
    evento.preventDefault();
    abrirFormulario();
  }
});

recarregar();
carregarVideos();
// Para os botões "Minha lista" dos cartões saberem o que já está nela.
carregarPlaylists().then(() => { if (midias.length) renderizar(); }).catch(() => {});
// Se algum vídeo mudou de pasta desde a última vez, o app já acha e atualiza ao abrir.
reencontrarMovidos().catch(() => {});

// Avisa o servidor que o app continua aberto (ele desliga sozinho quando aberto pelo atalho).
setInterval(() => { api('GET', '/api/ping').catch(() => {}); }, 30 * 1000);
