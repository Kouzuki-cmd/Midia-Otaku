// Servidor simples do App Mídia Perigosa.
// Usa apenas módulos nativos do Node (sem dependências).
// Os dados ficam salvos em data/midias.json e as configurações em data/config.json.
// Os vídeos são lidos de uma pasta do seu PC escolhida no app (padrão: sua pasta "Vídeos").

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'midias.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const PASTA_VIDEOS_PADRAO = process.env.VIDEOS_DIR || path.join(os.homedir(), 'Videos');

const PLAYLISTS_FILE = path.join(DATA_DIR, 'playlists.json');

const TIPOS = ['filme', 'serie', 'anime', 'hentai'];
const STATUS = ['quero_ver', 'assistindo', 'concluido', 'abandonado'];

// Formatos que os navegadores costumam conseguir tocar (MKV depende do codec do arquivo).
const MIME_VIDEO = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mkv': 'video/webm',
};
const MAX_VIDEOS = 10000;

// ---------- Persistência ----------

function lerJson(arquivo, padrao) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return padrao;
    throw err;
  }
}

function gravarJson(arquivo, dados) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = arquivo + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf8');
  fs.renameSync(tmp, arquivo); // escrita atômica: evita arquivo corrompido
}

const carregar = () => lerJson(DATA_FILE, []);
const salvar = (itens) => gravarJson(DATA_FILE, itens);
const carregarPlaylists = () => lerJson(PLAYLISTS_FILE, []);
const salvarPlaylists = (playlists) => gravarJson(PLAYLISTS_FILE, playlists);

function carregarConfig() {
  return { pastaVideos: PASTA_VIDEOS_PADRAO, ...lerJson(CONFIG_FILE, {}) };
}

// A nota era de 1 a 10 e passou a ser de 1 a 100. Na primeira vez que a versão nova roda,
// converte as notas antigas (7 → 70) e marca no config.json para não converter de novo.
function migrarEscalaNota() {
  const config = lerJson(CONFIG_FILE, {});
  if (config.escalaNota === 100) return;
  const itens = carregar();
  if (itens.some((i) => i.nota)) {
    for (const i of itens) if (i.nota) i.nota = Math.min(100, i.nota * 10);
    salvar(itens);
  }
  gravarJson(CONFIG_FILE, { ...config, escalaNota: 100 });
}

// ---------- Vídeos ----------

function pastaExiste(pasta) {
  try { return fs.statSync(pasta).isDirectory(); } catch { return false; }
}

// Lista os vídeos da pasta (e subpastas). Caminhos são relativos à pasta e usam "/".
function listarVideos(raiz) {
  const videos = [];
  const pilha = [''];
  while (pilha.length && videos.length < MAX_VIDEOS) {
    const rel = pilha.pop();
    let entradas;
    try { entradas = fs.readdirSync(path.join(raiz, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      if (e.name.startsWith('.') || e.name.startsWith('$')) continue;
      const relFilho = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) pilha.push(relFilho);
      else if (e.isFile() && MIME_VIDEO[path.extname(e.name).toLowerCase()]) {
        let tamanho = 0;
        try { tamanho = fs.statSync(path.join(raiz, relFilho)).size; } catch { /* ignora */ }
        videos.push({ caminho: relFilho, nome: e.name, pasta: rel, tamanho });
      }
    }
  }
  return videos.sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true }));
}

// Converte um caminho relativo em absoluto, garantindo que fique dentro da pasta de vídeos.
function resolverVideo(raiz, relativo) {
  const base = path.resolve(raiz);
  const absoluto = path.resolve(base, relativo);
  if (absoluto !== base && !absoluto.startsWith(base + path.sep)) return null;
  return absoluto;
}

function servirVideo(req, res, url) {
  const relativo = url.searchParams.get('c') || '';
  const { pastaVideos } = carregarConfig();
  const arquivo = resolverVideo(pastaVideos, relativo);
  const tipo = MIME_VIDEO[path.extname(relativo).toLowerCase()];
  let stat;
  try { stat = arquivo && tipo ? fs.statSync(arquivo) : null; } catch { stat = null; }
  if (!stat || !stat.isFile()) { res.writeHead(404); return res.end('Vídeo não encontrado'); }

  // Suporte a "Range": permite avançar/voltar no vídeo sem baixar tudo.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let inicio = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let fim = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    inicio = Math.max(0, inicio);
    fim = Math.min(fim, stat.size - 1);
    if (inicio > fim) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    res.writeHead(206, {
      'Content-Type': tipo,
      'Content-Length': fim - inicio + 1,
      'Content-Range': `bytes ${inicio}-${fim}/${stat.size}`,
      'Accept-Ranges': 'bytes',
    });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(arquivo, { start: inicio, end: fim }).pipe(res);
  }

  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(arquivo).pipe(res);
}

// ---------- Validação ----------

