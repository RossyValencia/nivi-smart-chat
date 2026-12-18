import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { api } from '../api.js';
import { Card, Empty, Spinner, useToast } from '../components/ui.jsx';

export const Stat = ({ label, value, hint }) => (
  <div className="stat"><span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</div>
);

const Bars = ({ rows }) => {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.label}><span>{r.label}</span><div><i style={{ width: `${(r.count / max) * 100}%` }} /></div><b>{r.count}</b></li>
      ))}
    </ul>
  );
};

export default function Stats() {
  const toast = useToast();
  const [s, setS] = useState(null);
  useEffect(() => { api.stats().then(setS).catch((e) => { toast(e.message, 'error'); setS(false); }); }, [toast]);
  if (s === null) return <Spinner />;
  if (!s) return null;
  const t = s.totals;
  const max = Math.max(1, ...s.per_day.map((d) => d.generations));
  const fmt = (n) => Number(n).toLocaleString('es');

  return (
    <>
      <h1 className="page-title"><BarChart3 /> Estadísticas de uso</h1>
      <div className="stats-grid">
        <Stat label="Conversaciones" value={t.conversations} />
        <Stat label="Mensajes" value={t.messages} />
        <Stat label="Generaciones" value={t.generations} hint={`${t.acceptance_rate}% con respuesta elegida`} />
        <Stat label="Tokens (entrada / salida)" value={`${fmt(t.input_tokens)} / ${fmt(t.output_tokens)}`} />
        <Stat label="Coste estimado" value={`$${t.estimated_cost_usd.toFixed(4)}`} hint="Según tarifas públicas del modelo" />
        <Stat label="Latencia media" value={`${(t.avg_latency_ms / 1000).toFixed(1)} s`} />
        <Stat label="Reintentos por repetición" value={t.repetition_retries} hint="Respuestas corregidas automáticamente" />
        <Stat label="Llamadas a Claude" value={t.api_calls} />
      </div>

      <Card title="Generaciones · últimos 14 días">
        <div className="vbars">
          {s.per_day.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.generations}`}>
              <i style={{ height: `${(d.generations / max) * 100}%` }} />
              <small>{d.day.slice(8)}</small>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid-2">
        <Card title="Tonos recomendados">{s.tones.length ? <Bars rows={s.tones} /> : <Empty>Sin datos todavía.</Empty>}</Card>
        <Card title="Temas de conversación">{s.topics.length ? <Bars rows={s.topics} /> : <Empty>Sin datos todavía.</Empty>}</Card>
      </div>
    </>
  );
}
