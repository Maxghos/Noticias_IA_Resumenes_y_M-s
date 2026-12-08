import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { MiniPlayer } from './components/MiniPlayer';
import { getAngleById } from './data/angles';
import { rollRandomQuestion } from './data/randomizer';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { usePwaInstall } from './hooks/usePwaInstall';
import { geminiProvider } from './services/ai/geminiProvider';
import { audioController } from './services/audio/audioController';
import {
  buildGroundedSegments,
  buildSegmentsWithPrebuiltSources,
  extractDomain,
  formatApa7Reference,
} from './services/citations';
import {
  articleToVerifiedSource,
  fetchLiveNewsFeed,
  prefetchFeedSections,
  type FeedSectionId,
} from './services/liveFeedService';
import {
  clearAudioCache,
  deleteBriefing,
  exportBackupJson,
  getAllBriefings,
  getAllTopics,
  getCachedAudio,
  importBackupJson,
  initDatabase,
  saveBriefing,
  saveCachedAudio,
  saveTopic,
} from './storage/db';
import {
  loadSettings,
  recordApiUsage,
  resetUsageStats,
  saveSettings,
} from './storage/settings';
import type {
  AppSettings,
  AppTab,
  Briefing,
  BriefingAngleId,
  BriefingLength,
  ChatTurn,
  FeedSortMode,
  FreshnessWindow,
  NewsArticle,
  Topic,
  TopicCategory,
  TopicTint,
} from './types/models';
import { syncStatusBarThemeColor } from './utils/platform';
import { cleanForSpeech } from './utils/sentences';
import { ArticleDetailView } from './views/ArticleDetailView';
import { FeedView } from './views/FeedView';

const LibraryView = lazy(() =>
  import('./views/LibraryView').then((m) => ({ default: m.LibraryView }))
);
const SettingsView = lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const TopicModal = lazy(() =>
  import('./components/TopicModal').then((m) => ({ default: m.TopicModal }))
);
const ApiKeyModal = lazy(() =>
  import('./components/ApiKeyModal').then((m) => ({ default: m.ApiKeyModal }))
);

function reconstructArticleFromBriefing(briefing: Briefing): NewsArticle {
  const firstSource = briefing.sources[0];
  const url = briefing.articleUrl || firstSource?.url || 'https://news.google.com/';
  const domain = firstSource?.domain || extractDomain(url);
  const publisher =
    briefing.articlePublisher || firstSource?.publisher || briefing.topicTitle || domain;
  const publishedAt = briefing.articlePublishedAt || briefing.createdAt;
  const publishedYear = firstSource?.publishedYear || publishedAt.slice(0, 4);
  const apa7 =
    firstSource?.apa7 ||
    formatApa7Reference({
      title: briefing.headline,
      publisher,
      url,
      publishedYear,
      retrievedAt: briefing.createdAt,
    });

  return {
    id: briefing.articleId || briefing.id,
    title: briefing.headline,
    excerpt:
      briefing.articleExcerpt ||
      cleanForSpeech(briefing.rawText).slice(0, 200) ||
      briefing.headline,
    publisher,
    domain,
    url,
    imageUrl: briefing.articleImageUrl,
    publishedAt,
    publishedYear,
    category: 'general',
    feedOrigin: 'rss',
    apa7,
  };
}

