// Servidor simples do App Mídia Otaku.
// Usa apenas módulos nativos do Node (sem dependências).
// Os dados ficam salvos em data/midias.json e as configurações em data/config.json.
// Os vídeos são lidos das pastas do seu PC escolhidas no app (padrão: sua pasta "Vídeos").

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream');
const { execFile } = require('node:child_process');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'midias.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const PASTA_VIDEOS_PADRAO = process.env.VIDEOS_DIR || path.join(os.homedir(), 'Videos');
const PASTA_IMAGENS = path.join(os.homedir(), 'Pictures');

const PLAYLISTS_FILE = path.join(DATA_DIR, 'playlists.json');
const HISTORICO_FILE = path.join(DATA_DIR, 'historico.json');
const MINIATURAS_DIR = path.join(DATA_DIR, 'miniaturas');

const TIPOS = ['filme', 'serie', 'anime', 'hentai', 'nsfw'];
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
// Wallpapers: só imagens comuns (o Windows não aceita wallpaper animado sem programas extras).
const MIME_IMAGEM = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.bmp': 'image/bmp',
  '.webp': 'image/webp',
};

// ---------- Persistência ----------

// Lê um arquivo JSON. Se ele estiver estragado (ex.: o PC desligou no meio da gravação),
// usa a cópia de segurança ".bak" feita na gravação anterior, em vez de deixar o app sem funcionar.
function lerJson(arquivo, padrao) {
  const ler = (caminho) => JSON.parse(fs.readFileSync(caminho, 'utf8').replace(/^﻿/, ''));
  try {
    return ler(arquivo);
  } catch (err) {
    if (err.code === 'ENOENT') return padrao;
    if (!(err instanceof SyntaxError)) throw err;
    try {
      const copia = ler(arquivo + '.bak');
      // guarda o arquivo estragado (para não perder nada) e volta a usar a cópia boa
      fs.copyFileSync(arquivo, `${arquivo}.estragado-${Date.now()}`);
      fs.copyFileSync(arquivo + '.bak', arquivo);
      console.error(`${path.basename(arquivo)} estava estragado; usando a cópia de segurança.`);
      return copia;
    } catch {
      throw new Error(`O arquivo ${path.basename(arquivo)} está estragado e não há cópia de segurança. `
        + 'Veja a pasta "data" do app.');
    }
  }
}

// Grava de forma segura: escreve num arquivo temporário, força a gravação no disco e só então
// troca pelo arquivo verdadeiro. O arquivo anterior fica guardado como ".bak".
function gravarJson(arquivo, dados) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const tmp = arquivo + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, JSON.stringify(dados, null, 2));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.existsSync(arquivo)) {
    try { JSON.parse(fs.readFileSync(arquivo, 'utf8')); fs.copyFileSync(arquivo, arquivo + '.bak'); } catch { /* não guarda cópia de arquivo estragado */ }
  }
  // No Windows, o antivírus ou o OneDrive às vezes seguram o arquivo por um instante: tenta de novo.
  for (let tentativa = 1; ; tentativa++) {
    try { fs.renameSync(tmp, arquivo); return; } catch (err) {
      if (tentativa >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * tentativa);
    }
  }
}

const carregar = () => lerJson(DATA_FILE, []);
const salvar = (itens) => gravarJson(DATA_FILE, itens);
// Uma playlist tem "itens": obras da Biblioteca ({ tipo: 'obra', id }) ou vídeos avulsos
// ({ tipo: 'video', caminho }). As playlists antigas só tinham "videos" e são convertidas ao ler.
// A "Minha lista" sempre existe, vem primeiro e não pode ser renomeada nem excluída.
const MINHA_LISTA = 'minha-lista';
function carregarPlaylists() {
  const playlists = lerJson(PLAYLISTS_FILE, []).map((p) => {
    if (Array.isArray(p.itens)) return p;
    const { videos = [], ...resto } = p;
    return { ...resto, itens: videos.map((caminho) => ({ tipo: 'video', caminho })) };
  });
  const i = playlists.findIndex((p) => p.id === MINHA_LISTA);
  const minha = i === -1 ? { id: MINHA_LISTA, itens: [] } : playlists.splice(i, 1)[0];
  return [{ ...minha, nome: 'Minha lista', fixa: true }, ...playlists];
}
const salvarPlaylists = (playlists) => gravarJson(PLAYLISTS_FILE, playlists);

function carregarConfig() {
  const config = lerJson(CONFIG_FILE, {});
  return {
    ...config,
    pastas: Array.isArray(config.pastas) ? config.pastas : (pastaExiste(PASTA_VIDEOS_PADRAO) ? [PASTA_VIDEOS_PADRAO] : []),
    mostrarHentai: config.mostrarHentai !== false,
    pastasWallpapers: Array.isArray(config.pastasWallpapers) ? config.pastasWallpapers : [],
  };
}

