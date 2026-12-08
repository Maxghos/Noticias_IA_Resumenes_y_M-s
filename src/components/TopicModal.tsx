import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type {
  FreshnessWindow,
  Topic,
  TopicCategory,
  TopicTint,
} from '../types/models';
import { getCategoryLabel } from '../data/randomizer';
import { parseKeywordList } from '../services/newsQueryEngine';

interface TopicModalProps {
  isOpen: boolean;
  initialTopic?: Topic | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    subtitle: string;
    keywords: string[];
    excludeKeywords: string[];
    freshness: FreshnessWindow;
    verifiedOnly: boolean;
    category: TopicCategory;
    tint: TopicTint;
    pinned: boolean;
  }) => Promise<void>;
}

const CATEGORIES: TopicCategory[] = [
  'tech',
  'sports',
  'person',
  'economy',
  'science',
  'society',
  'general',
];

const FRESHNESS_OPTIONS: Array<{ id: FreshnessWindow; label: string }> = [
  { id: '24h', label: 'Últimas 24 h' },
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
];

const TINTS: Array<{ id: TopicTint; hex: string; label: string }> = [
  { id: 'indigo', hex: '#EEF0FF', label: 'Índigo' },
  { id: 'mint', hex: '#E7F8F0', label: 'Menta' },
  { id: 'sky', hex: '#E8F4FD', label: 'Cielo' },
  { id: 'peach', hex: '#FFF1E6', label: 'Durazno' },
  { id: 'rose', hex: '#FDECEF', label: 'Rosa' },
  { id: 'sand', hex: '#F6F3EA', label: 'Arena' },
];

export function TopicModal({
  isOpen,
  initialTopic,
  onClose,
  onSave,
}: TopicModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [excludeInput, setExcludeInput] = useState('');
  const [freshness, setFreshness] = useState<FreshnessWindow>('7d');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [category, setCategory] = useState<TopicCategory>('tech');
  const [tint, setTint] = useState<TopicTint>('indigo');
  const [pinned, setPinned] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(initialTopic?.title ?? '');
    setSubtitle(
      initialTopic?.keywords && initialTopic.keywords.length > 0
        ? initialTopic.keywords.join(', ')
        : (initialTopic?.subtitle ?? '')
    );
    setExcludeInput(initialTopic?.excludeKeywords?.join(', ') ?? '');
    setFreshness(initialTopic?.freshness ?? '7d');
    setVerifiedOnly(initialTopic?.verifiedOnly ?? false);
    setCategory(initialTopic?.category ?? 'tech');
    setTint(initialTopic?.tint ?? 'indigo');
    setPinned(initialTopic?.pinned ?? true);
  }, [isOpen, initialTopic]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const parsedKeywords = useMemo(() => parseKeywordList(subtitle), [subtitle]);
  const parsedExcludes = useMemo(
    () => parseKeywordList(excludeInput),
    [excludeInput]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    setSaving(true);
    try {
      await onSave({
        id: initialTopic?.id,
        title: cleanTitle,
        subtitle:
          parsedKeywords.length > 0
            ? parsedKeywords.join(', ')
            : subtitle.trim(),
        keywords: parsedKeywords,
        excludeKeywords: parsedExcludes,
        freshness,
        verifiedOnly,
        category,
        tint,
        pinned,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={initialTopic ? 'Editar tema' : 'Nuevo tema'}
      onClick={onClose}
    >
      <form
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="section-header">
          <h2 className="section-title" style={{ fontSize: '1.12rem' }}>
            {initialTopic ? 'Editar tema' : 'Seguir tema o persona'}
          </h2>
          <button
            id="topic-modal-close-btn"
            type="button"
            className="icon-btn"
            style={{ width: 36, height: 36 }}
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="topic-title-input">
            Tema principal, empresa o persona
          </label>
          <input
            id="topic-title-input"
            type="text"
            className="text-input text-input-rect"
            placeholder="Ej. Cristiano Ronaldo, Jensen Huang, IA en China..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="topic-subtitle-input">
            Alias y palabras clave (separadas por coma)
          </label>
          <input
            id="topic-subtitle-input"
            type="text"
            className="text-input text-input-rect"
            placeholder="Ej. CR7, Al-Nassr, fútbol (palabras como 'demás' se limpian)"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
          />
          {parsedKeywords.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
              {parsedKeywords.map((kw) => (
                <span key={kw} className="micro-badge">
                  #{kw}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="topic-exclude-input">
            Excluir ruido (opcional, separado por coma)
          </label>
          <input
            id="topic-exclude-input"
            type="text"
            className="text-input text-input-rect"
            placeholder="Ej. rumores, apuestas, farándula"
            value={excludeInput}
            onChange={(e) => setExcludeInput(e.target.value)}
          />
        </div>

        <div className="field-group">
          <span className="field-label">Actualidad preferida</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {FRESHNESS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip-btn ${freshness === opt.id ? 'is-active' : ''}`}
                style={{ minHeight: 34, fontSize: '0.78rem' }}
                onClick={() => setFreshness(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">Categoría (para enfoque y randomizador 🎲)</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip-btn ${category === cat ? 'is-active' : ''}`}
                style={{ minHeight: 34, fontSize: '0.78rem' }}
                onClick={() => setCategory(cat)}
              >
                {getCategoryLabel(cat)}
              </button>
            ))}
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">Color de tarjeta</span>
          <div className="tint-picker">
            {TINTS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tint-swatch ${tint === t.id ? 'is-selected' : ''}`}
                style={{ backgroundColor: t.hex }}
                onClick={() => setTint(t.id)}
                aria-label={t.label}
                title={t.label}
              />
            ))}
          </div>
        </div>

        <div className="toggle-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={17} color="var(--verified-ink)" />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                Priorizar medios verificados
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                Oculta clickbait y filtra redacciones periodísticas reconocidas
              </div>
            </div>
          </div>
          <button
            id="topic-verified-toggle"
            type="button"
            className={`switch-btn ${verifiedOnly ? 'is-on' : ''}`}
            onClick={() => setVerifiedOnly((v) => !v)}
            aria-pressed={verifiedOnly}
            aria-label="Priorizar medios verificados"
          >
            <span className="switch-thumb" />
          </button>
        </div>

        <div className="toggle-row" style={{ borderBottom: 'none', paddingTop: 4 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Fijar arriba en Inicio</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Aparece siempre al alcance del pulgar
            </div>
          </div>
          <button
            id="topic-pinned-toggle"
            type="button"
            className={`switch-btn ${pinned ? 'is-on' : ''}`}
            onClick={() => setPinned((p) => !p)}
            aria-pressed={pinned}
            aria-label="Fijar tema"
          >
            <span className="switch-thumb" />
          </button>
        </div>

        <button
          id="topic-save-btn"
          type="submit"
          className="btn btn-primary"
          disabled={saving || !title.trim()}
        >
          {saving ? 'Guardando...' : initialTopic ? 'Guardar cambios' : 'Agregar tema'}
        </button>
      </form>
    </div>
  );
}
