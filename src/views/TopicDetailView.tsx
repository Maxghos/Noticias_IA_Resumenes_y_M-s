import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Dices,
  Edit3,
  Heart,
  KeyRound,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Briefing,
  BriefingAngleId,
  BriefingLength,
  Topic,
} from '../types/models';
import { BRIEFING_ANGLES } from '../data/angles';
import { formatRelativeDays } from '../utils/time';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { LiveTranscript } from '../components/LiveTranscript';
import { SourcesPanel } from '../components/SourcesPanel';
import { FollowUpChat } from '../components/FollowUpChat';
import type { AudioPlayerState } from '../services/audio/audioController';

interface TopicDetailViewProps {
  topic: Topic;
  activeBriefing: Briefing | null;
  selectedAngle: BriefingAngleId;
  selectedLength: BriefingLength;
  randomQuestion: string;
  isGenerating: boolean;
  isSendingChat: boolean;
  errorMsg: string | null;
  errorHint: string | null;
  errorRawDetail: string | null;
  chatError: string | null;
  noticeMsg: string | null;
  activeModelId: string;
  hasApiKey: boolean;
  player: AudioPlayerState;
  defaultSpeechRate: number;
  onBack: () => void;
  onEditTopic: () => void;
  onDeleteTopic: () => void;
  onSelectAngle: (angleId: BriefingAngleId, forceRefresh?: boolean) => void;
  onChangeLength: (len: BriefingLength) => void;
  onRollRandomQuestion: () => void;
  onRefreshCurrent: () => void;
  onRetryWithoutSearch: () => void;
  onOpenSettings: () => void;
  onToggleFavorite: (briefing: Briefing) => void;
  onPlayNative: (briefing: Briefing, startIndex?: number) => void;
  onPlayHd: (briefing: Briefing) => void;
  onChangeRate: (rate: number) => void;
  onSendChat: (question: string, useWebSearch: boolean) => Promise<void>;
  onOpenApiKeyModal: () => void;
}