// Antes o app tinha uma pasta só ("pastaVideos") e guardava os vídeos com o caminho relativo a ela.
// Agora aceita várias pastas, então os vídeos passam a ser guardados com o caminho completo.
function migrarPastas() {
  const config = lerJson(CONFIG_FILE, {});
  if (Array.isArray(config.pastas)) return;
  const antiga = config.pastaVideos || PASTA_VIDEOS_PADRAO;
  const completo = (c) => (path.isAbsolute(c) ? c : path.join(antiga, c));
  const itens = carregar();
  if (itens.some((i) => i.arquivos?.length)) {
    for (const i of itens) if (i.arquivos) i.arquivos = i.arquivos.map(completo);
    salvar(itens);
  }
  const playlists = carregarPlaylists();
  if (playlists.some((p) => p.itens.length)) {
    for (const p of playlists) {
      for (const item of p.itens) if (item.tipo === 'video') item.caminho = completo(item.caminho);
    }
    salvarPlaylists(playlists);
  }
  const { pastaVideos, ...resto } = config;
  gravarJson(CONFIG_FILE, {
    ...resto,
    pastas: pastaExiste(antiga) ? [path.resolve(antiga)] : [],
    pastaVideosAntiga: path.resolve(antiga), // usado pelo app para não perder onde você parou nos vídeos
  });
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

// Pastas do sistema e de programas: nunca têm vídeos seus e deixariam a busca bem lenta.
const PASTAS_IGNORADAS = new Set(['windows', 'program files', 'program files (x86)', 'programdata', 'appdata',
  'system volume information', 'recovery', 'perflogs', 'node_modules', 'msocache', 'config.msi',
  'windows.old', 'onedrivetemp', 'steamapps', 'xboxgames', 'windowsapps',
  // programas e jogos instalados guardam vídeos internos (telas de abertura, etc.) nessas pastas
  'riot games', 'epic games', 'ea games', 'resources', 'assets', 'cache', 'temp', 'tmp']);
const ignorarPasta = (nome) => nome.startsWith('.') || nome.startsWith('$') || PASTAS_IGNORADAS.has(nome.toLowerCase());
const ehVideo = (nome) => Boolean(MIME_VIDEO[path.extname(nome).toLowerCase()]);

// Percorre uma pasta e as subpastas, chamando aoAchar(pasta, entrada) para cada vídeo.
// É assíncrono para o app não travar enquanto procura em discos grandes.
async function percorrer(raiz, aoAchar, { limiteMs = Infinity, parar = () => false, filtro = ehVideo } = {}) {
  const prazo = Date.now() + limiteMs;
  const pilha = [raiz];
  let completo = true;
  while (pilha.length) {
    if (parar() || Date.now() > prazo) { completo = false; break; }
    const pasta = pilha.pop();
    let entradas;
    try { entradas = await fs.promises.readdir(pasta, { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      if (e.isDirectory()) { if (!ignorarPasta(e.name)) pilha.push(path.join(pasta, e.name)); }
      else if (e.isFile() && filtro(e.name)) await aoAchar(pasta, e);
    }
  }
  return completo;
}

async function tamanhoDe(arquivo) {
  try { return (await fs.promises.stat(arquivo)).size; } catch { return 0; }
}

// Lista os vídeos de todas as pastas escolhidas. "caminho" é o caminho completo do arquivo.
async function listarVideos(pastas) {
  const vistos = new Map();
  for (const raiz of pastas) {
    if (!pastaExiste(raiz)) continue;
    await percorrer(raiz, async (pasta, e) => {
      const caminho = path.join(pasta, e.name);
      if (vistos.has(caminho)) return;
      vistos.set(caminho, { caminho, nome: e.name, pasta, tamanho: await tamanhoDe(caminho) });
    }, { parar: () => vistos.size >= MAX_VIDEOS });
  }
  return [...vistos.values()].sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true }));
}

