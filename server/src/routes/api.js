import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { isConfigured, callJson } from '../services/claude.js';
import { generateReplies, selectReply } from '../services/generator.js';
import { PersonaSchema, DEFAULT_PERSONA } from '../services/persona.js';
import {
  getPersona,
  savePersona,
  getApiSettings,
  saveApiSettings,
  MODELS,
  EFFORTS,
} from '../services/settings.js';
import { getStats } from '../services/stats.js';
import { redactPII } from '../services/privacy.js';

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) {
    const err = new Error(r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
    err.status = 400;
    throw err;
  }
  return r.data;
};
const UUID = z.string().uuid();
const intId = z.coerce.number().int().positive();

export function createApiRouter() {
  const r = Router();

  const generateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiadas generaciones seguidas. Espera un minuto.' },
  });

  r.get('/health', h(async (_req, res) => {
    let db = false;
    try {
      await query('SELECT 1');
      db = true;
    } catch {}
    res.json({ ok: db, db, claude_configured: isConfigured() });
  }));

  // ---------- Conversaciones ----------
  r.get('/conversations', h(async (_req, res) => {
    const { rows } = await query(`
      SELECT c.id, c.alias, c.topic, c.created_at, c.updated_at,
             (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id) AS message_count,
             (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_message
      FROM conversations c ORDER BY c.updated_at DESC`);
    res.json(rows);
  }));

  r.post('/conversations', h(async (req, res) => {
    const body = parse(z.object({ alias: z.string().trim().min(1).max(60), notes: z.string().max(500).optional() }), req.body);
    const { rows } = await query(
      'INSERT INTO conversations (alias, notes) VALUES ($1, $2) RETURNING *',
      [body.alias, body.notes ?? ''],
    );
    res.status(201).json(rows[0]);
  }));

  r.get('/conversations/:id', h(async (req, res) => {
    const id = parse(UUID, req.params.id);
    const conv = (await query('SELECT * FROM conversations WHERE id = $1', [id])).rows[0];
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada' });
    const messages = (await query(
      'SELECT id, role, content, source, created_at FROM messages WHERE conversation_id = $1 ORDER BY id', [id])).rows;
    const last = (await query(
      'SELECT * FROM generations WHERE conversation_id = $1 ORDER BY id DESC LIMIT 1', [id])).rows[0];
    res.json({ conversation: conv, messages, pending: last && !last.selected ? last : null });
  }));

  r.patch('/conversations/:id', h(async (req, res) => {
    const id = parse(UUID, req.params.id);
    const body = parse(z.object({
      alias: z.string().trim().min(1).max(60).optional(),
      notes: z.string().max(500).optional(),
    }), req.body);
    const { rows } = await query(
      `UPDATE conversations SET alias = COALESCE($2, alias), notes = COALESCE($3, notes), updated_at = now()
       WHERE id = $1 RETURNING *`, [id, body.alias ?? null, body.notes ?? null]);
    if (!rows[0]) return res.status(404).json({ error: 'Conversación no encontrada' });
    res.json(rows[0]);
  }));

  // Privacidad: borrado definitivo (mensajes y generaciones caen en cascada)
  r.delete('/conversations/:id', h(async (req, res) => {
    const id = parse(UUID, req.params.id);
    const { rowCount } = await query('DELETE FROM conversations WHERE id = $1', [id]);
    if (!rowCount) return res.status(404).json({ error: 'Conversación no encontrada' });
    res.status(204).end();
  }));

  r.get('/conversations/:id/export', h(async (req, res) => {
    const id = parse(UUID, req.params.id);
    const conv = (await query('SELECT * FROM conversations WHERE id = $1', [id])).rows[0];
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada' });
    const messages = (await query('SELECT role, content, created_at FROM messages WHERE conversation_id = $1 ORDER BY id', [id])).rows;
    res.setHeader('Content-Disposition', `attachment; filename="conversacion-${id}.json"`);
    res.json({ conversation: conv, messages });
  }));

  r.delete('/data', h(async (req, res) => {
    parse(z.object({ confirm: z.literal('BORRAR TODO') }), req.body);
    await query('TRUNCATE conversations, usage_log RESTART IDENTITY CASCADE');
    res.status(204).end();
  }));

  // ---------- Generador ----------
  r.post('/conversations/:id/generate', generateLimiter, h(async (req, res) => {
    const id = parse(UUID, req.params.id);
    const body = parse(z.object({ message: z.string().trim().min(1).max(4000) }), req.body);
    const [persona, api] = await Promise.all([getPersona(), getApiSettings()]);
    res.json(await generateReplies({ conversationId: id, incoming: body.message, persona, api }));
  }));

  r.post('/conversations/:id/regenerate', generateLimiter, h(async (req, res) => {
    const id = parse(UUID, req.params.id);
    const [persona, api] = await Promise.all([getPersona(), getApiSettings()]);
    res.json(await generateReplies({ conversationId: id, regenerate: true, persona, api }));
  }));

  r.post('/generations/:id/select', h(async (req, res) => {
    const generationId = parse(intId, req.params.id);
    const body = parse(z.object({
      choice: z.enum(['main', 'alt1', 'alt2', 'custom']),
      text: z.string().trim().max(4000).optional(),
    }), req.body);
    res.status(201).json(await selectReply({ generationId, choice: body.choice, text: body.text }));
  }));

  // ---------- Historial ----------
  r.get('/history', h(async (req, res) => {
    const q = parse(z.object({
      q: z.string().max(200).optional(),
      conversation: UUID.optional(),
      role: z.enum(['contact', 'nivi']).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }), req.query);
    const where = [];
    const params = [];
    if (q.q) { params.push(`%${q.q.replace(/[%_\\]/g, '\\$&')}%`); where.push(`m.content ILIKE $${params.length}`); }
    if (q.conversation) { params.push(q.conversation); where.push(`m.conversation_id = $${params.length}`); }
    if (q.role) { params.push(q.role); where.push(`m.role = $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await query(`SELECT count(*)::int AS n FROM messages m ${w}`, params)).rows[0].n;
    params.push(q.limit, q.offset);
    const { rows } = await query(
      `SELECT m.id, m.role, m.content, m.source, m.created_at, m.conversation_id, c.alias
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       ${w} ORDER BY m.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json({ total, items: rows });
  }));

  // ---------- Personalidad ----------
  r.get('/persona', h(async (_req, res) => res.json({ persona: await getPersona(), defaults: DEFAULT_PERSONA })));
  r.put('/persona', h(async (req, res) => {
    res.json({ persona: await savePersona(parse(PersonaSchema, req.body)) });
  }));

  // ---------- Estadísticas ----------
  r.get('/stats', h(async (_req, res) => res.json(await getStats())));

  // ---------- Configuración de API (la clave NUNCA se expone) ----------
  r.get('/settings/api', h(async (_req, res) => {
    res.json({ ...(await getApiSettings()), key_configured: isConfigured(), models: MODELS, efforts: EFFORTS });
  }));
  r.put('/settings/api', h(async (req, res) => {
    const body = parse(z.object({
      model: z.enum(MODELS.map((m) => m.id)).optional(),
      effort: z.enum(EFFORTS).optional(),
      redact_pii: z.boolean().optional(),
    }), req.body);
    res.json(await saveApiSettings(body));
  }));
  r.post('/settings/api/test', h(async (_req, res) => {
    const api = await getApiSettings();
    const started = Date.now();
    const { data, usage } = await callJson({
      model: api.model,
      effort: 'low',
      maxTokens: 2000,
      system: 'Responde únicamente con JSON.',
      prompt: 'Devuelve {"ok": true}.',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
    });
    await query("INSERT INTO usage_log (kind, model, input_tokens, output_tokens) VALUES ('test', $1, $2, $3)", [api.model, usage.input, usage.output]);
    res.json({ ok: data.ok === true, model: api.model, latency_ms: Date.now() - started });
  }));

  // Vista previa de lo que se redactaría (transparencia de privacidad)
  r.post('/privacy/preview', h(async (req, res) => {
    const body = parse(z.object({ text: z.string().max(4000) }), req.body);
    res.json({ redacted: redactPII(body.text) });
  }));

  return r;
}
