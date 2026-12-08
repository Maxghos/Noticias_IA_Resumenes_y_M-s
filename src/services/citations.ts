import type { BriefingSegment, VerifiedSource } from '../types/models';
import { cleanForSpeech, splitIntoSentences, stripMarkdownPreservingCitations } from '../utils/sentences';
import { formatApaRetrievalDate } from '../utils/time';

export interface GeminiGroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

export interface GeminiGroundingSupport {
  segment?: {
    startIndex?: number;
    endIndex?: number;
    text?: string;
  };
  groundingChunkIndices?: number[];
}

export interface GeminiGroundingMetadata {
  webSearchQueries?: string[];
  groundingChunks?: GeminiGroundingChunk[];
  groundingSupports?: GeminiGroundingSupport[];
}

const KNOWN_PUBLISHERS: Record<string, string> = {
  'reuters.com': 'Reuters',
  'apnews.com': 'Associated Press',
  'efe.com': 'Agencia EFE',
  'bbc.com': 'BBC News',
  'bbc.co.uk': 'BBC News',
  'elpais.com': 'El País',
  'cincodias.elpais.com': 'Cinco Días',
  'elmundo.es': 'El Mundo',
  'expansion.com': 'Expansión',
  'eleconomista.es': 'El Economista',
  'france24.com': 'France 24',
  'dw.com': 'DW Español',
  'euronews.com': 'Euronews',
  'infobae.com': 'Infobae',
  'xataka.com': 'Xataka',
  'hipertextual.com': 'Hipertextual',
  'genbeta.com': 'Genbeta',
  'espn.com': 'ESPN',
  'espn.cl': 'ESPN',
  'espn.com.ar': 'ESPN',
  'espn.com.mx': 'ESPN',
  'espn.com.co': 'ESPN',
  'lanacion.com.ar': 'La Nación',
  'clarin.com': 'Clarín',
  'biobiochile.cl': 'BioBioChile',
  'emol.com': 'Emol',
  'latercera.com': 'La Tercera',
  'cooperativa.cl': 'Cooperativa',
  'encancha.cl': 'En Cancha',
  'adnradio.cl': 'ADN Radio',
  'marca.com': 'Marca',
  'as.com': 'AS',
  'mundodeportivo.com': 'Mundo Deportivo',
  'sport.es': 'Sport',
  'tycsports.com': 'TyC Sports',
  'ole.com.ar': 'Olé',
  'goal.com': 'Goal',
  'bolavip.com': 'Bolavip',
  'elcomercio.pe': 'El Comercio',
  'eluniversal.com.mx': 'El Universal',
  'bloomberglinea.com': 'Bloomberg Línea',
  'mundiario.com': 'Mundiario',
  'techcrunch.com': 'TechCrunch',
  'theverge.com': 'The Verge',
  'wired.com': 'Wired',
  'arstechnica.com': 'Ars Technica',
  'bloomberg.com': 'Bloomberg',
  'ft.com': 'Financial Times',
  'wsj.com': 'The Wall Street Journal',
  'nytimes.com': 'The New York Times',
  'cnbc.com': 'CNBC',
  'forbes.com': 'Forbes',
  'nature.com': 'Nature',
  'science.org': 'Science',
  'arxiv.org': 'arXiv',
  'mit.edu': 'MIT Technology Review',
  'technologyreview.com': 'MIT Technology Review',
  'nvidia.com': 'NVIDIA Newsroom',
  'openai.com': 'OpenAI',
  'blog.google': 'Google The Keyword',
  'ai.google.dev': 'Google AI for Developers',
  'github.com': 'GitHub',
  'wikipedia.org': 'Wikipedia',
  'msn.com': 'MSN Deportes',
};

const NON_EDITORIAL_KNOWN_DOMAINS = new Set([
  'github.com',
  'wikipedia.org',
  'msn.com',
  'arxiv.org',
]);

export const TRUSTED_NEWS_DOMAINS: ReadonlySet<string> = new Set(
  Object.keys(KNOWN_PUBLISHERS).filter((d) => !NON_EDITORIAL_KNOWN_DOMAINS.has(d))
);

export function isKnownPublisherDomain(domain: string): boolean {
  const clean = domain.replace(/^www\./i, '').toLowerCase();
  if (KNOWN_PUBLISHERS[clean]) return true;
  for (const known of Object.keys(KNOWN_PUBLISHERS)) {
    if (clean === known || clean.endsWith(`.${known}`)) {
      return true;
    }
  }
  return false;
}

export function isTrustedNewsDomain(domain: string): boolean {
  const clean = domain.replace(/^www\./i, '').toLowerCase();
  if (!clean) return false;
  if (TRUSTED_NEWS_DOMAINS.has(clean)) return true;
  for (const trusted of TRUSTED_NEWS_DOMAINS) {
    if (clean === trusted || clean.endsWith(`.${trusted}`)) {
      return true;
    }
  }
  return false;
}

