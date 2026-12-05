// Testes da API. Rode com: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}/api/midias`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'midias-teste-'));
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
  servidor = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir },
  });
  await new Promise((resolve) => servidor.stdout.once('data', resolve));
});

after(() => {
  servidor.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('fluxo completo: criar, listar, editar, remover', async () => {
  let r = await req('POST', BASE, {
    titulo: 'Frieren', tipo: 'anime', status: 'assistindo', nota: 10, episodioAtual: 5, totalEpisodios: 28,
  });
  assert.strictEqual(r.status, 201);
  const id = r.corpo.id;
  assert.strictEqual(r.corpo.episodioAtual, 5);

  r = await req('GET', BASE);
  assert.strictEqual(r.corpo.length, 1);

  r = await req('PUT', `${BASE}/${id}`, { ...r.corpo[0], episodioAtual: 28, status: 'concluido' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.corpo.status, 'concluido');

  // persistiu em disco
  const salvo = JSON.parse(fs.readFileSync(path.join(dataDir, 'midias.json'), 'utf8'));
  assert.strictEqual(salvo[0].episodioAtual, 28);

  r = await req('DELETE', `${BASE}/${id}`);
  assert.strictEqual(r.status, 204);
  r = await req('GET', BASE);
  assert.strictEqual(r.corpo.length, 0);
});

test('filme ignora episódios', async () => {
  const r = await req('POST', BASE, { titulo: 'Duna', tipo: 'filme', status: 'quero_ver', episodioAtual: 3 });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.corpo.episodioAtual, null);
});

test('validações', async () => {
  const casos = [
    { tipo: 'filme', status: 'quero_ver' }, // sem título
    { titulo: 'X', tipo: 'livro', status: 'quero_ver' },
    { titulo: 'X', tipo: 'filme', status: 'talvez' },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', nota: 11 },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', nota: 0 },
    { titulo: 'X', tipo: 'serie', status: 'assistindo', episodioAtual: 10, totalEpisodios: 5 },
    { titulo: 'X', tipo: 'filme', status: 'quero_ver', capaUrl: 'javascript:alert(1)' },
  ];
  for (const caso of casos) {
    const r = await req('POST', BASE, caso);
    assert.strictEqual(r.status, 400, JSON.stringify(caso));
    assert.ok(r.corpo.erro);
  }
});

test('item inexistente retorna 404', async () => {
  const r = await req('DELETE', `${BASE}/nao-existe`);
  assert.strictEqual(r.status, 404);
});
