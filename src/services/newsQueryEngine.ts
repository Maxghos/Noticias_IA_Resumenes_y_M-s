import type { FreshnessWindow } from '../types/models';

export interface SearchPlan {
  primaryQuery: string;
  secondaryQuery?: string;
  primaryTokens: string[];
  aliasTerms: string[];
  contextTerms: string[];
  excludeTerms: string[];
  freshness: FreshnessWindow;
  cacheKey: string;
}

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
  'unos',
  'unas',
  'que',
  'como',
  'se',
  'su',
  'sus',
  'ya',
  'mas',
]);

const SPANISH_META_FILLERS = new Set([
  'demas',
  'etc',
  'etcetera',
  'noticias',
  'noticia',
  'actualidad',
  'recientes',
  'reciente',
  'ultimas',
  'ultima',
  'ultimos',
  'ultimo',
  'hoy',
  'ahora',
  'sobre',
  'acerca',
  'relacionado',
  'relacionados',
  'relacionadas',
  'otros',
  'otras',
  'otro',
  'otra',
  'mas',
  'todo',
  'todos',
  'todas',
  'cosas',
  'tema',
  'temas',
  'info',
  'informacion',
  'general',
]);

const BROAD_CONTEXT_TERMS = new Set([
  'futbol',
  'deporte',
  'deportes',
  'tecnologia',
  'ia',
  'ai',
  'economia',
  'finanzas',
  'ciencia',
  'politica',
  'mercados',
  'mercado',
  'cine',
  'musica',
  'videojuegos',
  'salud',
  'energia',
  'clima',
  'mundo',
  'chile',
  'espana',
  'latam',
  'europa',
  'nube',
  'chips',
  'modelos',
  'lanzamientos',
  'competencia',
]);

export function normalizeQueryText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function tokenizeSignificant(text: string): string[] {
  return normalizeQueryText(text)
    .split(/[^a-z0-9]+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !SPANISH_STOPWORDS.has(t) &&
        !SPANISH_META_FILLERS.has(t) &&
        !/^\d{7,}$/.test(t)
    );
}

