import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Loader2, Shield, X } from 'lucide-react';
import { geminiProvider } from '../services/ai/geminiProvider';

interface ApiKeyModalProps {
  isOpen: boolean;
  currentApiKey: string;
  onClose: () => void;
  onSaveKey: (apiKey: string, detectedModelId?: string) => void;
}

export function ApiKeyModal({
  isOpen,
  currentApiKey,
  onClose,
  onSaveKey,
}: ApiKeyModalProps) {
  const [keyInput, setKeyInput] = useState(currentApiKey);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setKeyInput(currentApiKey);
    setError(null);
    setSuccessMsg(null);
  }, [isOpen, currentApiKey]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleValidateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyInput.trim();
    if (!cleaned) {
      onSaveKey('');
      onClose();
      return;
    }
    setTesting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const models = await geminiProvider.listAvailableModels(cleaned);
      const preferred =
        models.find((m) => m.id === 'gemini-3.8-flash')?.id ??
        models.find((m) => m.id.includes('flash'))?.id ??
        models[0]?.id;
      setSuccessMsg(`Clave validada (${models.length} modelos disponibles).`);
      onSaveKey(cleaned, preferred);
      setTimeout(() => onClose(), 550);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo validar la API Key.'
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Conectar API Key gratuita de Gemini"
      onClick={onClose}
    >
      <form
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleValidateAndSave}
      >
        <div className="section-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={19} color="var(--accent)" />
            <h2 className="section-title" style={{ fontSize: '1.1rem' }}>
              Conectar Gemini gratis (BYOK)
            </h2>
          </div>
          <button
            id="apikey-modal-close-btn"
            type="button"
            className="icon-btn"
            style={{ width: 36, height: 36 }}
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="alert-box is-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
            <Shield size={16} />
            <span>100% privada en tu navegador</span>
          </div>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
            Tu clave solo se guarda en el almacenamiento local de este dispositivo y se envía directo a Google Gemini. Cero servidores intermedios y costo $0.
          </span>
        </div>

        <ol
          style={{
            margin: 0,
            paddingLeft: 20,
            fontSize: '0.84rem',
            color: 'var(--ink-secondary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <li>Abre Google AI Studio e inicia sesión con tu cuenta Google.</li>
          <li>Toca "Create API key" y copia la clave generada.</li>
          <li>Pégala abajo y pulsa "Probar y guardar".</li>
        </ol>

        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-soft"
          style={{ minHeight: 40 }}
        >
          <span>Obtener clave gratis en Google AI Studio</span>
          <ExternalLink size={15} />
        </a>

        <div className="field-group">
          <label className="field-label" htmlFor="byok-key-input">
            API Key de Google Gemini
          </label>
          <input
            id="byok-key-input"
            type="password"
            className="text-input text-input-rect"
            placeholder="AIzaSy..."
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            autoComplete="off"
          />
        </div>

        {error && <div className="alert-box is-error">{error}</div>}
        {successMsg && (
          <div
            className="alert-box"
            style={{
              background: 'var(--verified-bg)',
              color: 'var(--verified-ink)',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <CheckCircle2 size={16} />
            <span>{successMsg}</span>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            id="byok-save-raw-btn"
            type="button"
            className="btn btn-soft"
            style={{ flex: 1 }}
            onClick={() => {
              onSaveKey(keyInput.trim());
              onClose();
            }}
          >
            Guardar sin probar
          </button>
          <button
            id="byok-test-save-btn"
            type="submit"
            className="btn btn-primary"
            style={{ flex: 1.4 }}
            disabled={testing}
          >
            {testing ? <Loader2 size={16} /> : null}
            <span>{testing ? 'Validando...' : 'Probar y guardar'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
