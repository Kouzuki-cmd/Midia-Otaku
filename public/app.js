// Interface do App Mídia Perigosa (JavaScript puro, sem frameworks).

const NOMES_TIPO = { filme: 'Filme', serie: 'Série', anime: 'Anime' };
const NOMES_STATUS = {
  quero_ver: 'Quero ver',
  assistindo: 'Assistindo',
  concluido: 'Concluído',
  abandonado: 'Abandonado',
};
const ICONES_TIPO = { filme: '🎬', serie: '📺', anime: '🌸' };

let midias = [];
let videos = [];          // vídeos encontrados na pasta do PC
let config = null;        // { pastaVideos, pastaExiste }
let editandoId = null;
let selecionados = new Set(); // vídeos marcados no formulário

const $ = (sel) => document.querySelector(sel);
const lista = $('#lista');
const vazio = $('#vazio');
const contador = $('#contador');
const busca = $('#busca');
const filtroTipo = $('#filtro-tipo');
const filtroStatus = $('#filtro-status');
const dialogo = $('#dialogo');
const form = $('#formulario');
const erroForm = $('#erro-form');
const camposEpisodios = $('#campos-episodios');

const ordemNatural = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });
const nomeArquivo = (caminho) => caminho.split('/').pop();
const urlVideo = (caminho) => `/video?c=${encodeURIComponent(caminho)}`;

// ---------- API ----------

const MSG_SEM_SERVIDOR = 'O servidor do app não está rodando. Dê dois cliques em "iniciar.bat" '
  + '(ou rode "npm start" na pasta do app) e depois abra http://localhost:3000';

function mostrarAvisoServidor(mostrar) {
  $('#aviso-servidor').hidden = !mostrar;
  $('#btn-adicionar').disabled = mostrar;
}

async function api(metodo, url, corpo) {
  if (location.protocol === 'file:') throw new Error(MSG_SEM_SERVIDOR);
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
  mostrarAvisoServidor(false);
  if (resp.status === 204) return null;
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(dados.erro || `Erro ${resp.status}`);
  return dados;
}

async function recarregar() {
  try {
    midias = await api('GET', '/api/midias');
    renderizar();
  } catch (err) {
    if (err.message === MSG_SEM_SERVIDOR) {
      mostrarAvisoServidor(true);
      // tenta de novo sozinho: quando o servidor ligar, a página volta a funcionar
      if (location.protocol !== 'file:') setTimeout(recarregar, 3000);
    } else {
      alert('Não foi possível carregar as mídias: ' + err.message);
    }
  }
}

async function carregarVideos() {
  try {
    [config, videos] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/videos')]);
  } catch {
    videos = [];
  }
}

// Salva um item já existente com algumas mudanças (usado pelo +1 ep e pelo player).
async function atualizarItem(m, mudancas) {
  const atualizado = await api('PUT', `/api/midias/${m.id}`, { ...m, ...mudancas });
  const i = midias.findIndex((x) => x.id === m.id);
  if (i !== -1) midias[i] = atualizado;
  renderizar();
  return atualizado;
}

// ---------- Busca e filtros ----------