export function App() {
  const [ready, setReady] = useState(false);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [briefings, setBriefings] = useState<Briefing[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  // Live news feed state (0 tokens)
  const [feedArticles, setFeedArticles] = useState<NewsArticle[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<FeedSectionId>('portada');
  const [activeTopicFilterId, setActiveTopicFilterId] = useState<string | null>(null);
  const [feedSearchQuery, setFeedSearchQuery] = useState<string>('');
  const [feedFreshness, setFeedFreshness] = useState<FreshnessWindow>('7d');
  const [feedSortMode, setFeedSortMode] = useState<FeedSortMode>('best');
  const [feedVerifiedOnly, setFeedVerifiedOnly] = useState<boolean>(false);
  const [isLoadingFeed, setIsLoadingFeed] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedFromCache, setFeedFromCache] = useState<boolean>(false);
  const feedRequestSeqRef = useRef(0);
  const feedAbortRef = useRef<AbortController | null>(null);
  const prefetchCleanupRef = useRef<(() => void) | null>(null);
  const initialPrefetchScheduledRef = useRef(false);

  // Selected article detail state
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [selectedBriefingId, setSelectedBriefingId] = useState<string | null>(null);
  const [selectedAngleId, setSelectedAngleId] = useState<BriefingAngleId>('tldr');
  const [selectedLength, setSelectedLength] = useState<BriefingLength>(() =>
    loadSettings().defaultLength
  );
  const [currentRandomQuestion, setCurrentRandomQuestion] = useState<string>(() =>
    rollRandomQuestion('general')
  );
  const [highlightedSourceIndex, setHighlightedSourceIndex] = useState<number | null>(
    null
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [directChatByArticleId, setDirectChatByArticleId] = useState<
    Record<string, ChatTurn[]>
  >({});

  // Modals
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);

  // Android / browser Back button history tracking
  const pushedNavCountRef = useRef(0);
  const suppressPopCountRef = useRef(0);
  const navStateRef = useRef({
    activeTab,
    selectedArticle,
    topicModalOpen,
    apiKeyModalOpen,
  });
  navStateRef.current = {
    activeTab,
    selectedArticle,
    topicModalOpen,
    apiKeyModalOpen,
  };

  const pushNavEntry = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.history.pushState({ qnnNav: true }, '');
    pushedNavCountRef.current += 1;
  }, []);

  const popNavEntryIfPushed = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (pushedNavCountRef.current > 0) {
      pushedNavCountRef.current -= 1;
      suppressPopCountRef.current += 1;
      window.history.back();
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      if (suppressPopCountRef.current > 0) {
        suppressPopCountRef.current -= 1;
        return;
      }
      pushedNavCountRef.current = Math.max(0, pushedNavCountRef.current - 1);
      const current = navStateRef.current;
      if (current.apiKeyModalOpen) {
        setApiKeyModalOpen(false);
      } else if (current.topicModalOpen) {
        setTopicModalOpen(false);
        setEditingTopic(null);
      } else if (current.selectedArticle !== null) {
        setSelectedArticle(null);
      } else if (current.activeTab !== 'home') {
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const player = useAudioPlayer();
  const { canInstall, promptInstall } = usePwaInstall();

  // Apply theme, dynamic status bar color & audio defaults
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const isFeedTopDark = activeTab === 'home' && selectedArticle === null;
    const statusBarColor = isFeedTopDark
      ? '#0F1013'
      : settings.theme === 'dark'
        ? '#12151E'
        : '#F6F7FB';
    syncStatusBarThemeColor(statusBarColor);
  }, [activeTab, selectedArticle, settings.theme]);

  useEffect(() => {
    audioController.setNativeVoiceURI(settings.nativeVoiceURI);
    audioController.setRate(settings.speechRate);
  }, [settings.nativeVoiceURI, settings.speechRate]);

  const loadLiveFeed = useCallback(
    async (opts: {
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
    }) => {
      const seq = ++feedRequestSeqRef.current;
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;

      if (!opts.forceRefresh) {
        setFeedArticles([]);
      }
      setIsLoadingFeed(true);
      setFeedError(null);

      try {
        const result = await fetchLiveNewsFeed({
          sectionId: opts.sectionId ?? 'portada',
          query: opts.query,
          topicTitle: opts.topicTitle,
          keywords: opts.keywords,
          subtitle: opts.subtitle,
          excludeKeywords: opts.excludeKeywords,
          freshness: opts.freshness,
          verifiedOnly: opts.verifiedOnly,
          sortMode: opts.sortMode,
          category: opts.category,
          forceRefresh: opts.forceRefresh,
          signal: controller.signal,
          onProgress: (update) => {
            if (seq !== feedRequestSeqRef.current) return;
            setFeedArticles(update.articles);
            setFeedFromCache(update.fromCache);
          },
        });
        if (seq !== feedRequestSeqRef.current) return;
        setFeedArticles(result.articles);
        setFeedFromCache(result.fromCache);

        if (
          !initialPrefetchScheduledRef.current &&
          (opts.sectionId ?? 'portada') === 'portada' &&
          !opts.query &&
          !opts.topicTitle
        ) {
          initialPrefetchScheduledRef.current = true;
          prefetchCleanupRef.current = prefetchFeedSections('portada');
        }
      } catch (err) {
        if (seq !== feedRequestSeqRef.current || controller.signal.aborted) return;
        setFeedError(
          err instanceof Error
            ? err.message
            : 'No pudimos conectar con los medios en vivo. Revisa tu conexión.'
        );
      } finally {
        if (seq === feedRequestSeqRef.current) {
          setIsLoadingFeed(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    void loadLiveFeed({ sectionId: 'portada' });

    (async () => {
      const { topics: loadedTopics, briefings: loadedBriefings } =
        await initDatabase();
      if (cancelled) return;
      setTopics(loadedTopics);
      setBriefings(loadedBriefings);
      setReady(true);
    })();

    return () => {
      cancelled = true;
      feedAbortRef.current?.abort();
      prefetchCleanupRef.current?.();
    };
  }, [loadLiveFeed]);

  // Index latest briefing per articleId (and fallback URL match)
  const briefingsByArticleId = useMemo(() => {
    const map: Record<string, Briefing> = {};
    const sorted = [...briefings].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    for (const b of sorted) {
      if (b.articleId && !map[b.articleId]) {
        map[b.articleId] = b;
      }
    }
    return map;
  }, [briefings]);

  const activeArticleBriefing = useMemo(() => {
    if (!selectedArticle) return null;
    if (selectedBriefingId) {
      const exact = briefings.find((b) => b.id === selectedBriefingId);
      if (exact) return exact;
    }
    return (
      briefingsByArticleId[selectedArticle.id] ??
      briefings.find((b) => b.articleUrl === selectedArticle.url) ??
      null
    );
  }, [selectedArticle, selectedBriefingId, briefings, briefingsByArticleId]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => saveSettings({ ...prev, ...patch }));
  }, []);

  const handleSaveApiKey = (apiKey: string, detectedModelId?: string) => {
    updateSettings({
      apiKey,
      ...(detectedModelId ? { modelId: detectedModelId } : {}),
    });
  };

  const handleSelectSection = (sectionId: FeedSectionId) => {
    setActiveSectionId(sectionId);
    setActiveTopicFilterId(null);
    setFeedSearchQuery('');
    void loadLiveFeed({ sectionId });
  };

  const handleSelectTopicFilter = (topic: Topic) => {
    if (activeTopicFilterId === topic.id) {
      setActiveTopicFilterId(null);
      setFeedSearchQuery('');
      void loadLiveFeed({ sectionId: activeSectionId });
      return;
    }
    const nextFreshness = topic.freshness ?? feedFreshness;
    const nextVerifiedOnly = topic.verifiedOnly ?? feedVerifiedOnly;
    setActiveTopicFilterId(topic.id);
    setFeedSearchQuery('');
    setFeedFreshness(nextFreshness);
    setFeedVerifiedOnly(nextVerifiedOnly);
    void loadLiveFeed({
      sectionId: activeSectionId,
      topicTitle: topic.title,
      keywords: topic.keywords,
      subtitle: topic.subtitle,
      excludeKeywords: topic.excludeKeywords,
      freshness: nextFreshness,
      verifiedOnly: nextVerifiedOnly,
      sortMode: feedSortMode,
      category: topic.category,
    });
  };

  const handleSearchSubmit = (q: string) => {
    const trimmed = q.trim();
    const activeTopic = topics.find((t) => t.id === activeTopicFilterId) ?? null;

    if (!trimmed) {
      if (activeTopic) {
        void loadLiveFeed({
          sectionId: activeSectionId,
          topicTitle: activeTopic.title,
          keywords: activeTopic.keywords,
          subtitle: activeTopic.subtitle,
          excludeKeywords: activeTopic.excludeKeywords,
          freshness: feedFreshness,
          verifiedOnly: feedVerifiedOnly,
          sortMode: feedSortMode,
          category: activeTopic.category,
        });
        return;
      }
      setActiveTopicFilterId(null);
      void loadLiveFeed({ sectionId: activeSectionId });
      return;
    }

    if (activeTopic && trimmed.startsWith('-')) {
      void loadLiveFeed({
        sectionId: activeSectionId,
        topicTitle: activeTopic.title,
        keywords: activeTopic.keywords,
        subtitle: activeTopic.subtitle,
        excludeKeywords: activeTopic.excludeKeywords,
        query: trimmed,
        freshness: feedFreshness,
        verifiedOnly: feedVerifiedOnly,
        sortMode: feedSortMode,
        category: activeTopic.category,
      });
      return;
    }

    setActiveTopicFilterId(null);
    void loadLiveFeed({
      sectionId: activeSectionId,
      query: trimmed,
      freshness: feedFreshness,
      verifiedOnly: feedVerifiedOnly,
      sortMode: feedSortMode,
    });
  };

  const handleChangeFreshness = (nextFreshness: FreshnessWindow) => {
    setFeedFreshness(nextFreshness);
    const trimmedSearch = feedSearchQuery.trim();
    const activeTopic = topics.find((t) => t.id === activeTopicFilterId) ?? null;
    if (activeTopic) {
      void loadLiveFeed({
        sectionId: activeSectionId,
        topicTitle: activeTopic.title,
        keywords: activeTopic.keywords,
        subtitle: activeTopic.subtitle,
        excludeKeywords: activeTopic.excludeKeywords,
        query: trimmedSearch || undefined,
        freshness: nextFreshness,
        verifiedOnly: feedVerifiedOnly,
        sortMode: feedSortMode,
        category: activeTopic.category,
      });
    } else if (trimmedSearch) {
      void loadLiveFeed({
        sectionId: activeSectionId,
        query: trimmedSearch,
        freshness: nextFreshness,
        verifiedOnly: feedVerifiedOnly,
        sortMode: feedSortMode,
      });
    }
  };

  const handleRefreshFeed = () => {
    const trimmedSearch = feedSearchQuery.trim();
    const activeTopic = topics.find((t) => t.id === activeTopicFilterId) ?? null;
    if (activeTopic) {
      void loadLiveFeed({
        sectionId: activeSectionId,
        topicTitle: activeTopic.title,
        keywords: activeTopic.keywords,
        subtitle: activeTopic.subtitle,
        excludeKeywords: activeTopic.excludeKeywords,
        query: trimmedSearch || undefined,
        freshness: feedFreshness,
        verifiedOnly: feedVerifiedOnly,
        sortMode: feedSortMode,
        category: activeTopic.category,
        forceRefresh: true,
      });
    } else if (trimmedSearch) {
      void loadLiveFeed({
        sectionId: activeSectionId,
        query: trimmedSearch,
        freshness: feedFreshness,
        verifiedOnly: feedVerifiedOnly,
        sortMode: feedSortMode,
        forceRefresh: true,
      });
    } else {
      void loadLiveFeed({
        sectionId: activeSectionId,
        forceRefresh: true,
      });
    }
  };

  const openApiKeyModal = () => {
    if (!apiKeyModalOpen) {
      pushNavEntry();
      setApiKeyModalOpen(true);
    }
  };

  const closeApiKeyModal = () => {
    if (apiKeyModalOpen) {
      setApiKeyModalOpen(false);
      popNavEntryIfPushed();
    }
  };

  const openTopicModal = (topic: Topic | null = null) => {
    if (!topicModalOpen) {
      pushNavEntry();
      setEditingTopic(topic);
      setTopicModalOpen(true);
    }
  };

  const closeTopicModal = () => {
    if (topicModalOpen) {
      setTopicModalOpen(false);
      setEditingTopic(null);
      popNavEntryIfPushed();
    }
  };

  const closeArticleView = () => {
    if (selectedArticle !== null) {
      setSelectedArticle(null);
      popNavEntryIfPushed();
    }
  };

  const handleSelectTab = (tab: AppTab) => {
    if (tab === 'home') {
      if (selectedArticle !== null || activeTab !== 'home') {
        setSelectedArticle(null);
        setActiveTab('home');
        popNavEntryIfPushed();
      }
      return;
    }
    if (activeTab === 'home' && selectedArticle === null) {
      pushNavEntry();
    }
    setSelectedArticle(null);
    setActiveTab(tab);
  };

  const handleOpenArticle = (article: NewsArticle) => {
    const existing =
      briefingsByArticleId[article.id] ??
      briefings.find((b) => b.articleUrl === article.url) ??
      null;
    if (activeTab === 'home' && selectedArticle === null) {
      pushNavEntry();
    }
    setSelectedArticle(article);
    setSelectedBriefingId(existing?.id ?? null);
    setSelectedAngleId(existing?.angleId ?? 'tldr');
    setSelectedLength(existing?.length ?? settings.defaultLength);
    setCurrentRandomQuestion(rollRandomQuestion(article.category));
    setHighlightedSourceIndex(null);
    setGenerationError(null);
    setGenerationNotice(null);
    setChatError(null);
    setActiveTab('home');
  };

  const handleSelectAngle = (angleId: BriefingAngleId) => {
    setSelectedAngleId(angleId);
    if (angleId === 'random' && selectedArticle) {
      setCurrentRandomQuestion(rollRandomQuestion(selectedArticle.category));
    }
  };

  const handleRollRandomQuestion = () => {
    if (!selectedArticle) return;
    setCurrentRandomQuestion((prev) =>
      rollRandomQuestion(selectedArticle.category, prev ? [prev] : [])
    );
  };

  const handlePlayNative = (target: Briefing, startIndex = 0) => {
    audioController.playNative({
      briefingId: target.id,
      briefingTitle: target.headline,
      topicTitle: target.topicTitle,
      segments: target.segments,
      startIndex,
      rate: settings.speechRate,
      voiceURI: settings.nativeVoiceURI,
    });
  };

  const handlePlayHd = async (target: Briefing) => {
    if (target.id.startsWith('direct-')) {
      handlePlayNative(target, 0);
      return;
    }

    try {
      const cached = await getCachedAudio(target.id);
      if (cached?.blob) {
        audioController.playHdBlob({
          briefingId: target.id,
          briefingTitle: target.headline,
          topicTitle: target.topicTitle,
          segments: target.segments,
          blob: cached.blob,
          rate: settings.speechRate,
        });
        return;
      }

      if (!settings.apiKey.trim()) {
        openApiKeyModal();
        audioController.setError(
          'Conecta tu API Key de Gemini para generar audio HD con pantalla bloqueada.'
        );
        return;
      }

      audioController.setLoadingHd(true);
      const speechText = target.segments.map((s) => s.spokenText).join(' ');
      const tts = await geminiProvider.generateSpeech(
        settings.apiKey,
        speechText || cleanForSpeech(target.rawText),
        settings.ttsVoice,
        settings.ttsModelId
      );

      await saveCachedAudio({
        briefingId: target.id,
        blob: tts.blob,
        mimeType: tts.mimeType,
        createdAt: new Date().toISOString(),
      });

      const updatedTarget: Briefing = { ...target, hasHdAudio: true };
      await saveBriefing(updatedTarget);
      setBriefings((prev) =>
        prev.map((b) => (b.id === updatedTarget.id ? updatedTarget : b))
      );

      setSettings((prev) =>
        recordApiUsage(prev, {
          inputTokens: tts.inputTokens,
          outputTokens: tts.outputTokens,
          usedSearch: false,
        })
      );

      audioController.playHdBlob({
        briefingId: updatedTarget.id,
        briefingTitle: updatedTarget.headline,
        topicTitle: updatedTarget.topicTitle,
        segments: updatedTarget.segments,
        blob: tts.blob,
        rate: settings.speechRate,
      });
    } catch (err) {
      audioController.setError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el audio HD; usa Voz celular (0 tokens).'
      );
    }
  };

  const handleSelectSegment = (target: Briefing, index: number) => {
    if (player.briefingId === target.id && player.mode === 'gemini_tts') {
      const ratio = index / Math.max(1, target.segments.length);
      audioController.seekToRatio(ratio);
      return;
    }
    handlePlayNative(target, index);
  };

  const handleGenerateBriefing = async () => {
    if (!selectedArticle) return;
    if (!settings.apiKey.trim()) {
      setGenerationError('Conecta tu API Key gratuita de Gemini para analizar esta noticia.');
      openApiKeyModal();
      return;
    }

    setIsGenerating(true);
    setGenerationError(null);
    setGenerationNotice(null);

    try {
      const res = await geminiProvider.generateBriefing({
        apiKey: settings.apiKey,
        modelId: settings.modelId,
        article: selectedArticle,
        angleId: selectedAngleId,
        length: selectedLength,
        useWebSearch: settings.useWebSearch,
        searchMode: settings.searchMode,
        customQuestion:
          selectedAngleId === 'random' ? currentRandomQuestion : undefined,
      });

      const fallbackSource = articleToVerifiedSource(selectedArticle, 1);
      let built = res.groundingMetadata
        ? buildGroundedSegments(res.rawText, res.groundingMetadata)
        : buildSegmentsWithPrebuiltSources(
            res.rawText,
            res.prebuiltSources?.length ? res.prebuiltSources : [fallbackSource],
            res.searchQueries ?? [selectedArticle.url]
          );

      if (built.sources.length === 0) {
        built = buildSegmentsWithPrebuiltSources(
          res.rawText,
          [fallbackSource],
          [selectedArticle.url]
        );
      }

      const angleDef = getAngleById(selectedAngleId);
      const existingChat =
        activeArticleBriefing?.chat ?? directChatByArticleId[selectedArticle.id] ?? [];

      const newBriefing: Briefing = {
        id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        articleId: selectedArticle.id,
        articleUrl: selectedArticle.url,
        articleImageUrl: selectedArticle.imageUrl,
        articlePublisher: selectedArticle.publisher,
        articlePublishedAt: selectedArticle.publishedAt,
        articleExcerpt: selectedArticle.excerpt,
        topicId: `article-${selectedArticle.id}`,
        topicTitle: selectedArticle.publisher,
        angleId: selectedAngleId,
        angleLabel: angleDef.label,
        customPrompt:
          selectedAngleId === 'random' ? currentRandomQuestion : undefined,
        length: selectedLength,
        headline: res.headline,
        rawText: res.rawText,
        segments: built.segments,
        sources: built.sources,
        searchQueries: built.searchQueries,
        verifiedWithSearch: built.verifiedWithSearch,
        sourceProvider: res.sourceProvider ?? 'article',
        favorite: activeArticleBriefing?.favorite ?? false,
        createdAt: new Date().toISOString(),
        dateWindowLabel: res.dateWindowLabel,
        modelUsed: res.modelUsed,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        chat: existingChat,
      };

      await saveBriefing(newBriefing);
      setBriefings((prev) => [newBriefing, ...prev]);
      setSelectedBriefingId(newBriefing.id);
      if (res.fallbackNotice) {
        setGenerationNotice(res.fallbackNotice);
      }

      setSettings((prev) =>
        recordApiUsage(prev, {
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          usedSearch: res.sourceProvider === 'google_search',
        })
      );

      handlePlayNative(newBriefing, 0);
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'Ocurrió un error al analizar esta noticia con Gemini.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendChat = async (question: string, useWebSearch: boolean) => {
    if (!selectedArticle) return;
    if (!settings.apiKey.trim()) {
      setChatError('Conecta tu API Key gratuita de Gemini para preguntar sobre esta noticia.');
      openApiKeyModal();
      return;
    }

    const articleSource = articleToVerifiedSource(selectedArticle, 1);
    const currentHistory =
      activeArticleBriefing?.chat ?? directChatByArticleId[selectedArticle.id] ?? [];

    const userTurn: ChatTurn = {
      id: `turn-u-${Date.now()}`,
      role: 'user',
      text: question,
      usedWebSearch: useWebSearch,
      createdAt: new Date().toISOString(),
    };

    const optimisticHistory = [...currentHistory, userTurn];
    if (activeArticleBriefing) {
      const updated = { ...activeArticleBriefing, chat: optimisticHistory };
      setBriefings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    } else {
      setDirectChatByArticleId((prev) => ({
        ...prev,
        [selectedArticle.id]: optimisticHistory,
      }));
    }

    setIsSendingChat(true);
    setChatError(null);

    try {
      const result = await geminiProvider.askFollowUp({
        apiKey: settings.apiKey,
        modelId: settings.modelId,
        topicTitle: selectedArticle.publisher,
        briefingHeadline: activeArticleBriefing?.headline ?? selectedArticle.title,
        briefingText:
          activeArticleBriefing?.rawText ??
          `${selectedArticle.title}. ${selectedArticle.excerpt}`,
        briefingSources:
          activeArticleBriefing?.sources.length
            ? activeArticleBriefing.sources
            : [articleSource],
        history: currentHistory,
        question,
        useWebSearch,
      });

      const assistantTurn: ChatTurn = {
        id: `turn-a-${Date.now()}`,
        role: 'assistant',
        text: result.text,
        usedWebSearch: result.usedWebSearch,
        sources: result.sources,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        createdAt: new Date().toISOString(),
      };

      const finalHistory = [...optimisticHistory, assistantTurn];
      if (activeArticleBriefing) {
        const updated: Briefing = { ...activeArticleBriefing, chat: finalHistory };
        await saveBriefing(updated);
        setBriefings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      } else {
        setDirectChatByArticleId((prev) => ({
          ...prev,
          [selectedArticle.id]: finalHistory,
        }));
      }

      setSettings((prev) =>
        recordApiUsage(prev, {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          usedSearch: result.usedWebSearch,
        })
      );
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : 'No se pudo responder la pregunta sobre esta noticia.'
      );
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleToggleFavorite = async (briefing: Briefing) => {
    const updated: Briefing = { ...briefing, favorite: !briefing.favorite };
    await saveBriefing(updated);
    setBriefings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const handleDeleteBriefing = async (briefingId: string) => {
    await deleteBriefing(briefingId);
    setBriefings((prev) => prev.filter((b) => b.id !== briefingId));
    if (selectedBriefingId === briefingId) {
      setSelectedBriefingId(null);
    }
    if (player.briefingId === briefingId) {
      audioController.stop();
    }
  };

  const handleOpenBriefingFromLibrary = (briefing: Briefing) => {
    const matchingLive = feedArticles.find(
      (a) => a.id === briefing.articleId || a.url === briefing.articleUrl
    );
    const article = matchingLive ?? reconstructArticleFromBriefing(briefing);
    if (activeTab === 'home' && selectedArticle === null) {
      pushNavEntry();
    }
    setSelectedArticle(article);
    setSelectedBriefingId(briefing.id);
    setSelectedAngleId(briefing.angleId);
    setSelectedLength(briefing.length);
    setHighlightedSourceIndex(null);
    setGenerationError(null);
    setGenerationNotice(null);
    setChatError(null);
    setActiveTab('home');
  };

  const handleOpenBriefingFromMiniPlayer = (briefingId: string) => {
    if (briefingId.startsWith('direct-')) {
      const artId = briefingId.replace(/^direct-/, '');
      const liveArt = feedArticles.find((a) => a.id === artId);
      if (liveArt) {
        handleOpenArticle(liveArt);
      }
      return;
    }
    const found = briefings.find((b) => b.id === briefingId);
    if (found) {
      handleOpenBriefingFromLibrary(found);
    }
  };

  const handleSaveTopic = async (data: {
    id?: string;
    title: string;
    subtitle: string;
    keywords: string[];
    excludeKeywords: string[];
    freshness: FreshnessWindow;
    verifiedOnly: boolean;
    category: TopicCategory;
    tint: TopicTint;
    pinned: boolean;
  }) => {
    const existing = data.id ? topics.find((t) => t.id === data.id) : undefined;
    const topic: Topic = existing
      ? {
          ...existing,
          title: data.title,
          subtitle: data.subtitle || undefined,
          keywords: data.keywords.length > 0 ? data.keywords : undefined,
          excludeKeywords:
            data.excludeKeywords.length > 0 ? data.excludeKeywords : undefined,
          freshness: data.freshness,
          verifiedOnly: data.verifiedOnly,
          category: data.category,
          tint: data.tint,
          pinned: data.pinned,
        }
      : {
          id: `topic-${Date.now()}`,
          title: data.title,
          subtitle: data.subtitle || undefined,
          keywords: data.keywords.length > 0 ? data.keywords : undefined,
          excludeKeywords:
            data.excludeKeywords.length > 0 ? data.excludeKeywords : undefined,
          freshness: data.freshness,
          verifiedOnly: data.verifiedOnly,
          category: data.category,
          tint: data.tint,
          pinned: data.pinned,
          createdAt: new Date().toISOString(),
          recentRandomQuestions: [],
        };

    await saveTopic(topic);
    setTopics((prev) =>
      existing
        ? prev.map((t) => (t.id === topic.id ? topic : t))
        : [topic, ...prev]
    );
    setActiveTopicFilterId(topic.id);
    setFeedSearchQuery('');
    setFeedFreshness(topic.freshness ?? '7d');
    setFeedVerifiedOnly(topic.verifiedOnly ?? false);
    void loadLiveFeed({
      sectionId: activeSectionId,
      topicTitle: topic.title,
      keywords: topic.keywords,
      subtitle: topic.subtitle,
      excludeKeywords: topic.excludeKeywords,
      freshness: topic.freshness ?? '7d',
      verifiedOnly: topic.verifiedOnly ?? false,
      sortMode: feedSortMode,
      category: topic.category,
    });
  };

  const handleExportBackup = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quicknewsnow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (jsonText: string) => {
    const res = await importBackupJson(jsonText);
    const [loadedTopics, loadedBriefings] = await Promise.all([
      getAllTopics(),
      getAllBriefings(),
    ]);
    setTopics(loadedTopics);
    setBriefings(loadedBriefings);
    return res;
  };

  const handleSelectCitation = (citationIndex: number) => {
    setHighlightedSourceIndex(citationIndex);
    const el = document.getElementById(`source-card-${citationIndex}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const hasApiKey = Boolean(settings.apiKey.trim());
  const showingArticleDetail = activeTab === 'home' && selectedArticle !== null;

  const lazyFallback = (
    <div className="page-content">
      <div className="skeleton" style={{ height: 140, borderRadius: 24 }} />
      <div className="skeleton" style={{ height: 220, borderRadius: 22 }} />
    </div>
  );

  return (
    <div className="app-outer">
      <div className={`app-shell ${player.briefingId ? 'has-miniplayer' : ''}`}>
        {showingArticleDetail && selectedArticle ? (
          <ArticleDetailView
            article={selectedArticle}
            briefing={activeArticleBriefing}
            player={player}
            selectedAngleId={selectedAngleId}
            selectedLength={selectedLength}
            currentRandomQuestion={currentRandomQuestion}
            highlightedSourceIndex={highlightedSourceIndex}
            hasApiKey={hasApiKey}
            defaultSpeechRate={settings.speechRate}
            isGenerating={isGenerating}
            generationNotice={generationNotice}
            generationError={generationError}
            isSendingChat={isSendingChat}
            chatError={chatError}
            directChatTurns={directChatByArticleId[selectedArticle.id] ?? []}
            onBack={closeArticleView}
            onSelectAngle={handleSelectAngle}
            onSelectLength={setSelectedLength}
            onRollRandomQuestion={handleRollRandomQuestion}
            onGenerateBriefing={handleGenerateBriefing}
            onPlayDirectArticle={(directB) => handlePlayNative(directB, 0)}
            onPlayNative={(targetB) => handlePlayNative(targetB, 0)}
            onPlayHd={handlePlayHd}
            onSelectSegment={handleSelectSegment}
            onChangeRate={(rate) => {
              audioController.setRate(rate);
              updateSettings({ speechRate: rate });
            }}
            onSelectCitation={handleSelectCitation}
            onToggleFavorite={handleToggleFavorite}
            onSendChat={handleSendChat}
            onOpenApiKeyModal={openApiKeyModal}
          />
        ) : activeTab === 'home' ? (
          <FeedView
            topics={topics}
            articles={feedArticles}
            activeSectionId={activeSectionId}
            activeTopicId={activeTopicFilterId}
            searchQuery={feedSearchQuery}
            freshness={feedFreshness}
            sortMode={feedSortMode}
            verifiedOnly={feedVerifiedOnly}
            isLoadingFeed={isLoadingFeed}
            feedError={feedError}
            feedFromCache={feedFromCache}
            briefingsByArticleId={briefingsByArticleId}
            hasApiKey={hasApiKey}
            onSelectSection={handleSelectSection}
            onSelectTopicFilter={handleSelectTopicFilter}
            onSearchChange={setFeedSearchQuery}
            onSearchSubmit={handleSearchSubmit}
            onChangeFreshness={handleChangeFreshness}
            onChangeSortMode={setFeedSortMode}
            onToggleVerifiedOnly={() => setFeedVerifiedOnly((v) => !v)}
            onRefreshFeed={handleRefreshFeed}
            onOpenArticle={handleOpenArticle}
            onAddTopic={() => openTopicModal(null)}
            onEditTopic={(topic) => openTopicModal(topic)}
            onOpenApiKeyModal={openApiKeyModal}
          />
        ) : !ready ? (
          lazyFallback
        ) : activeTab === 'library' ? (
          <Suspense fallback={lazyFallback}>
            <LibraryView
              briefings={briefings}
              onOpenBriefing={handleOpenBriefingFromLibrary}
              onPlayBriefing={(b) => handlePlayNative(b, 0)}
              onToggleFavorite={handleToggleFavorite}
              onDeleteBriefing={handleDeleteBriefing}
            />
          </Suspense>
        ) : (
          <Suspense fallback={lazyFallback}>
            <SettingsView
              settings={settings}
              canInstallPwa={canInstall}
              onInstallPwa={() => {
                void promptInstall();
              }}
              onUpdateSettings={updateSettings}
              onOpenApiKeyModal={openApiKeyModal}
              onClearApiKey={() => updateSettings({ apiKey: '' })}
              onResetUsage={() => setSettings((prev) => resetUsageStats(prev))}
              onClearAudioCache={clearAudioCache}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          </Suspense>
        )}

        <div className="floating-dock">
          <MiniPlayer
            player={player}
            onOpenBriefing={handleOpenBriefingFromMiniPlayer}
          />

          <BottomNav
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
          />
        </div>

        {topicModalOpen && (
          <Suspense fallback={null}>
            <TopicModal
              isOpen={topicModalOpen}
              initialTopic={editingTopic}
              onClose={closeTopicModal}
              onSave={handleSaveTopic}
            />
          </Suspense>
        )}

        {apiKeyModalOpen && (
          <Suspense fallback={null}>
            <ApiKeyModal
              isOpen={apiKeyModalOpen}
              currentApiKey={settings.apiKey}
              onClose={closeApiKeyModal}
              onSaveKey={handleSaveApiKey}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export default App;
