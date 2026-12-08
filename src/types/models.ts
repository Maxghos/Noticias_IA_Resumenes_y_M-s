export type TopicCategory =
  | 'tech'
  | 'person'
  | 'economy'
  | 'science'
  | 'society'
  | 'sports'
  | 'general';

export type FreshnessWindow = '24h' | '7d' | '30d';

export type FeedSortMode = 'best' | 'newest';

export type CredibilityTier = 'verified' | 'standard' | 'low';

export type TopicTint =
  | 'indigo'
  | 'mint'
  | 'sky'
  | 'peach'
  | 'rose'
  | 'sand';

export type BriefingAngleId =
  | 'tldr'
  | 'effects'
  | 'two_sides'
  | 'background'
  | 'mistake'
  | 'random';

export type BriefingLength = 'short' | 'long';

export type AudioEngineMode = 'native' | 'gemini_tts';

export type NewsSearchMode = 'auto_free' | 'gdelt' | 'google_grounding';

export type AppTab = 'home' | 'library' | 'settings';

export interface Topic {
  id: string;
  title: string;
  subtitle?: string;
  keywords?: string[];
  excludeKeywords?: string[];
  freshness?: FreshnessWindow;
  verifiedOnly?: boolean;
  category: TopicCategory;
  tint: TopicTint;
  pinned: boolean;
  createdAt: string;
  lastCheckedAt?: string;
  recentRandomQuestions: string[];
  preferredLength?: BriefingLength;
}

export interface NewsArticle {
  id: string;
  title: string;
  excerpt: string;
  publisher: string;
  domain: string;
  url: string;
  imageUrl?: string;
  publishedAt: string;
  publishedYear?: string;
  category: TopicCategory;
  feedOrigin: 'rss' | 'bing' | 'gdelt' | 'hn';
  credibilityTier?: CredibilityTier;
  corroboratedCount?: number;
  relevanceScore?: number;
  apa7: string;
}

export interface VerifiedSource {
  id: string;
  index: number;
  title: string;
  publisher: string;
  url: string;
  domain: string;
  publishedYear?: string;
  retrievedAt: string;
  apa7: string;
}

export interface BriefingSegment {
  id: string;
  text: string;
  spokenText: string;
  citationIndices: number[];
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  usedWebSearch: boolean;
  sources?: VerifiedSource[];
  inputTokens?: number;
  outputTokens?: number;
  createdAt: string;
}

export interface Briefing {
  id: string;
  articleId: string;
  articleUrl?: string;
  articleImageUrl?: string;
  articlePublisher?: string;
  articlePublishedAt?: string;
  articleExcerpt?: string;
  topicId: string;
  topicTitle: string;
  angleId: BriefingAngleId;
  angleLabel: string;
  customPrompt?: string;
  length: BriefingLength;
  headline: string;
  rawText: string;
  segments: BriefingSegment[];
  sources: VerifiedSource[];
  searchQueries: string[];
  verifiedWithSearch: boolean;
  sourceProvider?: 'article' | 'gdelt' | 'google_search' | 'none';
  isDemo?: boolean;
  favorite?: boolean;
  createdAt: string;
  dateWindowLabel: string;
  modelUsed: string;
  inputTokens: number;
  outputTokens: number;
  hasHdAudio?: boolean;
  chat: ChatTurn[];
}

export interface UsageStats {
  todayDate: string;
  todayCalls: number;
  todayInputTokens: number;
  todayOutputTokens: number;
  todaySearchCalls: number;
  todayCacheHits: number;
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheHits: number;
}

export interface AppSettings {
  apiKey: string;
  modelId: string;
  ttsModelId: string;
  ttsVoice: string;
  nativeVoiceURI: string;
  defaultLength: BriefingLength;
  useWebSearch: boolean;
  searchMode: NewsSearchMode;
  defaultAudioMode: AudioEngineMode;
  theme: 'light' | 'dark';
  speechRate: number;
  usageStats: UsageStats;
}

export interface ModelOption {
  id: string;
  label: string;
  hint: string;
  supportsSearch?: boolean;
}
