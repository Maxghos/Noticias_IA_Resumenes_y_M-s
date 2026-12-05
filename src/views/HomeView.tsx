import { Clock, Download, KeyRound, Pin, Plus, Shuffle, Sparkles, Zap } from 'lucide-react';
import type { BriefingAngleId, Topic, UsageStats } from '../types/models';
import { getCategoryLabel } from '../data/randomizer';
import { formatRelativeDays } from '../utils/time';

interface HomeViewProps {
  topics: Topic[];
  hasApiKey: boolean;
  usageStats: UsageStats;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onOpenApiKeyModal: () => void;
  onOpenNewTopic: () => void;
  onSelectTopic: (topic: Topic) => void;
  onQuickAngle: (topic: Topic, angleId: BriefingAngleId) => void;
  onTogglePin: (topic: Topic) => void;
}

export function HomeView({
  topics,
  hasApiKey,
  usageStats,
  canInstallPwa,
  onInstallPwa,
  onOpenApiKeyModal,
  onOpenNewTopic,
  onSelectTopic,
  onQuickAngle,
  onTogglePin,
}: HomeViewProps) {
  const pinnedTopics = topics.filter((t) => t.pinned);
  const otherTopics = topics.filter((t) => !t.pinned);
  const todayTokens = usageStats.todayInputTokens + usageStats.todayOutputTokens;

  const renderTopicCard = (topic: Topic) => (
    <article key={topic.id} className="topic-card">
      <div className="topic-meta-row">
        <span className={`topic-pill tint-${topic.tint}`}>
          {getCategoryLabel(topic.category)}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="time-chip">
            <Clock size={12} />
            <span>{formatRelativeDays(topic.lastCheckedAt)}</span>
          </span>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 32, height: 32, borderRadius: 10 }}
            onClick={() => onTogglePin(topic)}
            aria-label={topic.pinned ? 'Desfijar tema' : 'Fijar tema'}
            title={topic.pinned ? 'Desfijar de arriba' : 'Fijar arriba'}
          >
            <Pin
              size={14}
              color={topic.pinned ? 'var(--accent)' : 'var(--ink-muted)'}
              fill={topic.pinned ? 'var(--accent)' : 'none'}
            />
          </button>
        </div>
      </div>

      <button
        id={`open-topic-${topic.id}`}
        type="button"
        className="topic-card-main"
        onClick={() => onSelectTopic(topic)}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="topic-title">{topic.title}</h3>
          {topic.subtitle && <p className="topic-sub">{topic.subtitle}</p>}
        </div>
      </button>

      <div className="topic-quick-actions">
        <button
          id={`quick-tldr-${topic.id}`}
          type="button"
          className="chip-btn is-accent-soft"
          onClick={() => onQuickAngle(topic, 'tldr')}
        >
          <Zap size={14} />
          <span>Al grano</span>
        </button>

        <button
          id={`quick-effects-${topic.id}`}
          type="button"
          className="chip-btn"
          onClick={() => onQuickAngle(topic, 'effects')}
        >
          <span>💥 Qué efectos</span>
        </button>

        <button
          id={`quick-random-${topic.id}`}
          type="button"
          className="chip-btn"
          onClick={() => onQuickAngle(topic, 'random')}
        >
          <Shuffle size={14} />
          <span>Sorpréndeme</span>
        </button>
      </div>
    </article>
  );

  return (
    <div className="page-content">
      {!hasApiKey ? (
        <section className="hero-banner" aria-label="Configuración inicial BYOK">
          <div className="hero-top">
            <div>
              <span className="hero-badge">
                <Sparkles size={13} />
                <span>Modo demo activo · $0 pesos</span>
              </span>
              <h2 className="hero-title">
                Escucha lo importante sin ruido de redes
              </h2>
            </div>
          </div>
          <p className="hero-copy">
            Ya puedes probar el reproductor y la transcripción en vivo en{' '}
            <strong>Jensen Huang y Nvidia</strong> o{' '}
            <strong>IA en China</strong>. Para noticias reales de hoy con fuentes
            APA 7, conecta tu clave gratuita de Gemini.
          </p>
          <div className="hero-actions">
            <button
              id="home-connect-key-btn"
              type="button"
              className="btn btn-primary"
              onClick={onOpenApiKeyModal}
            >
              <KeyRound size={16} />
              <span>Conectar API Key gratis</span>
            </button>
            <button
              id="home-add-topic-hero-btn"
              type="button"
              className="btn btn-soft"
              onClick={onOpenNewTopic}
            >
              <Plus size={16} />
              <span>Nuevo tema</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="card" style={{ padding: '12px 16px' }}>
          <div className="topic-meta-row">
            <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
              Consumo de hoy
            </span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.78rem',
                color: 'var(--ink-secondary)',
              }}
            >
              {usageStats.todayCalls} consultas · {todayTokens} tok ·{' '}
              {usageStats.todayCacheHits} caché
            </span>
          </div>
        </section>
      )}

      {canInstallPwa && (
        <button
          id="home-install-pwa-btn"
          type="button"
          className="card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            textAlign: 'left',
          }}
          onClick={onInstallPwa}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
              Instalar QuickNewsNow en Android
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              Úsala a pantalla completa desde tu inicio como app nativa
            </div>
          </div>
          <span className="icon-btn is-primary" aria-hidden="true">
            <Download size={18} />
          </span>
        </button>
      )}

      <div className="section-header">
        <h2 className="section-title">
          Temas fijados ({pinnedTopics.length})
        </h2>
        <button
          id="home-new-topic-btn"
          type="button"
          className="chip-btn is-accent-soft"
          style={{ minHeight: 36 }}
          onClick={onOpenNewTopic}
        >
          <Plus size={15} />
          <span>Nuevo tema</span>
        </button>
      </div>

      {topics.length === 0 ? (
        <div className="card empty-state">
          <p className="hero-copy">
            Aún no sigues ningún tema o personaje. Agrega el primero para recibir
            resúmenes de 1 toque.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenNewTopic}
          >
            <Plus size={16} />
            <span>Agregar primer tema</span>
          </button>
        </div>
      ) : (
        <>
          <div className="topic-list">
            {pinnedTopics.map(renderTopicCard)}
          </div>

          {otherTopics.length > 0 && (
            <>
              <div className="section-header" style={{ marginTop: 4 }}>
                <h2 className="section-title">
                  Más temas ({otherTopics.length})
                </h2>
              </div>
              <div className="topic-list">
                {otherTopics.map(renderTopicCard)}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