function normalizar(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function itensFiltrados() {
  const termo = normalizar(busca.value.trim());
  return midias
    .filter((m) => !termo || normalizar(m.titulo).includes(termo))
    .filter((m) => !filtroTipo.value || m.tipo === filtroTipo.value)
    .filter((m) => !filtroStatus.value || m.status === filtroStatus.value)
    .sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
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

  const capa = criar('div', 'capa');
  const icone = () => { capa.replaceChildren(ICONES_TIPO[m.tipo]); };
  if (m.capaUrl) {
    const img = document.createElement('img');
    img.src = m.capaUrl;
    img.alt = `Capa de ${m.titulo}`;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = icone;
    capa.append(img);
  } else {
    icone();
  }
  if (arquivos.length) {
    capa.classList.add('clicavel');
    capa.title = 'Assistir';
    capa.onclick = () => abrirPlayerItem(m);
  }

  const info = criar('div', 'info');
  info.append(criar('h3', '', m.titulo));

  const etiquetas = criar('div', 'etiquetas');
  etiquetas.append(
    criar('span', 'etiqueta', NOMES_TIPO[m.tipo]),
    criar('span', `etiqueta st-${m.status}`, NOMES_STATUS[m.status]),
  );
  if (arquivos.length) {
    etiquetas.append(criar('span', 'etiqueta', `🎞️ ${arquivos.length} ${arquivos.length === 1 ? 'vídeo' : 'vídeos'}`));
  }
  info.append(etiquetas);

  info.append(criar('span', 'detalhe', m.nota ? `⭐ Nota: ${m.nota}/100` : 'Sem nota'));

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
  if (arquivos.length) {
    const assistir = criar('button', 'btn pequeno primario', '▶ Assistir');
    assistir.onclick = () => abrirPlayerItem(m);
    botoes.append(assistir);
  }
  if (m.tipo !== 'filme' && m.status !== 'concluido'
      && (m.totalEpisodios === null || (m.episodioAtual ?? 0) < m.totalEpisodios)) {
    const mais = criar('button', 'btn pequeno', '+1 ep');
    mais.title = 'Marcar próximo episódio como visto';
    mais.onclick = () => avancarEpisodio(m);
    botoes.append(mais);
  }
  const editar = criar('button', 'btn pequeno', 'Editar');
  editar.onclick = () => abrirFormulario(m);
  const remover = criar('button', 'btn pequeno perigo', 'Remover');
  remover.onclick = () => removerItem(m);
  botoes.append(editar, remover);
  info.append(botoes);

  cartao.append(capa, info);
  return cartao;
}

function renderizar() {
  const itens = itensFiltrados();
  lista.replaceChildren(...itens.map(criarCartao));
  contador.textContent = `${itens.length} de ${midias.length} ${midias.length === 1 ? 'item' : 'itens'}`;
  vazio.hidden = itens.length > 0;
  vazio.textContent = midias.length === 0
    ? 'Nenhuma mídia cadastrada ainda. Clique em "+ Adicionar" para começar!'
    : 'Nenhuma mídia encontrada com esses filtros.';
}

// ---------- Formulário ----------

function atualizarCamposEpisodios() {
  camposEpisodios.hidden = form.tipo.value === 'filme';
}

function renderizarArquivos() {
  const aviso = $('#arquivos-aviso');
  const caixa = $('#arquivos-lista');
  $('#arquivos-contagem').textContent = selecionados.size ? `(${selecionados.size} selecionado(s))` : '';

  if (!config || !config.pastaExiste) {
    aviso.textContent = 'Nenhuma pasta de vídeos configurada. Clique em "📁 Pasta de vídeos" no topo para escolher.';
    aviso.hidden = false;
  } else if (!videos.length) {
    aviso.textContent = `Nenhum vídeo encontrado em ${config.pastaVideos}`;
    aviso.hidden = false;
  } else {
    aviso.hidden = true;
  }

  const termo = normalizar($('#arquivos-busca').value.trim());
  // Vídeos já vinculados aparecem primeiro (inclusive os que sumiram da pasta).
  const caminhos = [...new Set([...[...selecionados].sort(ordemNatural), ...videos.map((v) => v.caminho)])];
  const visiveis = caminhos.filter((c) => !termo || normalizar(c).includes(termo));
  const existentes = new Set(videos.map((v) => v.caminho));

  caixa.replaceChildren(...visiveis.slice(0, 500).map((caminho) => {
    const rotulo = criar('label', 'arquivo');
    const marcar = document.createElement('input');
    marcar.type = 'checkbox';
    marcar.checked = selecionados.has(caminho);
    marcar.onchange = () => {
      if (marcar.checked) selecionados.add(caminho); else selecionados.delete(caminho);
      $('#arquivos-contagem').textContent = selecionados.size ? `(${selecionados.size} selecionado(s))` : '';
    };
    rotulo.append(marcar, criar('span', '', caminho));
    if (!existentes.has(caminho)) rotulo.append(criar('span', 'erro', ' (arquivo não encontrado)'));
    return rotulo;
  }));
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
  atualizarCamposEpisodios();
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
  erroForm.hidden = true;
  try {
    const dados = dadosDoFormulario();
    if (editandoId) await api('PUT', `/api/midias/${editandoId}`, dados);
    else await api('POST', '/api/midias', dados);
    dialogo.close();
    await recarregar();
  } catch (err) {
    erroForm.textContent = err.message;
    erroForm.hidden = false;
  }
}

async function removerItem(m) {
  if (!confirm(`Remover "${m.titulo}"? Os arquivos de vídeo do PC não são apagados. Essa ação não pode ser desfeita.`)) return;
  try {
    await api('DELETE', `/api/midias/${m.id}`);
    await recarregar();
  } catch (err) {
    alert('Erro ao remover: ' + err.message);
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
    await atualizarItem(m, mudancasAoAssistir(m, (m.episodioAtual ?? 0) + 1));
  } catch (err) {
    alert('Erro ao atualizar: ' + err.message);
  }
}

// ---------- Player ----------

const player = $('#player');
const video = $('#video');
const tocando = { item: null, fila: [], indice: 0 };

function abrirPlayerItem(m) {
  const fila = [...(m.arquivos ?? [])].sort(ordemNatural);
  if (!fila.length) return;
  // Séries/animes começam no próximo episódio não visto (ou do início, se já viu todos).
  const vistos = m.episodioAtual ?? 0;
  const inicio = m.tipo === 'filme' || vistos >= fila.length ? 0 : vistos;
  abrirPlayer({ item: m, fila, indice: inicio, titulo: m.titulo });
  if (m.status === 'quero_ver') atualizarItem(m, { status: 'assistindo' }).then((n) => { tocando.item = n; }).catch(() => {});
}

function abrirPlayer({ item = null, fila, indice = 0, titulo }) {
  Object.assign(tocando, { item, fila, indice });
  $('#player-titulo').textContent = titulo;
  player.showModal();
  tocar(indice);
}

function tocar(indice) {
  tocando.indice = indice;
  const caminho = tocando.fila[indice];
  $('#player-erro').hidden = true;
  video.src = urlVideo(caminho);
  video.play().catch(() => { /* o usuário pode apertar play */ });

  const varios = tocando.fila.length > 1;
  $('#player-anterior').disabled = indice === 0;
  $('#player-proximo').disabled = indice >= tocando.fila.length - 1;
  $('.player-controles').hidden = !varios;
  $('#player-episodio').textContent = `${indice + 1} de ${tocando.fila.length} — ${nomeArquivo(caminho)}`;
  renderizarListaPlayer();
}

function renderizarListaPlayer() {
  const listaEl = $('#player-lista');
  listaEl.hidden = tocando.fila.length <= 1;
  listaEl.replaceChildren(...tocando.fila.map((c, i) => {
    const li = criar('li', i === tocando.indice ? 'atual' : '');
    const visto = tocando.item && tocando.item.tipo !== 'filme' && i < (tocando.item.episodioAtual ?? 0);
    li.textContent = (visto ? '✓ ' : '') + nomeArquivo(c);
    li.title = c;
    li.onclick = () => tocar(i);
    return li;
  }));
  listaEl.querySelector('.atual')?.scrollIntoView({ block: 'nearest' });
}

video.addEventListener('ended', async () => {
  const m = tocando.item;
  if (m) {
    try { tocando.item = await atualizarItem(m, mudancasAoAssistir(m, tocando.indice + 1)); } catch { /* ignora */ }
  }
  if (tocando.indice < tocando.fila.length - 1) tocar(tocando.indice + 1);
  else renderizarListaPlayer();
});

video.addEventListener('error', () => {
  if (!video.getAttribute('src')) return;
  const erro = $('#player-erro');
  erro.textContent = 'Não foi possível tocar este vídeo. O arquivo pode ter sido movido ou apagado, '
    + 'ou o formato não é suportado pelo navegador (MP4 funciona melhor; alguns MKV não tocam).';
  erro.hidden = false;
});

function fecharPlayer() {
  video.pause();
  video.removeAttribute('src');
  video.load();
  if (player.open) player.close();
}

$('#player-fechar').onclick = fecharPlayer;
player.addEventListener('close', fecharPlayer);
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
  $('#galeria-pasta').textContent = config && config.pastaExiste
    ? `Pasta: ${config.pastaVideos} — ${videos.length} vídeo(s)`
    : 'Nenhuma pasta de vídeos configurada. Clique em "📁 Pasta de vídeos" no topo para escolher.';

  const termo = normalizar($('#galeria-busca').value.trim());
  const visiveis = videos.filter((v) => !termo || normalizar(v.caminho).includes(termo));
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
    cabecalho.append(criar('h3', '', pasta || '(pasta principal)'));
    const assistirPasta = criar('button', 'btn pequeno', '▶ Assistir pasta');
    assistirPasta.onclick = () => abrirPlayer({ fila: itens.map((v) => v.caminho), titulo: pasta || 'Vídeos' });
    const criarItem = criar('button', 'btn pequeno', '+ Criar item com a pasta');
    criarItem.onclick = () => {
      galeria.close();
      abrirFormulario(null, {
        titulo: pasta ? pasta.split('/').pop() : '',
        tipo: itens.length > 1 ? 'anime' : 'filme',
        arquivos: itens.map((v) => v.caminho),
      });
    };
    cabecalho.append(assistirPasta, criarItem);
    bloco.append(cabecalho);

    const ul = criar('ul', 'videos-galeria');
    for (const v of itens) {
      const li = criar('li');
      const tocar1 = criar('button', 'btn pequeno', '▶');
      tocar1.title = 'Assistir';
      tocar1.onclick = () => abrirPlayer({ fila: [v.caminho], titulo: v.nome });
      li.append(tocar1, criar('span', 'nome-video', v.nome), criar('span', 'detalhe', formatarTamanho(v.tamanho)));
      const m = vinculos.get(v.caminho);
      if (m) li.append(criar('span', 'etiqueta', `em: ${m.titulo}`));
      ul.append(li);
    }
    bloco.append(ul);
    blocos.push(bloco);
  }
  caixa.replaceChildren(...blocos);
  if (!blocos.length && videos.length) caixa.append(criar('p', 'vazio', 'Nenhum vídeo encontrado com essa busca.'));
}

