import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Dices,
  ExternalLink,
  Heart,
  Loader2,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { ArticleCover } from '../components/ArticleCover';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { FollowUpChat } from '../components/FollowUpChat';
import { LiveTranscript } from '../components/LiveTranscript';
import { SourcesPanel } from '../components/SourcesPanel';
import {
  CUSTOM_ANGLE_MAX_WORDS,
  SUGGESTED_ANGLES,
  countWords,
  getAngleById,
} from '../data/angles';
import type { AudioPlayerState } from '../services/audio/audioController';
import { buildSegmentsWithPrebuiltSources } from '../services/citations';
import { articleToVerifiedSource } from '../services/liveFeedService';
import type {
  Briefing,
  BriefingAngleId,
  BriefingLength,
  ChatTurn,
  NewsArticle,
} from '../types/models';
import { formatShortDate } from '../utils/time';

type DetailTab = 'summary' | 'chat' | 'sources';

interface ArticleDetailViewProps {
  article: NewsArticle;
  briefing: Briefing | null;
  player: AudioPlayerState;
  selectedAngleId: BriefingAngleId;
  selectedLength: BriefingLength;
  currentRandomQuestion: string;
  customAngleText: string;
  highlightedSourceIndex: number | null;
  hasApiKey: boolean;
  defaultSpeechRate: number;
  isGenerating: boolean;
  generationNotice: string | null;
  generationError: string | null;
  isSendingChat: boolean;
  chatError: string | null;
  directChatTurns: ChatTurn[];
  onBack: () => void;
  onSelectAngle: (angleId: BriefingAngleId) => void;
  onSelectLength: (length: BriefingLength) => void;
  onRollRandomQuestion: () => void;
  onChangeCustomAngle: (value: string) => void;
  onUseRandomInCustom: () => void;
  onGenerateBriefing: () => void;
  onPlayDirectArticle: (directBriefing: Briefing) => void;
  onPlayNative: (targetBriefing: Briefing) => void;
  onPlayHd: (targetBriefing: Briefing) => void;
  onSelectSegment: (targetBriefing: Briefing, index: number) => void;
  onChangeRate: (rate: number) => void;
  onSelectCitation: (citationIndex: number) => void;
  onToggleFavorite: (briefing: Briefing) => void;
  onSendChat: (question: string, useWebSearch: boolean) => Promise<void>;
  onOpenApiKeyModal: () => void;
}

