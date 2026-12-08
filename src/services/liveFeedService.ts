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
import {
  getAllCachedFeeds,
  getCachedFeed,
  saveCachedFeed,
} from '../storage/db';
import { shouldSaveData } from '../utils/platform';

export type FeedSectionId = 'portada' | 'tech' | 'economy' | 'science';

export interface FeedSection {
  id: FeedSectionId;
  emoji: string;
  label: string;
  category: TopicCategory;
  rssUrls: string[];
  fallbackQuery?: string;
}

export interface FeedProgressUpdate {
  articles: NewsArticle[];
  fromCache: boolean;
  isPartial: boolean;
}

export const FEED_SECTIONS: FeedSection[] = [
  {
    id: 'portada',
    emoji: '🔥',
    label: 'Portada',
    category: 'general',
    rssUrls: [
      'https://feeds.bbci.co.uk/mundo/rss.xml',
      'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada',
    ],
    fallbackQuery: 'world news breaking',
  },
  {
    id: 'tech',
    emoji: '🤖',
    label: 'IA & Tech',
    category: 'tech',
    rssUrls: [
      'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/tecnologia/portada',
      'https://www.xataka.com/feedburner.xml',
    ],
    fallbackQuery: 'artificial intelligence Nvidia OpenAI',
  },
  {
    id: 'economy',
    emoji: '💹',
    label: 'Economía',
    category: 'economy',
    rssUrls: [
      'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada',
      'https://www.infobae.com/arc/outboundfeeds/rss/category/economia/',
    ],
    fallbackQuery: 'economia mercados inflacion',
  },
  {
    id: 'science',
    emoji: '🔬',
    label: 'Ciencia',
    category: 'science',
    rssUrls: [
      'https://feeds.bbci.co.uk/mundo/temas/ciencia/rss.xml',
      'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/ciencia/portada',
    ],
    fallbackQuery: 'ciencia energia espacio',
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
const FEED_STALE_MAX_MS = 24 * 60 * 60 * 1000;
const memoryFeedCache = new Map<string, { fetchedAt: number; articles: NewsArticle[] }>();

type ProgressCallback = (update: FeedProgressUpdate) => void;

const inflightFeeds = new Map<
  string,
  Promise<{ articles: NewsArticle[]; fromCache: boolean; feedKey: string }>
>();
const inflightListeners = new Map<string, Set<ProgressCallback>>();
const inflightPartials = new Map<string, NewsArticle[]>();

export function clearFeedRuntimeCache(): void {
  memoryFeedCache.clear();
  inflightFeeds.clear();
  inflightListeners.clear();
  inflightPartials.clear();
}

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

function createAbortSignal(timeoutMs = 4500, externalSignal?: AbortSignal): AbortSignal | undefined {
  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  if (!externalSignal) return timeoutSignal;
  if (!timeoutSignal) return externalSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

async function fetchRssViaRss2Json(
  rssUrl: string,
  category: TopicCategory
): Promise<NewsArticle[]> {
  try {
    const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
    const res = await fetch(apiUrl, { signal: createAbortSignal(4500) });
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

    const res = await fetch(endpoint, { signal: createAbortSignal(3500) });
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
    const res = await fetch(endpoint, { signal: createAbortSignal(3000) });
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

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export async function searchCachedArticles(query: string): Promise<NewsArticle[]> {
  const tokens = normalizeSearchText(query)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return [];

  const allPool: NewsArticle[][] = [];
  for (const entry of memoryFeedCache.values()) {
    allPool.push(entry.articles);
  }
  const dbEntries = await getAllCachedFeeds();
  for (const dbEntry of dbEntries) {
    allPool.push(dbEntry.articles);
  }

  const dedupedPool = mergeAndDedupeArticles(allPool);
  const scored: Array<{ score: number; article: NewsArticle }> = [];

  for (const art of dedupedPool) {
    const haystack = normalizeSearchText(
      `${art.title} ${art.excerpt} ${art.publisher}`
    );
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += 1;
      }
    }
    if (score > 0) {
      scored.push({ score, article: art });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.article.publishedAt.localeCompare(a.article.publishedAt);
  });

  return scored.slice(0, 15).map((s) => s.article);
}

function attachInflightListener(
  feedKey: string,
  callback: ProgressCallback | undefined,
  signal?: AbortSignal
): void {
  if (!callback || signal?.aborted) return;
  let set = inflightListeners.get(feedKey);
  if (!set) {
    set = new Set();
    inflightListeners.set(feedKey, set);
  }
  const wrapped: ProgressCallback = (update) => {
    if (signal?.aborted) return;
    callback(update);
  };
  set.add(wrapped);
  const partial = inflightPartials.get(feedKey);
  if (partial && partial.length > 0 && !signal?.aborted) {
    callback({ articles: partial, fromCache: false, isPartial: true });
  }
}

export async function fetchLiveNewsFeed(params: {
  sectionId?: FeedSectionId;
  query?: string;
  category?: TopicCategory;
  forceRefresh?: boolean;
  onProgress?: ProgressCallback;
  signal?: AbortSignal;
}): Promise<{ articles: NewsArticle[]; fromCache: boolean; feedKey: string }> {
  const trimmedQuery = params.query?.trim();
  const section =
    FEED_SECTIONS.find((s) => s.id === params.sectionId) ?? FEED_SECTIONS[0];
  const category = params.category ?? (trimmedQuery ? 'general' : section.category);
  const feedKey = trimmedQuery
    ? `query:${trimmedQuery.toLowerCase()}`
    : `section:${section.id}`;

  if (params.signal?.aborted) {
    return { articles: [], fromCache: false, feedKey };
  }

  let staleArticles: NewsArticle[] | null = null;

  if (!params.forceRefresh) {
    const now = Date.now();
    const mem = memoryFeedCache.get(feedKey);
    if (mem && mem.articles.length > 0) {
      const memAge = now - mem.fetchedAt;
      if (memAge < FEED_FRESH_MS) {
        return { articles: mem.articles, fromCache: true, feedKey };
      }
      if (memAge < FEED_STALE_MAX_MS) {
        staleArticles = mem.articles;
      }
    }

    if (!mem || mem.articles.length === 0) {
      const dbEntry = await getCachedFeed(feedKey);
      if (params.signal?.aborted) {
        return { articles: [], fromCache: false, feedKey };
      }
      if (dbEntry && dbEntry.articles.length > 0) {
        const dbTs = new Date(dbEntry.fetchedAt).getTime();
        memoryFeedCache.set(feedKey, {
          fetchedAt: dbTs,
          articles: dbEntry.articles,
        });
        const dbAge = now - dbTs;
        if (dbAge < FEED_FRESH_MS) {
          return { articles: dbEntry.articles, fromCache: true, feedKey };
        }
        if (dbAge < FEED_STALE_MAX_MS) {
          staleArticles = dbEntry.articles;
        }
      }
    }

    if (staleArticles && staleArticles.length > 0) {
      if (!params.signal?.aborted) {
        params.onProgress?.({
          articles: staleArticles,
          fromCache: true,
          isPartial: true,
        });
      }
    } else if (trimmedQuery) {
      const localMatches = await searchCachedArticles(trimmedQuery);
      if (params.signal?.aborted) {
        return { articles: [], fromCache: false, feedKey };
      }
      if (localMatches.length > 0) {
        staleArticles = localMatches;
        params.onProgress?.({
          articles: localMatches,
          fromCache: true,
          isPartial: true,
        });
      }
    }

    const existingJob = inflightFeeds.get(feedKey);
    if (existingJob) {
      attachInflightListener(feedKey, params.onProgress, params.signal);
      return existingJob;
    }
  }

  const listeners = new Set<ProgressCallback>();
  inflightListeners.set(feedKey, listeners);
  if (params.onProgress && !params.signal?.aborted) {
    listeners.add((update) => {
      if (params.signal?.aborted) return;
      params.onProgress?.(update);
    });
  }

  const notifyListeners = (
    articles: NewsArticle[],
    fromCache: boolean,
    isPartial: boolean
  ) => {
    const activeSet = inflightListeners.get(feedKey);
    if (!activeSet) return;
    for (const cb of activeSet) {
      cb({ articles, fromCache, isPartial });
    }
  };

  const fallbackArticlesSnapshot = staleArticles;

  const jobPromise = (async (): Promise<{
    articles: NewsArticle[];
    fromCache: boolean;
    feedKey: string;
  }> => {
    const collectedLists: NewsArticle[][] = [];
    let latestMerged: NewsArticle[] = [];

    const pushList = (items: NewsArticle[]) => {
      if (items.length === 0) return;
      collectedLists.push(items);
      latestMerged = mergeAndDedupeArticles(collectedLists);
      inflightPartials.set(feedKey, latestMerged);
      notifyListeners(latestMerged, false, true);
    };

    if (trimmedQuery) {
      const googleNewsRss = `https://news.google.com/rss/search?q=${encodeURIComponent(
        trimmedQuery
      )}&hl=es-419&gl=CL&ceid=CL:es-419`;

      const rssWithImmediateHnFallback = fetchRssViaRss2Json(
        googleNewsRss,
        category
      ).then(async (rssItems) => {
        if (rssItems.length > 0) {
          pushList(rssItems);
          return;
        }
        const hnItems = await fetchHackerNewsFallback(trimmedQuery, category);
        pushList(hnItems);
      });

      const gdeltTask = fetchGdeltFeed(trimmedQuery, category, 7, 10).then(
        (gdeltItems) => {
          pushList(gdeltItems);
        }
      );

      await Promise.allSettled([rssWithImmediateHnFallback, gdeltTask]);
    } else {
      const rssTasks = section.rssUrls.map((rssUrl) =>
        fetchRssViaRss2Json(rssUrl, category).then((items) => {
          pushList(items);
        })
      );
      await Promise.allSettled(rssTasks);

      if (latestMerged.length === 0) {
        const gdeltList = await fetchGdeltFeed(
          section.fallbackQuery || section.label,
          category,
          5,
          8
        );
        pushList(gdeltList);
      }

      if (latestMerged.length === 0) {
        const hnList = await fetchHackerNewsFallback(
          section.fallbackQuery || 'AI technology',
          category
        );
        pushList(hnList);
      }
    }

    if (latestMerged.length > 0) {
      memoryFeedCache.set(feedKey, {
        fetchedAt: Date.now(),
        articles: latestMerged,
      });
      await saveCachedFeed(feedKey, latestMerged);
      return { articles: latestMerged, fromCache: false, feedKey };
    }

    if (fallbackArticlesSnapshot && fallbackArticlesSnapshot.length > 0) {
      return { articles: fallbackArticlesSnapshot, fromCache: true, feedKey };
    }

    const stale = await getCachedFeed(feedKey);
    if (stale && stale.articles.length > 0) {
      return { articles: stale.articles, fromCache: true, feedKey };
    }

    return { articles: [], fromCache: false, feedKey };
  })().finally(() => {
    if (inflightFeeds.get(feedKey) === jobPromise) {
      inflightFeeds.delete(feedKey);
      inflightListeners.delete(feedKey);
      inflightPartials.delete(feedKey);
    }
  });

  inflightFeeds.set(feedKey, jobPromise);
  return jobPromise;
}

export function prefetchFeedSections(activeSectionId: FeedSectionId): () => void {
  if (typeof window === 'undefined' || shouldSaveData()) {
    return () => {};
  }
  const remaining = FEED_SECTIONS.filter((sec) => sec.id !== activeSectionId);
  const timers: number[] = [];
  let cancelled = false;

  remaining.forEach((sec, idx) => {
    const delayMs = 1100 + idx * 1300;
    const timer = window.setTimeout(() => {
      if (cancelled || shouldSaveData()) return;
      void fetchLiveNewsFeed({ sectionId: sec.id }).catch(() => {});
    }, delayMs);
    timers.push(timer);
  });

  return () => {
    cancelled = true;
    timers.forEach((t) => window.clearTimeout(t));
  };
}
