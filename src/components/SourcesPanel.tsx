import { useState } from 'react';
import { BookOpen, Check, ChevronDown, ChevronUp, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import type { VerifiedSource } from '../types/models';
import { formatAllApa7 } from '../services/citations';

interface SourcesPanelProps {
  sources: VerifiedSource[];
  searchQueries: string[];
  highlightedIndex: number | null;
  isDemo?: boolean;
}

export function SourcesPanel({
  sources,
  searchQueries,
  highlightedIndex,
  isDemo,
}: SourcesPanelProps) {
  const [showApa, setShowApa] = useState(true);
  const [copied, setCopied] = useState(false);

  const handleCopyApa = async () => {
    const text = formatAllApa7(sources);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <section className="sources-card" id="sources-panel" aria-label="Fuentes verificadas y citas APA 7">
      <div className="section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} color="var(--verified-ink)" />
          <h3 className="section-title">Fuentes verificadas ({sources.length})</h3>
        </div>
        {sources.length > 0 && (
          <button
            id="copy-apa7-btn"
            type="button"
            className="chip-btn is-accent-soft"
            style={{ minHeight: 34, padding: '4px 11px', fontSize: '0.78rem' }}
            onClick={handleCopyApa}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copiado APA 7' : 'Copiar APA 7'}</span>
          </button>
        )}
      </div>

      {sources.length === 0 ? (
        <p className="hero-copy">
          Este resumen no devolvió enlaces externos directos (consulta sin búsqueda web o respuesta conceptual).
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sources.map((src) => (
              <a
                key={src.id}
                id={`source-card-${src.index}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`source-item ${highlightedIndex === src.index ? 'is-highlighted' : ''}`}
              >
                <span className="source-num">{src.index}</span>
                <div className="source-body">
                  <div className="source-publisher">
                    {src.publisher}
                    {isDemo ? ' · Enlace de referencia' : ''}
                  </div>
                  <div className="source-title">{src.title}</div>
                  <div className="source-domain">{src.domain}</div>
                </div>
                <ExternalLink size={16} color="var(--ink-muted)" style={{ flexShrink: 0, marginTop: 4 }} />
              </a>
            ))}
          </div>

          <button
            id="toggle-apa7-btn"
            type="button"
            className="btn btn-soft"
            style={{ minHeight: 40, borderRadius: 14, justifyContent: 'space-between', padding: '0 12px' }}
            onClick={() => setShowApa((v) => !v)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.84rem' }}>
              <BookOpen size={15} />
              <span>Referencias en formato APA 7 (0 tokens)</span>
            </span>
            {showApa ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showApa && (
            <div className="apa-box">
              {[...sources]
                .sort((a, b) => a.apa7.localeCompare(b.apa7, 'es'))
                .map((src) => (
                  <p key={`apa-${src.id}`} className="apa-entry">
                    {src.apa7}
                  </p>
                ))}
            </div>
          )}
        </>
      )}

      {searchQueries.length > 0 && (
        <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
          Búsquedas ejecutadas: {searchQueries.join(' · ')}
        </div>
      )}
    </section>
  );
}
