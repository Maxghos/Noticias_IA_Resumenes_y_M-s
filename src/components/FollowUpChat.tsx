import { useState } from 'react';
import { Globe, Loader2, MessageCircle, Send } from 'lucide-react';
import type { ChatTurn } from '../types/models';

interface FollowUpChatProps {
  chat: ChatTurn[];
  hasApiKey: boolean;
  isSending: boolean;
  chatError: string | null;
  onSendQuestion: (question: string, useWebSearch: boolean) => Promise<void>;
  onOpenApiKeyModal: () => void;
}

const STARTER_FOLLOWUPS = [
  'Explícamelo más simple',
  '¿Qué vigilar en los próximos días?',
  '¿Cómo me afecta en la práctica?',
];

export function FollowUpChat({
  chat,
  hasApiKey,
  isSending,
  chatError,
  onSendQuestion,
  onOpenApiKeyModal,
}: FollowUpChatProps) {
  const [question, setQuestion] = useState('');
  const [useWeb, setUseWeb] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isSending) return;
    if (!hasApiKey) {
      onOpenApiKeyModal();
      return;
    }
    setQuestion('');
    await onSendQuestion(trimmed, useWeb);
  };

  return (
    <section className="chat-card" aria-label="Mini chat contextual">
      <div className="section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageCircle size={18} color="var(--accent)" />
          <h3 className="section-title">Pregunta puntual sobre esta noticia</h3>
        </div>
        <button
          id="chat-web-toggle-btn"
          type="button"
          className={`chip-btn ${useWeb ? 'is-active' : ''}`}
          style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.74rem' }}
          onClick={() => setUseWeb((v) => !v)}
          title="Apagado responde solo usando este resumen y sus fuentes citadas"
        >
          <Globe size={13} />
          <span>{useWeb ? 'Web ON' : 'Solo esta noticia'}</span>
        </button>
      </div>

      <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
        {useWeb
          ? 'Intentará buscar en la web si tu clave gratuita tiene cuota de búsqueda.'
          : 'Responde únicamente con los hechos y fuentes de esta noticia (sin memoria externa).'}
      </p>

      <div className="chip-scroll">
        {STARTER_FOLLOWUPS.map((chip, idx) => (
          <button
            key={chip}
            id={`chat-starter-chip-${idx}`}
            type="button"
            className="chip-btn"
            style={{ minHeight: 34, fontSize: '0.78rem' }}
            disabled={isSending}
            onClick={() => {
              if (!hasApiKey) {
                onOpenApiKeyModal();
                return;
              }
              void onSendQuestion(chip, useWeb);
            }}
          >
            {chip}
          </button>
        ))}
      </div>

      {chat.length > 0 && (
        <div className="chat-messages">
          {chat.map((turn) => (
            <div
              key={turn.id}
              className={`chat-bubble ${turn.role === 'user' ? 'is-user' : 'is-assistant'}`}
            >
              <div>{turn.text}</div>
              {turn.role === 'assistant' && turn.sources && turn.sources.length > 0 && (
                <div style={{ marginTop: 6, fontSize: '0.74rem', opacity: 0.85 }}>
                  Fuentes:{' '}
                  {turn.sources.map((s) => (
                    <a
                      key={s.id}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ textDecoration: 'underline', marginRight: 6 }}
                    >
                      [{s.index}] {s.publisher}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {chatError && (
        <div className="alert-box is-error" role="alert" style={{ fontSize: '0.82rem' }}>
          {chatError}
        </div>
      )}

      <form className="chat-input-row" onSubmit={handleSubmit}>
        <input
          id="chat-question-input"
          type="text"
          className="text-input"
          placeholder={
            hasApiKey
              ? 'Escribe una duda puntual sobre esta noticia...'
              : 'Conecta tu API Key para preguntar en vivo...'
          }
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isSending}
        />
        <button
          id="chat-send-btn"
          type="submit"
          className="icon-btn is-primary"
          disabled={isSending || !question.trim()}
          aria-label="Enviar pregunta"
        >
          {isSending ? <Loader2 size={18} /> : <Send size={18} />}
        </button>
      </form>
    </section>
  );
}
