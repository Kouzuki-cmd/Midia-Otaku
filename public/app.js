// Interface do App Mídia Otaku (JavaScript puro, sem frameworks).

const NOMES_TIPO = { filme: 'Filme', serie: 'Série', anime: 'Anime', hentai: 'Hentai' };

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
};
const NOMES_STATUS = {
  quero_ver: 'Quero ver',
  assistindo: 'Assistindo',
  concluido: 'Concluído',
  abandonado: 'Abandonado',
};
const ICONES_TIPO = { filme: '🎬', serie: '📺', anime: '🌸', hentai: '🔞' };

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
const midiaVisivel = (m) => mostrandoHentai() || m.tipo !== 'hentai';
const midiasVisiveis = () => midias.filter(midiaVisivel);

// Com o hentai escondido, some também o vídeo ligado a um item hentai ou que fica numa pasta "Hentai".
let cacheHentai = { midias: null, caminhos: new Set() };
function videoOculto(caminho) {
  if (mostrandoHentai()) return false;
  if (/hentai/i.test(caminho)) return true;
  // Monta a lista de vídeos ligados a itens hentai só quando a biblioteca muda (fica rápido com muitos vídeos).
  if (cacheHentai.midias !== midias) {
    cacheHentai = { midias, caminhos: new Set(midias.filter((m) => m.tipo === 'hentai').flatMap((m) => m.arquivos ?? [])) };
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
let modoLista = ler('lista') === 'true';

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

function criarCartao(m) {
  const cartao = criar('article', 'cartao');
  cartao.dataset.id = m.id;
  const arquivos = m.arquivos ?? [];

  cartao.dataset.tipo = m.tipo;
  const capa = criar(arquivos.length ? 'button' : 'div', 'capa');
  const icone = criar('span', 'capa-icone', ICONES_TIPO[m.tipo]);
  icone.setAttribute('aria-hidden', 'true');
  capa.append(icone);
  if (m.capaUrl) {
    const img = criar('img');
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.remove();
    img.src = m.capaUrl;
    capa.append(img);
  }
  if (arquivos.length) {
    capa.setAttribute('aria-label', 'Assistir ' + m.titulo);
    capa.onclick = () => abrirPlayerItem(m);
    const play = criar('span', 'play-capa', '▶');
    play.setAttribute('aria-hidden', 'true');
    capa.append(play);
  }

  const info = criar('div', 'info');
  info.append(criar('h3', '', m.titulo));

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
  const paraPlaylist = criar('button', 'btn pequeno', '≡ Playlist');
  paraPlaylist.title = 'Adicionar à playlist';
  paraPlaylist.setAttribute('aria-label', 'Adicionar ' + m.titulo + ' à playlist');
  paraPlaylist.onclick = () => abrirAdicionarPlaylist([itemObra(m)], m.titulo);
  botoes.append(paraPlaylist);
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

  const recentes = visiveis.filter((item) => item.status === 'assistindo').sort(maisRecente).slice(0, 4);
  $('#continuar').hidden = !recentes.length;
  $('#recentes').replaceChildren(...recentes.map((item) => {
    const assistivel = item.arquivos?.length;
    const botao = criar('button', 'btn retoma');
    const detalhe = assistivel ? '▶ Assistir' : 'Editar mídia';
    const episodio = item.tipo !== 'filme' && item.episodioAtual ? ' · Ep. ' + item.episodioAtual + ' visto' : '';
    botao.append(criar('strong', '', item.titulo), criar('span', 'detalhe', detalhe + episodio));
    botao.onclick = () => assistivel ? abrirPlayerItem(item) : abrirFormulario(item);
    return botao;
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
  const foco = document.activeElement;
  const cartao = foco?.closest('.cartao');
  const indiceBotao = cartao ? [...cartao.querySelectorAll('button')].indexOf(foco) : -1;
  const itens = itensFiltrados();
  lista.replaceChildren(...itens.map(criarCartao));
  const total = midiasVisiveis().length;
  contador.textContent = itens.length + ' de ' + total + (total === 1 ? ' item' : ' itens');
  $('#estado-vazio').hidden = itens.length > 0;
  vazio.textContent = total ? 'Nenhuma mídia corresponde aos filtros.'
    : 'Sua biblioteca está vazia.';
  const acao = $('#acao-vazio');
  acao.textContent = total ? 'Limpar filtros' : 'Adicionar mídia';
  acao.disabled = !midias.length && offline;
  renderizarPainel();
  if (indiceBotao >= 0 && !document.querySelector('dialog[open]')) {
    const novo = [...lista.children].find((el) => el.dataset.id === cartao.dataset.id);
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
    aviso.textContent = 'Nenhuma pasta de vídeos configurada. Clique em "⚙ Configurações" no topo para escolher.';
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

async function abrirFormulario(m = null, preencher = {}) {
  editandoId = m ? m.id : null;
  $('#titulo-dialogo').textContent = m ? 'Editar mídia' : 'Adicionar mídia';
  form.reset();
  erroForm.hidden = true;
  $('#arquivos-busca').value = '';
  const dados = { ...(m ?? {}), ...preencher };
  form.titulo.value = dados.titulo ?? '';
  if (dados.tipo) form.tipo.value = dados.tipo;
  if (dados.status) form.status.value = dados.status;
  form.nota.value = dados.nota ?? '';
  form.episodioAtual.value = dados.episodioAtual ?? '';
  form.totalEpisodios.value = dados.totalEpisodios ?? '';
  form.capaUrl.value = dados.capaUrl ?? '';
  selecionados = new Set(dados.arquivos ?? []);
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
async function confirmar({ titulo, texto, detalhe }) {
  const confirmacao = $('#confirmacao');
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
  limparContagem();
  mostrarModoEscolha(false);
  tocando.indice = indice;
  const caminho = tocando.fila[indice];
  tocando.chave = chavePosicao(caminho);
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
video.addEventListener('error', () => {
  if (!video.getAttribute('src')) return;
  const erro = $('#player-erro');
  erro.textContent = 'Não foi possível tocar este vídeo. Confira se ele ainda está na pasta. '
    + 'O Edge pode não reconhecer alguns formatos, como certos arquivos MKV.';
  erro.hidden = false;
});

function limparPlayer() {
  guardarPosicao();
  limparContagem();
  tocando = null;
  restaurado = false;
  video.pause();
  video.removeAttribute('src');
  video.load();
}
$('#player-fechar').onclick = () => player.close();
player.addEventListener('close', () => { if (!player.open) limparPlayer(); });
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
        titulo: nomePasta,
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
      li.append(tocar1, criar('span', 'nome-video', v.nome), criar('span', 'detalhe', formatarTamanho(v.tamanho)));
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

function nomeNovaPlaylist() {
  let n = playlists.length + 1;
  while (playlists.some((p) => p.nome === 'Playlist ' + n)) n++;
  return 'Playlist ' + n;
}

function renderizarListaPlaylists() {
  const ul = $('#playlists-lista');
  ul.replaceChildren(...playlists.map((p) => {
    const li = criar('li');
    const botao = criar('button', 'btn');
    botao.append(criar('span', '', p.nome), criar('span', 'detalhe', String(itensVisiveis(p).length)));
    if (p.id === playlistAtualId) botao.setAttribute('aria-current', 'true');
    botao.onclick = () => { playlistAtualId = p.id; renderizarPlaylists(); };
    li.append(botao);
    return li;
  }));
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

function renderizarPlaylistAtual() {
  const p = playlists.find((x) => x.id === playlistAtualId);
  $('#playlist-vazia').hidden = Boolean(p);
  $('#playlist-editor').hidden = !p;
  if (!p) return;

  const nome = $('#playlist-nome');
  if (document.activeElement !== nome) nome.value = p.nome;
  const existentes = new Set(videos.map((v) => v.caminho));
  const visiveis = itensVisiveis(p);
  $('#playlist-resumo').textContent = visiveis.length
    ? contarItens(visiveis.length)
    : 'Playlist vazia. Adicione obras abaixo ou pelo botão "≡" no cartão de uma obra na Biblioteca.';
  $('#playlist-tocar').disabled = !visiveis.some(podeTocar);

  // Itens da playlist, com tocar, mover para cima/baixo e tirar.
  $('#playlist-videos').replaceChildren(...p.itens.map((item, i) => {
    if (!itemVisivel(item)) return null; // hentai escondido
    const m = obraDoItem(item);
    const li = criar('li');
    const nomeItem = criar('span', 'nome-video');
    if (item.tipo === 'obra') {
      nomeItem.append(criar('strong', '', m ? m.titulo : 'Obra removida da Biblioteca'));
      if (m) nomeItem.append(criar('span', 'detalhe', ' · ' + textoEpisodios(m)));
    } else {
      nomeItem.append(criar('span', '', nomeArquivo(item.caminho)), criar('span', 'detalhe', ' · vídeo avulso'));
      nomeItem.title = item.caminho;
      if (!existentes.has(item.caminho)) nomeItem.append(criar('span', 'erro detalhe', ' (não encontrado)'));
    }
    const titulo = m?.titulo ?? (item.tipo === 'video' ? nomeArquivo(item.caminho) : 'obra');
    const tocarDaqui = criar('button', 'btn pequeno', '▶');
    tocarDaqui.setAttribute('aria-label', 'Tocar a partir de ' + titulo);
    tocarDaqui.disabled = !podeTocar(item);
    tocarDaqui.onclick = () => tocarPlaylist(p, i);
    const subir = criar('button', 'btn pequeno', '↑');
    subir.setAttribute('aria-label', 'Mover ' + titulo + ' para cima');
    subir.disabled = i === 0;
    subir.onclick = () => moverNaPlaylist(p, item, -1);
    const descer = criar('button', 'btn pequeno', '↓');
    descer.setAttribute('aria-label', 'Mover ' + titulo + ' para baixo');
    descer.disabled = i === p.itens.length - 1;
    descer.onclick = () => moverNaPlaylist(p, item, 1);
    const tirar = criar('button', 'btn pequeno perigo', '✕');
    tirar.setAttribute('aria-label', 'Tirar ' + titulo + ' da playlist');
    tirar.onclick = () => alterarItensPlaylist(p, (itens) => itens.filter((x) => chaveItem(x) !== chaveItem(item)));
    li.append(criar('span', 'numero', String(i + 1)), tocarDaqui, miniCapa(m), nomeItem, subir, descer, tirar);
    return li;
  }).filter(Boolean));

  const termo = normalizar($('#playlist-busca').value.trim());
  const naPlaylist = new Set(p.itens.map(chaveItem));

  // Obras da Biblioteca que ainda não estão na playlist.
  const obras = midiasVisiveis()
    .filter((m) => !naPlaylist.has(chaveItem(itemObra(m))) && (!termo || normalizar(m.titulo).includes(termo)))
    .sort((a, b) => ordemNatural(a.titulo, b.titulo));
  $('#playlist-obras').replaceChildren(...obras.map((m) => {
    const li = criar('li');
    const adicionar = criar('button', 'btn pequeno', '＋');
    adicionar.setAttribute('aria-label', `Adicionar ${m.titulo} à playlist`);
    adicionar.onclick = () => alterarItensPlaylist(p, (itens) => [...itens, itemObra(m)]);
    const nomeObra = criar('span', 'nome-video');
    nomeObra.append(criar('strong', '', m.titulo), criar('span', 'detalhe', ' · ' + textoEpisodios(m)));
    li.append(adicionar, miniCapa(m), nomeObra);
    return li;
  }));
  if (!obras.length) {
    $('#playlist-obras').append(criar('li', 'detalhe', termo ? 'Nenhuma obra com esse nome fora da playlist.'
      : midiasVisiveis().length ? 'Todas as obras da Biblioteca já estão nesta playlist.' : 'Sua Biblioteca ainda não tem obras.'));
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
  renderizarListaPlaylists();
  renderizarPlaylistAtual();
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
  });
  return filaPlaylists;
}

function moverNaPlaylist(p, item, direcao) {
  alterarItensPlaylist(p, (lista) => {
    const i = lista.findIndex((x) => chaveItem(x) === chaveItem(item));
    // Pula itens escondidos, para o botão sempre mover em relação ao vizinho que aparece na tela.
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
// (lista de episódios, continuando de onde parou); quando a obra acaba, vai para a próxima.
function tocarPlaylist(p, inicio = null) {
  const fila = p.itens.map((item, i) => ({ item, i })).filter(({ item }) => itemVisivel(item) && podeTocar(item));
  let posicao = inicio === null ? 0 : fila.findIndex(({ i }) => i === inicio);
  if (posicao === -1 || !fila.length) return;
  dialogoPlaylists.close();

  // A primeira obra abre na lista de episódios; as seguintes já começam a tocar sozinhas.
  const abrirPosicao = (k, automatico = false) => {
    const { item } = fila[k];
    const proximo = k + 1 < fila.length ? () => abrirPosicao(k + 1, true) : null;
    const prefixo = `${p.nome} (${k + 1}/${fila.length}) · `;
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
  if (selecionar) playlistAtualId = selecionar;
  if (!playlists.some((p) => p.id === playlistAtualId)) playlistAtualId = playlists[0]?.id ?? null;
  $('#playlist-busca').value = '';
  renderizarPlaylists();
  if (!dialogoPlaylists.open) dialogoPlaylists.showModal();
}

$('#playlist-nova').onclick = async () => {
  try {
    const nova = await criarPlaylist(nomeNovaPlaylist());
    playlistAtualId = nova.id;
    renderizarPlaylists();
    $('#playlist-nome').select();
  } catch (err) {
    notificar(err.message);
  }
};

// Renomeia ao sair do campo ou apertar Enter.
async function renomearPlaylist() {
  const p = playlists.find((x) => x.id === playlistAtualId);
  const campo = $('#playlist-nome');
  const nome = campo.value.trim();
  if (!p || nome === p.nome) return;
  if (!nome) { campo.value = p.nome; return; }
  try {
    await salvarPlaylist(p, { nome });
    renderizarListaPlaylists();
  } catch (err) {
    notificar(err.message);
    campo.value = p.nome;
  }
}
$('#playlist-nome').addEventListener('change', renomearPlaylist);
$('#playlist-nome').addEventListener('keydown', (evento) => {
  if (evento.key === 'Enter') { evento.preventDefault(); evento.target.blur(); }
});
$('#playlist-busca').addEventListener('input', aposDigitar(renderizarPlaylistAtual));
$('#playlist-tocar').onclick = () => {
  const p = playlists.find((x) => x.id === playlistAtualId);
  if (p) tocarPlaylist(p);
};
$('#playlist-excluir').onclick = async () => {
  const p = playlists.find((x) => x.id === playlistAtualId);
  if (!p) return;
  const ok = await confirmar({
    titulo: 'Excluir playlist',
    texto: 'Excluir a playlist “' + p.nome + '”?',
    detalhe: 'Só a playlist é apagada. As obras continuam na Biblioteca e os vídeos continuam no PC.',
  });
  if (!ok) return;
  try {
    await api('DELETE', '/api/playlists/' + encodeURIComponent(p.id));
    playlists = playlists.filter((x) => x.id !== p.id);
    playlistAtualId = playlists[0]?.id ?? null;
    renderizarPlaylists();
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

$('#config-mostrar-hentai').addEventListener('change', (evento) => mudarMostrarHentai(evento.target.checked));
$('#config-fechar').onclick = () => dialogoConfig.close();
dialogoConfig.addEventListener('close', async () => {
  if (!pastasMudaram) return;
  pastasMudaram = false;
  await carregarVideos();
  if (galeria.open) renderizarGaleria();
});

// ---------- Mostrar / esconder hentai (opção nas Configurações) ----------

function atualizarBotaoHentai() {
  const mostrar = mostrandoHentai();
  // Some também das opções de tipo (filtro e formulário).
  for (const opcao of document.querySelectorAll('#filtro-tipo option[value="hentai"], #formulario select[name="tipo"] option[value="hentai"]')) {
    opcao.hidden = !mostrar;
    opcao.disabled = !mostrar;
  }
  if (!mostrar && filtroTipo.value === 'hentai') filtroTipo.value = '';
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
}


// ---------- Eventos ----------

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
busca.addEventListener('input', renderizar);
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

function aplicarVisualizacao() {
  lista.classList.toggle('modo-lista', modoLista);
  const botao = $('#visualizacao');
  botao.setAttribute('aria-pressed', String(modoLista));
  botao.textContent = modoLista ? '▦ Grade' : '☷ Lista';
}
$('#visualizacao').onclick = () => {
  modoLista = !modoLista;
  guardar('lista', String(modoLista));
  aplicarVisualizacao();
};
aplicarVisualizacao();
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
  if (player.open) {
    if (tocando?.escolhendo) return; // na lista de episódios, os atalhos do vídeo não valem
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

// Avisa o servidor que o app continua aberto (ele desliga sozinho quando aberto pelo atalho).
setInterval(() => { api('GET', '/api/ping').catch(() => {}); }, 30 * 1000);
