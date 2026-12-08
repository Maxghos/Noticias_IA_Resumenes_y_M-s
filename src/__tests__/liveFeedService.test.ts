import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  articleToVerifiedSource,
  clearFeedRuntimeCache,
  extractImageFromRssItem,
  fetchLiveNewsFeed,
  mergeAndDedupeArticles,
  parseGoogleNewsTitle,
  stripHtmlToText,
  type FeedProgressUpdate,
} from '../services/liveFeedService';
import type { NewsArticle } from '../types/models';

describe('liveFeedService helpers and fetching', () => {
  afterEach(() => {
    clearFeedRuntimeCache();
    vi.useRealTimers();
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

  it('streams progressive onProgress update as soon as the fastest feed resolves', async () => {
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('bbci.co.uk')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            feed: { title: 'BBC Mundo' },
            items: [
              {
                title: 'Primera noticia rápida de BBC Mundo',
                link: 'https://www.bbc.com/mundo/fast-1',
                pubDate: '2026-12-08 12:00:00',
                thumbnail: 'https://ichef.bbci.co.uk/fast.jpg',
              },
            ],
          }),
          { status: 200 }
        );
      }

      await slowGate;
      return new Response(
        JSON.stringify({
          status: 'ok',
          feed: { title: 'EL PAÍS' },
          items: [
            {
              title: 'Segunda noticia más lenta de El País',
              link: 'https://elpais.com/slow-2',
              pubDate: '2026-12-08 11:00:00',
              thumbnail: 'https://imagenes.elpais.com/slow.jpg',
            },
          ],
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    const progressUpdates: FeedProgressUpdate[] = [];
    const pending = fetchLiveNewsFeed({
      sectionId: 'portada',
      forceRefresh: true,
      onProgress: (u) => progressUpdates.push(u),
    });

    // Wait a tick for fast BBC response while El Pais is still gated
    await vi.waitFor(() => {
      expect(progressUpdates.length).toBeGreaterThanOrEqual(1);
    });
    expect(progressUpdates[0].articles).toHaveLength(1);
    expect(progressUpdates[0].articles[0].title).toBe('Primera noticia rápida de BBC Mundo');
    expect(progressUpdates[0].fromCache).toBe(false);

    releaseSlow();
    const finalRes = await pending;
    expect(finalRes.articles).toHaveLength(2);
    expect(progressUpdates).toHaveLength(2);
  });

  it('deduplicates concurrent in-flight requests for the same feedKey', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const fetchMock = vi.fn(async () => {
      await gate;
      return new Response(
        JSON.stringify({
          status: 'ok',
          feed: { title: 'Xataka' },
          items: [
            {
              title: 'Chip de nueva generación entra en producción',
              link: 'https://www.xataka.com/chip-nuevo',
              pubDate: '2026-12-08 13:00:00',
            },
          ],
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    const updatesA: FeedProgressUpdate[] = [];
    const updatesB: FeedProgressUpdate[] = [];

    const p1 = fetchLiveNewsFeed({
      sectionId: 'tech',
      onProgress: (u) => updatesA.push(u),
    });
    const p2 = fetchLiveNewsFeed({
      sectionId: 'tech',
      onProgress: (u) => updatesB.push(u),
    });

    release();
    const [r1, r2] = await Promise.all([p1, p2]);

    // Section 'tech' has 2 RSS URLs; concurrent callers must share those exact 2 network calls
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(r1.articles).toHaveLength(1);
    expect(r2.articles).toHaveLength(1);
    expect(updatesA.length).toBeGreaterThanOrEqual(1);
    expect(updatesB.length).toBeGreaterThanOrEqual(1);
  });

  it('triggers HN Algolia immediately when Google News Search returns 503 without duplicating GDELT', async () => {
    let gdeltCallCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.rss2json.com')) {
        return new Response('{"status":"error"}', { status: 503 });
      }
      if (url.includes('api.gdeltproject.org')) {
        gdeltCallCount += 1;
        return new Response('Rate limit plain text', { status: 200 });
      }
      if (url.includes('hn.algolia.com')) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: '999',
                title: 'Open source LLM benchmark update',
                url: 'https://example.org/llm-bench',
                created_at: '2026-12-08T13:10:00.000Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchLiveNewsFeed({
      query: 'open source llm',
      category: 'tech',
      forceRefresh: true,
    });

    expect(res.articles).toHaveLength(1);
    expect(res.articles[0].feedOrigin).toBe('hn');
    expect(res.articles[0].title).toBe('Open source LLM benchmark update');
    expect(gdeltCallCount).toBe(1);
  });

  it('emits stale cache immediately (SWR) and updates asynchronously when cache is past 10 minutes', async () => {
    let version = 1;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('ciencia')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            feed: { title: 'BBC Ciencia' },
            items: [
              {
                title:
                  version === 1
                    ? 'Noticia científica en caché v1'
                    : 'Noticia científica actualizada v2',
                link:
                  version === 1
                    ? 'https://www.bbc.com/mundo/ciencia-v1'
                    : 'https://www.bbc.com/mundo/ciencia-v2',
                pubDate:
                  version === 1 ? '2026-12-08 10:00:00' : '2026-12-08 14:00:00',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{"status":"error"}', { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);

    // 1. Seed initial memory cache at t = 0
    const initial = await fetchLiveNewsFeed({
      sectionId: 'science',
      forceRefresh: true,
    });
    expect(initial.articles).toHaveLength(1);
    expect(initial.articles[0].title).toBe('Noticia científica en caché v1');

    // 2. Advance clock 15 minutes (stale > 10m, < 24h) and switch payload to v2
    version = 2;
    nowSpy.mockReturnValue(1_700_000_000_000 + 15 * 60 * 1000);

    const swrUpdates: FeedProgressUpdate[] = [];
    const refreshed = await fetchLiveNewsFeed({
      sectionId: 'science',
      onProgress: (u) => swrUpdates.push(u),
    });

    expect(swrUpdates.length).toBeGreaterThanOrEqual(1);
    expect(swrUpdates[0].fromCache).toBe(true);
    expect(swrUpdates[0].articles[0].title).toBe('Noticia científica en caché v1');
    expect(refreshed.fromCache).toBe(false);
    expect(refreshed.articles.some((a) => a.title === 'Noticia científica actualizada v2')).toBe(
      true
    );
  });

  it('fetches structured Bing News topic search (unwrapping tracking URLs) and preserves thumbnails across duplicates', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('api.rss2json.com') && url.includes('Cristiano%20Ronaldo')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            feed: { title: 'Bing Noticias' },
            items: [
              {
                title: 'El enojo de Cristiano Ronaldo tras el gol de Al-Ghamdi',
                link: 'http://www.bing.com/news/apiclick.aspx?ref=FexRss&url=https%3A%2F%2Fwww.lanacion.com.ar%2Fdeportes%2Fcr7-gol',
                pubDate: '2026-12-08 14:40:00',
                description: 'Al-Nassr ganó y Cristiano Ronaldo reaccionó en la cancha.',
              },
              {
                title: 'Cristiano Ronaldo revela apuestas de casino falsas',
                link: 'http://www.bing.com/news/apiclick.aspx?ref=FexRss&url=https%3A%2F%2Fwww.apuestas-fake.com%2Fcr7',
                pubDate: '2026-12-08 14:50:00',
              },
              {
                title: 'Otro titular de Cristiano Ronaldo con Al-Nassr hoy',
                link: 'http://www.bing.com/news/apiclick.aspx?ref=FexRss&url=https%3A%2F%2Fwww.espn.cl%2Ffutbol%2Fcr7-hoy',
                pubDate: '2026-12-08 14:30:00',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('api.rss2json.com') && url.includes('cr7')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            feed: { title: 'Bing Noticias' },
            items: [
              {
                title: 'El enojo de Cristiano Ronaldo tras el gol de Al-Ghamdi',
                link: 'https://www.lanacion.com.ar/deportes/cr7-gol',
                pubDate: '2026-12-08 14:40:00',
                thumbnail: 'https://www.lanacion.com.ar/foto-cr7.jpg',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchLiveNewsFeed({
      topicTitle: 'Cristiano Ronaldo',
      subtitle: 'cr7, futbol, demás',
      excludeKeywords: ['apuestas'],
      freshness: '7d',
      category: 'sports',
      forceRefresh: true,
    });

    expect(res.articles.length).toBeGreaterThanOrEqual(2);
    expect(res.articles.some((a) => a.url.includes('apuestas'))).toBe(false);
    const nacion = res.articles.find((a) => a.domain === 'lanacion.com.ar');
    expect(nacion?.publisher).toBe('La Nación');
    expect(nacion?.credibilityTier).toBe('verified');
    expect(nacion?.url).toBe('https://www.lanacion.com.ar/deportes/cr7-gol');
    expect(nacion?.imageUrl).toBe('https://www.lanacion.com.ar/foto-cr7.jpg');
  });
});
