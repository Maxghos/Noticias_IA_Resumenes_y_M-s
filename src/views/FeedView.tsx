import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  KeyRound,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { ArticleCover } from '../components/ArticleCover';
import {
  useHorizontalDragScroll,
  useHorizontalSwipe,
} from '../hooks/useHorizontalSwipe';
import { FEED_SECTIONS, type FeedSectionId } from '../services/liveFeedService';
import { rankAndFilterArticles } from '../services/newsCredibility';
import { buildSearchPlan, parseKeywordList } from '../services/newsQueryEngine';
import type {
  Briefing,
  FeedSortMode,
  FreshnessWindow,
  NewsArticle,
  Topic,
  TopicCategory,
} from '../types/models';
import { formatShortDate } from '../utils/time';

interface FeedViewProps {
  topics: Topic[];
  articles: NewsArticle[];
  activeSectionId: FeedSectionId;
  activeTopicId: string | null;
  searchQuery: string;
  freshness: FreshnessWindow;
  sortMode: FeedSortMode;
  verifiedOnly: boolean;
  isLoadingFeed: boolean;
  feedError: string | null;
  feedFromCache: boolean;
  briefingsByArticleId: Record<string, Briefing>;
  hasApiKey: boolean;
  onSelectSection: (sectionId: FeedSectionId) => void;
  onSelectTopicFilter: (topic: Topic) => void;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  onChangeFreshness: (freshness: FreshnessWindow) => void;
  onChangeSortMode: (sortMode: FeedSortMode) => void;
  onToggleVerifiedOnly: () => void;
  onRefreshFeed: () => void;
  onOpenArticle: (article: NewsArticle) => void;
  onAddTopic: () => void;
  onEditTopic: (topic: Topic) => void;
  onOpenApiKeyModal: () => void;
}

type QuickFilterMode = 'all' | 'saved';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function toHashtag(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '');
  if (!cleaned) return '#Noticias';
  return `#${cleaned.slice(0, 14)}`;
}

function getCategoryHashtag(category: TopicCategory): string {
  switch (category) {
    case 'tech':
      return '#IAyTech';
    case 'economy':
      return '#Economia';
    case 'science':
      return '#Ciencia';
    case 'sports':
      return '#Deportes';
    case 'person':
      return '#Lideres';
    case 'society':
      return '#Sociedad';
    default:
      return '#Actualidad';
  }
}