export function unwrapArticleUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      (host === 'bing.com' || host.endsWith('.bing.com')) &&
      parsed.pathname.toLowerCase().includes('/news/apiclick')
    ) {
      const inner = parsed.searchParams.get('url');
      if (inner && /^https?:\/\//i.test(inner.trim())) {
        return inner.trim();
      }
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export function cleanFeedTitle(rawFeedTitle?: string): string {
  if (!rawFeedTitle) return '';
  const stripped = rawFeedTitle.trim();
  if (!stripped) return '';
  const lower = stripped.toLowerCase();
  if (
    lower.includes('google news') ||
    lower.includes('google noticias') ||
    lower.startsWith('bing') ||
    lower.includes('yahoo news') ||
    lower.includes('yahoo noticias')
  ) {
    return '';
  }
  const part = stripped.split(/\s+[-|:]\s+|:\s+/)[0]?.trim() ?? '';
  if (!part || part.length > 36) return '';
  return part;
}

export function extractDomain(url: string, fallbackTitle?: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    if (fallbackTitle && fallbackTitle.includes('.')) {
      return fallbackTitle.replace(/^www\./i, '').toLowerCase();
    }
    return 'fuente-web';
  }
}

export function extractPublisherName(domain: string, title?: string): string {
  const cleanDomain = domain.replace(/^www\./i, '').toLowerCase();
  if (KNOWN_PUBLISHERS[cleanDomain]) {
    return KNOWN_PUBLISHERS[cleanDomain];
  }

  for (const [known, label] of Object.entries(KNOWN_PUBLISHERS)) {
    if (cleanDomain === known || cleanDomain.endsWith(`.${known}`)) {
      return label;
    }
  }

  if (title && !title.includes('.') && title.trim().length > 1 && title.trim().length <= 42) {
    return title.trim();
  }

  const root = cleanDomain.split('.')[0] || cleanDomain;
  return root
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function extractYearFromText(text?: string): string | undefined {
  if (!text) return undefined;
  const match = text.match(/\b(202[0-9]|201[5-9])\b/);
  return match?.[1];
}

export function formatApa7Reference(input: {
  title: string;
  publisher: string;
  url: string;
  publishedYear?: string;
  retrievedAt: string;
}): string {
  const publisher = input.publisher.trim() || 'Fuente web';
  const yearPart = input.publishedYear?.trim() ? input.publishedYear.trim() : 's. f.';
  const cleanTitle = input.title.trim().replace(/\.$/, '') || 'Artículo informativo';
  const retrieval = formatApaRetrievalDate(input.retrievedAt);
  return `${publisher}. (${yearPart}). ${cleanTitle}. Recuperado el ${retrieval}, de ${input.url}`;
}

export function formatAllApa7(sources: VerifiedSource[]): string {
  if (sources.length === 0) return '';
  return [...sources]
    .sort((a, b) => a.apa7.localeCompare(b.apa7, 'es'))
    .map((s) => s.apa7)
    .join('\n\n');
}

function utf8ByteIndexToUtf16Index(text: string, byteOffset: number): number {
  if (byteOffset <= 0) return 0;
  const encoder = new TextEncoder();
  let bytes = 0;
  let i = 0;
  while (i < text.length) {
    const codePoint = text.codePointAt(i) ?? 0;
    const charLen = codePoint > 0xffff ? 2 : 1;
    const ch = text.slice(i, i + charLen);
    const chBytes = encoder.encode(ch).length;
    if (bytes + chBytes > byteOffset) break;
    bytes += chBytes;
    i += charLen;
  }
  return i;
}

export function buildGroundedSegments(
  rawText: string,
  groundingMetadata?: GeminiGroundingMetadata,
  retrievedAt: string = new Date().toISOString()
): {
  segments: BriefingSegment[];
  sources: VerifiedSource[];
  searchQueries: string[];
  verifiedWithSearch: boolean;
} {
  const cleanText = stripMarkdownPreservingCitations(rawText);
  const sentences = splitIntoSentences(cleanText);
  const chunks = groundingMetadata?.groundingChunks ?? [];
  const supports = groundingMetadata?.groundingSupports ?? [];
  const searchQueries = (groundingMetadata?.webSearchQueries ?? []).filter(Boolean);

  const urlToSource = new Map<string, VerifiedSource>();
  const chunkIndexToSourceIndex = new Map<number, number>();
  const sources: VerifiedSource[] = [];

  chunks.forEach((chunk, chunkIdx) => {
    const url = chunk.web?.uri?.trim();
    if (!url) return;

    const normalizedUrl = url.replace(/#.*$/, '');
    const existing = urlToSource.get(normalizedUrl);
    if (existing) {
      chunkIndexToSourceIndex.set(chunkIdx, existing.index);
      return;
    }

    const domain = extractDomain(url, chunk.web?.title);
    const rawTitle = chunk.web?.title?.trim() || domain;
    const publisher = extractPublisherName(domain, rawTitle);
    const publishedYear = extractYearFromText(rawTitle) ?? extractYearFromText(url);
    const index = sources.length + 1;

    const source: VerifiedSource = {
      id: `src-${index}`,
      index,
      title: rawTitle === domain ? `Cobertura informativa en ${publisher}` : rawTitle,
      publisher,
      url,
      domain,
      publishedYear,
      retrievedAt,
      apa7: formatApa7Reference({
        title: rawTitle === domain ? `Cobertura informativa en ${publisher}` : rawTitle,
        publisher,
        url,
        publishedYear,
        retrievedAt,
      }),
    };

    urlToSource.set(normalizedUrl, source);
    chunkIndexToSourceIndex.set(chunkIdx, index);
    sources.push(source);
  });

  // Compute sentence character spans in rawText/cleanText for accurate groundingSupports alignment
  const sentenceSpans: Array<{ start: number; end: number; citations: Set<number> }> = [];
  let cursor = 0;
  for (const sentence of sentences) {
    const cleanSentence = cleanForSpeech(sentence);
    const searchKey = cleanSentence.slice(0, Math.min(36, cleanSentence.length));
    let foundAt = rawText.indexOf(sentence, cursor);
    if (foundAt === -1 && searchKey) {
      foundAt = rawText.indexOf(searchKey, cursor);
    }
    if (foundAt === -1) {
      foundAt = cursor;
    }
    const end = foundAt + sentence.length;
    sentenceSpans.push({ start: foundAt, end, citations: new Set<number>() });
    cursor = Math.max(cursor, end);
  }

  for (const support of supports) {
    const indices = (support.groundingChunkIndices ?? [])
      .map((cIdx) => chunkIndexToSourceIndex.get(cIdx))
      .filter((v): v is number => typeof v === 'number');

    if (indices.length === 0) continue;

    let matched = false;
    const segText = support.segment?.text?.trim();
    if (segText) {
      const needle = cleanForSpeech(segText).slice(0, 48).toLowerCase();
      if (needle.length >= 8) {
        sentences.forEach((sentence, sIdx) => {
          const hay = cleanForSpeech(sentence).toLowerCase();
          if (hay.includes(needle) || needle.includes(hay.slice(0, Math.min(36, hay.length)))) {
            indices.forEach((i) => sentenceSpans[sIdx]?.citations.add(i));
            matched = true;
          }
        });
      }
    }

    if (
      !matched &&
      typeof support.segment?.startIndex === 'number' &&
      typeof support.segment?.endIndex === 'number'
    ) {
      const utf16Start = utf8ByteIndexToUtf16Index(rawText, support.segment.startIndex);
      const utf16End = utf8ByteIndexToUtf16Index(rawText, support.segment.endIndex);
      sentenceSpans.forEach((span) => {
        const overlaps = span.start < utf16End && span.end > utf16Start;
        if (overlaps) {
          indices.forEach((i) => span.citations.add(i));
          matched = true;
        }
      });
    }
  }

  // Also parse inline numeric markers [1], [2] if the model emitted any
  const segments: BriefingSegment[] = sentences.map((sentence, idx) => {
    const citations = new Set<number>(sentenceSpans[idx]?.citations ?? []);
    const inlineMatches = sentence.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g);
    for (const m of inlineMatches) {
      m[1]
        .split(',')
        .map((n) => Number.parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= sources.length)
        .forEach((n) => citations.add(n));
    }

    const displaySentence = sentence.replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, '').trim();
    const spokenText = cleanForSpeech(displaySentence);

    return {
      id: `seg-${idx}`,
      text: displaySentence,
      spokenText,
      citationIndices: Array.from(citations).sort((a, b) => a - b),
    };
  });

  return {
    segments: segments.filter((s) => s.text.length > 0),
    sources,
    searchQueries,
    verifiedWithSearch: sources.length > 0 || searchQueries.length > 0,
  };
}

export function buildSegmentsWithPrebuiltSources(
  rawText: string,
  sources: VerifiedSource[],
  searchQueries: string[] = []
): {
  segments: BriefingSegment[];
  sources: VerifiedSource[];
  searchQueries: string[];
  verifiedWithSearch: boolean;
} {
  const cleanText = stripMarkdownPreservingCitations(rawText);
  const sentences = splitIntoSentences(cleanText);

  const segments: BriefingSegment[] = sentences.map((sentence, idx) => {
    const citations = new Set<number>();
    const inlineMatches = sentence.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g);
    for (const m of inlineMatches) {
      m[1]
        .split(',')
        .map((n) => Number.parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= sources.length)
        .forEach((n) => citations.add(n));
    }

    const displaySentence = sentence.replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, '').trim();
    const spokenText = cleanForSpeech(displaySentence);

    return {
      id: `seg-${idx}`,
      text: displaySentence,
      spokenText,
      citationIndices: Array.from(citations).sort((a, b) => a - b),
    };
  });

  return {
    segments: segments.filter((s) => s.text.length > 0),
    sources,
    searchQueries,
    verifiedWithSearch: sources.length > 0,
  };
}

