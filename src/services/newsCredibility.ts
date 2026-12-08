import type {
  CredibilityTier,
  FeedSortMode,
  FreshnessWindow,
  NewsArticle,
} from '../types/models';
import { isTrustedNewsDomain } from './citations';
import { normalizeQueryText, type SearchPlan } from './newsQueryEngine';

const CLICKBAIT_TITLE_PATTERNS = [
  /no vas a creer/i,
  /te dejar[aá] sin palabras/i,
  /impactante video viral/i,
  /rumor sin confirmar/i,
  /hor[oó]scopo/i,
  /predicci[oó]n astral/i,
  /hazte rico r[aá]pido/i,
  /!!!+/,
];

const LOW_CREDIBILITY_DOMAIN_PATTERNS = [
  /apuesta/i,
  /casino/i,
  /bet365|1xbet|betano|betsson/i,
  /slots?/i,
  /clickbait/i,
  /tarot/i,
];

const CLUSTER_STOPWORDS = new Set([
  'para',
  'como',
  'pero',
  'tras',
  'luego',
  'este',
  'esta',
  'estos',
  'estas',
  'entre',
  'sobre',
  'hacia',
  'desde',
  'hasta',
  'ante',
  'contra',
  'donde',
  'cuando',
  'quien',
  'cual',
  'fueron',
  'tiene',
  'tienen',
  'puede',
  'pueden',
  'hace',
  'video',
  'nota',
  'ultima',
  'hora',
  'about',
  'with',
  'from',
  'that',
  'this',
  'after',
]);

function isExcessiveAllCaps(title: string): boolean {
  const letters = title.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  if (letters.length < 22) return false;
  const upper = letters.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, '');
  return upper.length / letters.length > 0.65;
}

export function evaluateArticleCredibility(
  article: Pick<NewsArticle, 'title' | 'domain' | 'publisher' | 'url'>
): { tier: CredibilityTier; scoreDelta: number } {
  const domainLower = article.domain.toLowerCase();
  if (LOW_CREDIBILITY_DOMAIN_PATTERNS.some((re) => re.test(domainLower))) {
    return { tier: 'low', scoreDelta: -30 };
  }

  if (
    CLICKBAIT_TITLE_PATTERNS.some((re) => re.test(article.title)) ||
    isExcessiveAllCaps(article.title)
  ) {
    return { tier: 'low', scoreDelta: -26 };
  }

  if (isTrustedNewsDomain(article.domain)) {
    return { tier: 'verified', scoreDelta: 22 };
  }

  return { tier: 'standard', scoreDelta: 0 };
}

export function computeEventClusterTokens(title: string): string[] {
  const tokens = normalizeQueryText(title)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !CLUSTER_STOPWORDS.has(t));
  return Array.from(new Set(tokens));
}

export function annotateCorroboration(articles: NewsArticle[]): NewsArticle[] {
  if (articles.length === 0) return articles;

  const meta = articles.map((art) => ({
    domain: art.domain.replace(/^www\./i, '').toLowerCase(),
    ts: new Date(art.publishedAt).getTime(),
    tokens: computeEventClusterTokens(art.title),
  }));

  const FORTY_EIGHT_HOURS = 48 * 3600_000;

  return articles.map((art, i) => {
    const base = meta[i];
    const cred = evaluateArticleCredibility(art);
    const matchingDomains = new Set<string>([base.domain]);

    if (base.tokens.length >= 3) {
      const baseSet = new Set(base.tokens);
      for (let j = 0; j < articles.length; j++) {
        if (i === j) continue;
        const other = meta[j];
        if (!other.domain || other.domain === base.domain) continue;
        if (
          Number.isFinite(base.ts) &&
          Number.isFinite(other.ts) &&
          Math.abs(base.ts - other.ts) > FORTY_EIGHT_HOURS
        ) {
          continue;
        }

        let shared = 0;
        for (const tok of other.tokens) {
          if (baseSet.has(tok)) shared += 1;
        }
        const minSharedNeeded =
          Math.min(base.tokens.length, other.tokens.length) <= 4 ? 2 : 3;
        if (shared >= minSharedNeeded) {
          matchingDomains.add(other.domain);
        }
      }
    }

    const corroboratedCount = matchingDomains.size;
    return {
      ...art,
      credibilityTier: cred.tier,
      ...(corroboratedCount >= 2 ? { corroboratedCount } : {}),
    };
  });
}

function getFreshnessWindowMs(freshness: FreshnessWindow): number {
  switch (freshness) {
    case '24h':
      // Add subtle timezone/RSS lag buffer (+8h)
      return 32 * 3600_000;
    case '30d':
      return 31 * 24 * 3600_000;
    default:
      return 8 * 24 * 3600_000;
  }
}

function computeFreshnessScore(ageMs: number): number {
  if (ageMs <= 3 * 3600_000) return 44;
  if (ageMs <= 12 * 3600_000) return 34;
  if (ageMs <= 24 * 3600_000) return 25;
  if (ageMs <= 72 * 3600_000) return 14;
  if (ageMs <= 7 * 24 * 3600_000) return 6;
  return -8;
}

