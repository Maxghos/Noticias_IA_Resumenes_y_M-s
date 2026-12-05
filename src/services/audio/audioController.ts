import type { AudioEngineMode, BriefingSegment } from '../../types/models';

export interface AudioPlayerState {
  briefingId: string | null;
  briefingTitle: string;
  topicTitle: string;
  mode: AudioEngineMode;
  isPlaying: boolean;
  isPaused: boolean;
  isLoadingHd: boolean;
  activeSegmentIndex: number;
  currentTime: number;
  duration: number;
  progress: number;
  rate: number;
  segments: BriefingSegment[];
  error: string | null;
}

type Listener = (state: AudioPlayerState) => void;

const INITIAL_STATE: AudioPlayerState = {
  briefingId: null,
  briefingTitle: '',
  topicTitle: '',
  mode: 'native',
  isPlaying: false,
  isPaused: false,
  isLoadingHd: false,
  activeSegmentIndex: -1,
  currentTime: 0,
  duration: 0,
  progress: 0,
  rate: 1,
  segments: [],
  error: null,
};

function pickBestSpanishVoice(preferredURI?: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI);
    if (exact) return exact;
  }

  const spanish = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  if (!spanish.length) return null;

  const priority = ['es-419', 'es-mx', 'es-us', 'es-es', 'es-cl', 'es-ar'];
  for (const tag of priority) {
    const googleMatch = spanish.find(
      (v) =>
        v.lang.toLowerCase().includes(tag) &&
        v.name.toLowerCase().includes('google')
    );
    if (googleMatch) return googleMatch;

    const match = spanish.find((v) => v.lang.toLowerCase().startsWith(tag));
    if (match) return match;
  }

  return spanish[0];
}

class AudioController {
  private state: AudioPlayerState = { ...INITIAL_STATE };
  private listeners = new Set<Listener>();
  private nativeVoiceURI = '';
  private speechSessionId = 0;
  private audioEl: HTMLAudioElement | null = null;
  private currentObjectUrl: string | null = null;
  private segmentOffsets: Array<{ startRatio: number; endRatio: number }> = [];

  private emit() {
    const snapshot = { ...this.state };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private updateState(patch: Partial<AudioPlayerState>) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): AudioPlayerState {
    return { ...this.state };
  }

  setNativeVoiceURI(uri: string) {
    this.nativeVoiceURI = uri;
  }

  setRate(rate: number) {
    this.updateState({ rate });
    if (this.state.mode === 'gemini_tts' && this.audioEl) {
      this.audioEl.playbackRate = rate;
      this.updateMediaSessionPosition();
    } else if (
      this.state.mode === 'native' &&
      this.state.isPlaying &&
      this.state.activeSegmentIndex >= 0
    ) {
      // Restart current segment smoothly at new speed
      this.playNativeFrom(this.state.activeSegmentIndex);
    }
  }

  setLoadingHd(loading: boolean) {
    this.updateState({ isLoadingHd: loading, error: loading ? null : this.state.error });
  }

  setError(error: string | null) {
    this.updateState({ error, isLoadingHd: false });
  }

  private computeSegmentWeights(segments: BriefingSegment[]) {
    const lengths = segments.map((s) => Math.max(12, s.spokenText.length));
    const total = lengths.reduce((acc, n) => acc + n, 0) || 1;
    let acc = 0;
    this.segmentOffsets = lengths.map((len) => {
      const startRatio = acc / total;
      acc += len;
      const endRatio = acc / total;
      return { startRatio, endRatio };
    });
  }

