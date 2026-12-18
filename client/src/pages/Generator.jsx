import { useCallback, useEffect, useState } from 'react';
import { Wand2, Plus } from 'lucide-react';
import { api } from '../api.js';
import { Card, Empty, Spinner, useToast } from '../components/ui.jsx';
import GeneratorPanel from '../components/GeneratorPanel.jsx';

export default function Generator({ convId, setConvId, go }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [alias, setAlias] = useState('');

  const loadList = useCallback(async () => {
    try { setList(await api.conversations()); } catch (e) { toast(e.message, 'error'); setList([]); }
  }, [toast]);
  const loadDetail = useCallback(async () => {
    if (!convId) return setDetail(null);
    try { setDetail(await api.conversation(convId)); } catch (e) { toast(e.message, 'error'); setConvId(null); }
  }, [convId, setConvId, toast]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadDetail(); }, [loadDetail]);

  const create = async (e) => {
    e.preventDefault();
    if (!alias.trim()) return;
    try {
      const c = await api.createConversation(alias.trim());
      setAlias('');
      await loadList();
      setConvId(c.id);
    } catch (err) { toast(err.message, 'error'); }
  };

  if (list === null) return <Spinner />;

  return (
    <>
      <h1 className="page-title"><Wand2 /> Generador de respuestas</h1>
      <p className="muted">Elige para quién es la respuesta (así Nivi usa la memoria correcta) y pega el mensaje recibido.</p>

      <Card title="¿Con quién hablas?">
        <div className="row gap wrap">
          <select value={convId || ''} onChange={(e) => setConvId(e.target.value || null)}>
            <option value="">Selecciona una conversación…</option>
            {list.map((c) => <option key={c.id} value={c.id}>{c.alias}</option>)}
          </select>
          <form className="row gap" onSubmit={create}>
            <input maxLength={60} placeholder="o crea una nueva (alias)" value={alias} onChange={(e) => setAlias(e.target.value)} />
            <button className="btn ghost sm"><Plus size={14} /> Crear</button>
          </form>
        </div>
      </Card>

      {!convId || !detail ? (
        <Card><Empty icon={<Wand2 size={28} />}>Selecciona o crea una conversación para generar respuestas.</Empty></Card>
      ) : (
        <>
          {detail.messages.length > 0 && (
            <Card title="Últimos mensajes" actions={<button className="btn ghost sm" onClick={() => go('conversations', convId)}>Ver conversación completa</button>}>
              <div className="thread compact">
                {detail.messages.slice(-4).map((m) => (
                  <div key={m.id} className={`bubble ${m.role}`}><div><p>{m.content}</p></div></div>
                ))}
              </div>
            </Card>
          )}
          <GeneratorPanel key={convId} conversationId={convId} pending={detail.pending} onChanged={async () => { await loadDetail(); }} />
        </>
      )}
    </>
  );
}
