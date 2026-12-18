import { useEffect, useState } from 'react';
import { History as HistoryIcon, Search } from 'lucide-react';
import { api } from '../api.js';
import { Card, Empty, Spinner, timeAgo, useToast } from '../components/ui.jsx';

const PAGE = 30;

export default function HistoryPage({ go }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(0);

  const load = async (offset = 0, append = false) => {
    try {
      const params = { limit: PAGE, offset };
      if (q.trim()) params.q = q.trim();
      if (role) params.role = role;
      const res = await api.history(params);
      setTotal(res.total);
      setItems((prev) => (append && prev ? [...prev, ...res.items] : res.items));
    } catch (e) { toast(e.message, 'error'); setItems([]); }
  };

  useEffect(() => {
    const t = setTimeout(() => load(0), 250); // debounce de búsqueda
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, role]);

  return (
    <>
      <h1 className="page-title"><HistoryIcon /> Historial de mensajes</h1>
      <Card>
        <div className="row gap wrap">
          <div className="search"><Search size={16} /><input placeholder="Buscar en todos los mensajes…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">Todos</option>
            <option value="contact">Recibidos</option>
            <option value="nivi">Respuestas de Nivi</option>
          </select>
        </div>
      </Card>
      {items === null ? <Spinner /> : items.length === 0 ? (
        <Card><Empty icon={<HistoryIcon size={28} />}>No hay mensajes que coincidan.</Empty></Card>
      ) : (
        <Card title={`${total} mensajes`}>
          <ul className="history">
            {items.map((m) => (
              <li key={m.id} className={m.role}>
                <div className="row between">
                  <button className="link" onClick={() => go('conversations', m.conversation_id)}>{m.alias}</button>
                  <small className="muted">{m.role === 'nivi' ? 'Nivi (IA)' : 'Recibido'} · {timeAgo(m.created_at)}</small>
                </div>
                <p>{m.content}</p>
              </li>
            ))}
          </ul>
          {items.length < total && <button className="btn ghost" onClick={() => load(items.length, true)}>Cargar más</button>}
        </Card>
      )}
    </>
  );
}
