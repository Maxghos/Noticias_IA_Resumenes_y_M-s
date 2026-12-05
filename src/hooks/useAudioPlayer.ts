import { useEffect, useState } from 'react';
import {
  audioController,
  type AudioPlayerState,
} from '../services/audio/audioController';

export function useAudioPlayer(): AudioPlayerState {
  const [state, setState] = useState<AudioPlayerState>(() =>
    audioController.getState()
  );

  useEffect(() => {
    return audioController.subscribe(setState);
  }, []);

  return state;
}
