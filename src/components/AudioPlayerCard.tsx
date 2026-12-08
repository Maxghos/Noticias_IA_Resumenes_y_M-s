import { Loader2, Pause, Play, SkipBack, SkipForward, Sparkles, Volume2 } from 'lucide-react';
import type { AudioEngineMode, Briefing } from '../types/models';
import { audioController, type AudioPlayerState } from '../services/audio/audioController';
import { formatClock } from '../utils/time';

interface AudioPlayerCardProps {
  briefing: Briefing;
  player: AudioPlayerState;
  hasApiKey: boolean;
  defaultRate: number;
  onPlayNative: () => void;
  onPlayHd: () => void;
  onChangeRate: (rate: number) => void;
}

const WAVE_HEIGHTS = [
  32, 54, 76, 44, 88, 62, 95, 48, 70, 84, 40, 64, 92, 56, 74, 46, 86, 60, 78, 50,
  90, 66, 42, 72, 82, 52, 68, 40,
];

const RATES = [1, 1.25, 1.5, 1.75, 2, 0.85];

export function AudioPlayerCard({
  briefing,
  player,
  hasApiKey,
  defaultRate,
  onPlayNative,
  onPlayHd,
  onChangeRate,
}: AudioPlayerCardProps) {
  const isThisBriefing = player.briefingId === briefing.id;
  const activeMode: AudioEngineMode = isThisBriefing ? player.mode : 'native';
  const isPlaying = isThisBriefing && player.isPlaying;
  const isLoadingHd = isThisBriefing && player.isLoadingHd;
  const currentRate = isThisBriefing ? player.rate : defaultRate;
  const progress = isThisBriefing ? player.progress : 0;
  const segCount = briefing.segments.length;
  const activeSeg = isThisBriefing && player.activeSegmentIndex >= 0
    ? player.activeSegmentIndex + 1
    : 0;

  const handleTogglePlay = () => {
    if (isThisBriefing && isPlaying) {
      audioController.pause();
      return;
    }
    if (isThisBriefing && player.isPaused) {
      audioController.resume();
      return;
    }
    onPlayNative();
  };

  const handleCycleRate = () => {
    const idx = RATES.indexOf(currentRate);
    const next = RATES[(idx + 1) % RATES.length];
    onChangeRate(next);
  };

  const handleScrub = (barIndex: number) => {
    if (!isThisBriefing) return;
    const ratio = barIndex / Math.max(1, WAVE_HEIGHTS.length - 1);
    audioController.seekToRatio(ratio);
  };

  return (
    <section className="audio-card" aria-label="Reproductor de nota de voz">
      <div className="audio-engine-row">
        <div className="engine-tabs" role="tablist" aria-label="Motor de voz">
          <button
            id="audio-mode-native-btn"
            type="button"
            role="tab"
            aria-selected={activeMode === 'native'}
            className={`engine-tab ${activeMode === 'native' ? 'is-active' : ''}`}
            onClick={onPlayNative}
          >
            <Volume2 size={14} />
            <span>Voz celular · 0 tok</span>
          </button>

          <button
            id="audio-mode-hd-btn"
            type="button"
            role="tab"
            aria-selected={activeMode === 'gemini_tts'}
            className={`engine-tab ${activeMode === 'gemini_tts' ? 'is-active' : ''}`}
            onClick={onPlayHd}
            disabled={isLoadingHd}
            title={
              briefing.hasHdAudio
                ? 'Reproducir nota HD desde caché offline (0 tokens)'
                : hasApiKey
                  ? 'Generar nota de voz HD (funciona con pantalla bloqueada)'
                  : 'Conecta tu API Key para generar audio HD'
            }
          >
            {isLoadingHd ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Sparkles size={14} />
            )}
            <span>{briefing.hasHdAudio ? 'Audio HD · Caché' : 'Audio HD · Bloqueo'}</span>
          </button>
        </div>

        <button
          id="audio-speed-btn"
          type="button"
          className="audio-speed-btn"
          onClick={handleCycleRate}
          aria-label="Cambiar velocidad de reproducción"
        >
          {currentRate}x
        </button>
      </div>

      <div className="audio-wave-wrap">
        <div
          className="audio-scrubber"
          data-horizontal-scroll="true"
          role="slider"
          aria-label="Progreso de lectura"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          tabIndex={0}
        >
          {WAVE_HEIGHTS.map((h, i) => {
            const barRatio = i / Math.max(1, WAVE_HEIGHTS.length - 1);
            const played = isThisBriefing && barRatio <= progress;
            return (
              <button
                key={i}
                type="button"
                className={`wave-bar ${played ? 'is-played' : ''}`}
                style={{ height: `${Math.round((h / 100) * 32)}px` }}
                onClick={() => handleScrub(i)}
                aria-label={`Ir al ${Math.round(barRatio * 100)}%`}
              />
            );
          })}
        </div>

        <div className="audio-time-row">
          <span>
            {activeMode === 'gemini_tts' && isThisBriefing && player.duration > 0
              ? formatClock(player.currentTime)
              : activeSeg > 0
                ? `Frase ${activeSeg} de ${segCount}`
                : `${segCount} frases listas`}
          </span>
          <span>
            {activeMode === 'gemini_tts' && isThisBriefing && player.duration > 0
              ? formatClock(player.duration)
              : briefing.length === 'short'
                ? '~45 s'
                : '~2 min'}
          </span>
        </div>
      </div>

      <div className="audio-controls-row">
        <button
          id="audio-prev-btn"
          type="button"
          className="audio-skip-btn"
          onClick={() => {
            if (isThisBriefing) audioController.prevSegment();
          }}
          disabled={!isThisBriefing}
          aria-label="Frase anterior"
        >
          <SkipBack size={18} />
        </button>

        <button
          id="audio-play-btn"
          type="button"
          className="audio-play-btn"
          onClick={handleTogglePlay}
          disabled={isLoadingHd}
          aria-label={isPlaying ? 'Pausar lectura' : 'Escuchar resumen'}
        >
          {isLoadingHd ? (
            <Loader2 size={24} />
          ) : isPlaying ? (
            <Pause size={24} />
          ) : (
            <Play size={24} style={{ marginLeft: 3 }} />
          )}
        </button>

        <button
          id="audio-next-btn"
          type="button"
          className="audio-skip-btn"
          onClick={() => {
            if (isThisBriefing) audioController.nextSegment();
          }}
          disabled={!isThisBriefing}
          aria-label="Siguiente frase"
        >
          <SkipForward size={18} />
        </button>
      </div>

      {isThisBriefing && player.error ? (
        <p className="audio-note" style={{ color: 'var(--danger-ink)' }}>
          {player.error}
        </p>
      ) : (
        <p className="audio-note">
          {activeMode === 'gemini_tts'
            ? 'Reproducción con controles en pantalla de bloqueo Android.'
            : 'Voz nativa del teléfono (0 tokens). Toca cualquier frase abajo para saltar.'}
        </p>
      )}
    </section>
  );
}
