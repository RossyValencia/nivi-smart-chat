import Anthropic from '@anthropic-ai/sdk';

// La clave SOLO vive en el servidor (variable de entorno). Nunca se envía al frontend.
let client = null;

export function isConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY) || client !== null;
}

function getClient() {
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      const err = new Error('Falta ANTHROPIC_API_KEY en server/.env');
      err.status = 503;
      err.code = 'NO_API_KEY';
      throw err;
    }
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 });
  }
  return client;
}

/** Solo para pruebas: inyecta un cliente falso. */
export function __setClientForTests(fake) {
  client = fake;
}

/**
 * Llama a Claude y devuelve JSON validado por esquema (structured outputs).
 * @returns {{data:any, usage:{input:number, output:number}, model:string}}
 */
export async function callJson({ model, system, prompt, schema, effort = 'low', maxTokens = 8000 }) {
  const c = getClient();
  let res;
  try {
    res = await c.messages.create({
      model,
      max_tokens: maxTokens,
      // El prompt de sistema es estable por persona → candidato a caché de prompt.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort, format: { type: 'json_schema', schema } },
    });
  } catch (e) {
    throw translateError(e);
  }

  if (res.stop_reason === 'refusal') {
    const err = new Error('Claude declinó responder a este mensaje. Prueba con otro texto.');
    err.status = 422;
    err.code = 'REFUSAL';
    throw err;
  }
  if (res.stop_reason === 'max_tokens') {
    const err = new Error('La respuesta se cortó por límite de tokens. Inténtalo de nuevo.');
    err.status = 502;
    err.code = 'TRUNCATED';
    throw err;
  }

  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const err = new Error('Claude devolvió una respuesta no válida. Inténtalo de nuevo.');
    err.status = 502;
    err.code = 'BAD_JSON';
    throw err;
  }
  return {
    data,
    usage: { input: res.usage?.input_tokens ?? 0, output: res.usage?.output_tokens ?? 0 },
    model,
  };
}

function translateError(e) {
  const status = e?.status;
  const out = new Error(e?.message || 'Error al llamar a Claude');
  out.code = 'CLAUDE_ERROR';
  out.status = 502;
  if (status === 401) {
    out.message = 'La clave de API de Claude no es válida (401). Revisa ANTHROPIC_API_KEY.';
    out.code = 'BAD_KEY';
  } else if (status === 403) {
    out.message = 'Tu clave no tiene acceso a este modelo (403).';
  } else if (status === 404) {
    out.message = 'Modelo no encontrado (404). Elige otro en Configuración de API.';
  } else if (status === 429) {
    out.message = 'Límite de uso alcanzado en Claude API (429). Espera un momento.';
    out.status = 429;
  } else if (status === 400) {
    out.message = `Claude rechazó la petición (400): ${e.message}`;
  }
  return out;
}
