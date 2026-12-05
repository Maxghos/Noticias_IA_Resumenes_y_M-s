import { describe, expect, it } from 'vitest';
import {
  buildFreeNewsContextBlock,
  buildGdeltQuery,
  parseGdeltSeenDate,
} from '../services/freeNewsSearch';
import { buildSegmentsWithPrebuiltSources } from '../services/citations';

describe('freeNewsSearch (GDELT DOC 2.0)', () => {
  it('sanitizes Spanish accents, parentheses, and stopwords into focused 3-token queries', () => {
    expect(buildGdeltQuery('IA en China (DeepSeek y chips)', 'Modelos abiertos')).toBe(
      'IA China DeepSeek'
    );
    expect(buildGdeltQuery('Jensen Huang y Nvidia', 'Chips de IA, Blackwell, Rubin y nube')).toBe(
      'Jensen Huang Nvidia'
    );
    expect(buildGdeltQuery('Nvidia', 'Chips de IA y centros de datos')).toBe(
      'Nvidia Chips IA'
    );
    expect(buildGdeltQuery('Economía y tasas de interés')).toBe(
      'Economia tasas interes'
    );
  });

  it('parses GDELT compact seendate into ISO timestamp and publication year', () => {
    const parsed = parseGdeltSeenDate('20261204T153000Z');
    expect(parsed.year).toBe('2026');
    expect(parsed.iso).toBe('2026-12-04T15:30:00.000Z');

    const fallback = parseGdeltSeenDate('invalid');
    expect(fallback.year).toBeUndefined();
  });

  it('builds compact prompt context and maps [1]/[2] inline citations on prebuilt sources', () => {
    const sources = [
      {
        id: 'gdelt-1',
        index: 1,
        title: 'Nvidia amplía centros de datos en Europa',
        publisher: 'Reuters',
        url: 'https://www.reuters.com/tech/nvidia',
        domain: 'reuters.com',
        publishedYear: '2026',
        retrievedAt: '2026-12-04T12:00:00.000Z',
        apa7: 'Reuters. (2026). Nvidia amplía centros de datos en Europa. Recuperado el 4 de diciembre de 2026, de https://www.reuters.com/tech/nvidia',
      },
      {
        id: 'gdelt-2',
        index: 2,
        title: 'Competencia en aceleradores IA',
        publisher: 'Financial Times',
        url: 'https://www.ft.com/ai',
        domain: 'ft.com',
        publishedYear: '2026',
        retrievedAt: '2026-12-04T12:00:00.000Z',
        apa7: 'Financial Times. (2026). Competencia en aceleradores IA. Recuperado el 4 de diciembre de 2026, de https://www.ft.com/ai',
      },
    ];

    const ctx = buildFreeNewsContextBlock(sources);
    expect(ctx).toContain('[1] Reuters (2026): Nvidia amplía centros de datos en Europa');
    expect(ctx).toContain('[2] Financial Times (2026): Competencia en aceleradores IA');

    const mapped = buildSegmentsWithPrebuiltSources(
      'Nvidia cerró acuerdos energéticos clave [1]. Los rivales buscan bajar costos de inferencia [2].',
      sources,
      ['Nvidia centros datos']
    );

    expect(mapped.verifiedWithSearch).toBe(true);
    expect(mapped.segments).toHaveLength(2);
    expect(mapped.segments[0].citationIndices).toEqual([1]);
    expect(mapped.segments[0].spokenText).toBe('Nvidia cerró acuerdos energéticos clave.');
    expect(mapped.segments[1].citationIndices).toEqual([2]);
  });
});
