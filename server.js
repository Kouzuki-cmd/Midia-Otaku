// Servidor simples do App Mídia Perigosa.
// Usa apenas módulos nativos do Node (sem dependências).
// Os dados ficam salvos em data/midias.json.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'midias.json');

const TIPOS = ['filme', 'serie', 'anime'];
const STATUS = ['quero_ver', 'assistindo', 'concluido', 'abandonado'];

// ---------- Persistência ----------

function carregar() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function salvar(itens) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(itens, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE); // escrita atômica: evita arquivo corrompido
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

  const nota = inteiroOuNulo(dados.nota, 'A nota', 1, 10);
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

  return { titulo, tipo: dados.tipo, status: dados.status, nota, episodioAtual, totalEpisodios, capaUrl };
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
      if (dados.length > 1e6) reject(new Error('Requisição muito grande.'));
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
    res.writeHead(200, { 'Content-Type': MIME[path.extname(arquivo)] || 'application/octet-stream' });
    res.end(conteudo);
  });
}

async function tratarApi(req, res, url) {
  const partes = url.pathname.split('/').filter(Boolean); // ['api','midias',id?]
  if (partes[1] !== 'midias' || partes.length > 3) return responderJson(res, 404, { erro: 'Rota não encontrada.' });
  const id = partes[2];
  const itens = carregar();

  try {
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

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    tratarApi(req, res, url).catch((err) => responderJson(res, 500, { erro: err.message }));
  } else if (req.method === 'GET') {
    servirArquivo(req, res);
  } else {
    res.writeHead(405); res.end();
  }
});

servidor.listen(PORT, '127.0.0.1', () => {
  console.log(`App Mídia Perigosa rodando em http://localhost:${PORT}`);
  console.log('Para parar, pressione Ctrl+C.');
});