export function TopicDetailView({
  topic,
  activeBriefing,
  selectedAngle,
  selectedLength,
  randomQuestion,
  isGenerating,
  isSendingChat,
  errorMsg,
  errorHint,
  errorRawDetail,
  chatError,
  noticeMsg,
  activeModelId,
  hasApiKey,
  player,
  defaultSpeechRate,
  onBack,
  onEditTopic,
  onDeleteTopic,
  onSelectAngle,
  onChangeLength,
  onRollRandomQuestion,
  onRefreshCurrent,
  onRetryWithoutSearch,
  onOpenSettings,
  onToggleFavorite,
  onPlayNative,
  onPlayHd,
  onChangeRate,
  onSendChat,
  onOpenApiKeyModal,
}: TopicDetailViewProps) {
  const [highlightedSource, setHighlightedSource] = useState<number | null>(null);

  useEffect(() => {
    setHighlightedSource(null);
  }, [activeBriefing?.id]);

  const handleCitationJump = (citationIndex: number) => {
    setHighlightedSource(citationIndex);
    const el = document.getElementById(`source-card-${citationIndex}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div>
      <header className="detail-topbar">
        <div className="detail-heading-wrap">
          <button
            id="detail-back-btn"
            type="button"
            className="icon-btn"
            onClick={onBack}
            aria-label="Volver a Inicio"
          >
            <ArrowLeft size={19} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="detail-title">{topic.title}</h1>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
              {formatRelativeDays(topic.lastCheckedAt)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {activeBriefing && (
            <button
              id="detail-favorite-btn"
              type="button"
              className="icon-btn"
              onClick={() => onToggleFavorite(activeBriefing)}
              aria-label={
                activeBriefing.favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'
              }
            >
              <Heart
                size={18}
                color={activeBriefing.favorite ? '#E11D48' : 'var(--ink-secondary)'}
                fill={activeBriefing.favorite ? '#E11D48' : 'none'}
              />
            </button>
          )}
          <button
            id="detail-edit-topic-btn"
            type="button"
            className="icon-btn"
            onClick={onEditTopic}
            aria-label="Editar tema"
          >
            <Edit3 size={17} />
          </button>
          <button
            id="detail-delete-topic-btn"
            type="button"
            className="icon-btn"
            onClick={onDeleteTopic}
            aria-label="Eliminar tema"
          >
            <Trash2 size={17} color="var(--danger-ink)" />
          </button>
        </div>
      </header>

      <div className="page-content" style={{ paddingTop: 10 }}>
        {/* Controls Bar: Short/Long + Refresh */}
        <div className="section-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="segmented" role="group" aria-label="Duración del resumen">
            <button
              id="length-short-btn"
              type="button"
              className={`segmented-item ${selectedLength === 'short' ? 'is-active' : ''}`}
              onClick={() => onChangeLength('short')}
            >
              Corto (~45 s)
            </button>
            <button
              id="length-long-btn"
              type="button"
              className={`segmented-item ${selectedLength === 'long' ? 'is-active' : ''}`}
              onClick={() => onChangeLength('long')}
            >
              Largo (~2 min)
            </button>
          </div>

          <button
            id="detail-refresh-btn"
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 40, padding: '0 14px', fontSize: '0.85rem' }}
            onClick={onRefreshCurrent}
            disabled={isGenerating}
          >
            <RefreshCw size={15} />
            <span>{isGenerating ? 'Buscando...' : 'Actualizar'}</span>
          </button>
        </div>

        {/* 1-Tap Angle Chips */}
        <div className="chip-scroll" role="tablist" aria-label="Ángulos de contexto">
          {BRIEFING_ANGLES.map((angle) => {
            const active = selectedAngle === angle.id;
            return (
              <button
                key={angle.id}
                id={`angle-chip-${angle.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                className={`chip-btn ${active ? 'is-active' : ''}`}
                onClick={() => onSelectAngle(angle.id)}
              >
                <span>{angle.emoji}</span>
                <span>{angle.label}</span>
              </button>
            );
          })}
        </div>

        {/* Zero-Token Randomizer Card */}
        {selectedAngle === 'random' && (
          <div className="randomizer-card" aria-label="Randomizador de preguntas">
            <div className="section-header">
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent)' }}>
                🎲 Pregunta aleatoria (0 tokens al girar)
              </span>
              <button
                id="randomizer-roll-btn"
                type="button"
                className="chip-btn"
                style={{ minHeight: 32, fontSize: '0.77rem', background: 'var(--bg-surface)' }}
                onClick={onRollRandomQuestion}
              >
                <Dices size={14} />
                <span>Otra pregunta</span>
              </button>
            </div>
            <p className="randomizer-question">{randomQuestion}</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                id="randomizer-ask-btn"
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 40, fontSize: '0.85rem' }}
                disabled={isGenerating}
                onClick={() => onSelectAngle('random', true)}
              >
                <Sparkles size={15} />
                <span>{isGenerating ? 'Consultando...' : 'Responder en audio'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Notice Banner (Auto-healing / GDELT fallback) */}
        {noticeMsg && !errorMsg && (
          <div className="alert-box is-info" role="status">
            <span style={{ fontSize: '0.82rem' }}>{noticeMsg}</span>
          </div>
        )}

        {/* Error Box */}
        {errorMsg && (
          <div className="alert-box is-error" role="alert">
            <strong>{errorMsg}</strong>
            {errorHint && <span style={{ fontSize: '0.82rem' }}>{errorHint}</span>}
            {errorRawDetail && (
              <details style={{ fontSize: '0.76rem', marginTop: 2 }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                  Ver detalle técnico de Google ({activeModelId})
                </summary>
                <div
                  style={{
                    marginTop: 6,
                    fontFamily: 'var(--font-mono)',
                    wordBreak: 'break-word',
                    opacity: 0.9,
                  }}
                >
                  {errorRawDetail}
                </div>
              </details>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              {!hasApiKey ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 38 }}
                  onClick={onOpenApiKeyModal}
                >
                  <KeyRound size={15} />
                  <span>Conectar API Key gratis</span>
                </button>
              ) : (
                <>
                  <button
                    id="error-retry-no-search-btn"
                    type="button"
                    className="btn btn-soft"
                    style={{ minHeight: 36, fontSize: '0.8rem' }}
                    onClick={onRetryWithoutSearch}
                  >
                    Reintentar sin búsqueda
                  </button>
                  <button
                    id="error-open-settings-btn"
                    type="button"
                    className="btn btn-soft"
                    style={{ minHeight: 36, fontSize: '0.8rem' }}
                    onClick={onOpenSettings}
                  >
                    Cambiar modelo en Ajustes
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {isGenerating && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="skeleton" style={{ height: 22, width: '62%' }} />
            <div className="skeleton" style={{ height: 16, width: '100%' }} />
            <div className="skeleton" style={{ height: 16, width: '92%' }} />
            <div className="skeleton" style={{ height: 16, width: '80%' }} />
          </div>
        )}

        {/* Active Briefing Content */}
        {!isGenerating && activeBriefing ? (
          <>
            <AudioPlayerCard
              briefing={activeBriefing}
              player={player}
              hasApiKey={hasApiKey}
              defaultRate={defaultSpeechRate}
              onPlayNative={() => onPlayNative(activeBriefing, 0)}
              onPlayHd={() => onPlayHd(activeBriefing)}
              onChangeRate={onChangeRate}
            />

            <LiveTranscript
              briefing={activeBriefing}
              activeSegmentIndex={player.activeSegmentIndex}
              isPlayingThisBriefing={player.briefingId === activeBriefing.id}
              onSelectSegment={(idx) => onPlayNative(activeBriefing, idx)}
              onSelectCitation={handleCitationJump}
            />

            <SourcesPanel
              sources={activeBriefing.sources}
              searchQueries={activeBriefing.searchQueries}
              highlightedIndex={highlightedSource}
              isDemo={activeBriefing.isDemo}
            />

            <FollowUpChat
              chat={activeBriefing.chat}
              hasApiKey={hasApiKey}
              isSending={isSendingChat}
              chatError={chatError}
              onSendQuestion={onSendChat}
              onOpenApiKeyModal={onOpenApiKeyModal}
            />
          </>
        ) : (
          !isGenerating && (
            <div className="card empty-state">
              <p className="hero-copy">
                {hasApiKey
                  ? 'Todavía no hay resumen guardado para este ángulo y duración. Pulsa "Actualizar" para consultarlo ahora con fuentes verificadas.'
                  : 'Conecta tu API Key gratuita de Google Gemini para generar este ángulo en vivo o cambia al ángulo con ejemplo guardado.'}
              </p>
              <button
                id="empty-generate-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!hasApiKey) {
                    onOpenApiKeyModal();
                  } else {
                    onRefreshCurrent();
                  }
                }}
              >
                {hasApiKey ? (
                  <>
                    <RefreshCw size={16} />
                    <span>Generar resumen ahora</span>
                  </>
                ) : (
                  <>
                    <KeyRound size={16} />
                    <span>Conectar API Key gratis</span>
                  </>
                )}
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}
