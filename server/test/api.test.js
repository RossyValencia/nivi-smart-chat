// Pruebas de integración: API real + PostgreSQL real (BD "nivi_test") + Claude simulado.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const BASE = process.env.DATABASE_URL || 'postgres://nivi:nivi_dev_password@localhost:5433/nivi';
const TEST_URL = BASE.replace(/\/[^/]+$/, '/nivi_test');

let dbReady = false;
try {
  const admin = new pg.Client({ connectionString: BASE });
  await admin.connect();
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'nivi_test'");
  if (!rowCount) await admin.query('CREATE DATABASE nivi_test');
  await admin.end();
  dbReady = true;
} catch (e) {
  console.warn(`⚠ PostgreSQL no disponible (${e.code || e.message}). Se omiten pruebas de integración.`);
}

const skip = dbReady ? false : 'PostgreSQL no disponible';
let server, url, pool;
const calls = [];
let script = []; // respuestas simuladas en orden

function fakeReply(over = {}) {
  return {
    analysis: { topic: 'viajes', intent: 'contar plan', sentiment: 'positivo', key_facts: ['Viaja a Lima en marzo'] },
    main_reply: 'Lima en marzo suena perfecto, yo me apunto a la comida',
    alternatives: ['Uf, ya quiero ver las fotos', 'Cuidado que vuelves con ganas de mudarte'],
    follow_up: '¿Qué es lo primero que vas a probar?',
    tone: { label: 'juguetón', reason: 'Mensaje alegre.' },
    ...over,
  };
}

before(async () => {
  if (!dbReady) return;
  process.env.DATABASE_URL = TEST_URL;
  process.env.ANTHROPIC_API_KEY = 'sk-test-no-real';
  const { migrate } = await import('../src/db/migrate.js');
  const poolMod = await import('../src/db/pool.js');
  pool = poolMod;
  await migrate();
  await pool.query('TRUNCATE conversations, usage_log, settings RESTART IDENTITY CASCADE');

  const claude = await import('../src/services/claude.js');
  claude.__setClientForTests({
    messages: {
      create: async (params) => {
        calls.push(params);
        const next = script.shift();
        if (next instanceof Error) throw next;
        const body = next ?? fakeReply();
        return {
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: JSON.stringify(body) }],
          usage: { input_tokens: 1000, output_tokens: 200 },
        };
      },
    },
  });

  const { createApp } = await import('../src/app.js');
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  url = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (pool) await pool.closePool();
});

