import { createContext, useCallback, useContext, useState } from 'react';
import { Bot, X } from 'lucide-react';

export function Avatar({ size = 40, className = '' }) {
  // Para usar tu propio avatar: coloca client/public/nivi-avatar.png (se usa automáticamente).
  const [src, setSrc] = useState('/nivi-avatar.png');
  return (
    <img
      className={`avatar ${className}`}
      style={{ width: size, height: size }}
      src={src}
      alt="Avatar de Nivi"
      onError={() => src !== '/nivi-avatar.svg' && setSrc('/nivi-avatar.svg')}
    />
  );
}

export function AIBadge() {
  return (
    <span className="ai-badge" title="Nivi es un asistente de inteligencia artificial, no una persona.">
      <Bot size={13} /> Asistente de IA
    </span>
  );
}

export function Card({ title, icon, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          <h3>{icon}{title}</h3>
          <div className="card-actions">{actions}</div>
        </header>
      )}
      {children}
    </section>
  );
}

export const Spinner = ({ label }) => (
  <div className="spinner-wrap"><span className="spinner" />{label && <span>{label}</span>}</div>
);

export const Empty = ({ icon, children }) => (
  <div className="empty">{icon}<p>{children}</p></div>
);

export const timeAgo = (iso) => {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso)) / 1000));
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' });
};

// ---- Toasts ----
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === 'error' ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.text}</span>
            <button aria-label="Cerrar" onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))}><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
