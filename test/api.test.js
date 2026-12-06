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
const procuraDir = fs.mkdtempSync(path.join(os.tmpdir(), 'procura-teste-'));
const wallDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallpapers-teste-'));
const wallSimulado = path.join(wallDir, '..', path.basename(wallDir) + '-escolhido.txt');
const escolhaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'escolha-teste-'));
const escolhaSimulada = path.join(escolhaDir, '..', path.basename(escolhaDir) + '-escolha.json');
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
  }, {
    // versão antiga: uma pasta só e vídeos com caminho relativo a ela
    id: 'legado', titulo: 'Legado', tipo: 'anime', status: 'assistindo', nota: null,
    episodioAtual: 1, totalEpisodios: 2, capaUrl: '', arquivos: ['Anime X/ep 2.mp4'],
    criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z',
  }]));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ pastaVideos: videosDir }));
  fs.writeFileSync(path.join(dataDir, 'playlists.json'), JSON.stringify([
    { id: 'pl-legado', nome: 'Antiga', videos: ['filme.mkv'] },
  ]));

  // "Discos" falsos para testar a busca de pastas com vídeos.
  for (const p of ['Videos/Anime/Serie A', 'Videos/Anime/Serie B', 'Downloads', 'Documentos', 'Windows/Sistema']) {
    fs.mkdirSync(path.join(procuraDir, p), { recursive: true });
  }
  fs.writeFileSync(path.join(procuraDir, 'Videos/Anime/Serie A/ep1.mp4'), 'xx');
  fs.writeFileSync(path.join(procuraDir, 'Videos/Anime/Serie A/ep2.mp4'), 'xx');
  fs.writeFileSync(path.join(procuraDir, 'Videos/Anime/Serie B/ep1.mkv'), 'xx');
  fs.writeFileSync(path.join(procuraDir, 'Downloads/filme.mp4'), 'xx');
  fs.writeFileSync(path.join(procuraDir, 'Downloads/pequeno.mp4'), 'x'); // pequeno demais: ignorado
  fs.writeFileSync(path.join(procuraDir, 'Documentos/texto.txt'), 'xx');
  fs.writeFileSync(path.join(procuraDir, 'Windows/Sistema/animacao.mp4'), 'xx'); // pasta do sistema

  // Vídeos falsos (só bytes) para testar listagem e streaming.
  fs.mkdirSync(path.join(videosDir, 'Anime X'));
  fs.writeFileSync(path.join(videosDir, 'Anime X', 'ep 10.mp4'), Buffer.alloc(100, 1));
  fs.writeFileSync(path.join(videosDir, 'Anime X', 'ep 2.mp4'), Buffer.alloc(100, 2));
  fs.writeFileSync(path.join(videosDir, 'filme.mkv'), Buffer.from('0123456789'));
  fs.writeFileSync(path.join(videosDir, 'leia-me.txt'), 'não é vídeo');
  fs.writeFileSync(path.join(outraPasta, 'outro.mp4'), 'x');

  servidor = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env, PORT: String(PORT), DATA_DIR: dataDir, VIDEOS_DIR: videosDir,
      PROCURAR_EM: procuraDir, MIN_BYTES_VIDEO: '2', WALLPAPER_SIMULAR: wallSimulado,
      ESCOLHER_SIMULAR: escolhaSimulada,
    },
  });
  await new Promise((resolve) => servidor.stdout.once('data', resolve));
});

after(() => {
  servidor.kill();
  for (const d of [dataDir, videosDir, outraPasta, procuraDir, wallDir, wallSimulado, escolhaDir, escolhaSimulada]) fs.rmSync(d, { recursive: true, force: true });
});

const emVideos = (...partes) => path.join(videosDir, ...partes);
const urlVideo = (c) => `${RAIZ}/video?c=${encodeURIComponent(c)}`;

