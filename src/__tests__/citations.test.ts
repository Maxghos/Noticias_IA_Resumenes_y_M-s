import { describe, expect, it } from 'vitest';
import {
  buildGroundedSegments,
  extractPublisherName,
  formatAllApa7,
  formatApa7Reference,
} from '../services/citations';

describe('citations service', () => {
  it('detects known publishers from domains', () => {
    expect(extractPublisherName('www.reuters.com')).toBe('Reuters');
    expect(extractPublisherName('elpais.com')).toBe('El País');
    expect(extractPublisherName('blog.example-news.org')).toBe('Blog');
  });

  it('formats APA 7 reference deterministically in Spanish', () => {
    const ref = formatApa7Reference({
      publisher: 'Reuters',
      publishedYear: '2026',
      title: 'Avance en centros de datos de IA.',
      retrievedAt: '2026-12-04T12:00:00.000Z',
      url: 'https://www.reuters.com/tech/ai',
    });

    expect(ref).toBe(
      'Reuters. (2026). Avance en centros de datos de IA. Recuperado el 4 de diciembre de 2026, de https://www.reuters.com/tech/ai'
    );
  });

  it('uses s. f. when year is omitted and sorts multiple APA 7 entries', () => {
    const a = formatApa7Reference({
      publisher: 'Xataka',
      title: 'Resumen técnico',
      retrievedAt: '2026-12-04T12:00:00.000Z',
      url: 'https://xataka.com/1',
    });
    expect(a).toContain('(s. f.)');

    const combined = formatAllApa7([
      {
        id: '2',
        index: 2,
        title: 'Nota B',
        publisher: 'Xataka',
        url: 'https://xataka.com/1',
        domain: 'xataka.com',
        retrievedAt: '2026-12-04T12:00:00.000Z',
        apa7: a,
      },
      {
        id: '1',
        index: 1,
        title: 'Nota A',
        publisher: 'BBC News',
        url: 'https://bbc.com/1',
        domain: 'bbc.com',
        publishedYear: '2026',
        retrievedAt: '2026-12-04T12:00:00.000Z',
        apa7: 'BBC News. (2026). Nota A. Recuperado el 4 de diciembre de 2026, de https://bbc.com/1',
      },
    ]);

    expect(combined.indexOf('BBC News')).toBeLessThan(combined.indexOf('Xataka'));
  });

  it('deduplicates grounding chunks and aligns UTF-8 Spanish text segments to citations', () => {
    const text =
      'La inversión en chips creció rápido en 2026. Además, los costos de energía subieron mucho en Europa.';
    const result = buildGroundedSegments(
      text,
      {
        webSearchQueries: ['inversion chips 2026'],
        groundingChunks: [
          { web: { uri: 'https://www.reuters.com/chips', title: 'Chips report 2026' } },
          { web: { uri: 'https://www.reuters.com/chips#section', title: 'Duplicate URL' } },
          { web: { uri: 'https://www.ft.com/energy', title: 'Energy costs Europe' } },
        ],
        groundingSupports: [
          {
            segment: {
              text: 'La inversión en chips creció rápido en 2026.',
              startIndex: 0,
              endIndex: 47,
            },
            groundingChunkIndices: [0, 1],
          },
          {
            segment: {
              text: 'Además, los costos de energía subieron mucho en Europa.',
            },
            groundingChunkIndices: [2],
          },
        ],
      },
      '2026-12-04T12:00:00.000Z'
    );

    expect(result.verifiedWithSearch).toBe(true);
    expect(result.sources).toHaveLength(2);
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0].citationIndices).toEqual([1]);
    expect(result.segments[1].citationIndices).toEqual([2]);
  });
});
