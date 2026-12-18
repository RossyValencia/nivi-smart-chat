import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactPII } from '../src/services/privacy.js';
import { similarity, detectRepetition, firstWords } from '../src/services/repetition.js';
import { buildSystemPrompt, DEFAULT_PERSONA, PersonaSchema } from '../src/services/persona.js';
import { mergeFacts, MAX_FACTS } from '../src/services/memory.js';
import { buildUserPrompt, GENERATION_SCHEMA } from '../src/services/generator.js';

test('privacy: redacta email, teléfono y números largos', () => {
  const t = redactPII('Escríbeme a ana.perez@mail.com o al +52 55 1234 5678. Tarjeta 4111 1111 1111 1111.');
  assert.ok(!t.includes('@mail.com'));
  assert.ok(!t.includes('1234 5678'));
  assert.ok(!t.includes('4111'));
  assert.match(t, /\[email\]/);
});

test('privacy: no toca texto normal', () => {
  assert.equal(redactPII('Nos vemos a las 8 en el café'), 'Nos vemos a las 8 en el café');
});

test('repetición: similitud alta vs baja', () => {
  assert.ok(similarity('Qué buen plan, me encanta la playa', 'Me encanta la playa, qué buen plan') > 0.8);
  assert.ok(similarity('Cuéntame de tu viaje a Roma', 'Prefiero el té al café') < 0.2);
});

test('repetición: detecta respuesta y pregunta repetidas', () => {
  const recent = { replies: ['Qué delicia de plan, me encanta el mar'], followUps: ['¿Y cuál es tu playa favorita?'] };
  const issues = detectRepetition(
    {
      main_reply: 'Qué delicia de plan, me encanta mucho el mar',
      alternatives: ['Uf, el atardecer allí debe ser mágico', 'Me quedo con el café de la mañana'],
      follow_up: '¿Cuál es tu playa favorita?',
    },
    recent,
  );
  const types = issues.map((i) => i.type);
  assert.ok(types.includes('reply'));
  assert.ok(types.includes('follow_up'));
});

test('repetición: respuestas distintas no generan problemas', () => {
  const issues = detectRepetition(
    {
      main_reply: 'Suena a una escapada perfecta, yo me apunto',
      alternatives: ['Ojalá el clima te acompañe', 'Prepárate, que vas a volver sin ganas de trabajar'],
      follow_up: '¿Qué libro llevarías en la maleta?',
    },
    { replies: ['Cuéntame más de tu semana'], followUps: ['¿Cómo estuvo tu día?'] },
  );
  assert.deepEqual(issues, []);
});

test('repetición: detecta aperturas repetidas', () => {
  const recent = { replies: ['Ay qué lindo detalle', 'Ay qué risa contigo', 'Otra cosa distinta'], followUps: [] };
  const issues = detectRepetition(
    { main_reply: 'Ay qué sorpresa tan bonita', alternatives: ['Wow, eso sí que no lo esperaba', 'Mmm, intrigante'], follow_up: '' },
    recent,
  );
  assert.ok(issues.some((i) => i.type === 'opening'));
  assert.equal(firstWords('¡Ay, qué risa!', 2), 'ay que');
});

test('persona: prompt incluye personalidad, honestidad de IA y ajustes', () => {
  const p = PersonaSchema.parse({ ...DEFAULT_PERSONA, emoji: 'nada', avoid_phrases: ['jajaja'], custom_instructions: 'Menciona el arte.' });
  const s = buildSystemPrompt(p);
  assert.match(s, /Eres Nivi/);
  assert.match(s, /nunca lo niegues/);
  assert.match(s, /No uses emojis/);
  assert.match(s, /"jajaja"/);
  assert.match(s, /Menciona el arte/);
});

test('persona: valida rangos', () => {
  assert.throws(() => PersonaSchema.parse({ humor: 11 }));
  assert.throws(() => PersonaSchema.parse({ emoji: 'mucho' }));
});

test('memoria: mergeFacts deduplica y limita', () => {
  const merged = mergeFacts(['Le gusta el café con leche'], ['Le gusta el café con leche mucho', 'Viaja a Lima en marzo']);
  assert.equal(merged.length, 2);
  const many = mergeFacts([], Array.from({ length: 50 }, (_, i) => `hecho único número ${i} zzz${i}`));
  assert.equal(many.length, MAX_FACTS);
});

test('prompt de usuario: incluye memoria, transcript y evita repeticiones', () => {
  const p = buildUserPrompt({
    conv: { alias: 'Contacto A', topic: 'viajes', summary: 'Hablaron de Roma', facts: ['Viaja en marzo'], notes: '' },
    tail: [{ role: 'contact', content: 'Hola' }, { role: 'nivi', content: 'Hola, ¿qué tal?' }],
    incoming: 'Me voy a Lima',
    recent: { replies: ['Hola, ¿qué tal?'], followUps: ['¿Qué tal tu día?'] },
    feedback: '',
  });
  assert.match(p, /Contacto A/);
  assert.match(p, /Viaja en marzo/);
  assert.match(p, /Contacto: Hola/);
  assert.match(p, /<avoid_repeating>/);
  assert.match(p, /Me voy a Lima/);
  assert.ok(!p.includes('CORRECCIÓN'));
});

test('esquema: cumple requisitos de structured outputs (additionalProperties:false)', () => {
  const walk = (s) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.type === 'array') walk(s.items);
  };
  walk(GENERATION_SCHEMA);
});
