import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Topic, TopicCategory, TopicTint } from '../types/models';
import { getCategoryLabel } from '../data/randomizer';

interface TopicModalProps {
  isOpen: boolean;
  initialTopic?: Topic | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    subtitle: string;
    category: TopicCategory;
    tint: TopicTint;
    pinned: boolean;
  }) => Promise<void>;
  onDelete?: (topicId: string) => Promise<void>;
}

const CATEGORIES: TopicCategory[] = [
  'tech',
  'person',
  'economy',
  'science',
  'society',
  'general',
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
  onDelete,
}: TopicModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<TopicCategory>('tech');
  const [tint, setTint] = useState<TopicTint>('indigo');
  const [pinned, setPinned] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(initialTopic?.title ?? '');
    setSubtitle(initialTopic?.subtitle ?? '');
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
        subtitle: subtitle.trim(),
        category,
        tint,
        pinned,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialTopic || !onDelete || saving) return;
    setSaving(true);
    try {
      await onDelete(initialTopic.id);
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
            Tema, empresa o persona
          </label>
          <input
            id="topic-title-input"
            type="text"
            className="text-input text-input-rect"
            placeholder="Ej. Jensen Huang, IA en China, Copa Libertadores..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="topic-subtitle-input">
            Enfoque opcional (ayuda a filtrar ruido)
          </label>
          <input
            id="topic-subtitle-input"
            type="text"
            className="text-input text-input-rect"
            placeholder="Ej. Chips, lanzamientos y competencia"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
          />
        </div>

        <div className="field-group">
          <span className="field-label">Categoría (para el randomizador 🎲)</span>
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

        <div className="toggle-row" style={{ borderBottom: 'none', paddingTop: 4 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Fijar arriba en Noticias</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Aparece en la barra rápida de filtros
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

        <div style={{ display: 'flex', gap: 8 }}>
          {initialTopic && onDelete && (
            <button
              id="topic-delete-btn"
              type="button"
              className="btn btn-danger-soft"
              style={{ flexShrink: 0 }}
              disabled={saving}
              onClick={handleDelete}
            >
              Eliminar
            </button>
          )}
          <button
            id="topic-save-btn"
            type="submit"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={saving || !title.trim()}
          >
            {saving ? 'Guardando...' : initialTopic ? 'Guardar cambios' : 'Agregar tema'}
          </button>
        </div>
      </form>
    </div>
  );
}
