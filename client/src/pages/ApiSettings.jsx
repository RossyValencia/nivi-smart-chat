import { useEffect, useState } from 'react';
import { KeyRound, Zap, ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api, getToken, setToken } from '../api.js';
import { Card, Spinner, useToast } from '../components/ui.jsx';

const EFFORT_LABEL = { low: 'Bajo (rápido y económico)', medium: 'Medio', high: 'Alto (más lento)' };

export default function ApiSettings() {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState(null);
  const [token, setTok] = useState(getToken());
  const [confirm, setConfirm] = useState('');

  useEffect(() => { api.apiSettings().then(setS).catch((e) => toast(e.message, 'error')); }, [toast]);
  if (!s) return <Spinner />;

  const update = async (patch) => {
    try { setS({ ...s, ...(await api.saveApiSettings(patch)) }); toast('Configuración guardada'); }
    catch (e) { toast(e.message, 'error'); }
  };

  const runTest = async () => {
    setTesting(true); setTest(null);
    try { setTest({ ok: true, ...(await api.testApi()) }); }
    catch (e) { setTest({ ok: false, error: e.message }); }
    finally { setTesting(false); }
  };

  const wipe = async () => {
    try { await api.deleteAll(); setConfirm(''); toast('Todos los datos fueron eliminados'); }
    catch (e) { toast(e.message, 'error'); }
  };

  return (
    <>
      <h1 className="page-title"><KeyRound /> Configuración de API</h1>

      <div className="grid-2">
        <Card title="Claude API" icon={<Zap size={16} />}>
          <p className={`pill ${s.key_configured ? 'ok' : 'bad'}`}>
            {s.key_configured ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
            {s.key_configured ? 'Clave configurada en el servidor' : 'Falta la clave de API'}
          </p>
          {!s.key_configured && (
            <ol className="howto small">
              <li>Crea una clave en <b>console.anthropic.com → API Keys</b>.</li>
              <li>Abre <code>server/.env</code> y pega: <code>ANTHROPIC_API_KEY=sk-ant-…</code></li>
              <li>Reinicia el servidor (<code>npm run dev</code>).</li>
            </ol>
          )}
          <p className="muted small">Por seguridad la clave no se escribe ni se muestra aquí: solo existe como variable de entorno del servidor.</p>

          <label>Modelo
            <select value={s.model} onChange={(e) => update({ model: e.target.value })}>
              {s.models.map((m) => <option key={m.id} value={m.id}>{m.label} — ${m.inPerM}/${m.outPerM} por 1M tokens</option>)}
            </select>
          </label>
          <label>Esfuerzo de razonamiento
            <select value={s.effort} onChange={(e) => update({ effort: e.target.value })}>
              {s.efforts.map((x) => <option key={x} value={x}>{EFFORT_LABEL[x]}</option>)}
            </select>
          </label>
          <button className="btn primary" disabled={testing || !s.key_configured} onClick={runTest}>
            {testing ? <span className="spinner sm" /> : <Zap size={15} />} Probar conexión
          </button>
          {test && (
            <p className={`pill ${test.ok ? 'ok' : 'bad'}`}>
              {test.ok ? `Conexión correcta con ${test.model} (${test.latency_ms} ms)` : test.error}
            </p>
          )}
        </Card>

        <div className="stack">
          <Card title="Privacidad" icon={<ShieldAlert size={16} />}>
            <label className="check">
              <input type="checkbox" checked={s.redact_pii} onChange={(e) => update({ redact_pii: e.target.checked })} />
              Ocultar emails, teléfonos y números largos antes de guardar y enviar a la IA
            </label>
            <p className="muted small">Nivi se identifica como IA y solo conserva datos relevantes por conversación.</p>
          </Card>

          <Card title="Acceso a la app">
            <p className="muted small">Solo si definiste <code>ACCESS_TOKEN</code> en <code>server/.env</code>.</p>
            <div className="row gap">
              <input type="password" placeholder="Token de acceso" value={token} onChange={(e) => setTok(e.target.value)} />
              <button className="btn ghost sm" onClick={() => { setToken(token.trim()); toast('Token guardado en este navegador'); }}>Guardar</button>
            </div>
          </Card>

          <Card title="Zona de peligro">
            <p className="small">Elimina <b>todas</b> las conversaciones, mensajes y estadísticas. No se puede deshacer.</p>
            <div className="row gap">
              <input placeholder="Escribe BORRAR TODO" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              <button className="btn danger" disabled={confirm !== 'BORRAR TODO'} onClick={wipe}>Eliminar todo</button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