function extractInlineExclusions(raw: string): {
  cleaned: string;
  excluded: string[];
} {
  const excluded: string[] = [];
  const cleaned = raw
    .replace(/(?:^|[\s,;])-([A-Za-zÀ-ÿ0-9_-]{2,})/g, (_m, term: string) => {
      const cleanTerm = term.trim();
      if (cleanTerm) excluded.push(cleanTerm);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { cleaned, excluded };
}

function stripFillerWordsFromPhrase(phrase: string): string {
  const words = phrase
    .replace(/[()[\]{}"']/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => {
      const norm = normalizeQueryText(w).replace(/[^a-z0-9]/g, '');
      return norm.length > 0 && !SPANISH_META_FILLERS.has(norm);
    });
  return words.join(' ').trim();
}

export function parseKeywordList(raw?: string | string[]): string[] {
  if (!raw) return [];
  const rawList = Array.isArray(raw) ? raw : [raw];
  const parts = rawList.flatMap((entry) => entry.split(/[,;|/\n]+/));

  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of parts) {
    const cleaned = part
      .replace(/^#+/, '')
      .replace(/^[\s\-]+|[\s\-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;

    // Also strip internal multi-word filler phrases like "y demás" -> skip if only fillers
    const remainingWords = cleaned
      .split(/\s+/)
      .filter((w) => {
        const normWord = normalizeQueryText(w).replace(/[^a-z0-9]/g, '');
        return (
          normWord.length > 0 &&
          !SPANISH_META_FILLERS.has(normWord) &&
          !SPANISH_STOPWORDS.has(normWord)
        );
      });

    if (remainingWords.length === 0) continue;
    const candidate = remainingWords.join(' ');
    const normKey = normalizeQueryText(candidate);
    if (normKey.length < 2 || seen.has(normKey)) continue;

    seen.add(normKey);
    result.push(candidate);
  }

  return result;
}

export function buildSearchPlan(input: {
  query?: string;
  topicTitle?: string;
  keywords?: string[];
  subtitle?: string;
  excludeKeywords?: string[];
  freshness?: FreshnessWindow;
}): SearchPlan {
  const freshness: FreshnessWindow = input.freshness ?? '7d';
  const exclusionsSet = new Map<string, string>();
  const addExclusion = (raw: string) => {
    const clean = raw.replace(/^-+/, '').trim();
    const norm = normalizeQueryText(clean);
    if (norm.length >= 2 && !exclusionsSet.has(norm)) {
      exclusionsSet.set(norm, clean);
    }
  };

  for (const ex of parseKeywordList(input.excludeKeywords)) {
    addExclusion(ex);
  }

  let primaryRaw = '';
  const keywordRawPool: string[] = [];

  if (input.topicTitle && input.topicTitle.trim()) {
    const { cleaned, excluded } = extractInlineExclusions(input.topicTitle);
    excluded.forEach(addExclusion);
    primaryRaw = cleaned;

    if (input.keywords && input.keywords.length > 0) {
      for (const kw of input.keywords) {
        const parsed = extractInlineExclusions(kw);
        parsed.excluded.forEach(addExclusion);
        if (parsed.cleaned) keywordRawPool.push(parsed.cleaned);
      }
    } else if (input.subtitle && input.subtitle.trim()) {
      const parsed = extractInlineExclusions(input.subtitle);
      parsed.excluded.forEach(addExclusion);
      if (parsed.cleaned) keywordRawPool.push(parsed.cleaned);
    }

    // If user typed a refinement in search bar while topic was selected, add non-empty query terms too
    if (input.query && input.query.trim()) {
      const parsed = extractInlineExclusions(input.query);
      parsed.excluded.forEach(addExclusion);
      if (
        parsed.cleaned &&
        normalizeQueryText(parsed.cleaned) !== normalizeQueryText(primaryRaw)
      ) {
        keywordRawPool.push(parsed.cleaned);
      }
    }
  } else if (input.query && input.query.trim()) {
    const { cleaned, excluded } = extractInlineExclusions(input.query);
    excluded.forEach(addExclusion);
    const segments = cleaned
      .split(/[,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (segments.length > 1) {
      primaryRaw = segments[0];
      keywordRawPool.push(...segments.slice(1));
    } else {
      primaryRaw = cleaned;
    }

    if (input.keywords?.length) keywordRawPool.push(...input.keywords);
    if (input.subtitle?.trim()) keywordRawPool.push(input.subtitle);
  }

  const primaryQuery =
    stripFillerWordsFromPhrase(primaryRaw) || primaryRaw.trim();
  const normPrimary = normalizeQueryText(primaryQuery);
  const primaryTokens = tokenizeSignificant(primaryQuery);

  const parsedKeywords = parseKeywordList(keywordRawPool);
  const aliasTerms: string[] = [];
  const contextTerms: string[] = [];

  for (const kw of parsedKeywords) {
    const normKw = normalizeQueryText(kw);
    if (!normKw || normKw === normPrimary) continue;

    // Single broad domain word goes to contextTerms (boosts relevance without restricting search)
    const words = tokenizeSignificant(kw);
    const isSingleBroad =
      words.length === 1 && BROAD_CONTEXT_TERMS.has(words[0]);

    if (isSingleBroad || BROAD_CONTEXT_TERMS.has(normKw)) {
      if (!contextTerms.some((c) => normalizeQueryText(c) === normKw)) {
        contextTerms.push(kw);
      }
    } else if (!aliasTerms.some((a) => normalizeQueryText(a) === normKw)) {
      aliasTerms.push(kw);
    }
  }

  let secondaryQuery: string | undefined;
  if (aliasTerms.length > 0) {
    secondaryQuery = aliasTerms[0];
  } else if (contextTerms.length > 0 && primaryTokens.length === 1 && primaryQuery) {
    secondaryQuery = `${primaryQuery} ${contextTerms[0]}`;
  }

  const excludeTerms = Array.from(exclusionsSet.values());
  const excludeNormKey = excludeTerms
    .map((e) => normalizeQueryText(e))
    .sort()
    .join(',');

  const cacheKey = [
    'q2',
    normPrimary,
    secondaryQuery ? normalizeQueryText(secondaryQuery) : '',
    freshness,
    excludeNormKey,
  ].join('|');

  return {
    primaryQuery,
    secondaryQuery,
    primaryTokens,
    aliasTerms,
    contextTerms,
    excludeTerms,
    freshness,
    cacheKey,
  };
}

export function buildBingNewsRssUrl(
  query: string,
  freshness: FreshnessWindow = '7d'
): string {
  const intervalParam =
    freshness === '24h'
      ? 'interval="7"'
      : freshness === '30d'
        ? 'interval="9"'
        : 'interval="8"';
  const qft = `${intervalParam} sortbydate="1"`;
  return (
    `https://www.bing.com/news/search` +
    `?q=${encodeURIComponent(query)}` +
    `&qft=${encodeURIComponent(qft)}` +
    `&format=rss&setlang=es&cc=CL`
  );
}
