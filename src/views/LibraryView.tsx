import { useMemo, useState } from 'react';
import { BookMarked, Heart, Play, Search, Sparkles, Trash2 } from 'lucide-react';
import { ArticleCover } from '../components/ArticleCover';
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
      <div className="masthead-block" style={{ marginBottom: 2 }}>
        <span className="editorial-eyebrow">Archivo offline · 0 tokens</span>
        <h2 className="masthead-title" style={{ fontSize: '1.45rem' }}>
          Biblioteca guardada
        </h2>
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
          placeholder="Buscar por medio, titular o palabra..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="chip-scroll">
        <button
          id="library-filter-all"
          type="button"
          className={`filter-pill ${filter === 'all' ? 'is-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          Todos ({briefings.length})
        </button>
        <button
          id="library-filter-fav"
          type="button"
          className={`filter-pill ${filter === 'favorites' ? 'is-active' : ''}`}
          onClick={() => setFilter('favorites')}
        >
          <Heart size={13} />
          <span>Favoritos</span>
        </button>
        <button
          id="library-filter-hd"
          type="button"
          className={`filter-pill ${filter === 'hd' ? 'is-active' : ''}`}
          onClick={() => setFilter('hd')}
        >
          <Sparkles size={13} />
          <span>Audio HD</span>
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
        <div className="library-editorial-list">
          {filtered.map((item) => (
            <article key={item.id} className="library-row-card">
              <button
                type="button"
                className="library-row-main"
                onClick={() => onOpenBriefing(item)}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="editorial-eyebrow is-compact">
                    {item.articlePublisher || item.topicTitle} · {item.angleLabel}
                  </div>
                  <h3 className="article-row-title" style={{ marginTop: 4 }}>
                    {item.headline}
                  </h3>
                  <div className="library-row-submeta">
                    {formatShortDate(item.createdAt)} ·{' '}
                    {item.length === 'short' ? 'Corto' : 'Largo'} ·{' '}
                    {item.sources.length} fuentes ·{' '}
                    {item.inputTokens + item.outputTokens} tok
                  </div>
                </div>

                {item.articleImageUrl && (
                  <ArticleCover
                    title={item.headline}
                    publisher={item.articlePublisher || item.topicTitle}
                    category="general"
                    imageUrl={item.articleImageUrl}
                    variant="thumb"
                  />
                )}
              </button>

              <div className="library-row-actions">
                <button
                  type="button"
                  className="chip-btn is-accent-soft"
                  style={{ minHeight: 34, padding: '4px 12px', fontSize: '0.78rem' }}
                  onClick={() => onPlayBriefing(item)}
                >
                  <Play size={13} />
                  <span>Escuchar</span>
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => onToggleFavorite(item)}
                    aria-label="Favorito"
                  >
                    <Heart
                      size={15}
                      color={item.favorite ? 'var(--accent-warm)' : 'var(--ink-secondary)'}
                      fill={item.favorite ? 'var(--accent-warm)' : 'none'}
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
