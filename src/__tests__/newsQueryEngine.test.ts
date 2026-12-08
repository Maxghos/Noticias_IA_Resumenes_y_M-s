import { describe, expect, it } from 'vitest';
import {
  cleanFeedTitle,
  extractDomain,
  extractPublisherName,
  unwrapArticleUrl,
} from '../services/citations';
import {
  evaluateArticleCredibility,
  rankAndFilterArticles,
} from '../services/newsCredibility';
import {
  buildBingNewsRssUrl,
  buildSearchPlan,
  parseKeywordList,
} from '../services/newsQueryEngine';
import type { NewsArticle } from '../types/models';

function makeArticle(overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: `art-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Titular informativo de ejemplo',
    excerpt: 'Cobertura periodística normal sobre acontecimientos recientes.',
    publisher: 'El País',
    domain: 'elpais.com',
    url: 'https://elpais.com/nota-ejemplo',
    publishedAt: '2026-12-08T14:00:00.000Z',
    publishedYear: '2026',
    category: 'general',
    feedOrigin: 'bing',
    apa7: 'El País. (2026). ...',
    ...overrides,
  };
}

describe('newsQueryEngine & newsCredibility', () => {
  it('parses Cristiano Ronaldo + "cr7, futbol, demás" into clean primary + alias + context without filler noise', () => {
    expect(parseKeywordList('cr7, futbol, demás, etc')).toEqual(['cr7', 'futbol']);

    const plan = buildSearchPlan({
      topicTitle: 'Cristiano Ronaldo',
      subtitle: 'cr7, futbol, demás',
      freshness: '7d',
    });

    expect(plan.primaryQuery).toBe('Cristiano Ronaldo');
    expect(plan.aliasTerms).toEqual(['cr7']);
    expect(plan.contextTerms).toEqual(['futbol']);
    expect(plan.secondaryQuery).toBe('cr7');
    expect(plan.excludeTerms).toEqual([]);

    const bingUrl = buildBingNewsRssUrl(plan.primaryQuery, '24h');
    expect(bingUrl).toContain('bing.com/news/search');
    expect(bingUrl).toContain('q=Cristiano%20Ronaldo');
    expect(bingUrl).toContain('setlang=es&cc=CL');
    expect(bingUrl).toContain(encodeURIComponent('interval="7" sortbydate="1"'));
  });

  it('supports inline alias & -exclusion syntax in the free search bar', () => {
    const plan = buildSearchPlan({
      query: 'Cristiano Ronaldo, cr7 -rumores -apuestas, noticias',
      freshness: '24h',
    });

    expect(plan.primaryQuery).toBe('Cristiano Ronaldo');
    expect(plan.aliasTerms).toEqual(['cr7']);
    expect(plan.excludeTerms).toEqual(['rumores', 'apuestas']);
    expect(plan.secondaryQuery).toBe('cr7');
  });

  it('unwraps Bing News apiclick tracking URLs to canonical publisher URLs and extracts clean outlets', () => {
    const wrapped =
      'http://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&tid=abc123&url=https%3A%2F%2Fwww.lanacion.com.ar%2Fdeportes%2Ffutbol%2Fcristiano-ronaldo-gol&c=123';
    const canonical = unwrapArticleUrl(wrapped);

    expect(canonical).toBe(
      'https://www.lanacion.com.ar/deportes/futbol/cristiano-ronaldo-gol'
    );
    const domain = extractDomain(canonical);
    expect(domain).toBe('lanacion.com.ar');
    expect(extractPublisherName(domain)).toBe('La Nación');

    expect(unwrapArticleUrl('https://elpais.com/portada')).toBe(
      'https://elpais.com/portada'
    );
    expect(cleanFeedTitle('EL PAÍS: el periódico global')).toBe('EL PAÍS');
    expect(cleanFeedTitle('Bing')).toBe('');
  });

  it('ranks verified fresh corroborated news above clickbait/old noise, removes exclusions and drift', () => {
    const nowMs = new Date('2026-12-08T15:00:00.000Z').getTime();
    const plan = buildSearchPlan({
      topicTitle: 'Cristiano Ronaldo',
      keywords: ['cr7', 'futbol'],
      excludeKeywords: ['apuestas'],
      freshness: '7d',
    });

    const excluded = makeArticle({
      id: 'excluded',
      title: 'Cristiano Ronaldo: mejores cuotas de apuestas para hoy',
      domain: 'casinobet.com',
      publisher: 'Casinobet',
      publishedAt: '2026-12-08T14:30:00.000Z',
    });

    const clickbait = makeArticle({
      id: 'clickbait',
      title: 'NO VAS A CREER LO QUE DIJO CRISTIANO RONALDO AYER!!!',
      domain: 'viralblog123.xyz',
      publisher: 'ViralBlog',
      publishedAt: '2026-12-08T14:20:00.000Z',
    });

    const drift = makeArticle({
      id: 'drift',
      title: 'Suben acciones del mercado europeo de semiconductores',
      excerpt: 'Informe macroeconómico trimestral.',
      domain: 'reuters.com',
      publisher: 'Reuters',
      publishedAt: '2026-12-08T14:40:00.000Z',
    });

    const oldValid = makeArticle({
      id: 'old-valid',
      title: 'Cristiano Ronaldo analiza temporada pasada con Portugal',
      domain: 'marca.com',
      publisher: 'Marca',
      publishedAt: '2026-12-02T10:00:00.000Z',
    });

    const freshVerified1 = makeArticle({
      id: 'fresh-espn',
      title: 'El enojo de Cristiano Ronaldo tras el gol de Al-Ghamdi en victoria de Al-Nassr',
      domain: 'espn.cl',
      publisher: 'ESPN',
      publishedAt: '2026-12-08T14:00:00.000Z',
    });

    const freshVerified2 = makeArticle({
      id: 'fresh-nacion',
      title: 'Cristiano Ronaldo iba a marcar pero Al-Ghamdi le sacó el gol en victoria de Al-Nassr',
      domain: 'lanacion.com.ar',
      publisher: 'La Nación',
      publishedAt: '2026-12-08T13:55:00.000Z',
    });

    expect(evaluateArticleCredibility(clickbait).tier).toBe('low');
    expect(evaluateArticleCredibility(freshVerified1).tier).toBe('verified');

    const ranked = rankAndFilterArticles(
      [excluded, clickbait, drift, oldValid, freshVerified2, freshVerified1],
      { plan, sortMode: 'best', nowMs }
    );

    const ids = ranked.map((a) => a.id);
    // Exclusions and off-topic drift removed (>= 3 on-topic articles present)
    expect(ids).not.toContain('excluded');
    expect(ids).not.toContain('drift');
    // Fresh verified corroborated articles rank ahead of old and clickbait
    expect(ranked[0].corroboratedCount).toBeGreaterThanOrEqual(2);
    expect(['fresh-espn', 'fresh-nacion']).toContain(ranked[0].id);
    expect(ids.indexOf('clickbait')).toBeGreaterThan(ids.indexOf('fresh-nacion'));
  });
});
