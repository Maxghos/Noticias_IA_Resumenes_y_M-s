import { Bookmark, Newspaper, Settings } from 'lucide-react';
import type { AppTab } from '../types/models';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      <button
        id="nav-tab-home"
        type="button"
        className={`nav-item ${activeTab === 'home' ? 'is-active' : ''}`}
        onClick={() => onSelectTab('home')}
        aria-current={activeTab === 'home' ? 'page' : undefined}
      >
        <Newspaper size={18} />
        <span>Noticias</span>
      </button>

      <button
        id="nav-tab-library"
        type="button"
        className={`nav-item ${activeTab === 'library' ? 'is-active' : ''}`}
        onClick={() => onSelectTab('library')}
        aria-current={activeTab === 'library' ? 'page' : undefined}
      >
        <Bookmark size={18} />
        <span>Biblioteca</span>
      </button>

      <button
        id="nav-tab-settings"
        type="button"
        className={`nav-item ${activeTab === 'settings' ? 'is-active' : ''}`}
        onClick={() => onSelectTab('settings')}
        aria-current={activeTab === 'settings' ? 'page' : undefined}
      >
        <Settings size={18} />
        <span>Ajustes</span>
      </button>
    </nav>
  );
}
