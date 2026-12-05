import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Moon,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sun,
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
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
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
  theme,
  onToggleTheme,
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
  const [searchOpen, setSearchOpen] = useState(() => Boolean(searchQuery.trim()));
  const pinnedTopics = topics.filter((t) => t.pinned);
  const activeTopic = topics.find((t) => t.id === activeTopicId) ?? null;

  const activeFeedLabel = searchQuery.trim()
    ? `Resultados: "${searchQuery.trim()}"`
    : activeTopic
      ? activeTopic.title
      : (FEED_SECTIONS.find((s) => s.id === activeSectionId)?.label ?? 'Portada');

  const todayLabel = formatShortDate(new Date().toISOString()) || 'Hoy';
  const leadArticle = articles[0] ?? null;
  const secondaryArticles = articles.slice(1);

  const showSearchDrawer = searchOpen || Boolean(searchQuery.trim());

  return (
    <div className="page-content editorial-feed-page">
      <header className="editorial-topbar">
        <div className="masthead-block">
          <span className="editorial-eyebrow">{todayLabel} · Edición en vivo</span>
          <h1 className="masthead-title">QuickNewsNow</h1>
        </div>

        <div className="topbar-actions">
          <button
            id="toggle-feed-search-btn"
            type="button"
            className={`topbar-icon-btn ${showSearchDrawer ? 'is-active' : ''}`}
            onClick={() => {
              if (showSearchDrawer && searchQuery.trim()) {
                onSearchChange('');
                onSearchSubmit('');
                setSearchOpen(false);
              } else {
                setSearchOpen((open) => !open);
              }
            }}
            aria-label={showSearchDrawer ? 'Cerrar búsqueda' : 'Buscar noticias'}
            aria-expanded={showSearchDrawer}
          >
            {showSearchDrawer ? <X size={17} /> : <Search size={17} />}
          </button>

          <button
            id="refresh-feed-btn"
            type="button"
            className="topbar-icon-btn"
            onClick={onRefreshFeed}
            disabled={isLoadingFeed}
            aria-label="Actualizar noticias en vivo"
            title="Actualizar feed (0 tokens)"
          >
            <RefreshCw size={17} className={isLoadingFeed ? 'spin' : ''} />
          </button>

          <button
            id="quick-theme-toggle-btn"
            type="button"
            className="topbar-icon-btn"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
            }
            title={theme === 'dark' ? 'Modo papel claro' : 'Modo oscuro'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            id="feed-apikey-pill-btn"
            type="button"
            className="topbar-icon-btn"
            onClick={onOpenApiKeyModal}
            aria-label={
              hasApiKey
                ? 'API Key de Gemini conectada'
                : 'Conectar API Key gratuita de Gemini'
            }
            title={hasApiKey ? 'IA conectada' : 'Conectar Gemini gratis'}
          >
            <KeyRound size={17} />
            <span
              className={`key-status-dot ${hasApiKey ? 'is-connected' : 'is-missing'}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      {showSearchDrawer && (
        <form
          className="editorial-search-drawer"
          onSubmit={(e) => {
            e.preventDefault();
            onSearchSubmit(searchQuery);
          }}
        >
          <div className="editorial-search-wrap">
            <Search size={15} className="editorial-search-icon" />
            <input
              id="feed-search-input"
              type="search"
              className="editorial-search-input"
              placeholder="Buscar noticia, empresa o personaje..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoFocus
            />
            {searchQuery.trim() && (
              <button
                id="feed-search-clear-btn"
                type="button"
                className="editorial-search-clear"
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
        </form>
      )}

      <div
        className="unified-filter-row"
        role="tablist"
        aria-label="Secciones y temas seguidos"
      >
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
              className={`filter-pill ${isSelected ? 'is-active' : ''}`}
              onClick={() => onSelectSection(sec.id)}
            >
              {sec.label}
            </button>
          );
        })}

        {pinnedTopics.length > 0 && (
          <span className="filter-divider" aria-hidden="true" />
        )}

        {pinnedTopics.map((topic) => {
          const isSelected = activeTopicId === topic.id;
          return (
            <button
              key={topic.id}
              id={`topic-filter-${topic.id}`}
              type="button"
              className={`filter-pill is-topic ${isSelected ? 'is-topic-active' : ''}`}
              onClick={() => onSelectTopicFilter(topic)}
            >
              {topic.title}
            </button>
          );
        })}

        <button
          id="add-topic-btn"
          type="button"
          className="filter-pill is-add"
          onClick={onAddTopic}
        >
          <Plus size={13} />
          <span>Tema</span>
        </button>
      </div>

      <div className="feed-context-bar">
        <span className="feed-context-text">
          <strong>{activeFeedLabel}</strong> ·{' '}
          {isLoadingFeed
            ? 'Actualizando...'
            : `${articles.length} ${articles.length === 1 ? 'noticia' : 'noticias'}${
                feedFromCache ? ' · caché' : ''
              }`}
        </span>

        {activeTopic && (
          <button
            id="edit-active-topic-btn"
            type="button"
            className="editorial-inline-btn"
            onClick={() => onEditTopic(activeTopic)}
          >
            <Pencil size={12} />
            <span>Editar tema</span>
          </button>
        )}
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
              Reintentar
            </button>
          </div>
        </div>
      )}

      {isLoadingFeed && articles.length === 0 ? (
        <div aria-busy="true" aria-label="Cargando noticias">
          <div style={{ marginBottom: 18 }}>
            <div
              className="skeleton"
              style={{ width: '100%', aspectRatio: '16/9', borderRadius: 16, marginBottom: 12 }}
            />
            <div className="skeleton" style={{ width: '36%', height: 12, marginBottom: 8 }} />
            <div className="skeleton" style={{ width: '92%', height: 22, marginBottom: 6 }} />
            <div className="skeleton" style={{ width: '74%', height: 15 }} />
          </div>
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="article-row-item" style={{ cursor: 'default' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="skeleton" style={{ width: '38%', height: 11 }} />
                <div className="skeleton" style={{ width: '95%', height: 17 }} />
                <div className="skeleton" style={{ width: '68%', height: 15 }} />
              </div>
              <div
                className="skeleton"
                style={{ width: 88, height: 88, borderRadius: 14, flexShrink: 0 }}
              />
            </div>
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="card empty-state">
          <Radio size={24} color="var(--ink-muted)" />
          <p className="hero-copy">
            No encontramos titulares recientes para esta búsqueda o filtro.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-soft"
              style={{ minHeight: 38, fontSize: '0.82rem' }}
              onClick={() => onSelectSection('portada')}
            >
              Volver a Portada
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
        <div className="editorial-feed-list">
          {leadArticle && (
            <article className="lead-article-wrap">
              <button
                id="article-card-0"
                type="button"
                className="lead-article-card"
                onClick={() => onOpenArticle(leadArticle)}
              >
                <div className="lead-media-frame">
                  <ArticleCover
                    title={leadArticle.title}
                    publisher={leadArticle.publisher}
                    category={leadArticle.category}
                    imageUrl={leadArticle.imageUrl}
                    variant="card"
                  />
                </div>

                <div className="lead-meta-row">
                  <span className="editorial-eyebrow">
                    {leadArticle.publisher} ·{' '}
                    {formatArticlePublished(leadArticle.publishedAt)}
                  </span>
                  {briefingsByArticleId[leadArticle.id] && (
                    <span className="saved-dot-tag">
                      <CheckCircle2 size={11} />
                      <span>Resumen IA</span>
                    </span>
                  )}
                </div>

                <h2 className="lead-article-title">{leadArticle.title}</h2>
                {leadArticle.excerpt &&
                  leadArticle.excerpt.trim().toLowerCase() !==
                    leadArticle.title.trim().toLowerCase() && (
                    <p className="lead-article-excerpt">{leadArticle.excerpt}</p>
                  )}
              </button>
            </article>
          )}

          {secondaryArticles.length > 0 && (
            <div className="article-rows-group">
              {secondaryArticles.map((article, idx) => {
                const cardIndex = idx + 1;
                const saved = briefingsByArticleId[article.id];
                return (
                  <article key={article.id} className="article-row-wrap">
                    <button
                      id={`article-card-${cardIndex}`}
                      type="button"
                      className="article-row-item"
                      onClick={() => onOpenArticle(article)}
                    >
                      <div className="article-row-content">
                        <div className="lead-meta-row">
                          <span className="editorial-eyebrow is-compact">
                            {article.publisher}
                          </span>
                          {saved && (
                            <span className="saved-dot-tag">
                              <CheckCircle2 size={10} />
                              <span>Resumen IA</span>
                            </span>
                          )}
                        </div>
                        <h3 className="article-row-title">{article.title}</h3>
                        <span className="article-row-time">
                          {formatArticlePublished(article.publishedAt)}
                        </span>
                      </div>

                      <ArticleCover
                        title={article.title}
                        publisher={article.publisher}
                        category={article.category}
                        imageUrl={article.imageUrl}
                        variant="thumb"
                      />
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