  playNative(params: {
    briefingId: string;
    briefingTitle: string;
    topicTitle: string;
    segments: BriefingSegment[];
    startIndex?: number;
    rate?: number;
    voiceURI?: string;
  }) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.updateState({
        error: 'Tu navegador no soporta síntesis de voz nativa.',
      });
      return;
    }

    this.teardownAudioElement();
    if (params.voiceURI !== undefined) {
      this.nativeVoiceURI = params.voiceURI;
    }

    const rate = params.rate ?? this.state.rate;
    this.computeSegmentWeights(params.segments);

    this.updateState({
      briefingId: params.briefingId,
      briefingTitle: params.briefingTitle,
      topicTitle: params.topicTitle,
      mode: 'native',
      segments: params.segments,
      rate,
      isLoadingHd: false,
      error: null,
      duration: 0,
      currentTime: 0,
    });

    const startIdx = Math.max(0, Math.min(params.startIndex ?? 0, params.segments.length - 1));
    this.playNativeFrom(startIdx);
  }

  private playNativeFrom(index: number) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const segments = this.state.segments;
    if (index < 0 || index >= segments.length) {
      this.updateState({
        isPlaying: false,
        isPaused: false,
        activeSegmentIndex: -1,
        progress: 1,
      });
      return;
    }

    this.speechSessionId += 1;
    const session = this.speechSessionId;
    window.speechSynthesis.cancel();

    const seg = segments[index];
    const text = seg.spokenText || seg.text;
    if (!text) {
      this.playNativeFrom(index + 1);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-419';
    utterance.rate = this.state.rate;
    const voice = pickBestSpanishVoice(this.nativeVoiceURI);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }

    const progress =
      segments.length > 0 ? index / Math.max(1, segments.length) : 0;

    this.updateState({
      isPlaying: true,
      isPaused: false,
      activeSegmentIndex: index,
      progress,
    });

    utterance.onend = () => {
      if (this.speechSessionId !== session) return;
      if (index + 1 < segments.length) {
        this.playNativeFrom(index + 1);
      } else {
        this.updateState({
          isPlaying: false,
          isPaused: false,
          activeSegmentIndex: -1,
          progress: 1,
        });
      }
    };

    utterance.onerror = (ev) => {
      if (this.speechSessionId !== session) return;
      if (ev.error === 'interrupted' || ev.error === 'canceled') return;
      this.updateState({
        isPlaying: false,
        isPaused: false,
        error: 'No se pudo reproducir la voz del dispositivo.',
      });
    };

    window.speechSynthesis.speak(utterance);
  }

  playHdBlob(params: {
    briefingId: string;
    briefingTitle: string;
    topicTitle: string;
    segments: BriefingSegment[];
    blob: Blob;
    startIndex?: number;
    rate?: number;
  }) {
    this.cancelNativeSpeech();
    this.teardownAudioElement();
    this.computeSegmentWeights(params.segments);

    const objectUrl = URL.createObjectURL(params.blob);
    this.currentObjectUrl = objectUrl;
    const audio = new Audio(objectUrl);
    this.audioEl = audio;
    const rate = params.rate ?? this.state.rate;
    audio.playbackRate = rate;

    this.updateState({
      briefingId: params.briefingId,
      briefingTitle: params.briefingTitle,
      topicTitle: params.topicTitle,
      mode: 'gemini_tts',
      segments: params.segments,
      rate,
      isPlaying: false,
      isPaused: false,
      isLoadingHd: false,
      activeSegmentIndex: params.startIndex ?? 0,
      currentTime: 0,
      duration: 0,
      progress: 0,
      error: null,
    });

    audio.addEventListener('loadedmetadata', () => {
      if (this.audioEl !== audio) return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (params.startIndex && params.startIndex > 0 && dur > 0) {
        const offset = this.segmentOffsets[params.startIndex];
        if (offset) {
          audio.currentTime = offset.startRatio * dur;
        }
      }
      this.updateState({ duration: dur });
      this.setupMediaSession();
    });

    audio.addEventListener('timeupdate', () => {
      if (this.audioEl !== audio) return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      const cur = audio.currentTime;
      const ratio = dur > 0 ? Math.min(1, Math.max(0, cur / dur)) : 0;
      const segIdx = this.findSegmentForRatio(ratio);
      this.updateState({
        currentTime: cur,
        duration: dur,
        progress: ratio,
        activeSegmentIndex: segIdx,
      });
      this.updateMediaSessionPosition();
    });

    audio.addEventListener('play', () => {
      if (this.audioEl !== audio) return;
      this.updateState({ isPlaying: true, isPaused: false });
      this.updateMediaSessionPlaybackState('playing');
    });

    audio.addEventListener('pause', () => {
      if (this.audioEl !== audio) return;
      if (!audio.ended) {
        this.updateState({ isPlaying: false, isPaused: true });
        this.updateMediaSessionPlaybackState('paused');
      }
    });

    audio.addEventListener('ended', () => {
      if (this.audioEl !== audio) return;
      this.updateState({
        isPlaying: false,
        isPaused: false,
        activeSegmentIndex: -1,
        progress: 1,
        currentTime: audio.duration || 0,
      });
      this.updateMediaSessionPlaybackState('none');
    });

    audio.addEventListener('error', () => {
      if (this.audioEl !== audio) return;
      this.updateState({
        isPlaying: false,
        isPaused: false,
        error: 'No se pudo reproducir el archivo de audio HD.',
      });
    });

    audio.play().catch(() => {
      this.updateState({
        isPlaying: false,
        isPaused: true,
        error: 'Toca reproducir para iniciar el audio en este dispositivo.',
      });
    });
  }

  private findSegmentForRatio(ratio: number): number {
    if (!this.segmentOffsets.length) return -1;
    for (let i = 0; i < this.segmentOffsets.length; i++) {
      const span = this.segmentOffsets[i];
      if (ratio >= span.startRatio && ratio <= span.endRatio) {
        return i;
      }
    }
    return this.segmentOffsets.length - 1;
  }

  pause() {
    if (this.state.mode === 'gemini_tts' && this.audioEl) {
      this.audioEl.pause();
      return;
    }

    if (this.state.mode === 'native' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      // Android Chrome pause() can drop utterances; cancel cleanly & preserve activeSegmentIndex
      this.speechSessionId += 1;
      window.speechSynthesis.cancel();
      this.updateState({ isPlaying: false, isPaused: true });
    }
  }

  resume() {
    if (this.state.mode === 'gemini_tts' && this.audioEl) {
      this.audioEl.play().catch(() => undefined);
      return;
    }

    if (this.state.mode === 'native') {
      const idx = this.state.activeSegmentIndex >= 0 ? this.state.activeSegmentIndex : 0;
      this.playNativeFrom(idx);
    }
  }

  seekToSegment(index: number) {
    const clamped = Math.max(0, Math.min(index, this.state.segments.length - 1));
    if (this.state.mode === 'native') {
      this.playNativeFrom(clamped);
      return;
    }

    if (this.state.mode === 'gemini_tts' && this.audioEl) {
      const dur = this.audioEl.duration;
      const offset = this.segmentOffsets[clamped];
      if (Number.isFinite(dur) && dur > 0 && offset) {
        this.audioEl.currentTime = offset.startRatio * dur;
      }
      this.updateState({ activeSegmentIndex: clamped });
      if (this.audioEl.paused) {
        this.audioEl.play().catch(() => undefined);
      }
    }
  }

  seekToRatio(ratio: number) {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (this.state.mode === 'gemini_tts' && this.audioEl && Number.isFinite(this.audioEl.duration)) {
      this.audioEl.currentTime = clamped * this.audioEl.duration;
      return;
    }

    if (this.state.mode === 'native' && this.state.segments.length > 0) {
      const idx = Math.min(
        this.state.segments.length - 1,
        Math.floor(clamped * this.state.segments.length)
      );
      this.playNativeFrom(idx);
    }
  }

  prevSegment() {
    const cur = this.state.activeSegmentIndex;
    this.seekToSegment(cur > 0 ? cur - 1 : 0);
  }

  nextSegment() {
    const cur = this.state.activeSegmentIndex;
    const next = cur >= 0 ? cur + 1 : 0;
    if (next < this.state.segments.length) {
      this.seekToSegment(next);
    }
  }

  stop() {
    this.cancelNativeSpeech();
    this.teardownAudioElement();
    this.updateMediaSessionPlaybackState('none');
    this.state = { ...INITIAL_STATE, rate: this.state.rate };
    this.emit();
  }

  private cancelNativeSpeech() {
    this.speechSessionId += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  private teardownAudioElement() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
  }

  private setupMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.state.briefingTitle || 'Resumen en audio',
        artist: this.state.topicTitle || 'QuickNewsNow',
        album: 'QuickNewsNow · Nota de voz',
        artwork: [
          { src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });

      navigator.mediaSession.setActionHandler('play', () => this.resume());
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => this.prevSegment());
      navigator.mediaSession.setActionHandler('nexttrack', () => this.nextSegment());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        if (this.audioEl) {
          this.audioEl.currentTime = Math.max(
            0,
            this.audioEl.currentTime - (details.seekOffset ?? 10)
          );
        }
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        if (this.audioEl && Number.isFinite(this.audioEl.duration)) {
          this.audioEl.currentTime = Math.min(
            this.audioEl.duration,
            this.audioEl.currentTime + (details.seekOffset ?? 10)
          );
        }
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (this.audioEl && typeof details.seekTime === 'number') {
          this.audioEl.currentTime = details.seekTime;
        }
      });
    } catch {
      // Ignore unsupported MediaSession actions
    }
  }

  private updateMediaSessionPlaybackState(state: MediaSessionPlaybackState) {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = state;
      } catch {
        // ignore
      }
    }
  }

  private updateMediaSessionPosition() {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !this.audioEl ||
      !Number.isFinite(this.audioEl.duration) ||
      this.audioEl.duration <= 0
    ) {
      return;
    }
    try {
      navigator.mediaSession.setPositionState({
        duration: this.audioEl.duration,
        playbackRate: this.audioEl.playbackRate || 1,
        position: Math.min(this.audioEl.currentTime, this.audioEl.duration),
      });
    } catch {
      // ignore
    }
  }
}

export const audioController = new AudioController();
