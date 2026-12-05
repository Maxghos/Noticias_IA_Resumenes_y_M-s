import {
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ArticleCover } from '../components/ArticleCover';
import { FEED_SECTIONS, type FeedSectionId } from '../services/liveFeedService';
import type { Briefing, NewsArticle, Topic } from '../types/models';
import { formatShortDate } from '../utils/time';

interface FeedViewProps {
  topics: Topic[];
  articles: NewsArticle[];
  activeSectionId: FeedSectionId;
  activeTopicId: string | null;
  searchQuery: string;
  isLoadingFeed: boolean;
  feedError: string | null;
  feedFromCache: boolean;
  briefingsByArticleId: Record<string, Briefing>;
  hasApiKey: boolean;
  onSelectSection: (sectionId: FeedSectionId) => void;
  onSelectTopicFilter: (topic: Topic) => void;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  onRefreshFeed: () => void;
  onOpenArticle: (article: NewsArticle) => void;
  onAddTopic: () => void;
  onEditTopic: (topic: Topic) => void;
  onOpenApiKeyModal: () => void;
}

function formatArticlePublished(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return 'Reciente';
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMins < 60) return diffMins <= 2 ? 'Ahora' : `Hace ${diffMins} min`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  return formatShortDate(isoDate) || 'Reciente';
}

function getOriginLabel(origin: NewsArticle['feedOrigin']): string {
  if (origin === 'rss') return 'RSS en vivo';
  if (origin === 'gdelt') return 'GDELT';
  return 'HN';
}