test('versão antiga: vídeos passam a ter o caminho completo', async () => {
  const r = await req('GET', `${BASE}/legado`);
  assert.deepStrictEqual(r.corpo.arquivos, [emVideos('Anime X', 'ep 2.mp4')]);
  const p = await req('GET', `${RAIZ}/api/playlists/pl-legado`);
  assert.deepStrictEqual(p.corpo.itens, [{ tipo: 'video', caminho: emVideos('filme.mkv') }]);
  const c = await req('GET', `${RAIZ}/api/config`);
  assert.deepStrictEqual(c.corpo.pastas, [{ caminho: videosDir, existe: true }]);
  assert.strictEqual(c.corpo.pastaVideosAntiga, videosDir);
  assert.strictEqual(c.corpo.mostrarHentai, true);
  await req('DELETE', `${BASE}/legado`);
  await req('DELETE', `${RAIZ}/api/playlists/pl-legado`);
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
  const minhaVazia = { id: 'minha-lista', itens: [], nome: 'Minha lista', fixa: true };
  assert.deepStrictEqual(r.corpo, [minhaVazia]);

  const obra = (id) => ({ tipo: 'obra', id });

  // "Minha lista": sempre existe, não muda de nome e não pode ser excluída
  r = await req('PUT', `${URL_P}/minha-lista`, { nome: 'Outro nome', itens: [obra('o9')] });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.corpo.nome, 'Minha lista');
  assert.deepStrictEqual(r.corpo.itens, [obra('o9')]);
  r = await req('DELETE', `${URL_P}/minha-lista`);
  assert.strictEqual(r.status, 400);
  r = await req('PUT', `${URL_P}/minha-lista`, { nome: 'Minha lista', itens: [] });
  assert.strictEqual(r.status, 200);
  const video = (caminho) => ({ tipo: 'video', caminho });

  // formato antigo (só vídeos) ainda é aceito e vira itens do tipo vídeo
  r = await req('POST', URL_P, { nome: '  Favoritos  ', videos: ['a.mp4', 'b.mp4', 'a.mp4'] });
  assert.strictEqual(r.status, 201);
  const id = r.corpo.id;
  assert.strictEqual(r.corpo.nome, 'Favoritos');
  assert.deepStrictEqual(r.corpo.itens, [video('a.mp4'), video('b.mp4')]);

  // obras inteiras e vídeos avulsos, sem repetir e na ordem escolhida
  r = await req('PUT', `${URL_P}/${id}`, {
    nome: 'Top', itens: [obra('o2'), video('a.mp4'), obra('o1'), obra('o2'), { tipo: 'obra', id: 'o3', extra: 1 }],
  });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.corpo.itens, [obra('o2'), video('a.mp4'), obra('o1'), obra('o3')]);

  const salvo = JSON.parse(fs.readFileSync(path.join(dataDir, 'playlists.json'), 'utf8'));
  assert.strictEqual(salvo[0].nome, 'Minha lista');
  assert.strictEqual(salvo[1].nome, 'Top');

  for (const corpo of [{ nome: '' }, { nome: 'x'.repeat(101) }, { nome: 'ok', videos: 'x' }, { nome: 'ok', videos: [5] },
    { nome: 'ok', itens: 'x' }, { nome: 'ok', itens: [{ tipo: 'obra' }] }, { nome: 'ok', itens: [{ tipo: 'outro', id: 'a' }] }]) {
    r = await req('POST', URL_P, corpo);
    assert.strictEqual(r.status, 400, JSON.stringify(corpo).slice(0, 50));
  }

  // removendo uma obra da Biblioteca, ela sai das playlists
  const nova = await req('POST', BASE, { titulo: 'Obra', tipo: 'anime', status: 'quero_ver' });
  await req('PUT', `${URL_P}/${id}`, { nome: 'Top', itens: [obra(nova.corpo.id), video('a.mp4')] });
  await req('DELETE', `${BASE}/${nova.corpo.id}`);
  r = await req('GET', `${URL_P}/${id}`);
  assert.deepStrictEqual(r.corpo.itens, [video('a.mp4')]);

  r = await req('DELETE', `${URL_P}/${id}`);
  assert.strictEqual(r.status, 204);
  r = await req('DELETE', `${URL_P}/${id}`);
  assert.strictEqual(r.status, 404);
  r = await req('GET', URL_P);
  assert.deepStrictEqual(r.corpo.map((p) => p.id), ['minha-lista']);
});

test('item inexistente retorna 404', async () => {
  const r = await req('DELETE', `${BASE}/nao-existe`);
  assert.strictEqual(r.status, 404);
});

