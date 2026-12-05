import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  articleToVerifiedSource,
  extractImageFromRssItem,
  fetchLiveNewsFeed,
  mergeAndDedupeArticles,
  parseGoogleNewsTitle,
  stripHtmlToText,
} from '../services/liveFeedService';
import type { NewsArticle } from '../types/models';

describe('liveFeedService helpers and fetching', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips HTML entities cleanly with stripHtmlToText', () => {
    const raw = '<p>Nvidia &amp; OpenAI lanzan nuevo &quot;chip&quot; &nbsp;hoy.</p><script>bad()</script>';
    expect(stripHtmlToText(raw)).toBe('Nvidia & OpenAI lanzan nuevo "chip" hoy. bad()'.replace(' bad()', ''));
  });

  it('splits Google News title and trailing publisher correctly', () => {
    expect(
      parseGoogleNewsTitle('Nvidia supera expectativas en ingresos de IA - Reuters', 'Google News')
    ).toEqual({
      title: 'Nvidia supera expectativas en ingresos de IA',
      publisher: 'Reuters',
    });

    expect(parseGoogleNewsTitle('Titular sin separador directo', 'BBC Mundo')).toEqual({
      title: 'Titular sin separador directo',
      publisher: 'BBC Mundo',
    });
  });

  it('extracts valid HTTPS thumbnails from RSS item fields or embedded HTML', () => {
    expect(
      extractImageFromRssItem({
        thumbnail: 'https://ichef.bbci.co.uk/news/1024/cpsprodpb/sample.jpg',
      })
    ).toBe('https://ichef.bbci.co.uk/news/1024/cpsprodpb/sample.jpg');

    expect(
      extractImageFromRssItem({
        enclosure: { link: 'https://cdn.example.com/hero.webp', type: 'image/webp' },
      })
    ).toBe('https://cdn.example.com/hero.webp');

    expect(
      extractImageFromRssItem({
        description: '<p>Resumen <img src="https://media.example.com/photo.png" alt="foto"></p>',
      })
    ).toBe('https://media.example.com/photo.png');

    // Reject Google News attachment icons / tracking pixels
    expect(
      extractImageFromRssItem({
        thumbnail: 'https://news.google.com/api/attachments/CC8iK0NnNVk=',
      })
    ).toBeUndefined();
    expect(
      extractImageFromRssItem({
        thumbnail: 'https://tracker.example.com/1x1-pixel.gif',
      })
    ).toBeUndefined();
  });

  it('merges and deduplicates identical URLs and near-identical headlines', () => {
    const base: NewsArticle = {
      id: 'a1',
      title: 'Nueva batería de estado sólido alcanza mil ciclos',
      excerpt: 'Detalle completo en laboratorio.',
      publisher: 'Xataka',
      domain: 'xataka.com',
      url: 'https://www.xataka.com/energia/bateria-estado-solido',
      imageUrl: 'https://www.xataka.com/img.jpg',
      publishedAt: '2026-12-04T11:00:00.000Z',
      publishedYear: '2026',
      category: 'science',
      feedOrigin: 'rss',
      apa7: 'Xataka. (2026). ...',
    };

    const dupUrl: NewsArticle = {
      ...base,
      id: 'a2',
      title: 'Otra variación con el mismo URL',
      url: 'https://www.xataka.com/energia/bateria-estado-solido#top',
    };

    const dupTitle: NewsArticle = {
      ...base,
      id: 'a3',
      title: 'Nueva batería de estado sólido alcanza mil ciclos en pruebas',
      url: 'https://otra-fuente.com/bateria',
    };

    const distinct: NewsArticle = {
      ...base,
      id: 'a4',
      title: 'Banco Central mantiene tasas de interés estables este mes',
      url: 'https://reuters.com/economia/tasas',
      publishedAt: '2026-12-04T12:00:00.000Z',
    };

    const merged = mergeAndDedupeArticles([[base, dupUrl], [dupTitle, distinct]]);
    expect(merged).toHaveLength(2);
    expect(merged[0].id).toBe('a4'); // newer timestamp first
    expect(merged[1].id).toBe('a1');
  });

  it('converts a NewsArticle cleanly into a numbered APA 7 VerifiedSource', () => {
    const art: NewsArticle = {
      id: 'art-apa',
      title: 'Avance en energía solar nocturna',
      excerpt: 'Investigadores presentan nuevo material.',
      publisher: 'BBC Mundo',
      domain: 'bbc.com',
      url: 'https://www.bbc.com/mundo/noticias-123',
      publishedAt: '2026-12-04T09:00:00.000Z',
      publishedYear: '2026',
      category: 'science',
      feedOrigin: 'rss',
      apa7: 'BBC Mundo. (2026). Avance en energía solar nocturna. Recuperado el 4 de diciembre de 2026, de https://www.bbc.com/mundo/noticias-123',
    };

    const src = articleToVerifiedSource(art, 1);
    expect(src.index).toBe(1);
    expect(src.publisher).toBe('BBC Mundo');
    expect(src.url).toBe(art.url);
    expect(src.apa7).toContain('BBC Mundo');
  });

  it('fetches live RSS + GDELT articles for a query and serves immediate cache hit on repeat', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.rss2json.com')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            feed: { title: 'Google Noticias' },
            items: [
              {
                title: 'Nvidia presenta nueva arquitectura para centros de datos - Infobae',
                link: 'https://www.infobae.com/tecno/nvidia-arch',
                pubDate: '2026-12-04 12:30:00',
                thumbnail: 'https://www.infobae.com/cover.jpg',
                description: '<p>Detalles técnicos de la nueva generación de chips IA.</p>',
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (url.includes('api.gdeltproject.org')) {
        return new Response(
          JSON.stringify({
            articles: [
              {
                title: 'Asian semiconductor supply chain accelerates packaging',
                url: 'https://www.reuters.com/tech/chips-packaging',
                domain: 'reuters.com',
                seendate: '20261204T114500Z',
                socialimage: 'https://www.reuters.com/social.jpg',
              },
            ],
          }),
          { status: 200 }
        );
      }

      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const uniqueQuery = `nvidia-live-test-${Date.now()}`;
    const first = await fetchLiveNewsFeed({
      query: uniqueQuery,
      category: 'tech',
      forceRefresh: true,
    });

    expect(first.fromCache).toBe(false);
    expect(first.articles).toHaveLength(2);
    expect(first.articles[0].publisher).toBe('Infobae');
    expect(first.articles[0].title).toBe('Nvidia presenta nueva arquitectura para centros de datos');
    expect(first.articles[0].imageUrl).toBe('https://www.infobae.com/cover.jpg');
    expect(first.articles[1].feedOrigin).toBe('gdelt');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Repeat without forceRefresh should hit memory cache with 0 extra fetch calls
    const second = await fetchLiveNewsFeed({
      query: uniqueQuery,
      category: 'tech',
    });

    expect(second.fromCache).toBe(true);
    expect(second.articles).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
