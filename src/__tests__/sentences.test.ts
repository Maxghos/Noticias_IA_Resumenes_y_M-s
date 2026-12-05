import { describe, expect, it } from 'vitest';
import { cleanForSpeech, splitIntoSentences } from '../utils/sentences';

describe('sentences & speech utilities', () => {
  it('strips markdown, citations, and URLs cleanly for voice output', () => {
    const raw =
      '**Nvidia** anunció [1, 2] una nueva arquitectura en https://example.com/news para centros de datos.';
    expect(cleanForSpeech(raw)).toBe(
      'Nvidia anunció una nueva arquitectura en para centros de datos.'
    );
  });

  it('splits Spanish sentences without breaking on abbreviations or decimal numbers', () => {
    const text =
      'En EE. UU. la versión 3.8 redujo el consumo en 12.5% según el Dr. Pérez. Esto cambia el panorama de 2026.';
    const parts = splitIntoSentences(text);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toBe(
      'En EE. UU. la versión 3.8 redujo el consumo en 12.5% según el Dr. Pérez.'
    );
    expect(parts[1]).toBe('Esto cambia el panorama de 2026.');
  });
});