async function abrirGaleria() {
  $('#galeria-busca').value = '';
  $('#galeria-lista').replaceChildren(criar('p', 'detalhe', 'Carregando vídeos...'));
  galeria.showModal();
  await carregarVideos();
  renderizarGaleria();
}

$('#galeria-fechar').onclick = () => galeria.close();
$('#galeria-busca').addEventListener('input', renderizarGaleria);

// ---------- Configuração da pasta ----------

const dialogoConfig = $('#config');
const formConfig = $('#form-config');

async function abrirConfig() {
  $('#erro-config').hidden = true;
  try { config = await api('GET', '/api/config'); } catch { /* usa o que tiver */ }
  formConfig.pastaVideos.value = config?.pastaVideos ?? '';
  dialogoConfig.showModal();
}

formConfig.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  try {
    config = await api('PUT', '/api/config', { pastaVideos: formConfig.pastaVideos.value });
    dialogoConfig.close();
    await abrirGaleria();
  } catch (err) {
    $('#erro-config').textContent = err.message;
    $('#erro-config').hidden = false;
  }
});
$('#config-cancelar').onclick = () => dialogoConfig.close();

// ---------- Eventos ----------

$('#btn-adicionar').onclick = () => abrirFormulario();
$('#btn-galeria').onclick = abrirGaleria;
$('#btn-config').onclick = abrirConfig;
$('#btn-cancelar').onclick = () => dialogo.close();
form.addEventListener('submit', salvarFormulario);
form.tipo.addEventListener('change', atualizarCamposEpisodios);
$('#arquivos-busca').addEventListener('input', renderizarArquivos);
$('#arquivos-todos').onclick = () => {
  for (const c of JSON.parse($('#arquivos-lista').dataset.visiveis || '[]')) selecionados.add(c);
  renderizarArquivos();
};
$('#arquivos-nenhum').onclick = () => { selecionados.clear(); renderizarArquivos(); };
busca.addEventListener('input', renderizar);
filtroTipo.addEventListener('change', renderizar);
filtroStatus.addEventListener('change', renderizar);

recarregar();
carregarVideos();

// Avisa o servidor que o app continua aberto (ele desliga sozinho quando aberto pelo atalho).
setInterval(() => { fetch('/api/ping').catch(() => {}); }, 30 * 1000);