const api = async (method, path, body) => {
  const res = await fetch(url + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

test('health', { skip }, async () => {
  const r = await api('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.db, true);
});

test('flujo completo: crear → generar → elegir → memoria', { skip }, async () => {
  const conv = (await api('POST', '/conversations', { alias: 'Contacto A' })).body;
  assert.ok(conv.id);

  const g = await api('POST', `/conversations/${conv.id}/generate`, { message: 'Me voy a Lima en marzo, escríbeme a ana@mail.com' });
  assert.equal(g.status, 200);
  const gen = g.body.generation;
  assert.ok(gen.main_reply);
  assert.equal(gen.alternatives.length, 2);
  assert.ok(gen.follow_up);
  assert.equal(gen.tone, 'juguetón');
  // PII redactada antes de guardar y antes de enviar a Claude
  assert.ok(!g.body.message.content.includes('ana@mail.com'));
  assert.ok(!calls.at(-1).messages[0].content.includes('ana@mail.com'));

  const sel = await api('POST', `/generations/${gen.id}/select`, { choice: 'main' });
  assert.equal(sel.status, 201);
  assert.equal(sel.body.role, 'nivi');
  assert.equal((await api('POST', `/generations/${gen.id}/select`, { choice: 'alt1' })).status, 409);

  const detail = (await api('GET', `/conversations/${conv.id}`)).body;
  assert.equal(detail.messages.length, 2);
  assert.deepEqual(detail.conversation.facts, ['Viaja a Lima en marzo']);
  assert.equal(detail.conversation.topic, 'viajes');
  assert.equal(detail.pending, null);

  // La segunda generación recibe la memoria y la transcripción previa
  await api('POST', `/conversations/${conv.id}/generate`, { message: '¿Y tú qué harías allí?' });
  const prompt = calls.at(-1).messages[0].content;
  assert.match(prompt, /Viaja a Lima en marzo/);
  assert.match(prompt, /Lima en marzo suena perfecto/);
});

test('aislamiento: la memoria de una conversación no aparece en otra', { skip }, async () => {
  const a = (await api('POST', '/conversations', { alias: 'Aislada A' })).body;
  const b = (await api('POST', '/conversations', { alias: 'Aislada B' })).body;
  script = [fakeReply({ analysis: { topic: 'secreto-azul', intent: 'x', sentiment: 'neutral', key_facts: ['Dato exclusivo de A: gato Pelusa'] }, main_reply: 'Respuesta exclusiva A pelusa', alternatives: ['alt uno distinto A', 'alt dos distinto A'], follow_up: '¿Pregunta propia de A?' })];
  await api('POST', `/conversations/${a.id}/generate`, { message: 'Tengo un gato llamado Pelusa' });
  script = [];
  await api('POST', `/conversations/${b.id}/generate`, { message: 'Hola, ¿qué tal?' });
  const promptB = calls.at(-1).messages[0].content;
  assert.ok(!promptB.includes('Pelusa'));
  assert.ok(!promptB.includes('secreto-azul'));
});

test('control de repetición: reintenta una vez si la respuesta es casi igual', { skip }, async () => {
  const c = (await api('POST', '/conversations', { alias: 'Repite' })).body;
  const first = fakeReply();
  await api('POST', `/conversations/${c.id}/generate`, { message: 'Hola' });
  const before = calls.length;
  script = [
    first, // idéntica a la anterior → debe disparar reintento
    fakeReply({
      main_reply: 'Me quedo pensando en los mercados y el ceviche',
      alternatives: ['Prepárate para volver sin presupuesto', 'Qué envidia sana, de verdad'],
      follow_up: 'Si pudieras llevarte un solo recuerdo, ¿cuál sería?',
    }),
  ];
  const r = await api('POST', `/conversations/${c.id}/generate`, { message: 'Y entonces?' });
  assert.equal(r.status, 200);
  assert.equal(calls.length - before, 2);
  assert.equal(r.body.generation.retries, 1);
  assert.match(calls.at(-1).messages[0].content, /CORRECCIÓN NECESARIA/);
  assert.match(r.body.generation.main_reply, /ceviche/);
});

test('regenerar reutiliza el mensaje sin duplicarlo', { skip }, async () => {
  const c = (await api('POST', '/conversations', { alias: 'Regen' })).body;
  await api('POST', `/conversations/${c.id}/generate`, { message: 'Primera vez' });
  script = [fakeReply({ main_reply: 'Otra versión totalmente nueva y fresca', alternatives: ['Alternativa fresca uno', 'Alternativa fresca dos'], follow_up: '¿Algo de música de fondo?' })];
  const r = await api('POST', `/conversations/${c.id}/regenerate`);
  assert.equal(r.status, 200);
  const detail = (await api('GET', `/conversations/${c.id}`)).body;
  assert.equal(detail.messages.length, 1);
  assert.equal(detail.pending.main_reply, 'Otra versión totalmente nueva y fresca');
});

test('errores de Claude se traducen sin filtrar la clave', { skip }, async () => {
  const c = (await api('POST', '/conversations', { alias: 'Err' })).body;
  const e = Object.assign(new Error('401 invalid x-api-key sk-test-no-real'), { status: 401 });
  script = [e];
  const r = await api('POST', `/conversations/${c.id}/generate`, { message: 'Hola' });
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes('sk-test'));
  // y el mensaje del contacto NO queda guardado si falló
  assert.equal((await api('GET', `/conversations/${c.id}`)).body.messages.length, 0);
});

test('validación de entrada', { skip }, async () => {
  const c = (await api('POST', '/conversations', { alias: 'Val' })).body;
  assert.equal((await api('POST', `/conversations/${c.id}/generate`, { message: '' })).status, 400);
  assert.equal((await api('GET', '/conversations/no-es-uuid')).status, 400);
  assert.equal((await api('PUT', '/persona', { humor: 99 })).status, 400);
});

test('personalidad: guardar y leer', { skip }, async () => {
  const cur = (await api('GET', '/persona')).body.persona;
  const put = await api('PUT', '/persona', { ...cur, humor: 9, emoji: 'moderado' });
  assert.equal(put.status, 200);
  assert.equal((await api('GET', '/persona')).body.persona.humor, 9);
});

test('configuración de API: nunca expone la clave', { skip }, async () => {
  const r = await api('GET', '/settings/api');
  assert.equal(r.body.key_configured, true);
  assert.ok(!JSON.stringify(r.body).includes('sk-test'));
  assert.equal((await api('PUT', '/settings/api', { model: 'gpt-4' })).status, 400);
  assert.equal((await api('PUT', '/settings/api', { model: 'claude-sonnet-5-5', effort: 'medium' })).body.model, 'claude-sonnet-5-5');
  script = [{ ok: true }];
  const t = await api('POST', '/settings/api/test');
  assert.equal(t.body.ok, true);
});

test('historial y estadísticas', { skip }, async () => {
  const h = (await api('GET', '/history?q=Lima')).body;
  assert.ok(h.total >= 1);
  const s = (await api('GET', '/stats')).body;
  assert.ok(s.totals.generations >= 3);
  assert.ok(s.totals.estimated_cost_usd > 0);
  assert.equal(s.per_day.length, 14);
});

test('privacidad: eliminar conversación borra mensajes y generaciones', { skip }, async () => {
  const c = (await api('POST', '/conversations', { alias: 'Borrar' })).body;
  await api('POST', `/conversations/${c.id}/generate`, { message: 'Mensaje a borrar' });
  assert.equal((await api('DELETE', `/conversations/${c.id}`)).status, 204);
  const left = await pool.query('SELECT (SELECT count(*) FROM messages WHERE conversation_id=$1) m, (SELECT count(*) FROM generations WHERE conversation_id=$1) g', [c.id]);
  assert.equal(Number(left.rows[0].m) + Number(left.rows[0].g), 0);
  assert.equal((await api('GET', `/conversations/${c.id}`)).status, 404);
});

test('borrado total exige confirmación', { skip }, async () => {
  assert.equal((await api('DELETE', '/data', { confirm: 'no' })).status, 400);
  assert.equal((await api('DELETE', '/data', { confirm: 'BORRAR TODO' })).status, 204);
  assert.equal((await api('GET', '/conversations')).body.length, 0);
});
