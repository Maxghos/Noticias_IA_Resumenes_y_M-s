import type {
  NewsArticle,
  TopicCategory,
  VerifiedSource,
} from '../types/models';
import {
  extractDomain,
  extractPublisherName,
  formatApa7Reference,
} from './citations';
import { buildGdeltQuery, parseGdeltSeenDate } from './freeNewsSearch';
import { getCachedFeed, saveCachedFeed } from '../storage/db';

export type FeedSectionId = 'portada' | 'tech' | 'economy' | 'science';

export interface FeedSection {
  id: FeedSectionId;
  emoji: string;
  label: string;
  category: TopicCategory;
  rssUrls: string[];
  gdeltQuery?: string;
}

export const FEED_SECTIONS: FeedSection[] = [
  {
    id: 'portada',
    emoji: '🔥',
    label: 'Portada',
    category: 'general',
    rssUrls: [
      'https://feeds.bbci.co.uk/mundo/rss.xml',
      'https://news.google.com/rss?hl=es-419&gl=CL&ceid=CL:es-419',
    ],
  },
  {
    id: 'tech',
    emoji: '🤖',
    label: 'IA & Tech',
    category: 'tech',
    rssUrls: [
      'https://www.xataka.com/feedburner.xml',
      'https://news.google.com/rss/search?q=inteligencia+artificial+tecnologia&hl=es-419&gl=CL&ceid=CL:es-419',
    ],
    gdeltQuery: 'artificial intelligence Nvidia OpenAI',
  },
  {
    id: 'economy',
    emoji: '💹',
    label: 'Economía',
    category: 'economy',
    rssUrls: [
      'https://news.google.com/rss/search?q=economia+mercados+inflacion&hl=es-419&gl=CL&ceid=CL:es-419',
    ],
    gdeltQuery: 'economia mercados inflacion',
  },
  {
    id: 'science',
    emoji: '🔬',
    label: 'Ciencia',
    category: 'science',
    rssUrls: [
      'https://news.google.com/rss/search?q=ciencia+energia+espacio&hl=es-419&gl=CL&ceid=CL:es-419',
    ],
    gdeltQuery: 'ciencia energia espacio',
  },
];

interface Rss2JsonItem {
  title?: string;
  pubDate?: string;
  link?: string;
  guid?: string;
  author?: string;
  thumbnail?: string;
  description?: string;
  content?: string;
  enclosure?: {
    link?: string;
    type?: string;
  };
}

interface Rss2JsonResponse {
  status?: string;
  feed?: {
    title?: string;
    link?: string;
  };
  items?: Rss2JsonItem[];
}

interface GdeltRawArticle {
  url?: string;
  title?: string;
  seendate?: string;
  domain?: string;
  socialimage?: string;
  language?: string;
}

interface HnHit {
  objectID?: string;
  title?: string;
  url?: string;
  created_at?: string;
  story_text?: string;
  author?: string;
}

const FEED_FRESH_MS = 10 * 60 * 1000;
const memoryFeedCache = new Map<string, { fetchedAt: number; articles: NewsArticle[] }>();

export function makeArticleId(url: string): string {
  const clean = url.trim().replace(/#.*$/, '');
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `art-${(hash >>> 0).toString(36)}`;
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseGoogleNewsTitle(
  rawTitle: string,
  fallbackPublisher: string
): { title: string; publisher: string } {
  const trimmed = stripHtmlToText(rawTitle);
  const sepIndex = trimmed.lastIndexOf(' - ');
  if (sepIndex > 12) {
    const candidateTitle = trimmed.slice(0, sepIndex).trim();
    const candidatePub = trimmed.slice(sepIndex + 3).trim();
    if (candidatePub.length >= 2 && candidatePub.length <= 48) {
      return {
        title: candidateTitle,
        publisher: candidatePub,
      };
    }
  }
  return {
    title: trimmed,
    publisher: fallbackPublisher,
  };
}

function isUsableImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('1x1') ||
    lower.includes('pixel') ||
    lower.includes('lh3.googleusercontent.com/j6_accomplishment') ||
    lower.includes('news.google.com/api/attachments') ||
    lower.endsWith('.svg')
  ) {
    return false;
  }
  return true;
}

