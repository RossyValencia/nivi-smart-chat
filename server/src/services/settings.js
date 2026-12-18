import { query } from '../db/pool.js';
import { DEFAULT_PERSONA, PersonaSchema } from './persona.js';

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', inPerM: 4, outPerM: 20 },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', inPerM: 2, outPerM: 10 },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', inPerM: 0.1, outPerM: 0.5 },
];
export const EFFORTS = ['low', 'medium', 'high'];

async function getSetting(key) {
  const { rows } = await query('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0]?.value;
}
async function putSetting(key, value) {
  await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, JSON.stringify(value)],
  );
}

export async function getPersona() {
  const stored = await getSetting('persona');
  return PersonaSchema.parse({ ...DEFAULT_PERSONA, ...(stored || {}) });
}
export async function savePersona(persona) {
  const clean = PersonaSchema.parse(persona);
  await putSetting('persona', clean);
  return clean;
}

export async function getApiSettings() {
  const stored = (await getSetting('api')) || {};
  const model = stored.model || process.env.CLAUDE_MODEL || MODELS[0].id;
  return {
    model,
    effort: EFFORTS.includes(stored.effort) ? stored.effort : 'low',
    redact_pii: stored.redact_pii !== false,
  };
}
export async function saveApiSettings(patch) {
  const current = await getApiSettings();
  const next = { ...current, ...patch };
  await putSetting('api', next);
  return next;
}

export function priceFor(modelId) {
  return MODELS.find((m) => m.id === modelId) || MODELS[0];
}
