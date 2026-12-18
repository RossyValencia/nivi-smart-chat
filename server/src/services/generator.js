import { query } from '../db/pool.js';
import { callJson } from './claude.js';
import { buildSystemPrompt } from './persona.js';
import { detectRepetition, describeIssues } from './repetition.js';
import { redactPII } from './privacy.js';
import { loadContext, tailOf, mergeFacts, saveFacts, compactIfNeeded } from './memory.js';

export const TONES = [
  'cálido',
  'juguetón',
  'empático',
  'curioso',
  'ingenioso',
  'elegante',
  'directo',
  'reconfortante',
];

export const GENERATION_SCHEMA = {
  type: 'object',
  properties: {
    analysis: {
      type: 'object',
      properties: {
        topic: { type: 'string' },
        intent: { type: 'string' },
        sentiment: { type: 'string', enum: ['positivo', 'neutral', 'negativo', 'mixto'] },
        key_facts: { type: 'array', items: { type: 'string' } },
      },
      required: ['topic', 'intent', 'sentiment', 'key_facts'],
      additionalProperties: false,
    },
    main_reply: { type: 'string' },
    alternatives: { type: 'array', items: { type: 'string' } },
    follow_up: { type: 'string' },
    tone: {
      type: 'object',
      properties: { label: { type: 'string', enum: TONES }, reason: { type: 'string' } },
      required: ['label', 'reason'],
      additionalProperties: false,
    },
  },
  required: ['analysis', 'main_reply', 'alternatives', 'follow_up', 'tone'],
  additionalProperties: false,
};

const label = (m) => (m.role === 'nivi' ? 'Nivi' : 'Contacto');

export function buildUserPrompt({ conv, tail, incoming, recent, feedback }) {
  const parts = [];
  parts.push(`<memory>
Contacto (seudónimo): ${conv.alias}
Tema actual: ${conv.topic || 'sin determinar'}
Resumen de lo anterior: ${conv.summary || '(conversación nueva)'}
Hechos relevantes:
${conv.facts?.length ? conv.facts.map((f) => `- ${f}`).join('\n') : '- (ninguno todavía)'}
${conv.notes ? `Notas del usuario: ${conv.notes}` : ''}
</memory>`);

  parts.push(`<transcript>
${tail.length ? tail.map((m) => `${label(m)}: ${m.content}`).join('\n') : '(sin mensajes previos)'}
</transcript>`);

  if (recent.replies.length || recent.followUps.length) {
    parts.push(`<avoid_repeating>
Respuestas recientes de Nivi (no repitas su estructura, apertura ni palabras clave):
${recent.replies.slice(0, 8).map((r) => `- ${r}`).join('\n') || '- (ninguna)'}
Preguntas de seguimiento recientes (haz una distinta en tipo y enfoque):
${recent.followUps.slice(0, 8).map((q) => `- ${q}`).join('\n') || '- (ninguna)'}
</avoid_repeating>`);
  }

  parts.push(`<incoming>
${incoming}
</incoming>`);

  parts.push(`Tarea:
1. Analiza el mensaje <incoming> en el contexto de la conversación: tema, intención, sentimiento y hechos nuevos que valga la pena recordar (key_facts: frases cortas y autosuficientes, solo si son nuevos y relevantes).
2. Escribe "main_reply": la mejor respuesta de Nivi.
3. Escribe "alternatives": exactamente 2 respuestas alternativas con enfoque claramente distinto (p. ej. más juguetona / más profunda / más breve).
4. Escribe "follow_up": UNA pregunta relacionada para continuar la conversación. No debe ser la misma con la que termina main_reply ni repetir tipos de pregunta recientes. Varía: a veces anécdota, a veces opinión, a veces algo ligero.
5. Elige "tone": el tono recomendado y una razón de una frase.
Las respuestas no deben terminar todas con pregunta: alterna con afirmaciones, comentarios ingeniosos o cierres abiertos.${
    feedback
      ? `\n\nCORRECCIÓN NECESARIA (tu intento anterior tenía repeticiones):\n${feedback}`
      : ''
  }`);

  return parts.join('\n\n');
}

function normalize(data) {
  const clean = (s) => String(s ?? '').trim();
  const alternatives = (Array.isArray(data.alternatives) ? data.alternatives : []).map(clean).filter(Boolean);
  const out = {
    analysis: {
      topic: clean(data.analysis?.topic).slice(0, 120),
      intent: clean(data.analysis?.intent).slice(0, 200),
      sentiment: clean(data.analysis?.sentiment),
      key_facts: (data.analysis?.key_facts || []).map(clean).filter(Boolean).slice(0, 8),
    },
    main_reply: clean(data.main_reply),
    alternatives: alternatives.slice(0, 2),
    follow_up: clean(data.follow_up),
    tone: { label: clean(data.tone?.label), reason: clean(data.tone?.reason) },
  };
  if (!out.main_reply || out.alternatives.length < 2) {
    const err = new Error('Claude no devolvió las tres respuestas esperadas. Inténtalo de nuevo.');
    err.status = 502;
    err.code = 'INCOMPLETE';
    throw err;
  }
  return out;
}

