import { Pause, Play, Radio, X } from 'lucide-react';
import type { AudioPlayerState } from '../services/audio/audioController';
import { audioController } from '../services/audio/audioController';

interface MiniPlayerProps {
  player: AudioPlayerState;
  onOpenBriefing: (briefingId: string) => void;
}

export function MiniPlayer({ player, onOpenBriefing }: MiniPlayerProps) {
  if (!player.briefingId) return null;

  return (
    <div className="mini-player" role="region" aria-label="Reproductor activo">
      <div
        className="icon-btn"
        style={{
          width: 38,
          height: 38,
          borderRadius: 12,
          background: 'var(--audio-accent-tint)',
          color: 'var(--audio-accent)',
          border: 'none',
          flexShrink: 0,
        }}
        aria-hidden="true"
      >
        <Radio size={18} />
      </div>

      <button
        id="mini-player-open-btn"
        type="button"
        className="mini-player-info"
        onClick={() => {
          if (player.briefingId) onOpenBriefing(player.briefingId);
        }}
      >
        <div className="mini-player-topic">
          {player.topicTitle} · {player.mode === 'gemini_tts' ? 'Nota HD' : 'Voz celular'}
        </div>
        <div className="mini-player-title">{player.briefingTitle}</div>
      </button>

      <button
        id="mini-player-toggle-btn"
        type="button"
        className="audio-play-btn"
        style={{ width: 40, height: 40 }}
        onClick={() => {
          if (player.isPlaying) {
            audioController.pause();
          } else {
            audioController.resume();
          }
        }}
        aria-label={player.isPlaying ? 'Pausar audio' : 'Reanudar audio'}
      >
        {player.isPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
      </button>

      <button
        id="mini-player-close-btn"
        type="button"
        className="audio-skip-btn"
        style={{ width: 34, height: 34 }}
        onClick={() => audioController.stop()}
        aria-label="Cerrar reproductor"
      >
        <X size={16} />
      </button>
    </div>
  );
}
