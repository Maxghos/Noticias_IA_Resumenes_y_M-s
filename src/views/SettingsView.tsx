import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSettings, ModelOption, NewsSearchMode } from '../types/models';
import {
  GEMINI_TTS_MODELS,
  GEMINI_TTS_VOICES,
  PRESET_GEMINI_MODELS,
  geminiProvider,
} from '../services/ai/geminiProvider';

interface SettingsViewProps {
  settings: AppSettings;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenApiKeyModal: () => void;
  onClearApiKey: () => void;
  onResetUsage: () => void;
  onClearAudioCache: () => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (jsonText: string) => Promise<{ topicsCount: number; briefingsCount: number }>;
}

export function SettingsView({
  settings,
  canInstallPwa,
  onInstallPwa,
  onUpdateSettings,
  onOpenApiKeyModal,
  onClearApiKey,
  onResetUsage,
  onClearAudioCache,
  onExportBackup,
  onImportBackup,
}: SettingsViewProps) {
  const [models, setModels] = useState<ModelOption[]>(PRESET_GEMINI_MODELS);
  const [detecting, setDetecting] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [spanishVoices, setSpanishVoices] = useState<SpeechSynthesisVoice[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      const es = all.filter((v) => v.lang.toLowerCase().startsWith('es'));
      setSpanishVoices(es);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const handleDetectModels = async () => {
    if (!settings.apiKey.trim()) {
      onOpenApiKeyModal();
      return;
    }
    setDetecting(true);
    setStatusMessage(null);
    setProbeResult(null);
    try {
      const detected = await geminiProvider.listAvailableModels(settings.apiKey);
      const mergedMap = new Map<string, ModelOption>();
      PRESET_GEMINI_MODELS.forEach((m) => mergedMap.set(m.id, m));
      detected.forEach((m) => mergedMap.set(m.id, m));
      setModels(Array.from(mergedMap.values()));
      setStatusMessage(`Se detectaron ${detected.length} modelos de texto compatibles en tu cuenta.`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'No se pudieron listar modelos.'
      );
    } finally {
      setDetecting(false);
    }
  };

  const handleProbeModel = async () => {
    if (!settings.apiKey.trim()) {
      onOpenApiKeyModal();
      return;
    }
    setProbing(true);
    setProbeResult(null);
    try {
      const res = await geminiProvider.probeModel(settings.apiKey, settings.modelId);
      setProbeResult({ ok: res.ok, detail: res.detail });
    } finally {
      setProbing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await onImportBackup(text);
      setStatusMessage(
        `Respaldo importado: ${res.topicsCount} temas y ${res.briefingsCount} resúmenes.`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Error al importar el archivo.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const maskedKey = settings.apiKey
    ? `${settings.apiKey.slice(0, 6)}••••••${settings.apiKey.slice(-4)}`
    : 'Sin conectar';

  const todayTokens =
    settings.usageStats.todayInputTokens + settings.usageStats.todayOutputTokens;
  const totalTokens =
    settings.usageStats.totalInputTokens + settings.usageStats.totalOutputTokens;

  return (
    <div className="page-content">
      <h2 className="section-title" style={{ fontSize: '1.15rem' }}>
        Ajustes y ahorro de tokens
      </h2>

      {statusMessage && <div className="alert-box is-info">{statusMessage}</div>}

      {/* BYOK Key Card */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={18} color="var(--accent)" />
            <h3 className="section-title">API Key de Google Gemini</h3>
          </div>
          <span
            className={`micro-badge ${settings.apiKey ? 'is-verified' : 'is-warn'}`}
          >
            {settings.apiKey ? 'Conectada' : 'Pendiente'}
          </span>
        </div>

        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.84rem',
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--bg-surface-soft)',
          }}
        >
          {maskedKey}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="settings-edit-key-btn"
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, minHeight: 40 }}
            onClick={onOpenApiKeyModal}
          >
            {settings.apiKey ? 'Cambiar clave' : 'Conectar clave gratis'}
          </button>
          {settings.apiKey && (
            <button
              id="settings-clear-key-btn"
              type="button"
              className="btn btn-danger-soft"
              style={{ minHeight: 40 }}
              onClick={onClearApiKey}
            >
              Borrar
            </button>
          )}
        </div>
      </section>

      {/* Model & Search Quota Controls */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-header" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cpu size={18} color="var(--accent)" />
            <h3 className="section-title">Modelo de IA y búsqueda</h3>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              id="settings-probe-model-btn"
              type="button"
              className="chip-btn is-accent-soft"
              style={{ minHeight: 34, fontSize: '0.76rem' }}
              onClick={handleProbeModel}
              disabled={probing}
            >
              {probing ? <Loader2 size={13} /> : <Activity size={13} />}
              <span>Probar cuota</span>
            </button>
            <button
              id="settings-detect-models-btn"
              type="button"
              className="chip-btn"
              style={{ minHeight: 34, fontSize: '0.76rem' }}
              onClick={handleDetectModels}
              disabled={detecting}
            >
              {detecting ? <Loader2 size={13} /> : <RefreshCw size={13} />}
              <span>Detectar (0 tok)</span>
            </button>
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="settings-model-select">
            Modelo para resúmenes y chat
          </label>
          <select
            id="settings-model-select"
            className="text-input text-input-rect"
            value={settings.modelId}
            onChange={(e) => {
              setProbeResult(null);
              onUpdateSettings({ modelId: e.target.value });
            }}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.id})
              </option>
            ))}
          </select>
        </div>

        {probeResult && (
          <div
            className={`alert-box ${probeResult.ok ? 'is-info' : 'is-error'}`}
            style={{ fontSize: '0.8rem', wordBreak: 'break-word' }}
          >
            {probeResult.detail}
          </div>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor="settings-search-mode-select">
            Fuente de búsqueda de noticias
          </label>
          <select
            id="settings-search-mode-select"
            className="text-input text-input-rect"
            value={settings.searchMode}
            onChange={(e) =>
              onUpdateSettings({ searchMode: e.target.value as NewsSearchMode })
            }
          >
            <option value="auto_free">
              Auto gratis: Enfocado en la noticia del feed (0 tok búsqueda)
            </option>
            <option value="gdelt">
              Solo medios / feed en vivo (máximo ahorro en Free Tier)
            </option>
            <option value="google_grounding">
              Google Search Grounding directo (requiere cuota Google)
            </option>
          </select>
          <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
            Tip Free Tier: usar <strong>Flash-Lite</strong> +{' '}
            <strong>Auto gratis (noticia del feed)</strong> evita el límite 0 de búsqueda en cuentas nuevas sin tarjeta.
          </span>
        </div>

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
              Búsqueda de noticias en vivo
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Trae titulares recientes y enlaces reales para citas APA 7
            </div>
          </div>
          <button
            id="settings-web-search-toggle"
            type="button"
            className={`switch-btn ${settings.useWebSearch ? 'is-on' : ''}`}
            onClick={() => onUpdateSettings({ useWebSearch: !settings.useWebSearch })}
            aria-pressed={settings.useWebSearch}
            aria-label="Activar búsqueda en vivo"
          >
            <span className="switch-thumb" />
          </button>
        </div>

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
              Tema de interfaz
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              {settings.theme === 'light' ? 'Modo claro editorial' : 'Modo oscuro suave'}
            </div>
          </div>
          <button
            id="settings-theme-toggle"
            type="button"
            className="chip-btn"
            onClick={() =>
              onUpdateSettings({
                theme: settings.theme === 'light' ? 'dark' : 'light',
              })
            }
          >
            {settings.theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            <span>{settings.theme === 'light' ? 'Oscuro' : 'Claro'}</span>
          </button>
        </div>
      </section>

      {/* Voice & Audio Settings */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 className="section-title">Voz y audio en Android</h3>

        <div className="field-group">
          <label className="field-label" htmlFor="settings-native-voice-select">
            Voz nativa del teléfono (0 tokens)
          </label>
          <select
            id="settings-native-voice-select"
            className="text-input text-input-rect"
            value={settings.nativeVoiceURI}
            onChange={(e) => onUpdateSettings({ nativeVoiceURI: e.target.value })}
          >
            <option value="">Automática (mejor voz en español)</option>
            {spanishVoices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="settings-tts-model-select">
            Modelo para Nota de voz HD (pantalla bloqueada)
          </label>
          <select
            id="settings-tts-model-select"
            className="text-input text-input-rect"
            value={settings.ttsModelId}
            onChange={(e) => onUpdateSettings({ ttsModelId: e.target.value })}
          >
            {GEMINI_TTS_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="settings-tts-voice-select">
            Locutor para Nota de voz HD
          </label>
          <select
            id="settings-tts-voice-select"
            className="text-input text-input-rect"
            value={settings.ttsVoice}
            onChange={(e) => onUpdateSettings({ ttsVoice: e.target.value })}
          >
            {GEMINI_TTS_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Token Telemetry */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-header">
          <h3 className="section-title">Medidor de consumo</h3>
          <button
            id="settings-reset-stats-btn"
            type="button"
            className="btn-ghost"
            style={{ fontSize: '0.78rem' }}
            onClick={onResetUsage}
          >
            Reiniciar
          </button>
        </div>

        <div className="stat-grid">
          <div className="stat-box">
            <span className="stat-val">{settings.usageStats.todayCalls}</span>
            <span className="stat-lbl">Llamadas IA hoy</span>
          </div>
          <div className="stat-box">
            <span className="stat-val">{todayTokens}</span>
            <span className="stat-lbl">Tokens hoy</span>
          </div>
          <div className="stat-box">
            <span className="stat-val">{settings.usageStats.todayCacheHits}</span>
            <span className="stat-lbl">Aciertos caché (0 tok)</span>
          </div>
          <div className="stat-box">
            <span className="stat-val">{totalTokens}</span>
            <span className="stat-lbl">Tokens acumulados</span>
          </div>
        </div>
      </section>

      {/* Backup & Storage */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 className="section-title">Respaldo y almacenamiento local</h3>
        <p className="hero-copy" style={{ fontSize: '0.82rem' }}>
          El respaldo exporta tus temas y resúmenes en JSON. Tu API Key nunca se incluye por seguridad.
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="settings-export-btn"
            type="button"
            className="btn btn-soft"
            style={{ flex: 1, minHeight: 40 }}
            onClick={onExportBackup}
          >
            <Download size={15} />
            <span>Exportar JSON</span>
          </button>

          <button
            id="settings-import-btn"
            type="button"
            className="btn btn-soft"
            style={{ flex: 1, minHeight: 40 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            <span>Importar JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
        </div>

        <button
          id="settings-clear-audio-btn"
          type="button"
          className="btn btn-danger-soft"
          style={{ minHeight: 40 }}
          onClick={async () => {
            await onClearAudioCache();
            setStatusMessage('Caché de notas de voz HD limpiada.');
          }}
        >
          <Trash2 size={15} />
          <span>Limpiar caché de audios HD</span>
        </button>

        {canInstallPwa && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 42 }}
            onClick={onInstallPwa}
          >
            <Download size={16} />
            <span>Instalar app en pantalla de inicio</span>
          </button>
        )}
      </section>
    </div>
  );
}
