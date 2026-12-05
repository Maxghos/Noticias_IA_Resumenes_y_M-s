import { useEffect, useRef } from 'react';
import { CheckCircle2, Clock, Sparkles } from 'lucide-react';
import type { Briefing } from '../types/models';

interface LiveTranscriptProps {
  briefing: Briefing;
  activeSegmentIndex: number;
  isPlayingThisBriefing: boolean;
  onSelectSegment: (index: number) => void;
  onSelectCitation: (citationIndex: number) => void;
}

export function LiveTranscript({
  briefing,
  activeSegmentIndex,
  isPlayingThisBriefing,
  onSelectSegment,
  onSelectCitation,
}: LiveTranscriptProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isPlayingThisBriefing && activeSegmentIndex >= 0 && activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [activeSegmentIndex, isPlayingThisBriefing]);

  return (
    <section className="transcript-card" aria-label="Transcripción en vivo">
      <div className="briefing-badges">
        <span className="micro-badge">{briefing.angleLabel}</span>
        <span className="micro-badge">
          <Clock size={12} />
          <span>{briefing.dateWindowLabel}</span>
        </span>
        {briefing.id.startsWith('direct-') ? (
          <span className="micro-badge is-verified">
            <Sparkles size={12} />
            <span>Lectura directa de la noticia (0 tok)</span>
          </span>
        ) : briefing.isDemo ? (
          <span className="micro-badge is-warn">
            <Sparkles size={12} />
            <span>Ejemplo local (0 tok)</span>
          </span>
        ) : briefing.verifiedWithSearch ? (
          <span className="micro-badge is-verified">
            <CheckCircle2 size={12} />
            <span>
              {briefing.sourceProvider === 'article'
                ? 'Enfocado en esta noticia [1]'
                : briefing.sourceProvider === 'gdelt'
                  ? 'Verificado vía GDELT (0 tok búsqueda)'
                  : 'Verificado con Google Search'}
            </span>
          </span>
        ) : (
          <span className="micro-badge is-warn">Sin búsqueda web</span>
        )}
      </div>

      <h2 className="briefing-headline">{briefing.headline}</h2>

      <div className="transcript-list">
        {briefing.segments.map((segment, index) => {
          const isActive = isPlayingThisBriefing && activeSegmentIndex === index;
          return (
            <button
              key={segment.id}
              ref={isActive ? activeRef : null}
              id={`transcript-seg-${index}`}
              type="button"
              className={`transcript-line ${isActive ? 'is-active' : ''}`}
              onClick={() => onSelectSegment(index)}
            >
              <span>{segment.text}</span>
              {segment.citationIndices.map((citIdx) => (
                <span
                  key={citIdx}
                  className="citation-badge"
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCitation(citIdx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.stopPropagation();
                      e.preventDefault();
                      onSelectCitation(citIdx);
                    }
                  }}
                  title={`Ver fuente ${citIdx}`}
                >
                  [{citIdx}]
                </span>
              ))}
            </button>
          );
        })}
      </div>

      {briefing.inputTokens + briefing.outputTokens > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.74rem',
            color: 'var(--ink-muted)',
            fontFamily: 'var(--font-mono)',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 10,
          }}
        >
          <span>{briefing.modelUsed}</span>
          <span>
            {briefing.inputTokens + briefing.outputTokens} tokens totales
          </span>
        </div>
      )}
    </section>
  );
}