// Discos do PC (C:\, D:\...). Fora do Windows, a pasta pessoal.
function discos() {
  if (process.platform !== 'win32') return [os.homedir()];
  return 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`).filter(pastaExiste);
}

// Procura vídeos em todos os discos e sugere as pastas onde eles estão.
// Em vez de listar cada subpasta, sobe até a pasta que agrupa os vídeos (ex.: D:\Videos\Anime).
async function procurarPastas(raizes = discos(), limiteMs = 90 * 1000) {
  // Ignora vídeos minúsculos (animações de programas, etc.). Nos testes, o limite é trocado.
  const MIN_BYTES = Number(process.env.MIN_BYTES_VIDEO ?? 2 * 1024 * 1024);
  const diretos = new Map();
  const completo = await Promise.all(raizes.map((raiz) => percorrer(raiz, async (pasta, e) => {
    if (await tamanhoDe(path.join(pasta, e.name)) < MIN_BYTES) return;
    diretos.set(pasta, (diretos.get(pasta) ?? 0) + 1);
  }, { limiteMs }))).then((r) => r.every(Boolean));

  // Soma os vídeos de cada pasta com os das subpastas e anota quais subpastas têm vídeos.
  const total = new Map();
  const filhos = new Map();
  for (const [pasta, n] of diretos) {
    let atual = pasta;
    while (true) {
      total.set(atual, (total.get(atual) ?? 0) + n);
      if (raizes.includes(atual)) break;
      const pai = path.dirname(atual);
      if (pai === atual) break;
      if (!filhos.has(pai)) filhos.set(pai, new Set());
      filhos.get(pai).add(atual);
      atual = pai;
    }
  }

  // Discos inteiros e a pasta do usuário não são sugeridos (seriam grandes demais): desce para as subpastas.
  const naoSugerir = new Set([...raizes, path.dirname(os.homedir()), os.homedir()].map((p) => path.resolve(p)));
  const sugestoes = [];
  const descer = (pasta) => {
    const sub = [...(filhos.get(pasta) ?? [])];
    if (!naoSugerir.has(path.resolve(pasta)) && (diretos.has(pasta) || sub.length !== 1)) {
      sugestoes.push({ caminho: pasta, quantidade: total.get(pasta) });
      return;
    }
    for (const s of sub) descer(s);
  };
  for (const r of raizes) if (total.has(r)) descer(r);
  sugestoes.sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true }));
  return { pastas: sugestoes, completo };
}

// Só toca arquivos que estão dentro de uma das pastas escolhidas.
// No Windows, "D:\Videos" e "d:\videos" são a mesma pasta.
const chaveCaminho = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));

function dentroDasPastas(arquivo, pastas) {
  const absoluto = chaveCaminho(arquivo);
  return pastas.some((p) => {
    const base = chaveCaminho(p);
    return absoluto.startsWith(base.endsWith(path.sep) ? base : base + path.sep);
  });
}

function servirVideo(req, res, url) {
  const pedido = url.searchParams.get('c') || '';
  const { pastas } = carregarConfig();
  const arquivo = path.isAbsolute(pedido) && dentroDasPastas(pedido, pastas) ? path.resolve(pedido) : null;
  const tipo = MIME_VIDEO[path.extname(pedido).toLowerCase()];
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
    return enviarArquivo(arquivo, res, { start: inicio, end: fim });
  }

  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
  if (req.method === 'HEAD') return res.end();
  enviarArquivo(arquivo, res);
}

// pipeline fecha o arquivo quando o player para de pedir (pular, fechar) e não derruba o servidor
// se o vídeo for apagado ou o HD desconectado no meio.
function enviarArquivo(arquivo, res, opcoes) {
  pipeline(fs.createReadStream(arquivo, opcoes), res, () => { /* conexão encerrada: nada a fazer */ });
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

  const anotacao = String(dados.anotacao ?? '').trim();
  if (anotacao.length > 2000) throw new Error('A anotação pode ter no máximo 2000 letras.');

  return {
    titulo, tipo: dados.tipo, status: dados.status, nota, episodioAtual, totalEpisodios, capaUrl,
    generos: generosLimpos, arquivos, anotacao,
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
  // Aceita o formato antigo (só "videos") para não quebrar nada.
  const brutos = dados.itens ?? validarCaminhos(dados.videos).map((caminho) => ({ tipo: 'video', caminho }));
  if (!Array.isArray(brutos) || brutos.length > 5000) throw new Error('Lista de itens da playlist inválida.');
  const itens = [];
  const vistos = new Set();
  for (const item of brutos) {
    const valido = item && ((item.tipo === 'obra' && typeof item.id === 'string' && item.id && item.id.length <= 100)
      || (item.tipo === 'video' && typeof item.caminho === 'string' && item.caminho && item.caminho.length <= 1000));
    if (!valido) throw new Error('Lista de itens da playlist inválida.');
    const chave = item.tipo === 'obra' ? 'obra:' + item.id : 'video:' + item.caminho;
    if (vistos.has(chave)) continue; // a mesma obra ou vídeo só entra uma vez
    vistos.add(chave);
    itens.push(item.tipo === 'obra' ? { tipo: 'obra', id: item.id } : { tipo: 'video', caminho: item.caminho });
  }
  return { nome, itens };
}

// ---------- HTTP ----------

function responderJson(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(corpo === undefined ? '' : JSON.stringify(corpo));
}

// O corpo é lido uma vez só e guardado: tratarApi lê antes de qualquer arquivo de dados ser aberto,
// assim dois pedidos ao mesmo tempo nunca gravam um por cima do outro com uma cópia velha.
function lerCorpo(req) {
  if (req.corpoLido) return req.corpoLido;
  req.corpoLido = new Promise((resolve, reject) => {
    let dados = '';
    req.setEncoding('utf8'); // não quebra letras acentuadas que chegam divididas em dois pedaços
    req.on('data', (parte) => {
      dados += parte;
      if (dados.length > 5e6) {
        reject(new Error('Requisição muito grande.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); }
      catch { reject(new Error('JSON inválido.')); }
    });
    req.on('error', reject);
  });
  return req.corpoLido;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function servirArquivo(req, res) {
  let caminhoUrl;
  try { caminhoUrl = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch {
    res.writeHead(400); return res.end('Endereço inválido');
  }
  const relativo = caminhoUrl === '/' ? 'index.html' : caminhoUrl.slice(1);
  const arquivo = path.resolve(PUBLIC_DIR, relativo);
  if (!arquivo.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); return res.end();
  }
  fs.readFile(arquivo, (err, conteudo) => {
    if (err) { res.writeHead(404); return res.end('Não encontrado'); }
    const tipo = MIME[path.extname(arquivo)] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': tipo,
      'Cache-Control': 'no-cache',
      ...(tipo.startsWith('text/html') ? { 'Content-Security-Policy': POLITICA_PAGINA } : {}),
    });
    res.end(conteudo);
  });
}

// O que o app recebe: cada pasta com a informação se ela existe (um HD externo pode estar desligado).
function configParaApp(config) {
  return {
    pastas: config.pastas.map((caminho) => ({ caminho, existe: pastaExiste(caminho) })),
    mostrarHentai: config.mostrarHentai,
    pastaVideosAntiga: config.pastaVideosAntiga ?? null,
    pastasWallpapers: config.pastasWallpapers.map((caminho) => ({ caminho, existe: pastaExiste(caminho) })),
    wallpaperAtual: config.wallpaperAtual ?? null,
    pastaImagens: pastaExiste(PASTA_IMAGENS) ? PASTA_IMAGENS : null,
  };
}

function validarPastas(lista, atuais) {
  if (!Array.isArray(lista) || lista.length > 100 || lista.some((p) => typeof p !== 'string')) {
    throw new Error('Lista de pastas inválida.');
  }
  const pastas = [];
  for (const bruto of lista) {
    const pasta = bruto.trim().replace(/^"(.*)"$/, '$1');
    if (!pasta || !path.isAbsolute(pasta)) {
      throw new Error('Informe o caminho completo da pasta, por exemplo C:\\Users\\Voce\\Videos');
    }
    const resolvida = path.resolve(pasta);
    // Pastas já salvas podem estar num HD desligado: continuam na lista. Novas precisam existir.
    const jaSalva = atuais.some((a) => chaveCaminho(a) === chaveCaminho(resolvida));
    if (!jaSalva && !pastaExiste(resolvida)) {
      throw new Error(`A pasta "${pasta}" não existe ou não pode ser aberta.`);
    }
    if (!pastas.some((p) => chaveCaminho(p) === chaveCaminho(resolvida))) pastas.push(resolvida);
  }
  // Se uma pasta está dentro de outra da lista, ela é desnecessária (os vídeos já aparecem).
  return pastas.filter((p) => !pastas.some((outra) => outra !== p && dentroDasPastas(p, [outra])));
}

async function tratarConfig(req, res) {
  if (req.method === 'GET') return responderJson(res, 200, configParaApp(carregarConfig()));
  if (req.method === 'PUT') {
    const corpo = await lerCorpo(req);
    const config = carregarConfig();
    if (corpo.pastas !== undefined) config.pastas = validarPastas(corpo.pastas, config.pastas);
    if (corpo.pastasWallpapers !== undefined) {
      config.pastasWallpapers = validarPastas(corpo.pastasWallpapers, config.pastasWallpapers);
    }
    if (corpo.mostrarHentai !== undefined) {
      if (typeof corpo.mostrarHentai !== 'boolean') throw new Error('Valor inválido para "mostrar hentai".');
      config.mostrarHentai = corpo.mostrarHentai;
    }
    gravarJson(CONFIG_FILE, config);
    return responderJson(res, 200, configParaApp(config));
  }
  return responderJson(res, 405, { erro: 'Método não permitido.' });
}

// Guarda a lista de vídeos por alguns segundos: abrir a Galeria, as Playlists e o formulário
// em seguida não precisa ler as pastas de novo a cada vez.
let cacheVideos = { chave: '', quando: 0, lista: null };
async function listarVideosComCache(pastas) {
  const chave = JSON.stringify(pastas);
  if (cacheVideos.lista && cacheVideos.chave === chave && Date.now() - cacheVideos.quando < 10 * 1000) {
    return cacheVideos.lista;
  }
  const lista = await listarVideos(pastas);
  cacheVideos = { chave, quando: Date.now(), lista };
  return lista;
}

// Vídeos que mudaram de pasta: se um arquivo de uma obra ou playlist sumiu, procura nas pastas de vídeos
// um arquivo com o mesmo nome e atualiza o caminho. Só troca quando existe exatamente um arquivo com aquele nome.
let ultimaProcuraMovidos = { chave: '', quando: 0 };
function nomeGenerico(caminho) {
  const nome = path.parse(caminho).name.toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\b(ep|eps|episode|episodio|episódio|epis|cap|capitulo|capítulo|parte|part|video|vídeo|final|s|e|v)\b/g, ' ')
    .replace(/[^a-zà-ÿ]/g, '');
  return nome.length < 3;
}
async function reencontrarMovidos() {
  const existe = (c) => { try { return fs.statSync(c).isFile(); } catch { return false; } };
  // Vídeo de um HD externo desconectado não mudou de pasta: só não está acessível agora.
  const sumiu = (c) => !existe(c) && pastaExiste(path.parse(c).root);
  const faltando = new Set();
  for (const i of carregar()) for (const c of i.arquivos ?? []) if (sumiu(c)) faltando.add(c);
  for (const p of carregarPlaylists()) {
    for (const it of p.itens) if (it.tipo === 'video' && sumiu(it.caminho)) faltando.add(it.caminho);
  }
  if (!faltando.size) return {};
  // Se os mesmos arquivos continuam sumidos, não lê as pastas de novo a cada pedido.
  const chave = [...faltando].sort().join('\n');
  if (ultimaProcuraMovidos.chave === chave && Date.now() - ultimaProcuraMovidos.quando < 30 * 1000) return {};
  ultimaProcuraMovidos = { chave, quando: Date.now() };

  const porNome = new Map();
  // Lê as pastas na hora (sem a lista guardada de segundos atrás): o vídeo pode ter acabado de ser movido.
  const pastas = carregarConfig().pastas;
  const lista = await listarVideos(pastas);
  cacheVideos = { chave: JSON.stringify(pastas), quando: Date.now(), lista };
  for (const v of lista) {
    const nome = v.nome.toLowerCase();
    porNome.set(nome, porNome.has(nome) ? null : v.caminho); // nome repetido: não dá para saber qual é
  }
  // Vídeos que já estão em uso no app são outros vídeos, não o que sumiu.
  const emUso = new Set();
  for (const i of carregar()) for (const c of i.arquivos ?? []) if (existe(c)) emUso.add(chaveCaminho(c));
  const movidos = {};
  for (const c of faltando) {
    const novo = porNome.get(path.basename(c).toLowerCase());
    if (!novo || !existe(novo) || emUso.has(chaveCaminho(novo))) continue;
    // Nome genérico ("01.mkv", "Episódio 3.mp4"): só vale se a pasta também tiver o mesmo nome,
    // senão um episódio poderia ir parar em outro anime.
    if (nomeGenerico(c) && path.basename(path.dirname(c)).toLowerCase() !== path.basename(path.dirname(novo)).toLowerCase()) continue;
    movidos[c] = novo;
  }
  if (!Object.keys(movidos).length) return movidos;

  // Lê de novo e grava sem pausas no meio, para não desfazer outra gravação feita durante a procura.
  const trocar = (c) => movidos[c] ?? c;
  const itens = carregar();
  let mudouItens = false;
  for (const i of itens) {
    if (!i.arquivos?.some((c) => movidos[c])) continue;
    i.arquivos = [...new Set(i.arquivos.map(trocar))];
    mudouItens = true;
  }
  if (mudouItens) salvar(itens);
  const playlists = carregarPlaylists();
  let mudouPlaylists = false;
  for (const p of playlists) {
    for (const it of p.itens) {
      if (it.tipo === 'video' && movidos[it.caminho]) { it.caminho = movidos[it.caminho]; mudouPlaylists = true; }
    }
  }
  if (mudouPlaylists) salvarPlaylists(playlists);
  ultimaProcuraMovidos = { chave: '', quando: 0 };
  return movidos;
}

let procurando = null; // uma busca por vez, mesmo que o botão seja clicado de novo

// ---------- Estatísticas (tempo assistido por dia) ----------
// historico.json: { dias: { "2026-12-05": { "<id da obra ou _avulso>": { s: segundos, e: episódios, h: hentai } } } }

async function tratarHistorico(req, res) {
  const historico = lerJson(HISTORICO_FILE, { dias: {} });
  if (!historico.dias || typeof historico.dias !== 'object') historico.dias = {};
  if (req.method === 'GET') return responderJson(res, 200, historico);
  if (req.method !== 'POST') return responderJson(res, 405, { erro: 'Método não permitido.' });
  const corpo = await lerCorpo(req);
  const data = String(corpo.data ?? '');
  const chave = String(corpo.chave ?? '');
  const segundos = Number(corpo.segundos ?? 0);
  const episodios = Number(corpo.episodios ?? 0);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) throw new Error('Data inválida.');
  if (!chave || chave.length > 100) throw new Error('Item inválido.');
  if (!Number.isFinite(segundos) || segundos < 0 || segundos > 7200) throw new Error('Tempo inválido.');
  if (!Number.isInteger(episodios) || episodios < 0 || episodios > 10) throw new Error('Episódios inválidos.');
  const dia = historico.dias[data] ??= {};
  if (!dia[chave] && Object.keys(dia).length >= 500) throw new Error('Itens demais neste dia.');
  const atual = dia[chave] ??= { s: 0, e: 0 };
  atual.s = Math.round((atual.s + segundos) * 10) / 10;
  atual.e += episodios;
  if (corpo.hentai === true) atual.h = true;
  gravarJson(HISTORICO_FILE, historico);
  return responderJson(res, 200, { ok: true });
}

// ---------- Miniaturas da Galeria ----------
// O app tira uma "foto" de um quadro do vídeo e manda para cá; fica guardada em data/miniaturas.

function arquivoMiniatura(caminho) {
  const nome = crypto.createHash('sha1').update(chaveCaminho(caminho)).digest('hex');
  return path.join(MINIATURAS_DIR, nome + '.jpg');
}

function caminhoPermitido(caminho) {
  return typeof caminho === 'string' && caminho.length <= 1000 && path.isAbsolute(caminho)
    && dentroDasPastas(caminho, [...carregarConfig().pastas, ...carregarConfig().pastasWallpapers]);
}

function servirMiniatura(req, res, url) {
  const pedido = url.searchParams.get('c') || '';
  if (!caminhoPermitido(pedido)) { res.writeHead(404); return res.end(); }
  fs.readFile(arquivoMiniatura(pedido), (err, conteudo) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=604800' });
    res.end(conteudo);
  });
}

async function guardarMiniatura(req, res) {
  const corpo = await lerCorpo(req);
  if (!caminhoPermitido(corpo.caminho)) throw new Error('Vídeo fora das pastas escolhidas.');
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(corpo.imagem ?? ''));
  const bytes = m ? Buffer.from(m[1], 'base64') : null;
  if (!bytes || bytes.length < 100 || bytes.length > 300 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Imagem inválida.');
  }
  fs.mkdirSync(MINIATURAS_DIR, { recursive: true });
  fs.writeFileSync(arquivoMiniatura(corpo.caminho), bytes);
  res.writeHead(204); return res.end();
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
    const fixa = playlists[indice].fixa;
    const dados = await lerCorpo(req);
    const validada = validarPlaylist(fixa ? { ...dados, nome: 'Minha lista' } : dados);
    playlists[indice] = { ...playlists[indice], ...validada, atualizadoEm: new Date().toISOString() };
    salvarPlaylists(playlists);
    return responderJson(res, 200, playlists[indice]);
  }

  if (req.method === 'DELETE') {
    if (playlists[indice].fixa) return responderJson(res, 400, { erro: 'A "Minha lista" não pode ser excluída.' });
    playlists.splice(indice, 1);
    salvarPlaylists(playlists);
    res.writeHead(204); return res.end();
  }

  return responderJson(res, 405, { erro: 'Método não permitido.' });
}

// ---------- Wallpapers ----------

const ehImagem = (nome) => Boolean(MIME_IMAGEM[path.extname(nome).toLowerCase()]);

async function listarWallpapers(pastas) {
  const vistos = new Map();
  for (const raiz of pastas) {
    if (!pastaExiste(raiz)) continue;
    await percorrer(raiz, async (pasta, e) => {
      const caminho = path.join(pasta, e.name);
      if (!vistos.has(caminho)) vistos.set(caminho, { caminho, nome: e.name, pasta, tamanho: await tamanhoDe(caminho) });
    }, { filtro: ehImagem, parar: () => vistos.size >= MAX_VIDEOS });
  }
  return [...vistos.values()].sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true }));
}

function imagemDeWallpaper(pedido) {
  if (typeof pedido !== 'string' || pedido.length > 1000 || !path.isAbsolute(pedido) || !ehImagem(pedido)) return null;
  if (!dentroDasPastas(pedido, carregarConfig().pastasWallpapers)) return null;
  try { return fs.statSync(pedido).isFile() ? path.resolve(pedido) : null; } catch { return null; }
}

function servirWallpaper(req, res, url) {
  const arquivo = imagemDeWallpaper(url.searchParams.get('c') || '');
  if (!arquivo) { res.writeHead(404); return res.end('Imagem não encontrada'); }
  res.writeHead(200, { 'Content-Type': MIME_IMAGEM[path.extname(arquivo).toLowerCase()], 'Cache-Control': 'max-age=3600' });
  if (req.method === 'HEAD') return res.end();
  enviarArquivo(arquivo, res);
}

// Script do PowerShell que troca o wallpaper do Windows. WebP é convertido para JPG antes,
// porque o Windows não aceita WebP como wallpaper. O caminho vai por variável de ambiente
// (nunca dentro do comando), então nomes de arquivo estranhos não causam problema.
const SCRIPT_WALLPAPER = `
$ErrorActionPreference = 'Stop'
$arquivo = $env:MO_WALLPAPER
if ([IO.Path]::GetExtension($arquivo).ToLower() -eq '.webp') {
  Add-Type -AssemblyName PresentationCore, WindowsBase
  $entrada = [IO.File]::OpenRead($arquivo)
  try { $quadro = [Windows.Media.Imaging.BitmapDecoder]::Create($entrada, 'None', 'OnLoad').Frames[0] } finally { $entrada.Close() }
  $codificador = New-Object Windows.Media.Imaging.JpegBitmapEncoder
  $codificador.QualityLevel = 95
  $codificador.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($quadro))
  $saida = [IO.File]::Create($env:MO_CONVERTIDO)
  try { $codificador.Save($saida) } finally { $saida.Close() }
  $arquivo = $env:MO_CONVERTIDO
}
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class MoWallpaper { [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SystemParametersInfo(int acao, int param, string valor, int flags); }'
# 20 = trocar o wallpaper; 3 = salvar a escolha e avisar o Windows
if (-not [MoWallpaper]::SystemParametersInfo(20, 0, $arquivo, 3)) { throw 'O Windows recusou a imagem.' }
`;

function aplicarWallpaper(arquivo) {
  // Nos testes, WALLPAPER_SIMULAR só anota a imagem escolhida em vez de trocar o wallpaper de verdade.
  if (process.env.WALLPAPER_SIMULAR) {
    fs.writeFileSync(process.env.WALLPAPER_SIMULAR, arquivo);
    return Promise.resolve();
  }
  if (process.platform !== 'win32') return Promise.reject(new Error('Definir wallpaper só funciona no Windows.'));
  return new Promise((resolve, reject) => {
    // Caminho completo do PowerShell do Windows: nunca usa um "powershell.exe" de outra pasta.
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT_WALLPAPER], {
      env: { ...process.env, MO_WALLPAPER: arquivo, MO_CONVERTIDO: path.join(DATA_DIR, 'wallpaper-atual.jpg') },
      windowsHide: true,
      timeout: 30 * 1000,
    }, (err, _saida, erro) => {
      if (err) reject(new Error('Não foi possível trocar o wallpaper. ' + String(erro || err.message).trim().split('\n')[0].slice(0, 200)));
      else resolve();
    });
  });
}

// ---------- Escolher vídeos pela janela do Windows ----------
// O navegador não revela onde um arquivo está no PC, então quem abre a janela "Abrir" do Windows
// é o servidor (que roda no próprio PC). A pasta inicial vai por variável de ambiente.
const SCRIPT_ESCOLHER = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
# Janela "dona" invisível e sempre no topo: assim a janela de escolher aparece na frente do app.
$dono = New-Object Windows.Forms.Form
$dono.TopMost = $true
$inicio = $env:MO_INICIO
if ($env:MO_MODO -eq 'pasta') {
  $janela = New-Object Windows.Forms.FolderBrowserDialog
  $janela.Description = 'Escolha a pasta com os vídeos (as subpastas também entram)'
  $janela.ShowNewFolderButton = $false
  if ($inicio -and (Test-Path -LiteralPath $inicio)) { $janela.SelectedPath = $inicio }
  if ($janela.ShowDialog($dono) -eq 'OK') { ConvertTo-Json @($janela.SelectedPath) -Compress } else { '[]' }
} else {
  $janela = New-Object Windows.Forms.OpenFileDialog
  $janela.Title = 'Escolha os vídeos (Ctrl+A seleciona todos da pasta)'
  $janela.Multiselect = $true
  $janela.Filter = 'Vídeos|${Object.keys(MIME_VIDEO).map((e) => '*' + e).join(';')}|Todos os arquivos|*.*'
  if ($inicio -and (Test-Path -LiteralPath $inicio)) { $janela.InitialDirectory = $inicio }
  if ($janela.ShowDialog($dono) -eq 'OK') { ConvertTo-Json @($janela.FileNames) -Compress } else { '[]' }
}
$dono.Dispose()
`;

function abrirJanelaEscolher(modo, inicio) {
  // Nos testes, ESCOLHER_SIMULAR aponta para um arquivo com a "escolha" (lista de caminhos em JSON).
  if (process.env.ESCOLHER_SIMULAR) return Promise.resolve(JSON.parse(fs.readFileSync(process.env.ESCOLHER_SIMULAR, 'utf8')));
  if (process.platform !== 'win32') return Promise.reject(new Error('Escolher pela janela do Windows só funciona no Windows.'));
  return new Promise((resolve, reject) => {
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT_ESCOLHER], {
      env: { ...process.env, MO_MODO: modo, MO_INICIO: inicio || '' },
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 30 * 60 * 1000, // a janela espera você escolher (até meia hora)
    }, (err, saida, erro) => {
      if (err) return reject(new Error('Não foi possível abrir a janela do Windows. ' + String(erro || err.message).trim().split('\n')[0].slice(0, 200)));
      try {
        const lista = JSON.parse(String(saida).replace(/^\uFEFF/, '').trim() || '[]');
        resolve(Array.isArray(lista) ? lista : [lista]);
      } catch { reject(new Error('A janela do Windows devolveu uma resposta inesperada.')); }
    });
  });
}