export function extractImageFromRssItem(item: {
  thumbnail?: string;
  enclosure?: { link?: string; type?: string };
  description?: string;
  content?: string;
}): string | undefined {
  if (isUsableImageUrl(item.thumbnail)) {
    return item.thumbnail!.trim();
  }
  if (
    item.enclosure?.link &&
    (!item.enclosure.type || item.enclosure.type.startsWith('image/')) &&
    isUsableImageUrl(item.enclosure.link)
  ) {
    return item.enclosure.link.trim();
  }
  const blob = `${item.description ?? ''} ${item.content ?? ''}`;
  const imgMatch = blob.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (imgMatch?.[1] && isUsableImageUrl(imgMatch[1])) {
    return imgMatch[1].trim();
  }
  return undefined;
}

function normalizePubDate(rawDate?: string): { iso: string; year?: string } {
  if (!rawDate) return { iso: new Date().toISOString() };
  const parsed = new Date(rawDate.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date(rawDate);
    if (Number.isNaN(fallback.getTime())) {
      return { iso: new Date().toISOString() };
    }
    return {
      iso: fallback.toISOString(),
      year: String(fallback.getFullYear()),
    };
  }
  return {
    iso: parsed.toISOString(),
    year: String(parsed.getFullYear()),
  };
}

export function articleToVerifiedSource(
  article: NewsArticle,
  index = 1
): VerifiedSource {
  const retrievedAt = new Date().toISOString();
  const year =
    article.publishedYear ??
    (article.publishedAt ? String(new Date(article.publishedAt).getFullYear()) : undefined);

  return {
    id: `${article.id}-src-${index}`,
    index,
    title: article.title,
    publisher: article.publisher,
    url: article.url,
    domain: article.domain,
    publishedYear: year,
    retrievedAt,
    apa7:
      article.apa7 ||
      formatApa7Reference({
        title: article.title,
        publisher: article.publisher,
        url: article.url,
        publishedYear: year,
        retrievedAt,
      }),
  };
}

function createAbortSignal(timeoutMs = 8000): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