export function FeedView({
  topics,
  articles,
  activeSectionId,
  activeTopicId,
  searchQuery,
  isLoadingFeed,
  feedError,
  feedFromCache,
  briefingsByArticleId,
  hasApiKey,
  onSelectSection,
  onSelectTopicFilter,
  onSearchChange,
  onSearchSubmit,
  onRefreshFeed,
  onOpenArticle,
  onAddTopic,
  onEditTopic,
  onOpenApiKeyModal,
}: FeedViewProps) {
  const pinnedTopics = topics.filter((t) => t.pinned);
  const activeTopic = topics.find((t) => t.id === activeTopicId) ?? null;

  const activeFeedLabel = searchQuery.trim()
    ? `Resultados para "${searchQuery.trim()}"`
    : activeTopic
      ? `Tema seguido: ${activeTopic.title}`
      : (FEED_SECTIONS.find((s) => s.id === activeSectionId)?.label ?? 'Portada');

  return (
    <div className="page-content">
      <section className="discover-hero" aria-label="Explorar noticias en vivo">
        <div className="discover-hero-top">
          <div className="discover-brand-row">
            <div className="discover-brand-mark" aria-hidden="true">
              <Radio size={20} />
            </div>
            <div>
              <h1 className="discover-title">QuickNewsNow</h1>
              <p className="discover-sub">En vivo · 0 tok al navegar</p>
            </div>
          </div>

          <button
            id="feed-apikey-pill-btn"
            type="button"
            className={`discover-key-pill ${hasApiKey ? 'is-connected' : ''}`}
            onClick={onOpenApiKeyModal}
          >
            <KeyRound size={13} />
            <span>{hasApiKey ? 'IA lista' : 'Conectar IA'}</span>
          </button>
        </div>

        <form
          className="discover-search-row"
          onSubmit={(e) => {
            e.preventDefault();
            onSearchSubmit(searchQuery);
          }}
        >
          <div className="discover-search-wrap">
            <Search size={16} className="discover-search-icon" />
            <input
              id="feed-search-input"
              type="search"
              className="discover-search-input"
              placeholder="Buscar noticia, empresa o persona..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
            {searchQuery.trim() && (
              <button
                id="feed-search-clear-btn"
                type="button"
                className="discover-search-clear"
                onClick={() => {
                  onSearchChange('');
                  onSearchSubmit('');
                }}
                aria-label="Limpiar búsqueda"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            id="refresh-feed-btn"
            type="button"
            className="discover-refresh-btn"
            onClick={onRefreshFeed}
            disabled={isLoadingFeed}
            aria-label="Actualizar noticias en vivo"
            title="Actualizar noticias actuales (0 tokens)"
          >
            <RefreshCw size={17} className={isLoadingFeed ? 'spin' : ''} />
          </button>
        </form>
      </section>

      <div className="filter-strip">
        <div className="chip-scroll" role="tablist" aria-label="Secciones de noticias">
          {FEED_SECTIONS.map((sec) => {
            const isSelected =
              !activeTopicId && !searchQuery.trim() && activeSectionId === sec.id;
            return (
              <button
                key={sec.id}
                id={`feed-section-${sec.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`chip-btn ${isSelected ? 'is-dark-active' : ''}`}
                onClick={() => onSelectSection(sec.id)}
              >
                <span>{sec.emoji}</span>
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        <div className="filter-label-row">
          <span className="section-meta" style={{ fontWeight: 700 }}>
            Filtros rápidos · Temas seguidos
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {activeTopic && (
              <button
                id="edit-active-topic-btn"
                type="button"
                className="chip-btn"
                style={{ minHeight: 28, padding: '2px 10px', fontSize: '0.74rem' }}
                onClick={() => onEditTopic(activeTopic)}
              >
                <Pencil size={12} />
                <span>Editar tema</span>
              </button>
            )}
            <button
              id="add-topic-btn"
              type="button"
              className="chip-btn is-accent-soft"
              style={{ minHeight: 28, padding: '2px 10px', fontSize: '0.74rem' }}
              onClick={onAddTopic}
            >
              <Plus size={13} />
              <span>Seguir tema</span>
            </button>
          </div>
        </div>

        <div className="chip-scroll" aria-label="Temas fijados">
          {pinnedTopics.map((topic) => {
            const isSelected = activeTopicId === topic.id;
            return (
              <button
                key={topic.id}
                id={`topic-filter-${topic.id}`}
                type="button"
                className={`chip-btn ${isSelected ? 'is-active' : ''}`}
                onClick={() => onSelectTopicFilter(topic)}
              >
                <span>{topic.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="section-header">
        <div>
          <h2 className="section-title">{activeFeedLabel}</h2>
          <span className="section-meta">
            {isLoadingFeed
              ? 'Consultando medios actuales...'
              : `${articles.length} noticias actuales${feedFromCache ? ' · caché local' : ''}`}
          </span>
        </div>
      </div>

      {feedError && (
        <div className="alert-box is-warn" role="alert">
          <span>{feedError}</span>
          <div>
            <button
              type="button"
              className="chip-btn"
              style={{ minHeight: 32, padding: '4px 12px', fontSize: '0.78rem' }}
              onClick={onRefreshFeed}
            >
              Reintentar actualización
            </button>
          </div>
        </div>
      )}

      {isLoadingFeed && articles.length === 0 ? (
        <div className="article-feed-list" aria-busy="true" aria-label="Cargando noticias">
          {[0, 1, 2].map((skeletonIdx) => (
            <div key={skeletonIdx} className="article-card" style={{ padding: 14 }}>
              <div
                className="skeleton"
                style={{ width: '100%', height: 155, borderRadius: 14, marginBottom: 12 }}
              />
              <div
                className="skeleton"
                style={{ width: '88%', height: 18, marginBottom: 8 }}
              />
              <div className="skeleton" style={{ width: '64%', height: 14 }} />
            </div>
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="card empty-state">
          <Radio size={26} color="var(--ink-muted)" />
          <p className="hero-copy">
            No encontramos titulares recientes para esta búsqueda o tema.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-soft"
              style={{ minHeight: 38, fontSize: '0.82rem' }}
              onClick={() => onSelectSection('portada')}
            >
              Ver portada actual
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 38, fontSize: '0.82rem' }}
              onClick={onRefreshFeed}
            >
              Actualizar ahora
            </button>
          </div>
        </div>
      ) : (
        <div className="article-feed-list">
          {articles.map((article, idx) => {
            const savedBriefing = briefingsByArticleId[article.id];
            const showExcerpt =
              article.excerpt &&
              article.excerpt.trim().toLowerCase() !== article.title.trim().toLowerCase();

            return (
              <article key={article.id} className="article-card">
                <button
                  id={`article-card-${idx}`}
                  type="button"
                  className="article-card-trigger"
                  onClick={() => onOpenArticle(article)}
                >
                  <div className="article-card-media-wrap">
                    <ArticleCover
                      title={article.title}
                      publisher={article.publisher}
                      category={article.category}
                      imageUrl={article.imageUrl}
                      variant="card"
                    />
                    <span className="article-card-pub-pill">{article.publisher}</span>
                    <span className="article-card-go-circle" aria-hidden="true">
                      <ArrowUpRight size={17} />
                    </span>
                    {savedBriefing && (
                      <span className="article-card-saved-pill">
                        <CheckCircle2 size={12} />
                        <span>Resumen IA guardado</span>
                      </span>
                    )}
                  </div>

                  <div className="article-card-body">
                    <h3 className="article-card-title">{article.title}</h3>
                    {showExcerpt && (
                      <p className="article-card-excerpt">{article.excerpt}</p>
                    )}
                    <div className="article-card-footer">
                      <span>
                        {formatArticlePublished(article.publishedAt)} ·{' '}
                        {getOriginLabel(article.feedOrigin)}
                      </span>
                      <span className="article-card-cta">
                        <Sparkles size={13} />
                        <span>{savedBriefing ? 'Abrir resumen y audio' : 'Resumir y escuchar'}</span>
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
