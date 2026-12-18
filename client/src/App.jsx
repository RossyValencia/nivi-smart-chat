import { useState } from 'react';
import {
  LayoutDashboard, MessagesSquare, Wand2, History, Sparkles, BarChart3, KeyRound, Menu,
} from 'lucide-react';
import { Avatar, AIBadge, ToastProvider } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Conversations from './pages/Conversations.jsx';
import Generator from './pages/Generator.jsx';
import HistoryPage from './pages/History.jsx';
import Persona from './pages/Persona.jsx';
import Stats from './pages/Stats.jsx';
import ApiSettings from './pages/ApiSettings.jsx';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'conversations', label: 'Conversaciones', icon: MessagesSquare },
  { id: 'generator', label: 'Generador', icon: Wand2 },
  { id: 'history', label: 'Historial', icon: History },
  { id: 'persona', label: 'Personalidad', icon: Sparkles },
  { id: 'stats', label: 'Estadísticas', icon: BarChart3 },
  { id: 'api', label: 'Configuración API', icon: KeyRound },
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [convId, setConvId] = useState(null);
  const [open, setOpen] = useState(false);

  const go = (p, id) => {
    if (id !== undefined) setConvId(id);
    setPage(p);
    setOpen(false);
  };

  const props = { go, convId, setConvId };
  const view = {
    dashboard: <Dashboard {...props} />,
    conversations: <Conversations {...props} />,
    generator: <Generator {...props} />,
    history: <HistoryPage {...props} />,
    persona: <Persona />,
    stats: <Stats />,
    api: <ApiSettings />,
  }[page];

  return (
    <ToastProvider>
      <div className="shell">
        <button className="menu-btn" aria-label="Menú" onClick={() => setOpen(!open)}><Menu size={22} /></button>
        <aside className={`sidebar ${open ? 'open' : ''}`}>
          <div className="brand">
            <Avatar size={44} />
            <div>
              <strong>Nivi</strong>
              <span>Smart Chat</span>
            </div>
          </div>
          <nav>
            {NAV.map(({ id, label, icon: Icon }) => (
              <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)}>
                <Icon size={18} /> {label}
              </button>
            ))}
          </nav>
          <div className="side-foot">
            <AIBadge />
            <p>Tus datos se guardan solo en tu base de datos local.</p>
          </div>
        </aside>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <main key={page} className="content fade-in">{view}</main>
      </div>
    </ToastProvider>
  );
}