async function fetchRssViaRss2Json(
  rssUrl: string,
  category: TopicCategory
): Promise<NewsArticle[]> {
  try {
    const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
    const res = await fetch(apiUrl, { signal: createAbortSignal(8000) });
    if (!res.ok) return [];
    const json = (await res.json()) as Rss2JsonResponse;
    if (json.status !== 'ok' || !Array.isArray(json.items)) return [];

    const retrievedAt = new Date().toISOString();
    const isGoogleNewsFeed = rssUrl.includes('news.google.com');
    const feedTitle = json.feed?.title?.split(' - ')[0]?.trim() || '';

    const out: NewsArticle[] = [];
    for (const item of json.items) {
      const link = item.link?.trim();
      const rawTitle = item.title?.trim();
      if (!link || !rawTitle) continue;

      const domain = extractDomain(link);
      const fallbackPub =
        (!isGoogleNewsFeed && feedTitle) || extractPublisherName(domain);
      const { title, publisher } = isGoogleNewsFeed
        ? parseGoogleNewsTitle(rawTitle, fallbackPub)
        : { title: stripHtmlToText(rawTitle), publisher: fallbackPub };

      if (!title) continue;

      const rawDesc = stripHtmlToText(item.description || item.content || '');
      const cleanExcerpt =
        rawDesc &&
        rawDesc.toLowerCase() !== title.toLowerCase() &&
        !rawDesc.toLowerCase().startsWith(title.toLowerCase().slice(0, 32))
          ? rawDesc.slice(0, 220).trim()
          : `Cobertura reciente publicada por ${publisher}.`;

      const { iso, year } = normalizePubDate(item.pubDate);
      const imageUrl = extractImageFromRssItem(item);

      out.push({
        id: makeArticleId(link),
        title,
        excerpt: cleanExcerpt,
        publisher,
        domain,
        url: link,
        imageUrl,
        publishedAt: iso,
        publishedYear: year,
        category,
        feedOrigin: 'rss',
        apa7: formatApa7Reference({
          title,
          publisher,
          url: link,
          publishedYear: year,
          retrievedAt,
        }),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchGdeltFeed(
  queryText: string,
  category: TopicCategory,
  days = 7,
  maxRecords = 10
): Promise<NewsArticle[]> {
  try {
    const cleanQuery = buildGdeltQuery(queryText);
    const endpoint =
      `https://api.gdeltproject.org/api/v2/doc/doc` +
      `?query=${encodeURIComponent(cleanQuery)}` +
      `&mode=ArtList` +
      `&format=json` +
      `&maxrecords=${maxRecords}` +
      `&timespan=${days}d` +
      `&sort=HybridRel`;

    const res = await fetch(endpoint, { signal: createAbortSignal(8000) });
    if (!res.ok) return [];
    const raw = await res.text();
    let parsed: { articles?: GdeltRawArticle[] };
    try {
      parsed = JSON.parse(raw) as { articles?: GdeltRawArticle[] };
    } catch {
      return [];
    }

    const retrievedAt = new Date().toISOString();
    const out: NewsArticle[] = [];

    for (const art of parsed.articles ?? []) {
      const url = art.url?.trim();
      const title = art.title ? stripHtmlToText(art.title) : '';
      if (!url || !title) continue;

      const domain = extractDomain(url, art.domain);
      const publisher = extractPublisherName(domain, art.domain);
      const { iso, year } = parseGdeltSeenDate(art.seendate);
      const imageUrl = isUsableImageUrl(art.socialimage)
        ? art.socialimage!.trim()
        : undefined;

      out.push({
        id: makeArticleId(url),
        title,
        excerpt: `Nota informativa publicada en ${publisher} (${domain}).`,
        publisher,
        domain,
        url,
        imageUrl,
        publishedAt: iso,
        publishedYear: year,
        category,
        feedOrigin: 'gdelt',
        apa7: formatApa7Reference({
          title,
          publisher,
          url,
          publishedYear: year,
          retrievedAt,
        }),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchHackerNewsFallback(
  queryText: string,
  category: TopicCategory
): Promise<NewsArticle[]> {
  try {
    const cleanQuery = buildGdeltQuery(queryText);
    const endpoint = `https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=8&query=${encodeURIComponent(
      cleanQuery
    )}`;
    const res = await fetch(endpoint, { signal: createAbortSignal(7000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { hits?: HnHit[] };
    const retrievedAt = new Date().toISOString();
    const out: NewsArticle[] = [];

    for (const hit of data.hits ?? []) {
      const title = hit.title ? stripHtmlToText(hit.title) : '';
      const url =
        hit.url?.trim() ||
        (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : '');
      if (!title || !url) continue;

      const domain = extractDomain(url);
      const publisher = extractPublisherName(domain);
      const { iso, year } = normalizePubDate(hit.created_at);
      const excerpt = hit.story_text
        ? stripHtmlToText(hit.story_text).slice(0, 210)
        : `Discusión destacada y cobertura técnica en ${publisher}.`;

      out.push({
        id: makeArticleId(url),
        title,
        excerpt,
        publisher,
        domain,
        url,
        publishedAt: iso,
        publishedYear: year,
        category,
        feedOrigin: 'hn',
        apa7: formatApa7Reference({
          title,
          publisher,
          url,
          publishedYear: year,
          retrievedAt,
        }),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function mergeAndDedupeArticles(lists: NewsArticle[][]): NewsArticle[] {
  const seenUrls = new Set<string>();
  const seenTitlePrefixes = new Set<string>();
  const combined: NewsArticle[] = [];

  for (const list of lists) {
    for (const art of list) {
      if (!art.title || !art.url) continue;
      const normUrl = art.url.replace(/#.*$/, '').toLowerCase();
      const titlePrefix = art.title
        .toLowerCase()
        .replace(/[^a-z0-9áéíóúñ]/gi, '')
        .slice(0, 42);

      if (seenUrls.has(normUrl)) continue;
      if (titlePrefix.length >= 16 && seenTitlePrefixes.has(titlePrefix)) continue;

      seenUrls.add(normUrl);
      if (titlePrefix.length >= 16) seenTitlePrefixes.add(titlePrefix);
      combined.push(art);
    }
  }

  return combined.sort((a, b) => {
    const timeDiff = b.publishedAt.localeCompare(a.publishedAt);
    if (Math.abs(new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()) > 3600_000) {
      return timeDiff;
    }
    const imgScoreA = a.imageUrl ? 1 : 0;
    const imgScoreB = b.imageUrl ? 1 : 0;
    if (imgScoreA !== imgScoreB) return imgScoreB - imgScoreA;
    return timeDiff;
  });
}

export async function fetchLiveNewsFeed(params: {
  sectionId?: FeedSectionId;
  query?: string;
  category?: TopicCategory;
  forceRefresh?: boolean;
}): Promise<{ articles: NewsArticle[]; fromCache: boolean; feedKey: string }> {
  const trimmedQuery = params.query?.trim();
  const section = FEED_SECTIONS.find((s) => s.id === params.sectionId) ?? FEED_SECTIONS[0];
  const category = params.category ?? (trimmedQuery ? 'general' : section.category);
  const feedKey = trimmedQuery
    ? `query:${trimmedQuery.toLowerCase()}`
    : `section:${section.id}`;

  if (!params.forceRefresh) {
    const mem = memoryFeedCache.get(feedKey);
    if (mem && Date.now() - mem.fetchedAt < FEED_FRESH_MS && mem.articles.length > 0) {
      return { articles: mem.articles, fromCache: true, feedKey };
    }

    const dbEntry = await getCachedFeed(feedKey);
    if (
      dbEntry &&
      dbEntry.articles.length > 0 &&
      Date.now() - new Date(dbEntry.fetchedAt).getTime() < FEED_FRESH_MS
    ) {
      memoryFeedCache.set(feedKey, {
        fetchedAt: new Date(dbEntry.fetchedAt).getTime(),
        articles: dbEntry.articles,
      });
      return { articles: dbEntry.articles, fromCache: true, feedKey };
    }
  }

  const tasks: Array<Promise<NewsArticle[]>> = [];

  if (trimmedQuery) {
    const googleNewsRss = `https://news.google.com/rss/search?q=${encodeURIComponent(
      trimmedQuery
    )}&hl=es-419&gl=CL&ceid=CL:es-419`;
    tasks.push(fetchRssViaRss2Json(googleNewsRss, category));
    tasks.push(fetchGdeltFeed(trimmedQuery, category, 7, 10));
  } else {
    for (const rssUrl of section.rssUrls) {
      tasks.push(fetchRssViaRss2Json(rssUrl, category));
    }
    if (section.gdeltQuery) {
      tasks.push(fetchGdeltFeed(section.gdeltQuery, category, 5, 8));
    }
  }

  const settled = await Promise.allSettled(tasks);
  const lists = settled
    .filter((r): r is PromiseFulfilledResult<NewsArticle[]> => r.status === 'fulfilled')
    .map((r) => r.value);

  let articles = mergeAndDedupeArticles(lists);

  if (articles.length === 0) {
    const gdeltFallbackQuery = trimmedQuery || section.gdeltQuery || 'world news technology economy';
    if (trimmedQuery || section.id === 'portada' || section.gdeltQuery) {
      const gdeltList = await fetchGdeltFeed(gdeltFallbackQuery, category, 5, 10);
      articles = mergeAndDedupeArticles([gdeltList]);
    }
  }

  if (articles.length === 0) {
    const hnFallback = await fetchHackerNewsFallback(
      trimmedQuery || section.gdeltQuery || 'AI technology',
      category
    );
    articles = mergeAndDedupeArticles([hnFallback]);
  }

  if (articles.length > 0) {
    memoryFeedCache.set(feedKey, { fetchedAt: Date.now(), articles });
    await saveCachedFeed(feedKey, articles);
    return { articles, fromCache: false, feedKey };
  }

  // Offline fallback: return stale IndexedDB cache if network returned nothing
  const stale = await getCachedFeed(feedKey);
  if (stale && stale.articles.length > 0) {
    return { articles: stale.articles, fromCache: true, feedKey };
  }

  return { articles: [], fromCache: false, feedKey };
}
