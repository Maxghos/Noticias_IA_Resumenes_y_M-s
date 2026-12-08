import { useMemo } from 'react';
import {
  ArrowLeft,
  Dices,
  ExternalLink,
  Heart,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { ArticleCover } from '../components/ArticleCover';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { FollowUpChat } from '../components/FollowUpChat';
import { LiveTranscript } from '../components/LiveTranscript';
import { SourcesPanel } from '../components/SourcesPanel';
import { BRIEFING_ANGLES } from '../data/angles';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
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

interface ArticleDetailViewProps {
  article: NewsArticle;
  briefing: Briefing | null;
  player: AudioPlayerState;
  selectedAngleId: BriefingAngleId;
  selectedLength: BriefingLength;
  currentRandomQuestion: string;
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
  const articleSource = useMemo(() => articleToVerifiedSource(article, 1), [article]);

  // Zero-token playable version built directly from the article title & excerpt
  const directBriefing = useMemo<Briefing>(() => {
    const rawBody =
      article.excerpt && article.excerpt.trim().toLowerCase() !== article.title.trim().toLowerCase()
        ? `${article.title}. ${article.excerpt} [1]`
        : `${article.title}. Publicado por ${article.publisher}. [1]`;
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

  const swipeBackRef = useHorizontalSwipe<HTMLDivElement>({
    enabled: true,
    thresholdPx: 72,
    onSwipeRight: onBack,
  });

  const publishedDateLabel = formatShortDate(article.publishedAt) || 'Actual';
  const hasDistinctExcerpt =
    Boolean(article.excerpt) &&
    article.excerpt.trim().toLowerCase() !== article.title.trim().toLowerCase();

  return (
    <div ref={swipeBackRef} className="detail-page">
      <div className="detail-hero-wrap">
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
                  color={briefing.favorite ? '#FB7185' : '#FFFFFF'}
                  fill={briefing.favorite ? '#FB7185' : 'none'}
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
        <div className="detail-article-meta">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="micro-badge is-verified">
              <ShieldCheck size={12} />
              <span>{article.publisher}</span>
            </span>
            <span className="micro-badge">{publishedDateLabel}</span>
          </div>

          <button
            id="listen-direct-article-btn"
            type="button"
            className="chip-btn is-accent-soft"
            style={{ minHeight: 32, padding: '4px 11px', fontSize: '0.77rem' }}
            onClick={() => onPlayDirectArticle(directBriefing)}
          >
            <Volume2 size={14} />
            <span>Escuchar nota · 0 tok</span>
          </button>
        </div>

        <h1 className="detail-article-title">{article.title}</h1>
        {hasDistinctExcerpt && (
          <p className="detail-article-excerpt">{article.excerpt}</p>
        )}

        <section className="card studio-action-grid" aria-label="Estudio de resumen con IA">
          <div className="section-header" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2 className="section-title">Enfoque sobre esta noticia</h2>
              <span className="section-meta">
                Elige ángulo y duración para analizar solo esta nota
              </span>
            </div>

            <div className="segmented" role="group" aria-label="Duración del resumen">
              <button
                id="length-short-btn"
                type="button"
                className={`segmented-item ${selectedLength === 'short' ? 'is-active' : ''}`}
                onClick={() => onSelectLength('short')}
              >
                Corto
              </button>
              <button
                id="length-long-btn"
                type="button"
                className={`segmented-item ${selectedLength === 'long' ? 'is-active' : ''}`}
                onClick={() => onSelectLength('long')}
              >
                Largo
              </button>
            </div>
          </div>

          <div
            className="chip-scroll"
            data-horizontal-scroll="true"
            role="tablist"
            aria-label="Ángulos rápidos"
          >
            {BRIEFING_ANGLES.map((angle) => {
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
          </div>

          {selectedAngleId === 'random' && (
            <div className="randomizer-card">
              <div className="section-header">
                <span className="section-meta" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                  Pregunta aleatoria (0 tokens al cambiar)
                </span>
                <button
                  id="roll-random-btn"
                  type="button"
                  className="chip-btn"
                  style={{ minHeight: 30, padding: '2px 10px', fontSize: '0.76rem' }}
                  onClick={onRollRandomQuestion}
                >
                  <Dices size={13} />
                  <span>Otra pregunta</span>
                </button>
              </div>
              <p className="randomizer-question">{currentRandomQuestion}</p>
            </div>
          )}

          <button
            id="generate-article-briefing-btn"
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={onGenerateBriefing}
            disabled={isGenerating}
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
                    ? `Regenerar resumen (${selectedLength === 'short' ? 'corto' : 'largo'})`
                    : 'Resumir y narrar esta noticia con IA'}
                </span>
              </>
            )}
          </button>

          {!hasApiKey && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span className="section-meta">
                Necesitas tu clave gratis de Gemini para generar resúmenes o chatear.
              </span>
              <button
                id="detail-connect-key-btn"
                type="button"
                className="chip-btn is-accent-soft"
                style={{ minHeight: 30, padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={onOpenApiKeyModal}
              >
                <KeyRound size={12} />
                <span>Conectar API Key</span>
              </button>
            </div>
          )}
        </section>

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
                  Configurar API Key ahora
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
              onSelectCitation={onSelectCitation}
            />
          </>
        )}

        <SourcesPanel
          sources={displayedSources}
          searchQueries={briefing?.searchQueries ?? [article.url]}
          highlightedIndex={highlightedSourceIndex}
        />

        <FollowUpChat
          chat={briefing ? briefing.chat : directChatTurns}
          hasApiKey={hasApiKey}
          isSending={isSendingChat}
          chatError={chatError}
          onSendQuestion={onSendChat}
          onOpenApiKeyModal={onOpenApiKeyModal}
        />
      </div>
    </div>
  );
}
