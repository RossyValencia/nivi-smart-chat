import { useState } from 'react';
import { Send, RefreshCw, Copy, Check, HelpCircle, Pencil, Wand2 } from 'lucide-react';
import { api } from '../api.js';
import { Card, Spinner, useToast } from './ui.jsx';

const TONE_EMOJI = {
  cálido: '🌷', juguetón: '✨', empático: '🤍', curioso: '🔎',
  ingenioso: '💡', elegante: '🖤', directo: '🎯', reconfortante: '🫶',
};

/**
 * Generador: recibe un mensaje, devuelve respuesta principal + 2 alternativas +
 * pregunta relacionada + tono recomendado. `pending` es la última generación sin elegir.
 */
export default function GeneratorPanel({ conversationId, pending, onChanged }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState(null);
  const [edit, setEdit] = useState(null); // { choice, text }
  const [copied, setCopied] = useState('');

  const current = gen ?? pending;

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      const res = await fn();
      setGen(res.generation);
      setText('');
      setEdit(null);
      await onChanged?.();
      if (okMsg) toast(okMsg);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const send = () => text.trim() && run(() => api.generate(conversationId, text.trim()));
  const regen = () => run(() => api.regenerate(conversationId), 'Nuevas opciones listas');

  const use = async (choice, custom) => {
    setBusy(true);
    try {
      await api.select(current.id, choice, custom);
      setGen(null);
      setEdit(null);
      await onChanged?.();
      toast('Respuesta añadida a la conversación');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      toast('No se pudo copiar', 'error');
    }
  };

  const options = current
    ? [
        { key: 'main', title: 'Respuesta principal', text: current.main_reply, primary: true },
        { key: 'alt1', title: 'Alternativa 1', text: current.alternatives?.[0] },
        { key: 'alt2', title: 'Alternativa 2', text: current.alternatives?.[1] },
      ]
    : [];

  return (
    <div className="generator">
      <Card title="Mensaje recibido" icon={<Send size={16} />}>
        <textarea
          rows={3}
          maxLength={4000}
          value={text}
          placeholder="Pega o escribe el mensaje que recibiste…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && send()}
        />
        <div className="row between">
          <small className="muted">Ctrl + Enter para generar · se ocultan emails y teléfonos antes de enviarlos a la IA</small>
          <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>
            {busy ? <span className="spinner sm" /> : <Wand2 size={16} />} Generar respuestas
          </button>
        </div>
      </Card>

      {busy && !current && <Spinner label="Nivi está pensando…" />}

      {current && (
        <div className="results fade-in">
          <div className="row wrap gap">
            <span className="tone-badge">
              {TONE_EMOJI[current.tone] || '✨'} Tono recomendado: <b>{current.tone}</b>
            </span>
            {current.analysis?.topic && <span className="chip">Tema: {current.analysis.topic}</span>}
            {current.analysis?.sentiment && <span className="chip">Ánimo: {current.analysis.sentiment}</span>}
            <button className="btn ghost sm push" disabled={busy} onClick={regen}>
              <RefreshCw size={14} /> Regenerar
            </button>
          </div>
          {current.tone_reason && <p className="muted small">{current.tone_reason}</p>}

          <div className="options">
            {options.map((o, i) => (
              <article key={o.key} className={`option ${o.primary ? 'primary' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
                <h4>{o.title}</h4>
                {edit?.choice === o.key ? (
                  <>
                    <textarea rows={4} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
                    <div className="row gap">
                      <button className="btn primary sm" disabled={busy || !edit.text.trim()} onClick={() => use('custom', edit.text)}>Usar texto editado</button>
                      <button className="btn ghost sm" onClick={() => setEdit(null)}>Cancelar</button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>{o.text}</p>
                    <div className="row gap wrap">
                      <button className="btn primary sm" disabled={busy} onClick={() => use(o.key)}>Usar</button>
                      <button className="btn ghost sm" onClick={() => setEdit({ choice: o.key, text: o.text })}><Pencil size={13} /> Editar</button>
                      <button className="btn ghost sm" onClick={() => copy(o.key, o.text)}>
                        {copied === o.key ? <Check size={13} /> : <Copy size={13} />} Copiar
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>

          {current.follow_up && (
            <article className="option follow">
              <h4><HelpCircle size={15} /> Para continuar la conversación</h4>
              <p>{current.follow_up}</p>
              <div className="row gap wrap">
                <button className="btn ghost sm" onClick={() => copy('fu', current.follow_up)}>
                  {copied === 'fu' ? <Check size={13} /> : <Copy size={13} />} Copiar pregunta
                </button>
                <button
                  className="btn ghost sm"
                  onClick={() => setEdit({ choice: 'main', text: `${current.main_reply} ${current.follow_up}` })}
                >
                  Combinar con la principal
                </button>
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
