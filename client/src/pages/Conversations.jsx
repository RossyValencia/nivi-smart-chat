import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Download, Brain, MessageCircle, Check, X } from 'lucide-react';
import { api, exportUrl } from '../api.js';
import { Avatar, Card, Empty, Spinner, timeAgo, useToast } from '../components/ui.jsx';
import GeneratorPanel from '../components/GeneratorPanel.jsx';

export default function Conversations({ convId, setConvId }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [alias, setAlias] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const endRef = useRef(null);

  const loadList = useCallback(async () => {
    try { setList(await api.conversations()); } catch (e) { toast(e.message, 'error'); setList([]); }
  }, [toast]);

  const loadDetail = useCallback(async () => {
    if (!convId) return setDetail(null);
    try { setDetail(await api.conversation(convId)); }
    catch (e) { toast(e.message, 'error'); setConvId(null); }
  }, [convId, setConvId, toast]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { setConfirmDel(false); loadDetail(); }, [loadDetail]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [detail?.messages.length]);

  const refresh = async () => { await Promise.all([loadList(), loadDetail()]); };

  const create = async (e) => {
    e.preventDefault();
    if (!alias.trim()) return;
    try {
      const c = await api.createConversation(alias.trim());
      setAlias(''); setCreating(false);
      await loadList();
      setConvId(c.id);
    } catch (err) { toast(err.message, 'error'); }
  };

  const remove = async () => {
    try {
      await api.deleteConversation(convId);
      toast('Conversación eliminada definitivamente');
      setConvId(null); setDetail(null);
      await loadList();
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="split">
      <Card
        className="list-card"
        title="Conversaciones"
        icon={<MessageCircle size={16} />}
        actions={<button className="btn ghost sm" onClick={() => setCreating(!creating)}><Plus size={14} /> Nueva</button>}
      >
        {creating && (
          <form className="row gap new-conv" onSubmit={create}>
            <input autoFocus maxLength={60} placeholder="Alias (p. ej. «Contacto A»)" value={alias} onChange={(e) => setAlias(e.target.value)} />
            <button className="btn primary sm">Crear</button>
          </form>
        )}
        <p className="muted small">Usa un alias, no el nombre real: así guardas menos datos personales.</p>
        {list === null ? <Spinner /> : list.length === 0 ? (
          <Empty icon={<MessageCircle size={28} />}>Aún no hay conversaciones. Crea la primera.</Empty>
        ) : (
          <ul className="conv-list">
            {list.map((c) => (
              <li key={c.id}>
                <button className={c.id === convId ? 'active' : ''} onClick={() => setConvId(c.id)}>
                  <div className="row between"><strong>{c.alias}</strong><small>{timeAgo(c.updated_at)}</small></div>
                  <span className="preview">{c.last_message || 'Sin mensajes'}</span>
                  <small className="muted">{c.message_count} mensajes{c.topic ? ` · ${c.topic}` : ''}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="thread-col">
        {!convId ? (
          <Card><Empty icon={<Avatar size={56} />}>Elige o crea una conversación para empezar. Cada una tiene su propia memoria.</Empty></Card>
        ) : !detail ? <Spinner /> : (
          <>
            <Card
              title={detail.conversation.alias}
              actions={
                <>
                  <a className="btn ghost sm" href={exportUrl(convId)} download><Download size={14} /> Exportar</a>
                  {confirmDel ? (
                    <>
                      <button className="btn danger sm" onClick={remove}><Check size={14} /> Confirmar borrado</button>
                      <button className="btn ghost sm" onClick={() => setConfirmDel(false)}><X size={14} /></button>
                    </>
                  ) : (
                    <button className="btn ghost sm" onClick={() => setConfirmDel(true)}><Trash2 size={14} /> Eliminar</button>
                  )}
                </>
              }
            >
              <div className="thread">
                {detail.messages.length === 0 && <p className="muted center">Aún no hay mensajes. Escribe abajo el primer mensaje recibido.</p>}
                {detail.messages.map((m) => (
                  <div key={m.id} className={`bubble ${m.role}`}>
                    {m.role === 'nivi' && <Avatar size={26} />}
                    <div><p>{m.content}</p><small>{m.role === 'nivi' ? 'Nivi (IA)' : detail.conversation.alias} · {timeAgo(m.created_at)}</small></div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
            </Card>

            <Card title="Memoria de esta conversación" icon={<Brain size={16} />} className="memory">
              {detail.conversation.summary || detail.conversation.facts.length ? (
                <>
                  {detail.conversation.summary && <p className="small">{detail.conversation.summary}</p>}
                  <div className="row wrap gap">{detail.conversation.facts.map((f, i) => <span className="chip" key={i}>{f}</span>)}</div>
                </>
              ) : <p className="muted small">Nivi irá recordando aquí los datos relevantes. Solo se usan dentro de esta conversación.</p>}
            </Card>

            <GeneratorPanel key={convId} conversationId={convId} pending={detail.pending} onChanged={refresh} />
          </>
        )}
      </div>
    </div>
  );
}
