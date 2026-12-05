// Testes da API. Rode com: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3999;
const RAIZ = `http://127.0.0.1:${PORT}`;
const BASE = `${RAIZ}/api/midias`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'midias-teste-'));
const videosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'videos-teste-'));
const outraPasta = fs.mkdtempSync(path.join(os.tmpdir(), 'outra-teste-'));
let servidor;

async function req(metodo, url, corpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await r.text();
  return { status: r.status, corpo: texto ? JSON.parse(texto) : null };
}

before(async () => {
  // Dados "antigos" com nota na escala de 1 a 10, para testar a conversão.
  fs.writeFileSync(path.join(dataDir, 'midias.json'), JSON.stringify([{
    id: 'antigo', titulo: 'Antigo', tipo: 'filme', status: 'concluido', nota: 7,
    episodioAtual: null, totalEpisodios: null, capaUrl: '',
    criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z',
  }]));

  // Vídeos falsos (só bytes) para testar listagem e streaming.
  fs.mkdirSync(path.join(videosDir, 'Anime X'));
  fs.writeFileSync(path.join(videosDir, 'Anime X', 'ep 10.mp4'), Buffer.alloc(100, 1));
  fs.writeFileSync(path.join(videosDir, 'Anime X', 'ep 2.mp4'), Buffer.alloc(100, 2));
  fs.writeFileSync(path.join(videosDir, 'filme.mkv'), Buffer.from('0123456789'));
  fs.writeFileSync(path.join(videosDir, 'leia-me.txt'), 'não é vídeo');
  fs.writeFileSync(path.join(outraPasta, 'outro.mp4'), 'x');

  servidor = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, VIDEOS_DIR: videosDir },
  });
  await new Promise((resolve) => servidor.stdout.once('data', resolve));
});

after(() => {
  servidor.kill();
  for (const d of [dataDir, videosDir, outraPasta]) fs.rmSync(d, { recursive: true, force: true });
});

test('notas antigas (1 a 10) são convertidas para 1 a 100', async () => {
  const r = await req('GET', `${BASE}/antigo`);
  assert.strictEqual(r.corpo.nota, 70);
  const r2 = await req('DELETE', `${BASE}/antigo`);
  assert.strictEqual(r2.status, 204);
});

test('fluxo completo: criar, listar, editar, remover', async () => {
  let r = await req('POST', BASE, {
    titulo: 'Frieren', tipo: 'anime', status: 'assistindo', nota: 95, episodioAtual: 5, totalEpisodios: 28,
    arquivos: ['Anime X/ep 2.mp4', 'Anime X/ep 10.mp4'],
  });
  assert.strictEqual(r.status, 201);
  const id = r.corpo.id;
  assert.strictEqual(r.corpo.nota, 95);
  assert.deepStrictEqual(r.corpo.arquivos, ['Anime X/ep 2.mp4', 'Anime X/ep 10.mp4']);

  r = await req('GET', BASE);
  assert.strictEqual(r.corpo.length, 1);

  r = await req('PUT', `${BASE}/${id}`, { ...r.corpo[0], episodioAtual: 28, status: 'concluido', nota: 100 });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.corpo.status, 'concluido');

  // persistiu em disco
  const salvo = JSON.parse(fs.readFileSync(path.join(dataDir, 'midias.json'), 'utf8'));
  assert.strictEqual(salvo[0].episodioAtual, 28);
  assert.strictEqual(salvo[0].nota, 100);

  r = await req('DELETE', `${BASE}/${id}`);
  assert.strictEqual(r.status, 204);
  r = await req('GET', BASE);
  assert.strictEqual(r.corpo.length, 0);
});

test('filme ignora episódios', async () => {
  const r = await req('POST', BASE, { titulo: 'Duna', tipo: 'filme', status: 'quero_ver', episodioAtual: 3 });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.corpo.episodioAtual, null);
  assert.deepStrictEqual(r.corpo.arquivos, []);
});

test('validações', async () => {
  const casos = [
    { tipo: 'filme', status: 'quero_ver' }, // sem título
    { titulo: 'X', tipo: 'livro', status: 'quero_ver' },
    { titulo: 'X', tipo: 'filme', status: 'talvez' },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', nota: 101 },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', nota: 0 },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', nota: 50.5 },
    { titulo: 'X', tipo: 'serie', status: 'assistindo', episodioAtual: 10, totalEpisodios: 5 },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', capaUrl: 'javascript:alert(1)' },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', arquivos: 'nao-e-lista' },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', arquivos: [123] },
  ];
  for (const caso of casos) {
    const r = await req('POST', BASE, caso);
    assert.strictEqual(r.status, 400, JSON.stringify(caso));
    assert.ok(r.corpo.erro);
  }
});

test('tipo hentai e gêneros', async () => {
  let r = await req('POST', BASE, {
    titulo: 'Teste H', tipo: 'hentai', status: 'quero_ver', episodioAtual: 1, totalEpisodios: 2,
    generos: [' Romance ', 'Fantasia', 'Romance', ''],
  });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.corpo.tipo, 'hentai');
  assert.strictEqual(r.corpo.totalEpisodios, 2); // hentai tem episódios
  assert.deepStrictEqual(r.corpo.generos, ['Romance', 'Fantasia']); // sem espaços, vazios ou repetidos

  // item antigo sem "generos" continua válido
  r = await req('POST', BASE, { titulo: 'Sem gênero', tipo: 'serie', status: 'quero_ver' });
  assert.deepStrictEqual(r.corpo.generos, []);

  for (const generos of ['texto', [1], Array(31).fill('x').map((x, i) => x + i), ['a'.repeat(41)]]) {
    r = await req('POST', BASE, { titulo: 'X', tipo: 'anime', status: 'quero_ver', generos });
    assert.strictEqual(r.status, 400, JSON.stringify(generos).slice(0, 50));
  }
});

