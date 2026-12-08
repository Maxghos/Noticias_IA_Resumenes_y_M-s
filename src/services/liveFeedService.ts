import type {
  FeedSortMode,
  FreshnessWindow,
  NewsArticle,
  TopicCategory,
  VerifiedSource,
} from '../types/models';
import {
  cleanFeedTitle,
  extractDomain,
  extractPublisherName,
  formatApa7Reference,
  isKnownPublisherDomain,
  unwrapArticleUrl,
} from './citations';
import { buildGdeltQuery, parseGdeltSeenDate } from './freeNewsSearch';
import {
  annotateCorroboration,
  evaluateArticleCredibility,
  rankAndFilterArticles,
} from './newsCredibility';
import {
  buildBingNewsRssUrl,
  buildSearchPlan,
  normalizeQueryText,
  type SearchPlan,
} from './newsQueryEngine';
import {
  getAllCachedFeeds,
  getCachedFeed,
  saveCachedFeed,
} from '../storage/db';
import { shouldSaveData } from '../utils/platform';

export type FeedSectionId = 'portada' | 'tech' | 'economy' | 'science' | 'sports';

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
  {
    id: 'sports',
    emoji: '⚽',
    label: 'Deportes',
    category: 'sports',
    rssUrls: [
      'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/deportes/portada',
      'https://feeds.as.com/mrss-s/pages/as/site/as.com/section/futbol/portada/',
    ],
    fallbackQuery: 'futbol deportes resultados',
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
    const rawFeedTitleLower = (json.feed?.title ?? '').toLowerCase();
    const isGoogleNewsFeed =
      rssUrl.includes('news.google.com') ||
      rawFeedTitleLower.includes('google news') ||
      rawFeedTitleLower.includes('google noticias');
    const isBingFeed = rssUrl.includes('bing.com/news') && !isGoogleNewsFeed;
    const feedTitle = cleanFeedTitle(json.feed?.title);

    const out: NewsArticle[] = [];
    for (const item of json.items) {
      const rawLink = item.link?.trim();
      const rawTitle = item.title?.trim();
      if (!rawLink || !rawTitle) continue;

      const link = unwrapArticleUrl(rawLink);
      if (!link) continue;

      const domain = extractDomain(link);
      const mappedPublisher = extractPublisherName(domain);
      const directPub =
        isKnownPublisherDomain(domain) || !feedTitle ? mappedPublisher : feedTitle;

      const { title, publisher } = isGoogleNewsFeed
        ? parseGoogleNewsTitle(rawTitle, mappedPublisher)
        : isBingFeed
          ? { title: stripHtmlToText(rawTitle), publisher: mappedPublisher }
          : { title: stripHtmlToText(rawTitle), publisher: directPub };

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
      const credibility = evaluateArticleCredibility({
        title,
        domain,
        publisher,
        url: link,
      });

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
        feedOrigin: isBingFeed ? 'bing' : 'rss',
        credibilityTier: credibility.tier,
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
      const credibility = evaluateArticleCredibility({
        title,
        domain,
        publisher,
        url,
      });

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
        credibilityTier: credibility.tier,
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
        credibilityTier: evaluateArticleCredibility({
          title,
          domain,
          publisher,
          url,
        }).tier,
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
  const urlToIndex = new Map<string, number>();
  const titlePrefixToIndex = new Map<string, number>();
  const combined: NewsArticle[] = [];

  const upgradeDuplicate = (idx: number, dup: NewsArticle) => {
    const cur = combined[idx];
    if (!cur.imageUrl && dup.imageUrl) {
      combined[idx] = { ...cur, imageUrl: dup.imageUrl };
    }
    const updated = combined[idx];
    if (dup.credibilityTier === 'verified' && updated.credibilityTier !== 'verified') {
      combined[idx] = {
        ...updated,
        publisher: dup.publisher,
        domain: dup.domain,
        url: dup.url,
        credibilityTier: dup.credibilityTier,
        apa7: dup.apa7,
      };
    }
  };

  for (const list of lists) {
    for (const art of list) {
      if (!art.title || !art.url) continue;
      const normUrl = art.url.replace(/#.*$/, '').toLowerCase();
      const titlePrefix = art.title
        .toLowerCase()
        .replace(/[^a-z0-9áéíóúñ]/gi, '')
        .slice(0, 42);

      const urlMatch = urlToIndex.get(normUrl);
      if (urlMatch !== undefined) {
        upgradeDuplicate(urlMatch, art);
        continue;
      }

      if (titlePrefix.length >= 16) {
        const titleMatch = titlePrefixToIndex.get(titlePrefix);
        if (titleMatch !== undefined) {
          upgradeDuplicate(titleMatch, art);
          continue;
        }
      }

      const idx = combined.length;
      urlToIndex.set(normUrl, idx);
      if (titlePrefix.length >= 16) titlePrefixToIndex.set(titlePrefix, idx);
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

export async function searchCachedArticles(
  queryOrPlan: SearchPlan | string
): Promise<NewsArticle[]> {
  const plan =
    typeof queryOrPlan === 'string'
      ? buildSearchPlan({ query: queryOrPlan })
      : queryOrPlan;

  const normPrimary = normalizeQueryText(plan.primaryQuery);
  const aliasNorms = plan.aliasTerms.map(normalizeQueryText).filter(Boolean);
  const excludeNorms = plan.excludeTerms.map(normalizeQueryText).filter(Boolean);

  if (plan.primaryTokens.length === 0 && aliasNorms.length === 0 && !normPrimary) {
    return [];
  }

  const allPool: NewsArticle[][] = [];
  for (const entry of memoryFeedCache.values()) {
    allPool.push(entry.articles);
  }
  const dbEntries = await getAllCachedFeeds();
  for (const dbEntry of dbEntries) {
    allPool.push(dbEntry.articles);
  }

  const dedupedPool = mergeAndDedupeArticles(allPool);
  const candidates: NewsArticle[] = [];

  for (const art of dedupedPool) {
    const haystack = normalizeQueryText(
      `${art.title} ${art.excerpt} ${art.publisher} ${art.domain}`
    );
    if (excludeNorms.some((ex) => haystack.includes(ex))) {
      continue;
    }

    const matchesPrimaryPhrase = Boolean(normPrimary && haystack.includes(normPrimary));
    const matchesAlias = aliasNorms.some((alias) => haystack.includes(alias));
    let tokenMatches = 0;
    for (const tok of plan.primaryTokens) {
      if (haystack.includes(tok)) tokenMatches += 1;
    }
    const minTokens = Math.max(1, Math.ceil(plan.primaryTokens.length * 0.6));

    if (matchesPrimaryPhrase || matchesAlias || tokenMatches >= minTokens) {
      candidates.push(art);
    }
  }

  return rankAndFilterArticles(candidates, { plan, sortMode: 'best' }).slice(0, 15);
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
  topicTitle?: string;
  keywords?: string[];
  subtitle?: string;
  excludeKeywords?: string[];
  freshness?: FreshnessWindow;
  verifiedOnly?: boolean;
  sortMode?: FeedSortMode;
  category?: TopicCategory;
  forceRefresh?: boolean;
  onProgress?: ProgressCallback;
  signal?: AbortSignal;
}): Promise<{ articles: NewsArticle[]; fromCache: boolean; feedKey: string }> {
  const trimmedQuery = params.query?.trim();
  const trimmedTopicTitle = params.topicTitle?.trim();
  const isSearchMode = Boolean(trimmedQuery || trimmedTopicTitle);
  const section =
    FEED_SECTIONS.find((s) => s.id === params.sectionId) ?? FEED_SECTIONS[0];
  const category = params.category ?? (isSearchMode ? 'general' : section.category);

  const searchPlan = isSearchMode
    ? buildSearchPlan({
        query: trimmedQuery,
        topicTitle: trimmedTopicTitle,
        keywords: params.keywords,
        subtitle: params.subtitle,
        excludeKeywords: params.excludeKeywords,
        freshness: params.freshness,
      })
    : undefined;

  const feedKey = searchPlan ? searchPlan.cacheKey : `section:${section.id}`;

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
    } else if (searchPlan) {
      const localMatches = await searchCachedArticles(searchPlan);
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
    let latestProcessed: NewsArticle[] = [];

    const finalizeList = (rawMerged: NewsArticle[]): NewsArticle[] => {
      if (searchPlan) {
        return rankAndFilterArticles(rawMerged, {
          plan: searchPlan,
          sortMode: params.sortMode ?? 'best',
          verifiedOnly: params.verifiedOnly,
          freshness: params.freshness ?? searchPlan.freshness,
        });
      }
      return annotateCorroboration(rawMerged);
    };

    const pushList = (items: NewsArticle[]) => {
      if (items.length === 0) return;
      collectedLists.push(items);
      const merged = mergeAndDedupeArticles(collectedLists);
      latestProcessed = finalizeList(merged);
      inflightPartials.set(feedKey, latestProcessed);
      notifyListeners(latestProcessed, false, true);
    };

    if (searchPlan && searchPlan.primaryQuery) {
      const bingPrimaryUrl = buildBingNewsRssUrl(
        searchPlan.primaryQuery,
        searchPlan.freshness
      );
      const bingTasks: Array<Promise<NewsArticle[]>> = [
        fetchRssViaRss2Json(bingPrimaryUrl, category).then((items) => {
          pushList(items);
          return items;
        }),
      ];

      if (searchPlan.secondaryQuery) {
        const bingSecondaryUrl = buildBingNewsRssUrl(
          searchPlan.secondaryQuery,
          searchPlan.freshness
        );
        bingTasks.push(
          fetchRssViaRss2Json(bingSecondaryUrl, category).then((items) => {
            pushList(items);
            return items;
          })
        );
      }

      const settledBing = await Promise.all(bingTasks);
      const bingCount = settledBing.reduce((acc, list) => acc + list.length, 0);

      if (latestProcessed.length < 3 || bingCount < 3) {
        const gdeltDays =
          searchPlan.freshness === '24h'
            ? 2
            : searchPlan.freshness === '30d'
              ? 30
              : 7;

        const gdeltFallbackTask = fetchGdeltFeed(
          searchPlan.primaryQuery,
          category,
          gdeltDays,
          10
        ).then((gdeltItems) => {
          pushList(gdeltItems);
          return gdeltItems;
        });

        const shouldRunImmediateHn =
          bingCount === 0 && (category === 'tech' || category === 'science');

        if (shouldRunImmediateHn) {
          const hnTask = fetchHackerNewsFallback(
            searchPlan.primaryQuery,
            category
          ).then((hnItems) => {
            pushList(hnItems);
            return hnItems;
          });
          await Promise.allSettled([gdeltFallbackTask, hnTask]);
        } else {
          await gdeltFallbackTask;
        }
      }
    } else {
      const rssTasks = section.rssUrls.map((rssUrl) =>
        fetchRssViaRss2Json(rssUrl, category).then((items) => {
          pushList(items);
        })
      );
      await Promise.allSettled(rssTasks);

      if (latestProcessed.length === 0) {
        const gdeltList = await fetchGdeltFeed(
          section.fallbackQuery || section.label,
          category,
          5,
          8
        );
        pushList(gdeltList);
      }

      if (
        latestProcessed.length === 0 &&
        (section.id === 'tech' || section.id === 'science')
      ) {
        const hnList = await fetchHackerNewsFallback(
          section.fallbackQuery || 'AI technology',
          category
        );
        pushList(hnList);
      }
    }

    if (latestProcessed.length > 0) {
      memoryFeedCache.set(feedKey, {
        fetchedAt: Date.now(),
        articles: latestProcessed,
      });
      await saveCachedFeed(feedKey, latestProcessed);
      return { articles: latestProcessed, fromCache: false, feedKey };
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
    const delayMs = 1500 + idx * 1700;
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