test('lista os vídeos da pasta em ordem natural e ignora outros arquivos', async () => {
  const r = await req('GET', `${RAIZ}/api/videos`);
  assert.deepStrictEqual(r.corpo.map((v) => v.caminho),
    [emVideos('Anime X', 'ep 2.mp4'), emVideos('Anime X', 'ep 10.mp4'), emVideos('filme.mkv')]);
  assert.strictEqual(r.corpo[0].pasta, emVideos('Anime X'));
  assert.strictEqual(r.corpo[0].tamanho, 100);
});

test('toca vídeo inteiro e por partes (Range)', async () => {
  const filme = emVideos('filme.mkv');
  let r = await fetch(urlVideo(filme));
  assert.strictEqual(r.status, 200);
  assert.strictEqual(await r.text(), '0123456789');

  r = await fetch(urlVideo(filme), { headers: { Range: 'bytes=2-5' } });
  assert.strictEqual(r.status, 206);
  assert.strictEqual(r.headers.get('content-range'), 'bytes 2-5/10');
  assert.strictEqual(await r.text(), '2345');

  r = await fetch(urlVideo(filme), { headers: { Range: 'bytes=8-' } });
  assert.strictEqual(await r.text(), '89');
});

test('não deixa acessar arquivos fora das pastas de vídeos', async () => {
  const fora = path.join(outraPasta, 'outro.mp4');
  for (const c of [fora, emVideos('..', path.basename(outraPasta), 'outro.mp4'), 'filme.mkv',
    emVideos('leia-me.txt'), emVideos('nao-existe.mp4'), videosDir + '-falsa' + path.sep + 'x.mp4']) {
    const r = await fetch(urlVideo(c));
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

test('configuração: várias pastas de vídeos e mostrar/esconder hentai', async () => {
  let r = await req('PUT', `${RAIZ}/api/config`, { pastas: [path.join(videosDir, 'nao-existe')] });
  assert.strictEqual(r.status, 400);
  r = await req('PUT', `${RAIZ}/api/config`, { pastas: ['relativa'] });
  assert.strictEqual(r.status, 400);
  r = await req('PUT', `${RAIZ}/api/config`, { mostrarHentai: 'sim' });
  assert.strictEqual(r.status, 400);

  // aceita caminho entre aspas (como o "Copiar como caminho" do Windows);
  // uma subpasta de outra pasta da lista é descartada (os vídeos já aparecem)
  r = await req('PUT', `${RAIZ}/api/config`, { pastas: [videosDir, `"${outraPasta}"`, emVideos('Anime X')] });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.corpo.pastas.map((p) => p.caminho), [videosDir, outraPasta]);
  r = await req('GET', `${RAIZ}/api/videos`);
  assert.strictEqual(r.corpo.length, 4);
  assert.ok(r.corpo.some((v) => v.caminho === path.join(outraPasta, 'outro.mp4')));
  assert.strictEqual((await fetch(urlVideo(path.join(outraPasta, 'outro.mp4')))).status, 200);

  // tirando a pasta da lista, os vídeos dela somem e deixam de tocar
  r = await req('PUT', `${RAIZ}/api/config`, { pastas: [outraPasta], mostrarHentai: false });
  assert.strictEqual(r.corpo.mostrarHentai, false);
  assert.strictEqual((await fetch(urlVideo(emVideos('filme.mkv')))).status, 404);
  r = await req('GET', `${RAIZ}/api/videos`);
  assert.deepStrictEqual(r.corpo.map((v) => v.nome), ['outro.mp4']);

  // salvar só uma opção não apaga a outra
  r = await req('PUT', `${RAIZ}/api/config`, { mostrarHentai: true });
  assert.deepStrictEqual(r.corpo.pastas.map((p) => p.caminho), [outraPasta]);

  // a conversão de notas não roda de novo
  const config = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'));
  assert.strictEqual(config.escalaNota, 100);
});

test('procura pastas com vídeos no PC', async () => {
  const r = await req('POST', `${RAIZ}/api/procurar-pastas`);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.corpo.completo, true);
  // Serie A e Serie B ficam agrupadas em "Anime"; pasta do sistema e vídeo minúsculo são ignorados
  assert.deepStrictEqual(r.corpo.pastas, [
    { caminho: path.join(procuraDir, 'Downloads'), quantidade: 1 },
    { caminho: path.join(procuraDir, 'Videos', 'Anime'), quantidade: 3 },
  ]);
});

test('endereço malformado não derruba o servidor', async () => {
  const r = await fetch(`${RAIZ}/%E0%A4%A`);
  assert.strictEqual(r.status, 400);
  assert.strictEqual((await fetch(`${RAIZ}/api/ping`)).status, 204);
});

test('gravação guarda cópia .bak e arquivo estragado é recuperado dela', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'midias-estragado-'));
  const bom = [{ id: 'x', titulo: 'Salvo', tipo: 'filme', status: 'concluido', nota: 80, episodioAtual: null,
    totalEpisodios: null, capaUrl: '', arquivos: [], generos: [] }];
  fs.writeFileSync(path.join(dir, 'midias.json.bak'), JSON.stringify(bom));
  fs.writeFileSync(path.join(dir, 'midias.json'), '[{"id": "x", "titulo": "Sal'); // cortado no meio
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ escalaNota: 100, pastas: [] }));
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: '3997', DATA_DIR: dir },
  });
  try {
    await new Promise((resolve) => filho.stdout.once('data', resolve));
    let r = await req('GET', 'http://127.0.0.1:3997/api/midias');
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.corpo.map((m) => m.titulo), ['Salvo']);
    assert.ok(fs.readdirSync(dir).some((n) => n.startsWith('midias.json.estragado-')), 'guarda o arquivo estragado');

    // uma gravação nova guarda a versão anterior (boa) como .bak
    r = await req('PUT', 'http://127.0.0.1:3997/api/midias/x', { ...bom[0], titulo: 'Novo' });
    assert.strictEqual(r.status, 200);
    const bak = JSON.parse(fs.readFileSync(path.join(dir, 'midias.json.bak'), 'utf8'));
    assert.strictEqual(bak[0].titulo, 'Salvo');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'midias.json'), 'utf8'))[0].titulo, 'Novo');
    assert.ok(!fs.existsSync(path.join(dir, 'midias.json.tmp')));
  } finally {
    filho.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('acentos chegam inteiros mesmo divididos no meio da letra', async () => {
  const corpo = Buffer.from(JSON.stringify({ titulo: 'Ação Ç', tipo: 'filme', status: 'quero_ver' }));
  const meio = corpo.indexOf(Buffer.from('ç')) + 1; // corta no meio dos 2 bytes do "ç"
  const http = require('node:http');
  const resposta = await new Promise((resolve, reject) => {
    const r = http.request(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res) => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', (p) => { texto += p; });
      res.on('end', () => resolve(JSON.parse(texto)));
    });
    r.on('error', reject);
    r.write(corpo.subarray(0, meio));
    setTimeout(() => r.end(corpo.subarray(meio)), 50);
  });
  assert.strictEqual(resposta.titulo, 'Ação Ç');
  await req('DELETE', `${BASE}/${resposta.id}`);
});
test('anotação pessoal: salva, limpa espaços e tem limite', async () => {
  let r = await req('POST', BASE, { titulo: 'Com nota', tipo: 'filme', status: 'quero_ver', anotacao: '  Indicado pelo Zé  ' });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.corpo.anotacao, 'Indicado pelo Zé');
  r = await req('POST', BASE, { titulo: 'Longa', tipo: 'filme', status: 'quero_ver', anotacao: 'x'.repeat(2001) });
  assert.strictEqual(r.status, 400);
  r = await req('POST', BASE, { titulo: 'Sem anotação', tipo: 'filme', status: 'quero_ver' });
  assert.strictEqual(r.corpo.anotacao, '');
});

