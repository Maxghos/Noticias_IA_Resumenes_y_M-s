import { describe, expect, it } from 'vitest';
import {
  isTextFreeTierCandidate,
  pickBestFreeModel,
} from '../services/ai/geminiProvider';

describe('Gemini Free-Tier model selection', () => {
  it('filters out retired 1.5/2.0 models and non-text media/live/tts models', () => {
    expect(isTextFreeTierCandidate('gemini-2.0-flash')).toBe(false);
    expect(isTextFreeTierCandidate('gemini-2.0-flash-lite')).toBe(false);
    expect(isTextFreeTierCandidate('gemini-1.5-pro')).toBe(false);
    expect(isTextFreeTierCandidate('gemini-2.5-flash-image')).toBe(false);
    expect(isTextFreeTierCandidate('gemini-3.8-flash-tts')).toBe(false);
    expect(isTextFreeTierCandidate('gemini-3.8-live')).toBe(false);
    expect(isTextFreeTierCandidate('gemini-embedding-2')).toBe(false);

    expect(isTextFreeTierCandidate('gemini-3.5-flash-lite')).toBe(true);
    expect(isTextFreeTierCandidate('gemini-2.5-flash-lite')).toBe(true);
    expect(isTextFreeTierCandidate('gemini-3.8-flash')).toBe(true);
    expect(isTextFreeTierCandidate('gemma-4-31b-it')).toBe(true);
  });

  it('prioritizes Flash-Lite models over 3.8 Flash and ignores deprecated models', () => {
    const selected = pickBestFreeModel([
      { id: 'gemini-2.0-flash', label: '2.0 Flash', hint: '' },
      { id: 'gemini-3.8-flash', label: '3.8 Flash', hint: '' },
      { id: 'gemini-2.5-flash-lite', label: '2.5 Flash-Lite', hint: '' },
      { id: 'gemini-3.5-flash-lite', label: '3.5 Flash-Lite', hint: '' },
      { id: 'gemma-4-31b-it', label: 'Gemma 4', hint: '' },
    ]);

    expect(selected).toBe('gemini-3.5-flash-lite');
  });

  it('falls back cleanly to Gemma if only Gemma/legacy models are listed', () => {
    const selected = pickBestFreeModel([
      { id: 'gemini-2.0-flash', label: '2.0 Flash', hint: '' },
      { id: 'gemma-4-31b-it', label: 'Gemma 4', hint: '' },
    ]);

    expect(selected).toBe('gemma-4-31b-it');
  });
});