function getPublisherInitials(publisher: string): string {
  const words = publisher
    .replace(/[^A-Za-zÀ-ÿ0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'QN';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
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
  freshness,
  sortMode,
  verifiedOnly,
  isLoadingFeed,
  feedError,
  feedFromCache,
  briefingsByArticleId,
  hasApiKey,
  onSelectSection,
  onSelectTopicFilter,
  onSearchChange,
  onSearchSubmit,
  onChangeFreshness,
  onChangeSortMode,
  onToggleVerifiedOnly,
  onRefreshFeed,
  onOpenArticle,
  onAddTopic,
  onEditTopic,
  onOpenApiKeyModal,
}: FeedViewProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [quickFilter, setQuickFilter] = useState<QuickFilterMode>('all');
  const [activeSlide, setActiveSlide] = useState(0);

  const carouselRef = useHorizontalDragScroll<HTMLDivElement>();
  const sectionChipListRef = useRef<HTMLDivElement | null>(null);

  const pinnedTopics = topics.filter((t) => t.pinned);
  const activeTopic = topics.find((t) => t.id === activeTopicId) ?? null;

  const activeKeywords = useMemo(() => {
    if (!activeTopic) return [];
    return activeTopic.keywords && activeTopic.keywords.length > 0
      ? activeTopic.keywords
      : parseKeywordList(activeTopic.subtitle);
  }, [activeTopic]);

  const activeExcludes = useMemo(() => {
    if (!activeTopic) return [];
    return activeTopic.excludeKeywords ?? [];
  }, [activeTopic]);

  const activeSearchPlan = useMemo(() => {
    if (!activeTopic && !searchQuery.trim()) return undefined;
    return buildSearchPlan({
      query: searchQuery,
      topicTitle: activeTopic?.title,
      keywords: activeTopic?.keywords,
      subtitle: activeTopic?.subtitle,
      excludeKeywords: activeTopic?.excludeKeywords,
      freshness,
    });
  }, [activeTopic, searchQuery, freshness]);

  const filteredArticles = useMemo(() => {
    const basePool =
      quickFilter === 'saved'
        ? articles.filter((a) => Boolean(briefingsByArticleId[a.id]))
        : articles;

    if (basePool.length === 0) return [];
    if (!activeSearchPlan && !verifiedOnly && sortMode === 'newest' && freshness === '7d') {
      return [...basePool].sort((a, b) =>
        b.publishedAt.localeCompare(a.publishedAt)
      );
    }
    return rankAndFilterArticles(basePool, {
      plan: activeSearchPlan,
      sortMode,
      verifiedOnly,
      freshness,
    });
  }, [
    articles,
    briefingsByArticleId,
    quickFilter,
    activeSearchPlan,
    verifiedOnly,
    sortMode,
    freshness,
  ]);

  const activeFeedLabel = searchQuery.trim()
    ? `Resultados: "${searchQuery.trim()}"`
    : activeTopic
      ? activeTopic.title
      : (FEED_SECTIONS.find((s) => s.id === activeSectionId)?.label ?? 'Portada');

  const headlinesTitle =
    !activeTopic && !searchQuery.trim() && activeSectionId === 'portada'
      ? 'Titulares de hoy'
      : activeFeedLabel;

  const heroHeadline = activeTopic
    ? activeTopic.title
    : searchQuery.trim()
      ? `Resultados: "${searchQuery.trim()}"`
      : 'Descubre las noticias de hoy';

  const topArticles = filteredArticles.slice(0, 5);
  const moreArticles = filteredArticles.slice(5);
  const topArticlesKey = topArticles.map((a) => a.id).join('|');

  useEffect(() => {
    setActiveSlide(0);
    carouselRef.current?.scrollTo({ left: 0, behavior: 'auto' });
  }, [
    activeSectionId,
    activeTopicId,
    searchQuery,
    quickFilter,
    verifiedOnly,
    freshness,
    sortMode,
    topArticlesKey,
    carouselRef,
  ]);

  useEffect(() => {
    const el = carouselRef.current;
    if (!el || topArticles.length <= 1) return;

    let rafId = 0;
    const updateActiveSlide = () => {
      rafId = 0;
      const items = el.querySelectorAll<HTMLElement>('.headline-carousel-item');
      if (items.length === 0) return;
      const firstOffset = items[0].offsetLeft;
      const currentScroll = el.scrollLeft;
      let bestIdx = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      items.forEach((item, index) => {
        const dist = Math.abs(item.offsetLeft - firstOffset - currentScroll);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = index;
        }
      });
      setActiveSlide(bestIdx);
    };

    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateActiveSlide);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [carouselRef, topArticles.length, topArticlesKey]);

  useEffect(() => {
    const container = sectionChipListRef.current;
    if (!container) return;
    const activeChip = container.querySelector<HTMLElement>(
      `#feed-section-${activeSectionId}`
    );
    if (!activeChip) return;
    const targetLeft =
      activeChip.offsetLeft - (container.clientWidth - activeChip.offsetWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [activeSectionId]);

  const lowerBodySwipeRef = useHorizontalSwipe<HTMLDivElement>({
    enabled: !activeTopicId && !searchQuery.trim(),
    thresholdPx: 64,
    onSwipeLeft: () => {
      const idx = FEED_SECTIONS.findIndex((s) => s.id === activeSectionId);
      if (idx >= 0 && idx < FEED_SECTIONS.length - 1) {
        onSelectSection(FEED_SECTIONS[idx + 1].id);
      }
    },
    onSwipeRight: () => {
      const idx = FEED_SECTIONS.findIndex((s) => s.id === activeSectionId);
      if (idx > 0) {
        onSelectSection(FEED_SECTIONS[idx - 1].id);
      }
    },
  });

  const scrollToSlide = (targetIdx: number) => {
    const el = carouselRef.current;
    if (!el || topArticles.length === 0) return;
    const clamped = Math.max(0, Math.min(topArticles.length - 1, targetIdx));
    const items = el.querySelectorAll<HTMLElement>('.headline-carousel-item');
    const firstItem = items[0];
    const targetItem = items[clamped];
    if (!firstItem || !targetItem) return;
    el.scrollTo({
      left: Math.max(0, targetItem.offsetLeft - firstItem.offsetLeft),
      behavior: 'smooth',
    });
    setActiveSlide(clamped);
  };

  const handleSeeAll = () => {
    const el = document.getElementById('more-news-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="feed-screen">
      {/* Matte-Black Top Header */}
      <section className="feed-dark-top" aria-label="Explorar noticias en vivo">
        <div className="feed-container feed-dark-inner">
          <div className="feed-dark-brand-row">
            <div className="feed-brand-lockup">
              <span className="feed-brand-icon" aria-hidden="true">
                <Radio size={20} />
              </span>
              <div className="feed-brand-text">
                <span className="feed-brand-name">QuickNewsNow</span>
                <BadgeCheck
                  size={15}
                  className="feed-verified-badge"
                  aria-label="Noticias reales verificadas"
                />
              </div>
            </div>

            <div className="feed-dark-actions">
              <button
                id="refresh-feed-btn"
                type="button"
                className="feed-dark-circle-btn"
                onClick={onRefreshFeed}
                disabled={isLoadingFeed}
                aria-label="Actualizar noticias en vivo"
                title="Actualizar noticias actuales (0 tokens)"
              >
                <RefreshCw size={16} className={isLoadingFeed ? 'spin' : ''} />
              </button>

              <button
                id="feed-apikey-pill-btn"
                type="button"
                className={`feed-dark-key-pill ${hasApiKey ? 'is-connected' : ''}`}
                onClick={onOpenApiKeyModal}
              >
                <KeyRound size={13} />
                <span>{hasApiKey ? 'IA lista' : 'Conectar IA'}</span>
              </button>
            </div>
          </div>

          <div className="feed-greeting-block">
            <p className="feed-greeting-sub">
              {getGreeting()} ·{' '}
              {isLoadingFeed && filteredArticles.length > 0
                ? 'Actualizando en vivo...'
                : 'En vivo (0 tok)'}
            </p>
            <h1 className="feed-hero-headline">{heroHeadline}</h1>
          </div>

          <form
            className="feed-search-row"
            onSubmit={(e) => {
              e.preventDefault();
              onSearchSubmit(searchQuery);
            }}
          >
            <div className="feed-search-wrap">
              <Search size={16} className="feed-search-icon" />
              <input
                id="feed-search-input"
                type="search"
                className="feed-dark-input"
                placeholder={
                  activeTopic
                    ? `Nuevo tema o -excluir ruido en ${activeTopic.title}...`
                    : 'Buscar tema, alias o -excluir...'
                }
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
              />
              {searchQuery.trim() && (
                <button
                  id="feed-search-clear-btn"
                  type="button"
                  className="feed-search-clear"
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
              id="feed-filter-toggle-btn"
              type="button"
              className={`feed-sliders-btn ${
                filtersOpen ||
                quickFilter !== 'all' ||
                verifiedOnly ||
                freshness !== '7d' ||
                sortMode !== 'best'
                  ? 'is-active'
                  : ''
              }`}
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-label="Controles de actualidad, veracidad y orden"
              title="Actualidad, veracidad y orden (0 tokens)"
            >
              <SlidersHorizontal size={18} />
            </button>
          </form>

          {activeTopic && (
            <div
              className="feed-active-meta-strip"
              data-horizontal-scroll="true"
              aria-label="Metadatos del tema activo"
            >
              {activeKeywords.map((kw) => (
                <span key={kw} className="feed-active-meta-pill">
                  #{kw}
                </span>
              ))}
              {activeExcludes.map((ex) => (
                <span key={ex} className="feed-active-meta-pill is-exclude">
                  -{ex}
                </span>
              ))}
              <span className="feed-active-meta-pill">
                {freshness === '24h' ? '24 h' : freshness === '30d' ? '30 días' : '7 días'}
              </span>
              <button
                type="button"
                className="feed-active-meta-pill is-edit"
                onClick={() => onEditTopic(activeTopic)}
              >
                <Pencil size={11} />
                <span>Metadatos</span>
              </button>
            </div>
          )}

          {filtersOpen && (
            <div className="feed-filter-drawer" aria-label="Controles de búsqueda y veracidad">
              <div className="feed-filter-group">
                <span className="feed-filter-label">Actualidad</span>
                <div
                  className="feed-quickfilter-row"
                  data-horizontal-scroll="true"
                  role="group"
                  aria-label="Ventana de actualidad"
                >
                  {(
                    [
                      { id: '24h', label: '24 h' },
                      { id: '7d', label: '7 días' },
                      { id: '30d', label: '30 días' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      id={`feed-freshness-${opt.id}`}
                      type="button"
                      className={`feed-quickfilter-pill ${
                        freshness === opt.id ? 'is-active' : ''
                      }`}
                      onClick={() => onChangeFreshness(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="feed-filter-group">
                <span className="feed-filter-label">Veracidad</span>
                <div
                  className="feed-quickfilter-row"
                  data-horizontal-scroll="true"
                  role="group"
                  aria-label="Filtrar por veracidad o resumen"
                >
                  <button
                    id="feed-quickfilter-all"
                    type="button"
                    className={`feed-quickfilter-pill ${
                      quickFilter === 'all' && !verifiedOnly ? 'is-active' : ''
                    }`}
                    onClick={() => {
                      setQuickFilter('all');
                      if (verifiedOnly) onToggleVerifiedOnly();
                    }}
                  >
                    Todas
                  </button>
                  <button
                    id="feed-quickfilter-verified"
                    type="button"
                    className={`feed-quickfilter-pill ${
                      verifiedOnly ? 'is-active' : ''
                    }`}
                    onClick={() => {
                      setQuickFilter('all');
                      onToggleVerifiedOnly();
                    }}
                  >
                    Verificados
                  </button>
                  <button
                    id="feed-quickfilter-saved"
                    type="button"
                    className={`feed-quickfilter-pill ${
                      quickFilter === 'saved' ? 'is-active' : ''
                    }`}
                    onClick={() => setQuickFilter(quickFilter === 'saved' ? 'all' : 'saved')}
                  >
                    Con resumen IA
                  </button>
                </div>
              </div>

              <div className="feed-filter-group">
                <span className="feed-filter-label">Orden</span>
                <div
                  className="feed-quickfilter-row"
                  data-horizontal-scroll="true"
                  role="group"
                  aria-label="Orden de titulares"
                >
                  {(
                    [
                      { id: 'best', label: 'Mejores + verdad' },
                      { id: 'newest', label: 'Más recientes' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      id={`feed-sort-${opt.id}`}
                      type="button"
                      className={`feed-quickfilter-pill ${
                        sortMode === opt.id ? 'is-active' : ''
                      }`}
                      onClick={() => onChangeSortMode(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Split-Backdrop Top Headlines Carousel */}
      <section className="headlines-stage" aria-label="Titulares destacados">
        <div className="feed-container">
          <div className="headlines-header">
            <h2 className="headlines-title">{headlinesTitle}</h2>
            <div className="headlines-header-actions">
              {topArticles.length > 1 && (
                <div className="carousel-nav-group" aria-label="Mover titulares">
                  <button
                    id="headlines-prev-btn"
                    type="button"
                    className="carousel-nav-btn"
                    onClick={() => scrollToSlide(activeSlide - 1)}
                    disabled={activeSlide <= 0}
                    aria-label="Titular anterior"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    id="headlines-next-btn"
                    type="button"
                    className="carousel-nav-btn"
                    onClick={() => scrollToSlide(activeSlide + 1)}
                    disabled={activeSlide >= topArticles.length - 1}
                    aria-label="Siguiente titular"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
              <button
                id="headlines-see-all-btn"
                type="button"
                className="headlines-see-all"
                onClick={handleSeeAll}
              >
                {moreArticles.length > 0 ? 'Ver todas' : `${filteredArticles.length} hoy`}
              </button>
            </div>
          </div>

          {isLoadingFeed && filteredArticles.length === 0 ? (
            <div className="headlines-carousel" aria-busy="true" aria-label="Cargando titulares">
              {[0, 1].map((idx) => (
                <div key={idx} className="headline-carousel-card is-skeleton">
                  <div
                    className="skeleton"
                    style={{ width: '100%', height: 146, borderRadius: 15, marginBottom: 10 }}
                  />
                  <div className="skeleton" style={{ width: '90%', height: 18, marginBottom: 8 }} />
                  <div className="skeleton" style={{ width: '65%', height: 14 }} />
                </div>
              ))}
            </div>
          ) : filteredArticles.length === 0 ? (
            <div className="headlines-empty-wrap">
              <div className="card empty-state">
                <Radio size={26} color="var(--ink-muted)" />
                <p className="hero-copy">
                  No encontramos titulares recientes para esta búsqueda o filtro.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-soft"
                    style={{ minHeight: 38, fontSize: '0.82rem' }}
                    onClick={() => {
                      setQuickFilter('all');
                      if (verifiedOnly) onToggleVerifiedOnly();
                      onSelectSection('portada');
                    }}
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
            </div>
          ) : (
            <>
              <div
                ref={carouselRef}
                className="headlines-carousel"
                data-horizontal-scroll="true"
                aria-label="Carrusel horizontal de titulares"
              >
                {topArticles.map((article, idx) => {
                  const savedBriefing = briefingsByArticleId[article.id];
                  const isVerifiedSource = article.credibilityTier === 'verified';
                  const hasCorroboration = (article.corroboratedCount ?? 0) >= 2;
                  return (
                    <article key={article.id} className="headline-carousel-item">
                      <button
                        id={`article-card-${idx}`}
                        type="button"
                        className="headline-carousel-card"
                        onClick={() => onOpenArticle(article)}
                      >
                        <div className="headline-card-media">
                          <ArticleCover
                            title={article.title}
                            publisher={article.publisher}
                            category={article.category}
                            imageUrl={article.imageUrl}
                            variant="card"
                            priority={idx < 2}
                          />
                        </div>

                        <h3 className="headline-card-title">{article.title}</h3>

                        <div className="headline-tags-row">
                          <span
                            className="headline-tag-pill"
                            title={
                              isVerifiedSource
                                ? `${article.publisher} (medio verificado)`
                                : article.publisher
                            }
                          >
                            {isVerifiedSource && (
                              <ShieldCheck size={11} color="#34D399" aria-label="Verificado" />
                            )}
                            <span>{toHashtag(article.publisher)}</span>
                          </span>
                          <span className="headline-tag-pill">
                            {getCategoryHashtag(article.category)}
                          </span>
                          {savedBriefing ? (
                            <span className="headline-tag-pill is-saved">
                              <CheckCircle2 size={11} />
                              <span>Resumen</span>
                            </span>
                          ) : hasCorroboration ? (
                            <span
                              className="headline-tag-pill is-corroborated"
                              title="Hecho reportado por múltiples medios independientes"
                            >
                              {article.corroboratedCount}+ medios
                            </span>
                          ) : (
                            <span className="headline-tag-pill">#EnVivo</span>
                          )}
                        </div>

                        <div className="headline-card-footer">
                          <span className="headline-card-time">
                            <Clock size={13} />
                            <span>{formatArticlePublished(article.publishedAt)}</span>
                          </span>
                          <span
                            className="headline-pub-avatar"
                            title={article.publisher}
                            aria-hidden="true"
                          >
                            {getPublisherInitials(article.publisher)}
                          </span>
                        </div>
                      </button>
                    </article>
                  );
                })}
              </div>

              {topArticles.length > 1 && (
                <div
                  className="headlines-dots"
                  role="tablist"
                  aria-label="Posición en titulares destacados"
                >
                  {topArticles.map((article, idx) => (
                    <button
                      key={article.id}
                      id={`headline-dot-${idx}`}
                      type="button"
                      role="tab"
                      aria-selected={activeSlide === idx}
                      aria-label={`Ir al titular ${idx + 1}`}
                      className={`headlines-dot ${activeSlide === idx ? 'is-active' : ''}`}
                      onClick={() => scrollToSlide(idx)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Lower Light Area: Categories, Followed Topics & More Articles */}
      <div ref={lowerBodySwipeRef} className="feed-lower-body">
        <div className="feed-container feed-lower-inner">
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

          <div className="feed-category-block">
            <div className="section-header">
              <h2 className="section-title">Por categoría</h2>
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
                    <span>Editar</span>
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

            <div
              ref={sectionChipListRef}
              className="chip-scroll"
              data-horizontal-scroll="true"
              role="tablist"
              aria-label="Secciones de noticias"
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
                    className={`chip-btn ${isSelected ? 'is-dark-active' : ''}`}
                    onClick={() => onSelectSection(sec.id)}
                  >
                    <span>{sec.emoji}</span>
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </div>

            {pinnedTopics.length > 0 && (
              <div
                className="chip-scroll"
                data-horizontal-scroll="true"
                aria-label="Temas seguidos"
              >
                {pinnedTopics.map((topic) => {
                  const isSelected = activeTopicId === topic.id;
                  return (
                    <button
                      key={topic.id}
                      id={`topic-filter-${topic.id}`}
                      type="button"
                      className={`chip-btn ${isSelected ? 'is-active' : ''}`}
                      style={{ minHeight: 34, fontSize: '0.79rem' }}
                      onClick={() => onSelectTopicFilter(topic)}
                    >
                      <span>{topic.title}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {moreArticles.length > 0 && (
            <section id="more-news-section" className="feed-more-section" aria-label="Más noticias">
              <div className="section-header">
                <h2 className="section-title">Más noticias</h2>
                <span className="section-meta">
                  {isLoadingFeed
                    ? 'Actualizando...'
                    : `${filteredArticles.length} noticias actuales${
                        feedFromCache ? ' · caché' : ''
                      }`}
                </span>
              </div>

              <div className="feed-list">
                {moreArticles.map((article, idx) => {
                  const cardIndex = idx + 5;
                  const savedBriefing = briefingsByArticleId[article.id];
                  const isVerifiedSource = article.credibilityTier === 'verified';
                  const hasCorroboration = (article.corroboratedCount ?? 0) >= 2;
                  return (
                    <article key={article.id}>
                      <button
                        id={`article-card-${cardIndex}`}
                        type="button"
                        className="feed-list-card"
                        onClick={() => onOpenArticle(article)}
                      >
                        <div className="feed-list-content">
                          <div className="headline-tags-row">
                            <span className="headline-tag-pill is-compact">
                              {isVerifiedSource && (
                                <ShieldCheck size={10} color="#34D399" aria-label="Verificado" />
                              )}
                              <span>{toHashtag(article.publisher)}</span>
                            </span>
                            {hasCorroboration && (
                              <span className="headline-tag-pill is-compact is-corroborated">
                                {article.corroboratedCount}+ medios
                              </span>
                            )}
                            {savedBriefing && (
                              <span className="headline-tag-pill is-compact is-saved">
                                <CheckCircle2 size={10} />
                                <span>Resumen</span>
                              </span>
                            )}
                          </div>

                          <h3 className="feed-list-title">{article.title}</h3>

                          <div className="feed-list-footer">
                            <span className="headline-card-time">
                              <Clock size={12} />
                              <span>{formatArticlePublished(article.publishedAt)}</span>
                            </span>
                            <span className="feed-list-cta">
                              <Sparkles size={12} />
                              <span>{savedBriefing ? 'Abrir audio' : 'Resumir'}</span>
                            </span>
                          </div>
                        </div>

                        <div className="feed-list-thumb">
                          <ArticleCover
                            title={article.title}
                            publisher={article.publisher}
                            category={article.category}
                            imageUrl={article.imageUrl}
                            variant="card"
                          />
                        </div>
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