test('histórico de tempo assistido (estatísticas)', async () => {
  let r = await req('GET', `${RAIZ}/api/historico`);
  assert.deepStrictEqual(r.corpo, { dias: {} });
  await req('POST', `${RAIZ}/api/historico`, { data: '2026-12-05', chave: 'obra1', segundos: 60.5, episodios: 0 });
  await req('POST', `${RAIZ}/api/historico`, { data: '2026-12-05', chave: 'obra1', segundos: 30, episodios: 1 });
  await req('POST', `${RAIZ}/api/historico`, { data: '2026-12-05', chave: '_avulso_h', segundos: 10, hentai: true });
  r = await req('GET', `${RAIZ}/api/historico`);
  assert.deepStrictEqual(r.corpo.dias['2026-12-05'], { obra1: { s: 90.5, e: 1 }, _avulso_h: { s: 10, e: 0, h: true } });
  for (const ruim of [
    { data: '05/12/2026', chave: 'a', segundos: 1 },
    { data: '2026-12-05', chave: '', segundos: 1 },
    { data: '2026-12-05', chave: 'a', segundos: -5 },
    { data: '2026-12-05', chave: 'a', segundos: 99999 },
    { data: '2026-12-05', chave: 'a', segundos: 1, episodios: 1.5 },
  ]) {
    r = await req('POST', `${RAIZ}/api/historico`, ruim);
    assert.strictEqual(r.status, 400, JSON.stringify(ruim));
  }
});