test('playlists: criar, listar, editar, excluir', async () => {
  const URL_P = `${RAIZ}/api/playlists`;
  let r = await req('GET', URL_P);
  assert.deepStrictEqual(r.corpo, []);

  r = await req('POST', URL_P, { nome: '  Favoritos  ', videos: ['a.mp4', 'b.mp4', 'a.mp4'] });
  assert.strictEqual(r.status, 201);
  const id = r.corpo.id;
  assert.strictEqual(r.corpo.nome, 'Favoritos');
  assert.deepStrictEqual(r.corpo.videos, ['a.mp4', 'b.mp4']);

  r = await req('PUT', `${URL_P}/${id}`, { nome: 'Top', videos: ['b.mp4', 'a.mp4', 'c.mp4'] });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.corpo.videos, ['b.mp4', 'a.mp4', 'c.mp4']); // ordem preservada

  const salvo = JSON.parse(fs.readFileSync(path.join(dataDir, 'playlists.json'), 'utf8'));
  assert.strictEqual(salvo[0].nome, 'Top');

  for (const corpo of [{ nome: '' }, { nome: 'x'.repeat(101) }, { nome: 'ok', videos: 'x' }, { nome: 'ok', videos: [5] }]) {
    r = await req('POST', URL_P, corpo);
    assert.strictEqual(r.status, 400, JSON.stringify(corpo).slice(0, 50));
  }

  r = await req('DELETE', `${URL_P}/${id}`);
  assert.strictEqual(r.status, 204);
  r = await req('DELETE', `${URL_P}/${id}`);
  assert.strictEqual(r.status, 404);
  r = await req('GET', URL_P);
  assert.deepStrictEqual(r.corpo, []);
});

test('item inexistente retorna 404', async () => {
  const r = await req('DELETE', `${BASE}/nao-existe`);
  assert.strictEqual(r.status, 404);
});

test('lista os vídeos da pasta em ordem natural e ignora outros arquivos', async () => {
  const r = await req('GET', `${RAIZ}/api/videos`);
  assert.deepStrictEqual(r.corpo.map((v) => v.caminho), ['Anime X/ep 2.mp4', 'Anime X/ep 10.mp4', 'filme.mkv']);
  assert.strictEqual(r.corpo[0].pasta, 'Anime X');
  assert.strictEqual(r.corpo[0].tamanho, 100);
});

test('toca vídeo inteiro e por partes (Range)', async () => {
  let r = await fetch(`${RAIZ}/video?c=${encodeURIComponent('filme.mkv')}`);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(await r.text(), '0123456789');

  r = await fetch(`${RAIZ}/video?c=${encodeURIComponent('filme.mkv')}`, { headers: { Range: 'bytes=2-5' } });
  assert.strictEqual(r.status, 206);
  assert.strictEqual(r.headers.get('content-range'), 'bytes 2-5/10');
  assert.strictEqual(await r.text(), '2345');

  r = await fetch(`${RAIZ}/video?c=${encodeURIComponent('filme.mkv')}`, { headers: { Range: 'bytes=8-' } });
  assert.strictEqual(await r.text(), '89');
});

test('não deixa acessar arquivos fora da pasta de vídeos', async () => {
  const fora = path.relative(videosDir, path.join(outraPasta, 'outro.mp4'));
  for (const c of [fora, path.join(outraPasta, 'outro.mp4'), 'leia-me.txt', 'nao-existe.mp4']) {
    const r = await fetch(`${RAIZ}/video?c=${encodeURIComponent(c)}`);
    assert.strictEqual(r.status, 404, c);
  }
});

test('aberto pelo atalho, desliga sozinho quando ninguém usa', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'midias-auto-'));
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: '3998', DATA_DIR: dir, AUTO_DESLIGAR: '1', MINUTOS_SEM_USO: '0.03' }, // ~2 s
  });
  try {
    await new Promise((resolve) => filho.stdout.once('data', resolve));
    // enquanto recebe "ping", continua ligado
    for (let i = 0; i < 4; i++) {
      await new Promise((s) => setTimeout(s, 700));
      const r = await fetch('http://127.0.0.1:3998/api/ping');
      assert.strictEqual(r.status, 204);
    }
    // sem ping, desliga
    const codigo = await new Promise((resolve, reject) => {
      filho.once('exit', resolve);
      setTimeout(() => reject(new Error('não desligou')), 6000);
    });
    assert.strictEqual(codigo, 0);
  } finally {
    filho.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('configuração da pasta de vídeos', async () => {
  let r = await req('GET', `${RAIZ}/api/config`);
  assert.strictEqual(r.corpo.pastaVideos, videosDir);
  assert.strictEqual(r.corpo.pastaExiste, true);

  r = await req('PUT', `${RAIZ}/api/config`, { pastaVideos: path.join(videosDir, 'nao-existe') });
  assert.strictEqual(r.status, 400);
  r = await req('PUT', `${RAIZ}/api/config`, { pastaVideos: 'relativa' });
  assert.strictEqual(r.status, 400);

  // aceita caminho entre aspas (como o "Copiar como caminho" do Windows)
  r = await req('PUT', `${RAIZ}/api/config`, { pastaVideos: `"${outraPasta}"` });
  assert.strictEqual(r.status, 200);
  r = await req('GET', `${RAIZ}/api/videos`);
  assert.deepStrictEqual(r.corpo.map((v) => v.caminho), ['outro.mp4']);

  // a conversão de notas não roda de novo
  const config = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'));
  assert.strictEqual(config.escalaNota, 100);
});