function inteiroOuNulo(valor, nomeCampo, min, max) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
    const faixa = max !== undefined ? `entre ${min} e ${max}` : `maior ou igual a ${min}`;
    throw new Error(`${nomeCampo} deve ser um número inteiro ${faixa}.`);
  }
  return n;
}

function validar(dados) {
  const titulo = String(dados.titulo ?? '').trim();
  if (!titulo) throw new Error('O título é obrigatório.');
  if (!TIPOS.includes(dados.tipo)) throw new Error('Tipo inválido.');
  if (!STATUS.includes(dados.status)) throw new Error('Status inválido.');

  const nota = inteiroOuNulo(dados.nota, 'A nota', 1, 100);
  let episodioAtual = null;
  let totalEpisodios = null;
  if (dados.tipo !== 'filme') {
    episodioAtual = inteiroOuNulo(dados.episodioAtual, 'O episódio atual', 0);
    totalEpisodios = inteiroOuNulo(dados.totalEpisodios, 'O total de episódios', 1);
    if (episodioAtual !== null && totalEpisodios !== null && episodioAtual > totalEpisodios) {
      throw new Error('O episódio atual não pode ser maior que o total de episódios.');
    }
  }

  const capaUrl = String(dados.capaUrl ?? '').trim();
  if (capaUrl && !/^https?:\/\//i.test(capaUrl)) {
    throw new Error('A URL da capa deve começar com http:// ou https://');
  }

  const arquivos = validarCaminhos(dados.arquivos);

  const generos = dados.generos ?? [];
  if (!Array.isArray(generos) || generos.length > 30 || generos.some((g) => typeof g !== 'string')) {
    throw new Error('Lista de gêneros inválida.');
  }
  const generosLimpos = [...new Set(generos.map((g) => g.trim()).filter(Boolean))];
  if (generosLimpos.some((g) => g.length > 40)) throw new Error('Cada gênero pode ter no máximo 40 letras.');

  return {
    titulo, tipo: dados.tipo, status: dados.status, nota, episodioAtual, totalEpisodios, capaUrl,
    generos: generosLimpos, arquivos,
  };
}

function validarCaminhos(lista) {
  const caminhos = lista ?? [];
  if (!Array.isArray(caminhos) || caminhos.length > 5000
      || caminhos.some((a) => typeof a !== 'string' || !a || a.length > 1000)) {
    throw new Error('Lista de arquivos de vídeo inválida.');
  }
  return [...new Set(caminhos)];
}

function validarPlaylist(dados) {
  const nome = String(dados.nome ?? '').trim();
  if (!nome) throw new Error('Dê um nome para a playlist.');
  if (nome.length > 100) throw new Error('O nome da playlist pode ter no máximo 100 letras.');
  return { nome, videos: validarCaminhos(dados.videos) };
}

// ---------- HTTP ----------