async function recentOutputs(conversationId) {
  const nivi = await query(
    "SELECT content FROM messages WHERE conversation_id = $1 AND role = 'nivi' ORDER BY id DESC LIMIT 8",
    [conversationId],
  );
  const gens = await query(
    'SELECT main_reply, alternatives, follow_up FROM generations WHERE conversation_id = $1 ORDER BY id DESC LIMIT 4',
    [conversationId],
  );
  const replies = [
    ...nivi.rows.map((r) => r.content),
    ...gens.rows.flatMap((g) => [g.main_reply, ...(g.alternatives || [])]),
  ];
  const followUps = gens.rows.map((g) => g.follow_up).filter(Boolean);
  return { replies, followUps };
}

/**
 * Pipeline completo: guarda el mensaje recibido, genera con Claude, controla repetición,
 * persiste la generación y actualiza la memoria de la conversación.
 */
export async function generateReplies({ conversationId, incoming, regenerate = false, persona, api }) {
  const ctx = await loadContext(conversationId);
  if (!ctx) {
    const err = new Error('Conversación no encontrada');
    err.status = 404;
    throw err;
  }
  const { conv } = ctx;
  let { messages } = ctx;

  // Regenerar: reutiliza el último mensaje del contacto (si no hay respuesta de Nivi posterior).
  let existing = null;
  if (regenerate) {
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'contact') {
      const err = new Error('No hay un mensaje pendiente de responder para regenerar');
      err.status = 409;
      throw err;
    }
    existing = last;
    messages = messages.slice(0, -1);
    incoming = last.content;
  }
  const text = existing ? incoming : api.redact_pii ? redactPII(incoming) : incoming;

  const system = buildSystemPrompt(persona);
  const tail = tailOf(conv, messages);
  const recent = await recentOutputs(conversationId);
  const started = Date.now();

  let feedback = '';
  let retries = 0;
  let result;
  let tokens = { input: 0, output: 0 };

  for (;;) {
    const { data, usage } = await callJson({
      model: api.model,
      effort: api.effort,
      system,
      prompt: buildUserPrompt({ conv, tail, incoming: text, recent, feedback }),
      schema: GENERATION_SCHEMA,
    });
    tokens = { input: tokens.input + usage.input, output: tokens.output + usage.output };
    result = normalize(data);

    const issues = detectRepetition(result, recent);
    if (!issues.length || retries >= 1) break;
    retries += 1;
    feedback = describeIssues(issues);
  }

  // Persistencia (el mensaje del contacto solo se guarda si la generación tuvo éxito)
  const msg =
    existing ||
    (
      await query(
        "INSERT INTO messages (conversation_id, role, content, source) VALUES ($1, 'contact', $2, 'manual') RETURNING id, role, content, source, created_at",
        [conversationId, text],
      )
    ).rows[0];

  const gen = (
    await query(
      `INSERT INTO generations
        (conversation_id, message_id, analysis, main_reply, alternatives, follow_up, tone, tone_reason,
         model, input_tokens, output_tokens, latency_ms, retries)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [
        conversationId,
        msg.id,
        JSON.stringify(result.analysis),
        result.main_reply,
        JSON.stringify(result.alternatives),
        result.follow_up,
        result.tone.label,
        result.tone.reason,
        api.model,
        tokens.input,
        tokens.output,
        Date.now() - started,
        retries,
      ],
    )
  ).rows[0];

  await query(
    "INSERT INTO usage_log (kind, model, input_tokens, output_tokens) VALUES ('generate', $1, $2, $3)",
    [api.model, tokens.input, tokens.output],
  );

  // Memoria: hechos nuevos + tema; compactación si la conversación es larga
  const facts = mergeFacts(conv.facts || [], result.analysis.key_facts);
  await saveFacts(conversationId, facts);
  if (result.analysis.topic) {
    await query('UPDATE conversations SET topic = $2 WHERE id = $1', [conversationId, result.analysis.topic]);
  }
  const fresh = await loadContext(conversationId);
  try {
    await compactIfNeeded(fresh.conv, fresh.messages, api);
  } catch (e) {
    // La compactación es una optimización: si falla no se pierde la generación.
    console.warn('[memoria] No se pudo compactar:', e.message);
  }

  return { message: msg, generation: gen };
}

/** Registra la respuesta de Nivi elegida (o escrita a mano) en el hilo. */
export async function selectReply({ generationId, choice, text }) {
  const gen = (await query('SELECT * FROM generations WHERE id = $1', [generationId])).rows[0];
  if (!gen) {
    const err = new Error('Generación no encontrada');
    err.status = 404;
    throw err;
  }
  if (gen.selected) {
    const err = new Error('Esta generación ya tiene una respuesta elegida');
    err.status = 409;
    throw err;
  }
  const map = { main: gen.main_reply, alt1: gen.alternatives?.[0], alt2: gen.alternatives?.[1], custom: text };
  const content = String(map[choice] ?? '').trim();
  if (!content) {
    const err = new Error('Respuesta vacía');
    err.status = 400;
    throw err;
  }
  const source = choice === 'main' ? 'main' : choice === 'custom' ? 'custom' : 'alt';
  const msg = (
    await query(
      "INSERT INTO messages (conversation_id, role, content, source) VALUES ($1, 'nivi', $2, $3) RETURNING id, role, content, source, created_at",
      [gen.conversation_id, content, source],
    )
  ).rows[0];
  await query('UPDATE generations SET selected = $2 WHERE id = $1', [generationId, choice]);
  await query('UPDATE conversations SET updated_at = now() WHERE id = $1', [gen.conversation_id]);
  return msg;
}