function computeRelevance(
  art: NewsArticle,
  plan: SearchPlan
): { entityScore: number; totalRelevance: number } {
  const normTitle = normalizeQueryText(art.title);
  const normExcerpt = normalizeQueryText(art.excerpt);
  const normAll = `${normTitle} ${normExcerpt}`;

  let entityScore = 0;
  const normPrimary = normalizeQueryText(plan.primaryQuery);

  if (normPrimary && normTitle.includes(normPrimary)) {
    entityScore += 42;
  } else if (normPrimary && normExcerpt.includes(normPrimary)) {
    entityScore += 28;
  } else if (plan.primaryTokens.length > 0) {
    let titleHits = 0;
    let bodyHits = 0;
    for (const tok of plan.primaryTokens) {
      if (normTitle.includes(tok)) titleHits += 1;
      else if (normExcerpt.includes(tok)) bodyHits += 1;
    }
    const tokenRatio = (titleHits + bodyHits * 0.7) / plan.primaryTokens.length;
    if (tokenRatio >= 0.5) {
      entityScore += Math.round(tokenRatio * 34);
    }
  }

  for (const alias of plan.aliasTerms) {
    const normAlias = normalizeQueryText(alias);
    if (!normAlias) continue;
    if (normTitle.includes(normAlias)) {
      entityScore += 28;
    } else if (normExcerpt.includes(normAlias)) {
      entityScore += 18;
    }
  }

  let contextScore = 0;
  for (const ctx of plan.contextTerms) {
    const normCtx = normalizeQueryText(ctx);
    if (!normCtx) continue;
    if (normAll.includes(normCtx)) {
      contextScore += 10;
    }
  }

  return {
    entityScore,
    totalRelevance: entityScore + Math.min(20, contextScore),
  };
}

export function rankAndFilterArticles(
  articles: NewsArticle[],
  options: {
    plan?: SearchPlan;
    sortMode?: FeedSortMode;
    verifiedOnly?: boolean;
    freshness?: FreshnessWindow;
    nowMs?: number;
  } = {}
): NewsArticle[] {
  if (articles.length === 0) return [];

  const nowMs = options.nowMs ?? Date.now();
  const sortMode = options.sortMode ?? 'best';
  const freshness = options.freshness ?? options.plan?.freshness;
  const annotated = annotateCorroboration(articles);

  // 1. Exclusions hard filter
  const excludedNorm = (options.plan?.excludeTerms ?? [])
    .map((e) => normalizeQueryText(e))
    .filter(Boolean);

  let pool =
    excludedNorm.length > 0
      ? annotated.filter((art) => {
          const text = normalizeQueryText(
            `${art.title} ${art.excerpt} ${art.publisher} ${art.domain}`
          );
          return !excludedNorm.some((term) => text.includes(term));
        })
      : annotated;

  // 2. Verified-only filter (preserve at least non-low if strictly verified would leave 0)
  if (options.verifiedOnly) {
    const verifiedMatches = pool.filter((a) => a.credibilityTier === 'verified');
    if (verifiedMatches.length > 0) {
      pool = verifiedMatches;
    } else {
      pool = pool.filter((a) => a.credibilityTier !== 'low');
    }
  }

  // 3. Freshness window filter (gracefully keeps fallback if < 2 inside window)
  if (freshness) {
    const maxAgeMs = getFreshnessWindowMs(freshness);
    const recentPool = pool.filter((a) => {
      const ts = new Date(a.publishedAt).getTime();
      if (!Number.isFinite(ts)) return true;
      return nowMs - ts <= maxAgeMs;
    });
    if (recentPool.length >= 2) {
      pool = recentPool;
    }
  }

  // 4. Score relevance + drift gate
  const scored = pool.map((art) => {
    const ts = new Date(art.publishedAt).getTime();
    const ageMs = Number.isFinite(ts) ? Math.max(0, nowMs - ts) : 7 * 24 * 3600_000;
    const freshnessScore = computeFreshnessScore(ageMs);
    const cred = evaluateArticleCredibility(art);
    const corrBonus =
      (art.corroboratedCount ?? 0) >= 2
        ? Math.min(18, ((art.corroboratedCount ?? 1) - 1) * 9)
        : 0;
    const imgBonus = art.imageUrl ? 4 : 0;

    const rel = options.plan
      ? computeRelevance(art, options.plan)
      : { entityScore: 0, totalRelevance: 0 };

    const compositeScore =
      rel.totalRelevance + freshnessScore + cred.scoreDelta + corrBonus + imgBonus;

    return {
      article: {
        ...art,
        relevanceScore: Math.round(compositeScore),
      } satisfies NewsArticle,
      entityScore: rel.entityScore,
      compositeScore,
      ts: Number.isFinite(ts) ? ts : 0,
    };
  });

  let gated = scored;
  if (options.plan) {
    const onTopicCount = scored.filter((item) => item.entityScore > 0).length;
    if (onTopicCount >= 3) {
      gated = scored.filter((item) => item.entityScore > 0);
    }
  }

  gated.sort((a, b) => {
    if (sortMode === 'newest') {
      const hourDiff = b.ts - a.ts;
      if (Math.abs(hourDiff) > 60_000) {
        return hourDiff;
      }
      return b.compositeScore - a.compositeScore;
    }

    if (b.compositeScore !== a.compositeScore) {
      return b.compositeScore - a.compositeScore;
    }
    return b.ts - a.ts;
  });

  return gated.map((item) => item.article);
}