let escolhendo = false; // uma janela de escolher por vez

async function escolherVideos(req, res) {
  const { modo } = await lerCorpo(req);
  if (modo !== 'arquivos' && modo !== 'pasta') throw new Error('Modo inválido.');
  if (escolhendo) return responderJson(res, 409, { erro: 'A janela de escolher já está aberta (talvez atrás do app).' });
  escolhendo = true;
  let escolhidos;
  try {
    escolhidos = await abrirJanelaEscolher(modo, carregarConfig().ultimaEscolha);
  } finally {
    escolhendo = false;
  }
  escolhidos = escolhidos.filter((c) => typeof c === 'string' && path.isAbsolute(c)).map((c) => path.resolve(c));
  if (!escolhidos.length) return responderJson(res, 200, { cancelado: true, videos: [] });

  const encontrados = new Map();
  let pastaBase;
  let incompleto = false;
  if (modo === 'pasta') {
    pastaBase = escolhidos[0];
    if (!pastaExiste(pastaBase)) throw new Error('Não foi possível abrir essa pasta.');
    // Uma pasta enorme (um disco inteiro, por exemplo) não pode travar o app: no máximo 20 s.
    incompleto = !(await percorrer(pastaBase, async (pasta, e) => {
      const caminho = path.join(pasta, e.name);
      encontrados.set(caminho, { caminho, nome: e.name, pasta, tamanho: await tamanhoDe(caminho) });
    }, { parar: () => encontrados.size >= MAX_VIDEOS, limiteMs: 20 * 1000 }));
  } else {
    for (const caminho of escolhidos) {
      if (!ehVideo(caminho)) continue;
      try { if (!fs.statSync(caminho).isFile()) continue; } catch { continue; }
      encontrados.set(caminho, { caminho, nome: path.basename(caminho), pasta: path.dirname(caminho), tamanho: await tamanhoDe(caminho) });
    }
    pastaBase = path.dirname(escolhidos[0]);
  }
  const videos = [...encontrados.values()].sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true }));

  // As pastas dos vídeos escolhidos entram nas pastas de vídeos, senão o player não pode tocá-los.
  const config = carregarConfig();
  const novas = modo === 'pasta' ? [pastaBase] : [...new Set(videos.map((v) => v.pasta))];
  const faltando = videos.length ? novas.filter((p) => !dentroDasPastas(path.join(p, 'x'), config.pastas)) : [];
  if (faltando.length) {
    config.pastas = validarPastas([...config.pastas, ...faltando], config.pastas);
    cacheVideos = { chave: '', quando: 0, lista: null };
  }
  // Na próxima vez, a janela abre perto de onde você escolheu agora.
  config.ultimaEscolha = modo === 'pasta' ? path.dirname(pastaBase) : pastaBase;
  gravarJson(CONFIG_FILE, config);

  return responderJson(res, 200, { videos, pasta: pastaBase, pastasAdicionadas: faltando, incompleto });
}