test('miniaturas: guarda e entrega só de vídeos das pastas', async () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
  const imagem = 'data:image/jpeg;base64,' + jpeg.toString('base64');
  const caminho = path.join(outraPasta, 'outro.mp4'); // pasta que continua configurada
  const url = `${RAIZ}/miniatura?c=${encodeURIComponent(caminho)}`;
  assert.strictEqual((await fetch(url)).status, 404);
  let r = await req('POST', `${RAIZ}/api/miniaturas`, { caminho, imagem });
  assert.strictEqual(r.status, 204);
  const resp = await fetch(url);
  assert.strictEqual(resp.status, 200);
  assert.strictEqual(resp.headers.get('content-type'), 'image/jpeg');
  assert.deepStrictEqual(Buffer.from(await resp.arrayBuffer()), jpeg);
  // fora das pastas e imagem que não é JPEG: recusados
  r = await req('POST', `${RAIZ}/api/miniaturas`, { caminho: path.join(os.tmpdir(), 'x.mp4'), imagem });
  assert.strictEqual(r.status, 400);
  r = await req('POST', `${RAIZ}/api/miniaturas`, { caminho, imagem: 'data:image/jpeg;base64,' + Buffer.alloc(200).toString('base64') });
  assert.strictEqual(r.status, 400);
  assert.strictEqual((await fetch(`${RAIZ}/miniatura?c=${encodeURIComponent(path.join(os.tmpdir(), 'x.mp4'))}`)).status, 404);
});

test('recusa pedidos de sites de fora (proteção contra sites maliciosos)', async () => {
  const http = require('node:http');
  const pedir = (metodo, caminho, headers, corpo) => new Promise((resolve, reject) => {
    const r = http.request(`${RAIZ}${caminho}`, { method: metodo, headers }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.on('error', reject);
    r.end(corpo);
  });
  const corpo = JSON.stringify({ titulo: 'Invasor', tipo: 'filme', status: 'quero_ver' });
  const json = { 'Content-Type': 'application/json' };
  // outro site tentando criar item ou mandar procurar no PC
  assert.strictEqual(await pedir('POST', '/api/midias', { ...json, Origin: 'https://site-malicioso.com' }, corpo), 403);
  assert.strictEqual(await pedir('POST', '/api/procurar-pastas', { Origin: 'http://127.0.0.1:1234' }), 403);
  assert.strictEqual(await pedir('POST', '/api/midias', { ...json, Origin: 'null' }, corpo), 403);
  // "DNS rebinding": endereço com outro nome, mesmo chegando no 127.0.0.1
  assert.strictEqual(await pedir('GET', '/api/midias', { Host: `ataque.exemplo.com:${PORT}` }), 403);
  // a própria janela do app (por 127.0.0.1 ou localhost) continua funcionando
  assert.strictEqual(await pedir('GET', '/api/midias', { Host: `localhost:${PORT}` }), 200);
  assert.strictEqual(await pedir('POST', '/api/historico', { ...json, Origin: `http://localhost:${PORT}`, Host: `localhost:${PORT}` },
    JSON.stringify({ data: '2026-12-06', chave: 'x', segundos: 5 })), 200);
  const r = await req('GET', BASE);
  assert.ok(!r.corpo.some((m) => m.titulo === 'Invasor'));
});

test('tipo NSFW com gêneros', async () => {
  const r = await req('POST', BASE, { titulo: 'Item adulto', tipo: 'nsfw', status: 'quero_ver', generos: ['Casal'], arquivos: [] });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.corpo.tipo, 'nsfw');
  assert.deepStrictEqual(r.corpo.generos, ['Casal']);
  await req('DELETE', `${BASE}/${r.corpo.id}`);
});

