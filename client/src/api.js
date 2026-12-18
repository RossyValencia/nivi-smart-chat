// Cliente HTTP del backend. No contiene ninguna clave: la clave de Claude vive solo en el servidor.
const TOKEN_KEY = 'nivi_access_token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
};
export const setToken = (t) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
};

async function request(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('No se pudo conectar con el servidor de Nivi. ¿Está corriendo?');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Error ${res.status}`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('GET', '/health'),
  conversations: () => request('GET', '/conversations'),
  createConversation: (alias, notes) => request('POST', '/conversations', { alias, notes }),
  conversation: (id) => request('GET', `/conversations/${id}`),
  updateConversation: (id, patch) => request('PATCH', `/conversations/${id}`, patch),
  deleteConversation: (id) => request('DELETE', `/conversations/${id}`),
  deleteAll: () => request('DELETE', '/data', { confirm: 'BORRAR TODO' }),
  generate: (id, message) => request('POST', `/conversations/${id}/generate`, { message }),
  regenerate: (id) => request('POST', `/conversations/${id}/regenerate`),
  select: (genId, choice, text) => request('POST', `/generations/${genId}/select`, { choice, text }),
  history: (params) => request('GET', `/history?${new URLSearchParams(params)}`),
  persona: () => request('GET', '/persona'),
  savePersona: (p) => request('PUT', '/persona', p),
  stats: () => request('GET', '/stats'),
  apiSettings: () => request('GET', '/settings/api'),
  saveApiSettings: (s) => request('PUT', '/settings/api', s),
  testApi: () => request('POST', '/settings/api/test'),
};

export const exportUrl = (id) => `/api/conversations/${id}/export`;