export function ArticleDetailView({
  article,
  briefing,
  player,
  selectedAngleId,
  selectedLength,
  currentRandomQuestion,
  customAngleText,
  highlightedSourceIndex,
  hasApiKey,
  defaultSpeechRate,
  isGenerating,
  generationNotice,
  generationError,
  isSendingChat,
  chatError,
  directChatTurns,
  onBack,
  onSelectAngle,
  onSelectLength,
  onRollRandomQuestion,
  onChangeCustomAngle,
  onUseRandomInCustom,
  onGenerateBriefing,
  onPlayDirectArticle,
  onPlayNative,
  onPlayHd,
  onSelectSegment,
  onChangeRate,
  onSelectCitation,
  onToggleFavorite,
  onSendChat,
  onOpenApiKeyModal,
}: ArticleDetailViewProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>('summary');
  const [studioExpanded, setStudioExpanded] = useState<boolean>(() => !briefing);

  useEffect(() => {
    setDetailTab('summary');
    setStudioExpanded(!briefing);
    // Reset only when switching to another article
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id]);

  useEffect(() => {
    if (briefing?.id) {
      setStudioExpanded(false);
    }
  }, [briefing?.id]);

  const articleSource = useMemo(() => articleToVerifiedSource(article, 1), [article]);

  // Zero-token playable version built directly from the article title & excerpt
  const directBriefing = useMemo<Briefing>(() => {
    const rawBody =
      article.excerpt &&
      article.excerpt.trim().toLowerCase() !== article.title.trim().toLowerCase()
        ? `${article.title.trim().replace(/[.!?]+$/, '')}. ${article.excerpt.trim().replace(/\.+$/, '')} [1].`
        : `${article.title.trim().replace(/[.!?]+$/, '')}. Publicado por ${article.publisher} [1].`;
    const built = buildSegmentsWithPrebuiltSources(rawBody, [articleSource], [article.url]);

    return {
      id: `direct-${article.id}`,
      articleId: article.id,
      articleUrl: article.url,
      articleImageUrl: article.imageUrl,
      articlePublisher: article.publisher,
      articlePublishedAt: article.publishedAt,
      articleExcerpt: article.excerpt,
      topicId: `article-${article.id}`,
      topicTitle: article.publisher,
      headline: article.title,
      angleId: 'tldr',
      angleLabel: 'Nota directa (0 tokens)',
      length: 'short',
      rawText: rawBody,
      segments: built.segments,
      sources: [articleSource],
      verifiedWithSearch: true,
      sourceProvider: 'article',
      searchQueries: [article.url],
      dateWindowLabel: formatShortDate(article.publishedAt) || 'Hoy',
      modelUsed: 'Lectura directa sin IA',
      inputTokens: 0,
      outputTokens: 0,
      createdAt: article.publishedAt,
      chat: directChatTurns,
    };
  }, [article, articleSource, directChatTurns]);

  const activePlaybackBriefing = useMemo(() => {
    if (player.briefingId === directBriefing.id) {
      return directBriefing;
    }
    return briefing ?? directBriefing;
  }, [briefing, directBriefing, player.briefingId]);

  const showAudioSection = Boolean(briefing) || player.briefingId === directBriefing.id;

  const displayedSources =
    briefing && briefing.sources.length > 0 ? briefing.sources : [articleSource];
  const chatTurns = briefing ? briefing.chat : directChatTurns;

  const publishedDateLabel = formatShortDate(article.publishedAt) || 'Actual';
  const hasDistinctExcerpt =
    Boolean(article.excerpt) &&
    article.excerpt.trim().toLowerCase() !== article.title.trim().toLowerCase();

  const handleCitationJump = (citationIndex: number) => {
    setDetailTab('sources');
    onSelectCitation(citationIndex);
    window.setTimeout(() => {
      const el = document.getElementById(`source-card-${citationIndex}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  return (
    <div className="detail-page">
      <div className="detail-hero-wrap is-compact">
        <ArticleCover
          title={article.title}
          publisher={article.publisher}
          category={article.category}
          imageUrl={article.imageUrl}
          variant="hero"
        />

        <div className="detail-floating-bar">
          <button
            id="back-to-feed-btn"
            type="button"
            className="floating-circle-btn"
            onClick={onBack}
            aria-label="Volver al feed de noticias"
          >
            <ArrowLeft size={19} />
          </button>

          <div className="detail-floating-actions">
            {briefing && (
              <button
                id="toggle-fav-btn"
                type="button"
                className="floating-circle-btn"
                onClick={() => onToggleFavorite(briefing)}
                aria-label={briefing.favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
              >
                <Heart
                  size={18}
                  color={briefing.favorite ? '#E07A57' : '#FFFFFF'}
                  fill={briefing.favorite ? '#E07A57' : 'none'}
                />
              </button>
            )}

            <a
              id="open-original-article-link"
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="floating-circle-btn"
              aria-label="Leer artículo original en el medio"
              title={`Abrir en ${article.publisher}`}
            >
              <ExternalLink size={17} />
            </a>
          </div>
        </div>
      </div>

      <div className="detail-sheet">
        <div className="detail-header-block">
          <span className="editorial-eyebrow">
            {article.publisher} · {publishedDateLabel}
          </span>
          <h1 className="detail-serif-title">{article.title}</h1>
          {hasDistinctExcerpt && (
            <p className={`detail-article-excerpt ${briefing ? 'is-compact' : ''}`}>
              {article.excerpt}
            </p>
          )}
        </div>

        <nav className="detail-tabs" role="tablist" aria-label="Herramientas de esta noticia">
          <button
            id="detail-tab-summary"
            type="button"
            role="tab"
            aria-selected={detailTab === 'summary'}
            className={`detail-tab-btn ${detailTab === 'summary' ? 'is-active' : ''}`}
            onClick={() => setDetailTab('summary')}
          >
            Resumen y Audio
          </button>

          <button
            id="detail-tab-chat"
            type="button"
            role="tab"
            aria-selected={detailTab === 'chat'}
            className={`detail-tab-btn ${detailTab === 'chat' ? 'is-active' : ''}`}
            onClick={() => setDetailTab('chat')}
          >
            <span>Preguntar</span>
            {chatTurns.length > 0 && (
              <span className="detail-tab-count">{chatTurns.length}</span>
            )}
          </button>

          <button
            id="detail-tab-sources"
            type="button"
            role="tab"
            aria-selected={detailTab === 'sources'}
            className={`detail-tab-btn ${detailTab === 'sources' ? 'is-active' : ''}`}
            onClick={() => setDetailTab('sources')}
          >
            Fuentes APA ({displayedSources.length})
          </button>
        </nav>

        {detailTab === 'summary' && (
          <div className="detail-tab-panel">
            {briefing && !studioExpanded ? (
              <button
                id="toggle-studio-controls-btn"
                type="button"
                className="studio-collapsed-bar"
                onClick={() => setStudioExpanded(true)}
                aria-expanded={false}
              >
                <span className="studio-collapsed-info">
                  <SlidersHorizontal size={14} color="var(--accent)" />
                  <span>
                    {briefing.angleLabel} ·{' '}
                    {briefing.length === 'short' ? 'Corto' : 'Largo'}
                  </span>
                </span>
                <span className="studio-collapsed-action">
                  <span>Cambiar enfoque</span>
                  <ChevronDown size={15} />
                </span>
              </button>
            ) : (
              <section className="card studio-action-grid" aria-label="Estudio de resumen con IA">
                <div className="section-header" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h2 className="section-title">Enfoque de análisis</h2>
                    <span className="section-meta">
                      Basado estrictamente en esta noticia
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div className="segmented" role="group" aria-label="Duración del resumen">
                      <button
                        id="length-short-btn"
                        type="button"
                        className={`segmented-item ${
                          selectedLength === 'short' ? 'is-active' : ''
                        }`}
                        onClick={() => onSelectLength('short')}
                      >
                        Corto
                      </button>
                      <button
                        id="length-long-btn"
                        type="button"
                        className={`segmented-item ${
                          selectedLength === 'long' ? 'is-active' : ''
                        }`}
                        onClick={() => onSelectLength('long')}
                      >
                        Largo
                      </button>
                    </div>

                    {briefing && (
                      <button
                        id="toggle-studio-controls-btn"
                        type="button"
                        className="icon-btn"
                        style={{ width: 34, height: 34 }}
                        onClick={() => setStudioExpanded(false)}
                        aria-label="Ocultar controles de enfoque"
                      >
                        <ChevronUp size={16} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="angle-primary-row" role="tablist" aria-label="Enfoque principal">
                  {(['tldr', 'random'] as const).map((coreId) => {
                    const angle = getAngleById(coreId);
                    const isSelected = selectedAngleId === angle.id;
                    return (
                      <button
                        key={angle.id}
                        id={`angle-chip-${angle.id}`}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        className={`chip-btn ${isSelected ? 'is-active' : ''}`}
                        onClick={() => onSelectAngle(angle.id)}
                      >
                        <span>{angle.emoji}</span>
                        <span>{angle.label}</span>
                      </button>
                    );
                  })}

                  <button
                    id="angle-chip-custom"
                    type="button"
                    role="tab"
                    aria-selected={selectedAngleId === 'custom'}
                    className={`chip-btn is-custom-trigger ${
                      selectedAngleId === 'custom' ? 'is-active' : ''
                    }`}
                    onClick={() => onSelectAngle('custom')}
                  >
                    <Plus size={14} />
                    <span>
                      {selectedAngleId === 'custom' && customAngleText.trim()
                        ? 'Tu tópico'
                        : 'Personalizado'}
                    </span>
                  </button>
                </div>

                <div className="angle-suggestions-block">
                  <span className="angle-suggestions-label">Sugerencias</span>
                  <div className="chip-scroll" role="tablist" aria-label="Sugerencias rápidas">
                    {SUGGESTED_ANGLES.map((angle) => {
                      const isSelected = selectedAngleId === angle.id;
                      return (
                        <button
                          key={angle.id}
                          id={`angle-chip-${angle.id}`}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          className={`chip-btn is-suggestion ${
                            isSelected ? 'is-active' : ''
                          }`}
                          onClick={() => onSelectAngle(angle.id)}
                        >
                          <span>{angle.emoji}</span>
                          <span>{angle.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedAngleId === 'custom' && (
                  <div className="custom-angle-card">
                    <div className="section-header" style={{ gap: 8 }}>
                      <span
                        className="section-meta"
                        style={{ color: 'var(--ink-primary)', fontWeight: 700 }}
                      >
                        Tópico breve (máx. {CUSTOM_ANGLE_MAX_WORDS} palabras)
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          id="custom-word-count"
                          className={`word-count-badge ${
                            countWords(customAngleText) >= CUSTOM_ANGLE_MAX_WORDS
                              ? 'is-full'
                              : ''
                          }`}
                        >
                          {countWords(customAngleText)}/{CUSTOM_ANGLE_MAX_WORDS}
                        </span>
                        <button
                          id="custom-roll-btn"
                          type="button"
                          className="chip-btn"
                          style={{ minHeight: 28, padding: '2px 9px', fontSize: '0.74rem' }}
                          onClick={onUseRandomInCustom}
                          title="Generar idea breve al azar (0 tokens)"
                        >
                          <Dices size={12} />
                          <span>Idea</span>
                        </button>
                      </div>
                    </div>

                    <input
                      id="custom-angle-input"
                      type="text"
                      className="text-input text-input-rect"
                      style={{ minHeight: 40, fontSize: '0.88rem' }}
                      placeholder="Ej. Impacto en precios o competencia..."
                      value={customAngleText}
                      onChange={(e) => onChangeCustomAngle(e.target.value)}
                      autoFocus
                    />
                  </div>
                )}

                {selectedAngleId === 'random' && (
                  <div className="randomizer-card">
                    <div className="section-header">
                      <span
                        className="section-meta"
                        style={{ color: 'var(--accent)', fontWeight: 700 }}
                      >
                        Tópico aleatorio (0 tokens)
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          id="edit-random-as-custom-btn"
                          type="button"
                          className="chip-btn"
                          style={{ minHeight: 30, padding: '2px 9px', fontSize: '0.75rem' }}
                          onClick={() => {
                            onChangeCustomAngle(currentRandomQuestion);
                            onSelectAngle('custom');
                          }}
                          title="Editar esta idea como tópico personalizado"
                        >
                          <Pencil size={12} />
                          <span>Editar</span>
                        </button>
                        <button
                          id="roll-random-btn"
                          type="button"
                          className="chip-btn"
                          style={{ minHeight: 30, padding: '2px 10px', fontSize: '0.75rem' }}
                          onClick={onRollRandomQuestion}
                        >
                          <Dices size={13} />
                          <span>Otra idea</span>
                        </button>
                      </div>
                    </div>
                    <p className="randomizer-question">{currentRandomQuestion}</p>
                  </div>
                )}

                <div className="studio-cta-stack">
                  <button
                    id="generate-article-briefing-btn"
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%' }}
                    onClick={onGenerateBriefing}
                    disabled={
                      isGenerating ||
                      (selectedAngleId === 'custom' && !customAngleText.trim())
                    }
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 size={18} className="spin" />
                        <span>Analizando esta noticia...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={18} />
                        <span>
                          {briefing
                            ? `Regenerar resumen (${
                                selectedLength === 'short' ? 'corto' : 'largo'
                              })`
                            : 'Resumir y narrar esta noticia con IA'}
                        </span>
                      </>
                    )}
                  </button>

                  {!briefing && (
                    <button
                      id="listen-direct-article-btn"
                      type="button"
                      className="btn btn-soft"
                      style={{ width: '100%', minHeight: 40, fontSize: '0.84rem' }}
                      onClick={() => onPlayDirectArticle(directBriefing)}
                    >
                      <Volume2 size={16} />
                      <span>Escuchar nota directa · 0 tok</span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {generationNotice && (
              <div className="alert-box is-warn" role="status">
                <span>{generationNotice}</span>
              </div>
            )}

            {generationError && (
              <div className="alert-box is-error" role="alert">
                <span>{generationError}</span>
                {!hasApiKey && (
                  <div>
                    <button
                      type="button"
                      className="chip-btn"
                      style={{ minHeight: 32, padding: '4px 12px', fontSize: '0.78rem' }}
                      onClick={onOpenApiKeyModal}
                    >
                      Configurar API Key
                    </button>
                  </div>
                )}
              </div>
            )}

            {isGenerating && (
              <div className="card" aria-busy="true">
                <div className="skeleton" style={{ width: '70%', height: 18, marginBottom: 10 }} />
                <div className="skeleton" style={{ width: '100%', height: 14, marginBottom: 8 }} />
                <div className="skeleton" style={{ width: '92%', height: 14, marginBottom: 8 }} />
                <div className="skeleton" style={{ width: '78%', height: 14 }} />
              </div>
            )}

            {showAudioSection && (
              <>
                <AudioPlayerCard
                  briefing={activePlaybackBriefing}
                  player={player}
                  hasApiKey={hasApiKey}
                  defaultRate={defaultSpeechRate}
                  onPlayNative={() => onPlayNative(activePlaybackBriefing)}
                  onPlayHd={() => onPlayHd(activePlaybackBriefing)}
                  onChangeRate={onChangeRate}
                />

                <LiveTranscript
                  briefing={activePlaybackBriefing}
                  activeSegmentIndex={player.activeSegmentIndex}
                  isPlayingThisBriefing={player.briefingId === activePlaybackBriefing.id}
                  onSelectSegment={(idx) => onSelectSegment(activePlaybackBriefing, idx)}
                  onSelectCitation={handleCitationJump}
                />
              </>
            )}
          </div>
        )}

        {detailTab === 'chat' && (
          <div className="detail-tab-panel">
            <FollowUpChat
              chat={chatTurns}
              hasApiKey={hasApiKey}
              isSending={isSendingChat}
              chatError={chatError}
              onSendQuestion={onSendChat}
              onOpenApiKeyModal={onOpenApiKeyModal}
            />
          </div>
        )}

        {detailTab === 'sources' && (
          <div className="detail-tab-panel">
            <SourcesPanel
              sources={displayedSources}
              searchQueries={briefing?.searchQueries ?? [article.url]}
              highlightedIndex={highlightedSourceIndex}
            />
          </div>
        )}
      </div>
    </div>
  );
}