async function definirWallpaper(req, res) {
  const corpo = await lerCorpo(req);
  const arquivo = imagemDeWallpaper(corpo.caminho);
  if (!arquivo) throw new Error('Imagem não encontrada nas pastas de wallpapers.');
  await aplicarWallpaper(arquivo);
  const config = carregarConfig();
  config.wallpaperAtual = arquivo;
  gravarJson(CONFIG_FILE, config);
  return responderJson(res, 200, { wallpaperAtual: arquivo });
}

async function tratarApi(req, res, url) {
  const partes = url.pathname.split('/').filter(Boolean); // ['api','midias',id?]

  try {
    if (req.method === 'POST' || req.method === 'PUT') await lerCorpo(req);
    if (partes[1] === 'config' && partes.length === 2) return await tratarConfig(req, res);

    if (partes[1] === 'videos' && partes.length === 2 && req.method === 'GET') {
      return responderJson(res, 200, await listarVideosComCache(carregarConfig().pastas));
    }

    if (partes[1] === 'procurar-pastas' && partes.length === 2 && req.method === 'POST') {
      // PROCURAR_EM permite testar com pastas falsas (separadas por ";") em vez dos discos do PC.
      const raizes = process.env.PROCURAR_EM ? process.env.PROCURAR_EM.split(';') : undefined;
      if (!procurando) procurando = procurarPastas(raizes).finally(() => { procurando = null; });
      return responderJson(res, 200, await procurando);
    }

    if (partes[1] === 'playlists' && partes.length <= 3) return await tratarPlaylists(req, res, partes[2]);

    if (partes[1] === 'historico' && partes.length === 2) return await tratarHistorico(req, res);

    if (partes[1] === 'wallpapers' && partes.length === 2 && req.method === 'GET') {
      return responderJson(res, 200, await listarWallpapers(carregarConfig().pastasWallpapers));
    }
    if (partes[1] === 'definir-wallpaper' && partes.length === 2 && req.method === 'POST') return await definirWallpaper(req, res);

    if (partes[1] === 'miniaturas' && partes.length === 2 && req.method === 'POST') return await guardarMiniatura(req, res);

    if (partes[1] === 'escolher-videos' && partes.length === 2 && req.method === 'POST') return await escolherVideos(req, res);

    if (partes[1] === 'reencontrar-videos' && partes.length === 2 && req.method === 'POST') {
      return responderJson(res, 200, { movidos: await reencontrarMovidos() });
    }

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
      // A obra removida sai também das playlists.
      const playlists = carregarPlaylists();
      if (playlists.some((p) => p.itens.some((i) => i.tipo === 'obra' && i.id === id))) {
        for (const p of playlists) p.itens = p.itens.filter((i) => !(i.tipo === 'obra' && i.id === id));
        salvarPlaylists(playlists);
      }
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

// Proteção contra sites maliciosos abertos no navegador:
// - o endereço pedido tem que ser o do próprio app (bloqueia o truque de "DNS rebinding",
//   em que um site finge ser o 127.0.0.1 para ler seus dados);
// - pedidos que mudam algo (POST/PUT/DELETE) vindos de outra página são recusados.
const ENDERECOS_DO_APP = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
function pedidoPermitido(req) {
  if (!ENDERECOS_DO_APP.has(String(req.headers.host ?? '').toLowerCase())) return false;
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origem = req.headers.origin;
  if (origem === undefined) return true; // programas locais (PowerShell, testes) não mandam "Origin"
  return /^http:\/\//i.test(origem) && ENDERECOS_DO_APP.has(origem.slice(7).toLowerCase());
}

// Proteções em todas as respostas:
// - nenhum outro site pode mostrar o app dentro de uma moldura invisível e enganar você a clicar (clickjacking);
// - nenhum outro site pode embutir seus vídeos, miniaturas, wallpapers ou dados (nem para descobrir o que você tem);
// - o navegador não "adivinha" o tipo de um arquivo.
function cabecalhosDeSeguranca(res) {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

// Na página: só roda o código do próprio app; fala só com o próprio app e com as buscas de capa.
const POLITICA_PAGINA = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  'img-src * data: blob:', // capas podem vir de qualquer site (é você quem cola a URL)
  "media-src 'self' blob:",
  "connect-src 'self' https://graphql.anilist.co https://api.tvmaze.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const servidor = http.createServer((req, res) => {
  cabecalhosDeSeguranca(res);
  if (!pedidoPermitido(req)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Pedido recusado.');
  }
  ultimoContato = Date.now();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/ping') {
    res.writeHead(204); res.end();
  } else if (url.pathname.startsWith('/api/')) {
    tratarApi(req, res, url).catch((err) => responderJson(res, 500, { erro: err.message }));
  } else if (url.pathname === '/video' && (req.method === 'GET' || req.method === 'HEAD')) {
    servirVideo(req, res, url);
  } else if (url.pathname === '/wallpaper' && (req.method === 'GET' || req.method === 'HEAD')) {
    servirWallpaper(req, res, url);
  } else if (url.pathname === '/miniatura' && req.method === 'GET') {
    servirMiniatura(req, res, url);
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
migrarPastas();

servidor.listen(PORT, '127.0.0.1', () => {
  console.log(`App Mídia Otaku rodando em http://localhost:${PORT}`);
  console.log('Para parar, pressione Ctrl+C ou feche esta janela.');
});
