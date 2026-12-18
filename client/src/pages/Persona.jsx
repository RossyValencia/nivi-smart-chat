import { useEffect, useState } from 'react';
import { Sparkles, Save, RotateCcw, X } from 'lucide-react';
import { api } from '../api.js';
import { Avatar, Card, Spinner, useToast } from '../components/ui.jsx';

const SLIDERS = [
  ['humor', 'Humor', 'Sutil', 'Chispeante'],
  ['elegance', 'Elegancia', 'Sencilla', 'Muy sofisticada'],
  ['expressiveness', 'Expresividad', 'Contenida', 'Muy expresiva'],
  ['formality', 'Formalidad', 'Informal', 'Formal'],
];

export default function Persona() {
  const toast = useToast();
  const [p, setP] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [trait, setTrait] = useState('');
  const [avoid, setAvoid] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.persona().then((r) => { setP(r.persona); setDefaults(r.defaults); }).catch((e) => toast(e.message, 'error'));
  }, [toast]);

  if (!p) return <Spinner />;
  const set = (k, v) => setP({ ...p, [k]: v });
  const addTo = (key, value, reset) => {
    const v = value.trim();
    if (v && !p[key].includes(v)) set(key, [...p[key], v]);
    reset('');
  };

  const save = async () => {
    setBusy(true);
    try { setP((await api.savePersona(p)).persona); toast('Personalidad guardada'); }
    catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <h1 className="page-title"><Sparkles /> Personalidad de Nivi</h1>
      <p className="muted">Ajusta cómo habla Nivi. Los cambios se aplican a la siguiente generación.</p>
      <div className="grid-2">
        <Card title="Voz y carácter">
          <label>Nombre<input maxLength={40} value={p.name} onChange={(e) => set('name', e.target.value)} /></label>
          {SLIDERS.map(([k, label, lo, hi]) => (
            <label key={k} className="slider">
              <span className="row between"><span>{label}</span><b>{p[k]}/10</b></span>
              <input type="range" min={0} max={10} value={p[k]} onChange={(e) => set(k, Number(e.target.value))} />
              <span className="row between muted small"><span>{lo}</span><span>{hi}</span></span>
            </label>
          ))}
          <div className="row gap wrap">
            <label>Emojis
              <select value={p.emoji} onChange={(e) => set('emoji', e.target.value)}>
                <option value="nada">Ninguno</option><option value="poco">Pocos</option><option value="moderado">Moderados</option>
              </select>
            </label>
            <label>Longitud
              <select value={p.reply_length} onChange={(e) => set('reply_length', e.target.value)}>
                <option value="corta">Corta</option><option value="media">Media</option><option value="larga">Larga</option>
              </select>
            </label>
          </div>
        </Card>

        <Card title="Rasgos y reglas">
          <label>Rasgos
            <div className="chips">
              {p.traits.map((t) => (
                <span className="chip removable" key={t}>{t}<button aria-label={`Quitar ${t}`} onClick={() => set('traits', p.traits.filter((x) => x !== t))}><X size={12} /></button></span>
              ))}
            </div>
            <input placeholder="Añade un rasgo y pulsa Enter" value={trait} onChange={(e) => setTrait(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTo('traits', trait, setTrait))} />
          </label>
          <label>Frases que Nivi debe evitar
            <div className="chips">
              {p.avoid_phrases.map((t) => (
                <span className="chip removable" key={t}>{t}<button aria-label={`Quitar ${t}`} onClick={() => set('avoid_phrases', p.avoid_phrases.filter((x) => x !== t))}><X size={12} /></button></span>
              ))}
            </div>
            <input placeholder="Ej.: «jajaja» — Enter para añadir" value={avoid} onChange={(e) => setAvoid(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTo('avoid_phrases', avoid, setAvoid))} />
          </label>
          <label>Indicaciones adicionales
            <textarea rows={5} maxLength={1500} value={p.custom_instructions} placeholder="Ej.: Le encanta el arte y la cocina. Usa metáforas de viajes." onChange={(e) => set('custom_instructions', e.target.value)} />
          </label>
        </Card>
      </div>

      <Card className="persona-foot">
        <div className="row between wrap gap">
          <div className="row gap"><Avatar size={36} /><small className="muted">Nivi siempre se identifica como asistente de IA si se le pregunta sinceramente.</small></div>
          <div className="row gap">
            <button className="btn ghost" onClick={() => setP(defaults)}><RotateCcw size={15} /> Restablecer</button>
            <button className="btn primary" disabled={busy} onClick={save}><Save size={15} /> Guardar</button>
          </div>
        </div>
      </Card>
    </>
  );
}