test('wallpapers: pastas, lista, imagem e definir (simulado)', async () => {
  fs.mkdirSync(path.join(wallDir, 'Paisagens'));
  fs.writeFileSync(path.join(wallDir, 'Paisagens', 'montanha.jpg'), Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
  fs.writeFileSync(path.join(wallDir, 'cidade.webp'), 'webp');
  fs.writeFileSync(path.join(wallDir, 'clipe.mp4'), 'video'); // não é imagem: fica de fora
  fs.writeFileSync(path.join(wallDir, 'notas.txt'), 'x');

  let r = await req('PUT', `${RAIZ}/api/config`, { pastasWallpapers: [wallDir] });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.corpo.pastasWallpapers, [{ caminho: wallDir, existe: true }]);
  assert.strictEqual(r.corpo.wallpaperAtual, null);
  // salvar as pastas de wallpaper não mexe nas pastas de vídeo
  assert.deepStrictEqual(r.corpo.pastas.map((p) => p.caminho), [outraPasta]);

  r = await req('GET', `${RAIZ}/api/wallpapers`);
  assert.deepStrictEqual(r.corpo.map((w) => w.nome).sort(), ['cidade.webp', 'montanha.jpg']);

  const montanha = path.join(wallDir, 'Paisagens', 'montanha.jpg');
  const img = await fetch(`${RAIZ}/wallpaper?c=${encodeURIComponent(montanha)}`);
  assert.strictEqual(img.status, 200);
  assert.strictEqual(img.headers.get('content-type'), 'image/jpeg');
  // fora das pastas de wallpaper, ou arquivo que não é imagem: não entrega
  assert.strictEqual((await fetch(`${RAIZ}/wallpaper?c=${encodeURIComponent(path.join(wallDir, 'clipe.mp4'))}`)).status, 404);
  assert.strictEqual((await fetch(`${RAIZ}/wallpaper?c=${encodeURIComponent(path.join(outraPasta, 'outro.mp4'))}`)).status, 404);

  r = await req('POST', `${RAIZ}/api/definir-wallpaper`, { caminho: montanha });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(fs.readFileSync(wallSimulado, 'utf8'), montanha);
  r = await req('GET', `${RAIZ}/api/config`);
  assert.strictEqual(r.corpo.wallpaperAtual, montanha);

  for (const ruim of [path.join(wallDir, 'clipe.mp4'), path.join(outraPasta, 'outro.mp4'), 'relativo.jpg', path.join(wallDir, 'nao-existe.jpg')]) {
    r = await req('POST', `${RAIZ}/api/definir-wallpaper`, { caminho: ruim });
    assert.strictEqual(r.status, 400, ruim);
  }
  assert.strictEqual(fs.readFileSync(wallSimulado, 'utf8'), montanha);
});
test('escolher vídeos pela janela do Windows (simulado)', async () => {
  const URL_E = `${RAIZ}/api/escolher-videos`;
  const temporada = path.join(escolhaDir, '[Grupo] Meu Anime (1080p)');
  fs.mkdirSync(path.join(temporada, 'Extras'), { recursive: true });
  for (const n of ['Ep 10.mkv', 'Ep 2.mkv', 'Ep 1.mkv', 'Extras/Abertura.mp4']) fs.writeFileSync(path.join(temporada, n), 'xx');
  fs.writeFileSync(path.join(temporada, 'legenda.srt'), 'x');
  const escolher = (caminhos) => fs.writeFileSync(escolhaSimulada, JSON.stringify(caminhos));

  // janela fechada sem escolher
  escolher([]);
  let r = await req('POST', URL_E, { modo: 'arquivos' });
  assert.deepStrictEqual(r.corpo, { cancelado: true, videos: [] });

  r = await req('POST', URL_E, { modo: 'outro' });
  assert.strictEqual(r.status, 400);

  // pasta inteira: vídeos das subpastas também, em ordem natural; a pasta entra nas pastas de vídeos
  escolher([temporada]);
  r = await req('POST', URL_E, { modo: 'pasta' });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.corpo.videos.map((v) => path.relative(temporada, v.caminho)),
    ['Ep 1.mkv', 'Ep 2.mkv', 'Ep 10.mkv', path.join('Extras', 'Abertura.mp4')]);
  assert.strictEqual(r.corpo.pasta, temporada);
  assert.deepStrictEqual(r.corpo.pastasAdicionadas, [temporada]);
  let config = await req('GET', `${RAIZ}/api/config`);
  assert.ok(config.corpo.pastas.some((p) => p.caminho === temporada));
  // e o player já pode tocar
  assert.strictEqual((await fetch(urlVideoEscolha(path.join(temporada, 'Ep 1.mkv')))).status, 200);

  // arquivos soltos: só os vídeos que existem; pasta já conhecida não é adicionada de novo
  escolher([path.join(temporada, 'Ep 2.mkv'), path.join(temporada, 'legenda.srt'), path.join(temporada, 'nao-existe.mkv'), 'relativo.mkv']);
  r = await req('POST', URL_E, { modo: 'arquivos' });
  assert.deepStrictEqual(r.corpo.videos.map((v) => v.nome), ['Ep 2.mkv']);
  assert.deepStrictEqual(r.corpo.pastasAdicionadas, []);
});
const urlVideoEscolha = (c) => `${RAIZ}/video?c=${encodeURIComponent(c)}`;

