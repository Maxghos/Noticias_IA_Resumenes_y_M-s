import type { VerifiedSource } from '../types/models';
import {
  extractDomain,
  extractPublisherName,
  formatApa7Reference,
} from './citations';

interface GdeltArticle {
  url?: string;
  title?: string;
  seendate?: string;
  domain?: string;
  language?: string;
  sourcecountry?: string;
}

interface GdeltApiResponse {
  articles?: GdeltArticle[];
}

interface CachedGdeltResult {
  expiresAt: number;
  sources: VerifiedSource[];
  query: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const gdeltCache = new Map<string, CachedGdeltResult>();

const SPANISH_STOPWORDS = new Set([
  'de',
  'la',
  'el',
  'los',
  'las',
  'y',
  'o',
  'en',
  'con',
  'por',
  'para',
  'sobre',
  'del',
  'al',
  'un',
  'una',
  'que',
  'como',
]);

function tokenizeForQuery(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[()[\]{}"'.,:;!?/\\|+_*~`@#$%^&=<>\-]/g, ' ')
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SPANISH_STOPWORDS.has(t.toLowerCase()));
}

export function buildGdeltQuery(topicTitle: string, subtitle?: string): string {
  const titleTokens = tokenizeForQuery(topicTitle);
  const unique: string[] = [];

  for (const t of titleTokens) {
    if (!unique.some((u) => u.toLowerCase() === t.toLowerCase())) {
      unique.push(t);
    }
    if (unique.length >= 3) break;
  }

  if (unique.length < 2 && subtitle) {
    const subTokens = tokenizeForQuery(subtitle);
    for (const t of subTokens) {
      if (!unique.some((u) => u.toLowerCase() === t.toLowerCase())) {
        unique.push(t);
      }
      if (unique.length >= 3) break;
    }
  }

  return unique.join(' ') || topicTitle.trim();
}

export function parseGdeltSeenDate(seendate?: string): {
  iso: string;
  year?: string;
} {
  if (!seendate) {
    return { iso: new Date().toISOString() };
  }
  const m = seendate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/i);
  if (!m) {
    return { iso: new Date().toISOString() };
  }
  const [, yyyy, mm, dd, hh, min, ss] = m;
  const iso = `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}.000Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { iso: new Date().toISOString() };
  }
  return { iso: parsed.toISOString(), year: yyyy };
}

export async function searchGdeltNews(params: {
  topicTitle: string;
  subtitle?: string;
  days: number;
  maxRecords?: number;
}): Promise<{ sources: VerifiedSource[]; query: string }> {
  const query = buildGdeltQuery(params.topicTitle, params.subtitle);
  const clampedDays = Math.max(1, Math.min(30, Math.round(params.days || 7)));
  const maxRecords = params.maxRecords ?? 8;
  const cacheKey = `${query.toLowerCase()}|${clampedDays}d|${maxRecords}`;

  const cached = gdeltCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { sources: cached.sources, query: cached.query };
  }

  const endpoint =
    `https://api.gdeltproject.org/api/v2/doc/doc` +
    `?query=${encodeURIComponent(query)}` +
    `&mode=ArtList` +
    `&format=json` +
    `&maxrecords=${maxRecords}` +
    `&timespan=${clampedDays}d` +
    `&sort=HybridRel`;

  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(7000)
        : undefined;

    const response = await fetch(endpoint, { method: 'GET', signal });
    if (!response.ok) {
      return { sources: [], query };
    }

    const rawBody = await response.text();
    let data: GdeltApiResponse;
    try {
      data = JSON.parse(rawBody) as GdeltApiResponse;
    } catch {
      // GDELT can return plain text rate-limit notices
      return { sources: [], query };
    }

    const articles = data.articles ?? [];
    const seenUrls = new Set<string>();
    const sources: VerifiedSource[] = [];
    const retrievedAt = new Date().toISOString();

    for (const art of articles) {
      const url = art.url?.trim();
      const title = art.title?.trim();
      if (!url || !title) continue;

      const normalizedUrl = url.replace(/#.*$/, '');
      if (seenUrls.has(normalizedUrl)) continue;
      seenUrls.add(normalizedUrl);

      const domain = extractDomain(url, art.domain);
      const publisher = extractPublisherName(domain, art.domain);
      const { year } = parseGdeltSeenDate(art.seendate);
      const index = sources.length + 1;

      sources.push({
        id: `gdelt-${index}`,
        index,
        title,
        publisher,
        url,
        domain,
        publishedYear: year,
        retrievedAt,
        apa7: formatApa7Reference({
          title,
          publisher,
          url,
          publishedYear: year,
          retrievedAt,
        }),
      });
    }

    gdeltCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      sources,
      query,
    });

    return { sources, query };
  } catch {
    return { sources: [], query };
  }
}

export function buildFreeNewsContextBlock(sources: VerifiedSource[]): string {
  if (sources.length === 0) return '';
  const lines = sources.map(
    (s) => `[${s.index}] ${s.publisher} (${s.publishedYear ?? 's. f.'}): ${s.title}`
  );
  return `Titulares recientes verificados (úsalos como base y cita sus números como [1], [2] cuando correspondan):\n${lines.join('\n')}`;
}
