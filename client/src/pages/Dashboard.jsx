import { useEffect, useState } from 'react';
import { LayoutDashboard, CheckCircle2, AlertTriangle, ArrowRight, ShieldCheck } from 'lucide-react';
import { api } from '../api.js';
import { Avatar, AIBadge, Card, Spinner, timeAgo } from '../components/ui.jsx';
import { Stat } from './Stats.jsx';

export default function Dashboard({ go }) {
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    (async () => {
      try {
        const [health, stats, convs] = await Promise.all([api.health(), api.stats(), api.conversations()]);
        setState({ health, stats, convs });
      } catch (e) {
        setState({ error: e.message });
      }
    })();
  }, []);

  if (state.loading) return <Spinner />;
  if (state.error) {
    return (
      <Card title="No se pudo conectar" icon={<AlertTriangle size={16} />}>
        <p>{state.error}</p>
        <p className="muted small">Comprueba que el backend y PostgreSQL estén corriendo (<code>npm run db:up</code> y <code>npm run dev</code>).</p>
      </Card>
    );
  }
  const { health, stats, convs } = state;
  const t = stats.totals;

  return (
    <>
      <section className="hero">
        <Avatar size={84} className="hero-avatar" />
        <div>
          <h1>Hola, soy Nivi <AIBadge /></h1>
          <p>Tu asistente conversacional: analiza cada mensaje, recuerda el contexto de cada conversación y te propone respuestas con estilo.</p>
          <div className="row gap wrap">
            <button className="btn primary" onClick={() => go('generator')}>Generar respuestas <ArrowRight size={15} /></button>
            <button className="btn ghost" onClick={() => go('persona')}>Personalizar a Nivi</button>
          </div>
        </div>
      </section>

      <div className="status-row">
        <span className={`pill ${health.db ? 'ok' : 'bad'}`}>{health.db ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} Base de datos</span>
        <span className={`pill ${health.claude_configured ? 'ok' : 'bad'}`}>
          {health.claude_configured ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} Claude API {health.claude_configured ? 'configurada' : 'sin clave'}
        </span>
        {!health.claude_configured && <button className="link" onClick={() => go('api')}>Cómo configurarla</button>}
      </div>

      <div className="stats-grid">
        <Stat label="Conversaciones" value={t.conversations} />
        <Stat label="Mensajes" value={t.messages} />
        <Stat label="Generaciones" value={t.generations} />
        <Stat label="Coste estimado" value={`$${t.estimated_cost_usd.toFixed(4)}`} />
      </div>

      <div className="grid-2">
        <Card title="Conversaciones recientes" actions={<button className="btn ghost sm" onClick={() => go('conversations')}>Ver todas</button>}>
          {convs.length === 0 ? <p className="muted">Todavía no hay conversaciones.</p> : (
            <ul className="mini-list">
              {convs.slice(0, 5).map((c) => (
                <li key={c.id}><button onClick={() => go('conversations', c.id)}><strong>{c.alias}</strong><span>{c.last_message || 'Sin mensajes'}</span><small>{timeAgo(c.updated_at)}</small></button></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Privacidad" icon={<ShieldCheck size={16} />}>
          <ul className="ticks">
            <li>Nivi se identifica siempre como IA.</li>
            <li>Emails, teléfonos y números largos se ocultan antes de guardarse o enviarse.</li>
            <li>La clave de Claude vive solo en el servidor.</li>
            <li>Puedes eliminar cualquier conversación de forma definitiva.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