function responderJson(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(corpo === undefined ? '' : JSON.stringify(corpo));
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (parte) => {
      dados += parte;
      if (dados.length > 5e6) reject(new Error('Requisição muito grande.'));
    });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); }
      catch { reject(new Error('JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function servirArquivo(req, res) {
  const caminhoUrl = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const relativo = caminhoUrl === '/' ? 'index.html' : caminhoUrl.slice(1);
  const arquivo = path.resolve(PUBLIC_DIR, relativo);
  if (!arquivo.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); return res.end();
  }
  fs.readFile(arquivo, (err, conteudo) => {
    if (err) { res.writeHead(404); return res.end('Não encontrado'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(arquivo)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(conteudo);
  });
}

async function tratarConfig(req, res) {
  if (req.method === 'GET') {
    const config = carregarConfig();
    return responderJson(res, 200, { ...config, pastaExiste: pastaExiste(config.pastaVideos) });
  }
  if (req.method === 'PUT') {
    const { pastaVideos } = await lerCorpo(req);
    const pasta = String(pastaVideos ?? '').trim().replace(/^"(.*)"$/, '$1');
    if (!pasta || !path.isAbsolute(pasta)) throw new Error('Informe o caminho completo da pasta, por exemplo C:\\Users\\Voce\\Videos');
    if (!pastaExiste(pasta)) throw new Error('Essa pasta não existe ou não pode ser aberta.');
    const config = { ...carregarConfig(), pastaVideos: path.resolve(pasta) };
    gravarJson(CONFIG_FILE, config);
    return responderJson(res, 200, { ...config, pastaExiste: true });
  }
  return responderJson(res, 405, { erro: 'Método não permitido.' });
}

async function tratarPlaylists(req, res, id) {
  const playlists = carregarPlaylists();
  if (!id && req.method === 'GET') return responderJson(res, 200, playlists);

  if (!id && req.method === 'POST') {
    const agora = new Date().toISOString();
    const nova = { id: crypto.randomUUID(), ...validarPlaylist(await lerCorpo(req)), criadoEm: agora, atualizadoEm: agora };
    playlists.push(nova);
    salvarPlaylists(playlists);
    return responderJson(res, 201, nova);
  }

  const indice = playlists.findIndex((p) => p.id === id);
  if (!id || indice === -1) return responderJson(res, 404, { erro: 'Playlist não encontrada.' });

  if (req.method === 'GET') return responderJson(res, 200, playlists[indice]);

  if (req.method === 'PUT') {
    playlists[indice] = { ...playlists[indice], ...validarPlaylist(await lerCorpo(req)), atualizadoEm: new Date().toISOString() };
    salvarPlaylists(playlists);
    return responderJson(res, 200, playlists[indice]);
  }

  if (req.method === 'DELETE') {
    playlists.splice(indice, 1);
    salvarPlaylists(playlists);
    res.writeHead(204); return res.end();
  }

  return responderJson(res, 405, { erro: 'Método não permitido.' });
}

async function tratarApi(req, res, url) {
  const partes = url.pathname.split('/').filter(Boolean); // ['api','midias',id?]

  try {
    if (partes[1] === 'config' && partes.length === 2) return await tratarConfig(req, res);

    if (partes[1] === 'videos' && partes.length === 2 && req.method === 'GET') {
      const { pastaVideos } = carregarConfig();
      if (!pastaExiste(pastaVideos)) return responderJson(res, 200, []);
      return responderJson(res, 200, listarVideos(pastaVideos));
    }

    if (partes[1] === 'playlists' && partes.length <= 3) return await tratarPlaylists(req, res, partes[2]);

    if (partes[1] !== 'midias' || partes.length > 3) return responderJson(res, 404, { erro: 'Rota não encontrada.' });
    const id = partes[2];
    const itens = carregar();

    if (!id && req.method === 'GET') return responderJson(res, 200, itens);

    if (!id && req.method === 'POST') {
      const agora = new Date().toISOString();
      const novo = { id: crypto.randomUUID(), ...validar(await lerCorpo(req)), criadoEm: agora, atualizadoEm: agora };
      itens.push(novo);
      salvar(itens);
      return responderJson(res, 201, novo);
    }

    const indice = itens.findIndex((i) => i.id === id);
    if (id && indice === -1) return responderJson(res, 404, { erro: 'Item não encontrado.' });

    if (id && req.method === 'GET') return responderJson(res, 200, itens[indice]);

    if (id && req.method === 'PUT') {
      const atualizado = { ...itens[indice], ...validar(await lerCorpo(req)), atualizadoEm: new Date().toISOString() };
      itens[indice] = atualizado;
      salvar(itens);
      return responderJson(res, 200, atualizado);
    }

    if (id && req.method === 'DELETE') {
      itens.splice(indice, 1);
      salvar(itens);
      res.writeHead(204); return res.end();
    }

    return responderJson(res, 405, { erro: 'Método não permitido.' });
  } catch (err) {
    return responderJson(res, 400, { erro: err.message });
  }
}

// Quando aberto pelo atalho (abrir-app.ps1), o servidor roda escondido. Para não ficar ligado
// para sempre, ele desliga sozinho se nenhuma janela do app der sinal de vida por alguns minutos.
// A página manda um "ping" a cada 30 segundos enquanto está aberta.
const AUTO_DESLIGAR = process.env.AUTO_DESLIGAR === '1';
const MINUTOS_SEM_USO = Number(process.env.MINUTOS_SEM_USO) || 5;
let ultimoContato = Date.now();
if (AUTO_DESLIGAR) {
  const limite = MINUTOS_SEM_USO * 60 * 1000;
  setInterval(() => {
    if (Date.now() - ultimoContato > limite) {
      console.log('Nenhuma janela do app aberta. Desligando.');
      process.exit(0);
    }
  }, Math.min(15 * 1000, limite / 3)).unref();
}

const servidor = http.createServer((req, res) => {
  ultimoContato = Date.now();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/ping') {
    res.writeHead(204); res.end();
  } else if (url.pathname.startsWith('/api/')) {
    tratarApi(req, res, url).catch((err) => responderJson(res, 500, { erro: err.message }));
  } else if (url.pathname === '/video' && (req.method === 'GET' || req.method === 'HEAD')) {
    servirVideo(req, res, url);
  } else if (req.method === 'GET') {
    servirArquivo(req, res);
  } else {
    res.writeHead(405); res.end();
  }
});

servidor.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`A porta ${PORT} já está em uso. O app provavelmente já está aberto: acesse http://localhost:${PORT}`);
    process.exit(1);
  }
  throw err;
});

migrarEscalaNota();

servidor.listen(PORT, '127.0.0.1', () => {
  console.log(`App Mídia Perigosa rodando em http://localhost:${PORT}`);
  console.log('Para parar, pressione Ctrl+C ou feche esta janela.');
});