test('cabeçalhos de segurança (moldura, embutir e política da página)', async () => {
  const pagina = await fetch(`${RAIZ}/`);
  assert.strictEqual(pagina.headers.get('x-frame-options'), 'DENY');
  assert.strictEqual(pagina.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.strictEqual(pagina.headers.get('x-content-type-options'), 'nosniff');
  const politica = pagina.headers.get('content-security-policy') ?? '';
  assert.match(politica, /frame-ancestors 'none'/);
  assert.match(politica, /script-src 'self'/);
  // a API e os arquivos também não podem ser embutidos por outros sites
  const api = await fetch(BASE);
  assert.strictEqual(api.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.strictEqual(api.headers.get('x-frame-options'), 'DENY');
});

test('gravações ao mesmo tempo não se apagam', async () => {
  const antes = (await req('GET', BASE)).corpo.length;
  const criados = await Promise.all(Array.from({ length: 20 }, (_, i) =>
    req('POST', BASE, { titulo: 'Simultâneo ' + i, tipo: 'anime', status: 'quero_ver' })));
  assert.ok(criados.every((r) => r.status === 201));
  const depois = (await req('GET', BASE)).corpo;
  assert.strictEqual(depois.length, antes + 20);
  // playlists: várias mudanças juntas na mesma lista também ficam todas
  const ids = criados.map((r) => r.corpo.id);
  const pls = await Promise.all(ids.slice(0, 10).map((id, i) =>
    req('POST', `${RAIZ}/api/playlists`, { nome: 'Lista ' + i, itens: [{ tipo: 'obra', id }] })));
  assert.ok(pls.every((r) => r.status === 201));
  const todas = (await req('GET', `${RAIZ}/api/playlists`)).corpo;
  assert.strictEqual(todas.filter((p) => p.nome.startsWith('Lista ')).length, 10);
  for (const p of pls) await req('DELETE', `${RAIZ}/api/playlists/${p.corpo.id}`);
  for (const id of ids) await req('DELETE', `${BASE}/${id}`);
});

test('vídeos que mudaram de pasta são achados pelo nome e os caminhos atualizados', async () => {
  const URL_R = `${RAIZ}/api/reencontrar-videos`;
  const antiga = path.join(outraPasta, 'Pasta Antiga');
  const nova = path.join(outraPasta, 'Sub', 'Pasta Nova');
  fs.mkdirSync(antiga, { recursive: true });
  fs.mkdirSync(nova, { recursive: true });
  for (const n of ['Mudou 1.mp4', 'Mudou 2.mp4', 'Repetido.mp4', 'Some.mp4']) fs.writeFileSync(path.join(antiga, n), 'xx');
  const obra = (await req('POST', BASE, { titulo: 'Mudou', tipo: 'anime', status: 'assistindo',
    arquivos: ['Mudou 1.mp4', 'Mudou 2.mp4', 'Repetido.mp4', 'Some.mp4'].map((n) => path.join(antiga, n)) })).corpo;
  const pl = (await req('POST', `${RAIZ}/api/playlists`, { nome: 'Movida',
    itens: [{ tipo: 'video', caminho: path.join(antiga, 'Mudou 2.mp4') }] })).corpo;

  // nada sumiu: nada muda
  let r = await req('POST', URL_R);
  assert.deepStrictEqual(r.corpo, { movidos: {} });

  // move a pasta; "Repetido" passa a existir em dois lugares (não dá para saber qual é) e "Some" é apagado
  for (const n of ['Mudou 1.mp4', 'Mudou 2.mp4', 'Repetido.mp4']) fs.renameSync(path.join(antiga, n), path.join(nova, n));
  fs.writeFileSync(path.join(outraPasta, 'Repetido.mp4'), 'xx');
  fs.rmSync(path.join(antiga, 'Some.mp4'));
  r = await req('POST', URL_R);
  assert.deepStrictEqual(r.corpo.movidos, {
    [path.join(antiga, 'Mudou 1.mp4')]: path.join(nova, 'Mudou 1.mp4'),
    [path.join(antiga, 'Mudou 2.mp4')]: path.join(nova, 'Mudou 2.mp4'),
  });
  const atualizada = (await req('GET', `${BASE}/${obra.id}`)).corpo;
  assert.deepStrictEqual(atualizada.arquivos, [path.join(nova, 'Mudou 1.mp4'), path.join(nova, 'Mudou 2.mp4'),
    path.join(antiga, 'Repetido.mp4'), path.join(antiga, 'Some.mp4')]);
  const plAtualizada = (await req('GET', `${RAIZ}/api/playlists/${pl.id}`)).corpo;
  assert.deepStrictEqual(plAtualizada.itens, [{ tipo: 'video', caminho: path.join(nova, 'Mudou 2.mp4') }]);
  assert.strictEqual((await fetch(urlVideoEscolha(path.join(nova, 'Mudou 1.mp4')))).status, 200);

  // os que continuam sumidos não fazem o app ler as pastas de novo a cada pedido
  r = await req('POST', URL_R);
  assert.deepStrictEqual(r.corpo, { movidos: {} });

  await req('DELETE', `${BASE}/${obra.id}`);
  await req('DELETE', `${RAIZ}/api/playlists/${pl.id}`);
});

test('vídeo com nome genérico ou já usado não vai parar na obra errada', async () => {
  const URL_R = `${RAIZ}/api/reencontrar-videos`;
  const base = path.join(outraPasta, 'Genericos');
  for (const p of ['Anime A', 'Anime B', 'Movido/Anime C', 'Outro Lugar']) fs.mkdirSync(path.join(base, p), { recursive: true });
  const a = path.join(base, 'Anime A', '01.mkv');           // some; só existe um "01.mkv", mas em outro anime
  const c = path.join(base, 'Anime C', 'Episódio 02.mkv');  // a pasta "Anime C" inteira foi movida: vale
  const usado = path.join(base, 'Outro Lugar', 'Filme Especial.mp4'); // já pertence a outra obra
  fs.writeFileSync(path.join(base, 'Anime B', '01.mkv'), 'xx');
  fs.writeFileSync(path.join(base, 'Movido', 'Anime C', 'Episódio 02.mkv'), 'xx');
  fs.writeFileSync(usado, 'xx');
  const criar = async (titulo, arquivos) => (await req('POST', BASE, { titulo, tipo: 'anime', status: 'assistindo', arquivos })).corpo;
  const obraB = await criar('B', [path.join(base, 'Anime B', '01.mkv'), usado]);
  const obraA = await criar('A', [a, c, path.join(base, 'Sumiu', 'Filme Especial.mp4')]);

  const r = await req('POST', URL_R);
  assert.deepStrictEqual(r.corpo.movidos, { [c]: path.join(base, 'Movido', 'Anime C', 'Episódio 02.mkv') });
  for (const o of [obraA, obraB]) await req('DELETE', `${BASE}/${o.id}`);
});
