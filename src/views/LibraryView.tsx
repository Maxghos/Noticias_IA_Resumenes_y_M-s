import { useMemo, useState } from 'react';
import { BookMarked, Heart, Play, Search, Sparkles, Trash2 } from 'lucide-react';
import type { Briefing } from '../types/models';
import { formatShortDate } from '../utils/time';

interface LibraryViewProps {
  briefings: Briefing[];
  onOpenBriefing: (briefing: Briefing) => void;
  onPlayBriefing: (briefing: Briefing) => void;
  onToggleFavorite: (briefing: Briefing) => void;
  onDeleteBriefing: (briefingId: string) => void;
}

type FilterMode = 'all' | 'favorites' | 'hd';

export function LibraryView({
  briefings,
  onOpenBriefing,
  onPlayBriefing,
  onToggleFavorite,
  onDeleteBriefing,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return briefings.filter((b) => {
      if (filter === 'favorites' && !b.favorite) return false;
      if (filter === 'hd' && !b.hasHdAudio) return false;
      if (!q) return true;
      return (
        b.topicTitle.toLowerCase().includes(q) ||
        b.headline.toLowerCase().includes(q) ||
        b.rawText.toLowerCase().includes(q)
      );
    });
  }, [briefings, query, filter]);

  return (
    <div className="page-content">
      <div className="section-header">
        <div>
          <h2 className="section-title" style={{ fontSize: '1.15rem' }}>
            Biblioteca offline
          </h2>
          <span className="section-meta">
            Resúmenes guardados localmente (0 tokens al reabrir)
          </span>
        </div>
      </div>

      <div style={{ position: 'relative' }}>
        <Search
          size={16}
          color="var(--ink-muted)"
          style={{ position: 'absolute', left: 14, top: 14 }}
        />
        <input
          id="library-search-input"
          type="search"
          className="text-input"
          style={{ paddingLeft: 38 }}
          placeholder="Buscar por tema, titular o palabra..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="chip-scroll">
        <button
          id="library-filter-all"
          type="button"
          className={`chip-btn ${filter === 'all' ? 'is-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          Todos ({briefings.length})
        </button>
        <button
          id="library-filter-fav"
          type="button"
          className={`chip-btn ${filter === 'favorites' ? 'is-active' : ''}`}
          onClick={() => setFilter('favorites')}
        >
          <Heart size={13} />
          <span>Favoritos</span>
        </button>
        <button
          id="library-filter-hd"
          type="button"
          className={`chip-btn ${filter === 'hd' ? 'is-active' : ''}`}
          onClick={() => setFilter('hd')}
        >
          <Sparkles size={13} />
          <span>Con audio HD</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <BookMarked size={26} color="var(--ink-muted)" />
          <p className="hero-copy">
            No hay resúmenes que coincidan con este filtro todavía.
          </p>
        </div>
      ) : (
        <div className="topic-list">
          {filtered.map((item) => (
            <article key={item.id} className="topic-card">
              <div className="topic-meta-row">
                <span className="micro-badge">{item.angleLabel}</span>
                <span className="section-meta">
                  {formatShortDate(item.createdAt)} ·{' '}
                  {item.length === 'short' ? 'Corto' : 'Largo'}
                </span>
              </div>

              <button
                type="button"
                className="topic-card-main"
                onClick={() => onOpenBriefing(item)}
              >
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: '0.77rem',
                      fontWeight: 700,
                      color: 'var(--accent)',
                    }}
                  >
                    {item.topicTitle}
                  </div>
                  <h3 className="topic-title" style={{ marginTop: 3 }}>
                    {item.headline}
                  </h3>
                </div>
              </button>

              <div className="topic-meta-row">
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.73rem',
                    color: 'var(--ink-muted)',
                  }}
                >
                  {item.sources.length} fuentes ·{' '}
                  {item.inputTokens + item.outputTokens} tok
                </span>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="chip-btn is-accent-soft"
                    style={{ minHeight: 34, padding: '4px 11px' }}
                    onClick={() => onPlayBriefing(item)}
                  >
                    <Play size={13} />
                    <span>Escuchar</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => onToggleFavorite(item)}
                    aria-label="Favorito"
                  >
                    <Heart
                      size={15}
                      color={item.favorite ? '#E11D48' : 'var(--ink-secondary)'}
                      fill={item.favorite ? '#E11D48' : 'none'}
                    />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => onDeleteBriefing(item.id)}
                    aria-label="Eliminar resumen"
                  >
                    <Trash2 size={15} color="var(--danger-ink)" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
