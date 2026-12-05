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
let editandoId = null;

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

// ---------- API ----------

async function api(metodo, url, corpo) {
  const resp = await fetch(url, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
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
    alert('Não foi possível carregar as mídias: ' + err.message);
  }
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

  const info = criar('div', 'info');
  info.append(criar('h3', '', m.titulo));

  const etiquetas = criar('div', 'etiquetas');
  etiquetas.append(
    criar('span', 'etiqueta', NOMES_TIPO[m.tipo]),
    criar('span', `etiqueta st-${m.status}`, NOMES_STATUS[m.status]),
  );
  info.append(etiquetas);

  info.append(criar('span', 'detalhe', m.nota ? `⭐ Nota: ${m.nota}/10` : 'Sem nota'));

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

// ---------- Ações ----------

function atualizarCamposEpisodios() {
  const ehFilme = form.tipo.value === 'filme';
  camposEpisodios.hidden = ehFilme;
}

function abrirFormulario(m = null) {
  editandoId = m ? m.id : null;
  $('#titulo-dialogo').textContent = m ? 'Editar mídia' : 'Adicionar mídia';
  form.reset();
  erroForm.hidden = true;
  if (m) {
    form.titulo.value = m.titulo;
    form.tipo.value = m.tipo;
    form.status.value = m.status;
    form.nota.value = m.nota ?? '';
    form.episodioAtual.value = m.episodioAtual ?? '';
    form.totalEpisodios.value = m.totalEpisodios ?? '';
    form.capaUrl.value = m.capaUrl ?? '';
  }
  atualizarCamposEpisodios();
  dialogo.showModal();
  form.titulo.focus();
}

function dadosDoFormulario() {
  return {
    titulo: form.titulo.value,
    tipo: form.tipo.value,
    status: form.status.value,
    nota: form.nota.value,
    episodioAtual: form.episodioAtual.value,
    totalEpisodios: form.totalEpisodios.value,
    capaUrl: form.capaUrl.value,
  };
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
  if (!confirm(`Remover "${m.titulo}"? Essa ação não pode ser desfeita.`)) return;
  try {
    await api('DELETE', `/api/midias/${m.id}`);
    await recarregar();
  } catch (err) {
    alert('Erro ao remover: ' + err.message);
  }
}

async function avancarEpisodio(m) {
  const proximo = (m.episodioAtual ?? 0) + 1;
  const dados = { ...m, episodioAtual: proximo };
  if (m.status === 'quero_ver') dados.status = 'assistindo';
  if (m.totalEpisodios && proximo >= m.totalEpisodios) dados.status = 'concluido';
  try {
    await api('PUT', `/api/midias/${m.id}`, dados);
    await recarregar();
  } catch (err) {
    alert('Erro ao atualizar: ' + err.message);
  }
}

// ---------- Eventos ----------

$('#btn-adicionar').onclick = () => abrirFormulario();
$('#btn-cancelar').onclick = () => dialogo.close();
form.addEventListener('submit', salvarFormulario);
form.tipo.addEventListener('change', atualizarCamposEpisodios);
busca.addEventListener('input', renderizar);
filtroTipo.addEventListener('change', renderizar);
filtroStatus.addEventListener('change', renderizar);

recarregar();
