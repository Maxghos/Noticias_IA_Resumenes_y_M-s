import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound } from 'lucide-react';
import type {
  AppSettings,
  AppTab,
  Briefing,
  BriefingAngleId,
  BriefingLength,
  ChatTurn,
  Topic,
  TopicCategory,
  TopicTint,
} from './types/models';
import { getAngleById } from './data/angles';
import { rollRandomQuestion } from './data/randomizer';
import {
  buildGroundedSegments,
  buildSegmentsWithPrebuiltSources,
} from './services/citations';
import { geminiProvider } from './services/ai/geminiProvider';
import { AIError } from './services/ai/types';
import { audioController } from './services/audio/audioController';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { usePwaInstall } from './hooks/usePwaInstall';
import {
  clearAudioCache,
  deleteBriefing,
  deleteTopic,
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
  recordCacheHit,
  resetUsageStats,
  saveSettings,
} from './storage/settings';
import { getLocalDayKey } from './utils/time';
import { BottomNav } from './components/BottomNav';
import { MiniPlayer } from './components/MiniPlayer';
import { TopicModal } from './components/TopicModal';
import { ApiKeyModal } from './components/ApiKeyModal';
import { HomeView } from './views/HomeView';
import { TopicDetailView } from './views/TopicDetailView';
import { LibraryView } from './views/LibraryView';
import { SettingsView } from './views/SettingsView';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [topics, setTopics] = useState<Topic[]>([]);
  const [briefings, setBriefings] = useState<Briefing[]>([]);
  const [ready, setReady] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [selectedAngle, setSelectedAngle] = useState<BriefingAngleId>('tldr');
  const [selectedLength, setSelectedLength] = useState<BriefingLength>(
    settings.defaultLength
  );
  const [selectedBriefingId, setSelectedBriefingId] = useState<string | null>(null);
  const [randomQuestion, setRandomQuestion] = useState<string>('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [errorRawDetail, setErrorRawDetail] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);

  const player = useAudioPlayer();
  const { canInstall, promptInstall } = usePwaInstall();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    audioController.setNativeVoiceURI(settings.nativeVoiceURI);
  }, [settings.nativeVoiceURI]);

  useEffect(() => {
    let active = true;
    initDatabase().then((res) => {
      if (!active) return;
      setTopics(res.topics);
      setBriefings(res.briefings);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedTopic = useMemo(
    () => topics.find((t) => t.id === selectedTopicId) ?? null,
    [topics, selectedTopicId]
  );

  const findCachedBriefing = useCallback(
    (
      topicId: string,
      angleId: BriefingAngleId,
      length: BriefingLength,
      customPrompt?: string
    ): Briefing | null => {
      const todayKey = getLocalDayKey();
      const matching = briefings.filter(
        (b) =>
          b.topicId === topicId &&
          b.angleId === angleId &&
          b.length === length &&
          (!customPrompt || b.customPrompt === customPrompt)
      );
      if (!matching.length) return null;

      // Prefer today's live briefing, then demo briefing if no API key, then newest
      const todayLive = matching.find(
        (b) => !b.isDemo && getLocalDayKey(new Date(b.createdAt)) === todayKey
      );
      if (todayLive) return todayLive;

      const anyLive = matching.find((b) => !b.isDemo);
      if (anyLive && !settings.apiKey) return anyLive;

      const demo = matching.find((b) => b.isDemo);
      if (demo && !settings.apiKey) return demo;

      return matching[0];
    },
    [briefings, settings.apiKey]
  );

  const activeBriefing = useMemo(() => {
    if (!selectedTopic) return null;
    if (selectedBriefingId) {
      const exact = briefings.find(
        (b) => b.id === selectedBriefingId && b.topicId === selectedTopic.id
      );
      if (exact) return exact;
    }
    return (
      findCachedBriefing(selectedTopic.id, selectedAngle, selectedLength) ??
      briefings.find(
        (b) => b.topicId === selectedTopic.id && b.angleId === selectedAngle
      ) ??
      briefings.find((b) => b.topicId === selectedTopic.id) ??
      null
    );
  }, [
    selectedTopic,
    selectedBriefingId,
    briefings,
    findCachedBriefing,
    selectedAngle,
    selectedLength,
  ]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => saveSettings({ ...prev, ...patch }));
  }, []);

  const runLiveBriefing = useCallback(
    async (
      topic: Topic,
      angleId: BriefingAngleId,
      length: BriefingLength,
      customQuestion?: string,
      overrideUseWebSearch?: boolean
    ) => {
      setErrorMsg(null);
      setErrorHint(null);
      setErrorRawDetail(null);
      setNoticeMsg(null);

      if (!settings.apiKey.trim()) {
        setApiKeyModalOpen(true);
        return;
      }

      const useSearch = overrideUseWebSearch ?? settings.useWebSearch;
      setIsGenerating(true);
      try {
        const result = await geminiProvider.generateBriefing({
          apiKey: settings.apiKey,
          modelId: settings.modelId,
          topic,
          angleId,
          length,
          useWebSearch: useSearch,
          searchMode: settings.searchMode,
          customQuestion,
        });

        const nowIso = new Date().toISOString();
        const grounded = result.prebuiltSources
          ? buildSegmentsWithPrebuiltSources(
              result.rawText,
              result.prebuiltSources,
              result.searchQueries ?? []
            )
          : buildGroundedSegments(
              result.rawText,
              result.groundingMetadata,
              nowIso
            );
        const angle = getAngleById(angleId);

        const newBriefing: Briefing = {
          id: makeId('brief'),
          topicId: topic.id,
          topicTitle: topic.title,
          angleId,
          angleLabel: `${angle.emoji} ${angle.label}`,
          customPrompt: angleId === 'random' ? customQuestion : undefined,
          length,
          headline: result.headline,
          rawText: result.rawText,
          segments: grounded.segments,
          sources: grounded.sources,
          searchQueries: grounded.searchQueries,
          verifiedWithSearch: grounded.verifiedWithSearch,
          sourceProvider:
            result.sourceProvider ?? (useSearch ? 'google_search' : 'none'),
          isDemo: false,
          favorite: false,
          createdAt: nowIso,
          dateWindowLabel: result.dateWindowLabel,
          modelUsed: result.modelUsed,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          hasHdAudio: false,
          chat: [],
        };

        await saveBriefing(newBriefing);

        const updatedTopic: Topic = {
          ...topic,
          lastCheckedAt: nowIso,
          preferredLength: length,
          recentRandomQuestions:
            angleId === 'random' && customQuestion
              ? [...topic.recentRandomQuestions, customQuestion].slice(-8)
              : topic.recentRandomQuestions,
        };
        await saveTopic(updatedTopic);

        const [nextBriefings, nextTopics] = await Promise.all([
          getAllBriefings(),
          getAllTopics(),
        ]);
        setBriefings(nextBriefings);
        setTopics(nextTopics);
        setSelectedBriefingId(newBriefing.id);

        if (result.fallbackNotice) {
          setNoticeMsg(result.fallbackNotice);
        }

        setSettings((prev) => {
          const withUsage = recordApiUsage(prev, {
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            usedSearch: result.sourceProvider === 'google_search',
          });
          if (result.modelUsed && result.modelUsed !== prev.modelId) {
            return saveSettings({ ...withUsage, modelId: result.modelUsed });
          }
          return withUsage;
        });
      } catch (err) {
        if (err instanceof AIError) {
          setErrorMsg(err.message);
          setErrorHint(err.recoverableHint ?? null);
          setErrorRawDetail(err.rawDetail ?? null);
        } else {
          setErrorMsg('Ocurrió un problema inesperado al consultar Gemini.');
          setErrorHint(null);
          setErrorRawDetail(null);
        }
      } finally {
        setIsGenerating(false);
      }
    },
    [settings.apiKey, settings.modelId, settings.useWebSearch, settings.searchMode]
  );

  const openTopic = useCallback(
    (
      topic: Topic,
      initialAngle?: BriefingAngleId,
      triggerFetchIfMissing = false
    ) => {
      const existingForTopic = briefings.filter((b) => b.topicId === topic.id);
      const fallbackAngle = existingForTopic[0]?.angleId ?? 'tldr';
      const angle = initialAngle ?? fallbackAngle;
      const len = topic.preferredLength ?? settings.defaultLength;

      setSelectedTopicId(topic.id);
      setSelectedAngle(angle);
      setSelectedLength(len);
      setErrorMsg(null);
      setErrorHint(null);
      setErrorRawDetail(null);
      setChatError(null);
      setNoticeMsg(null);

      let rolled = '';
      if (angle === 'random') {
        rolled = rollRandomQuestion(topic.category, topic.recentRandomQuestions);
        setRandomQuestion(rolled);
      }

      const cached =
        angle === 'random'
          ? null
          : findCachedBriefing(topic.id, angle, len) ??
            existingForTopic.find((b) => b.angleId === angle) ??
            null;

      if (cached) {
        setSelectedBriefingId(cached.id);
        if (triggerFetchIfMissing && !cached.isDemo) {
          setSettings((prev) => recordCacheHit(prev));
        }
        return;
      }

      setSelectedBriefingId(null);

      if (triggerFetchIfMissing) {
        if (settings.apiKey.trim()) {
          void runLiveBriefing(
            topic,
            angle,
            len,
            angle === 'random' ? rolled : undefined
          );
        } else {
          const anyDemo = existingForTopic[0] ?? null;
          if (anyDemo) {
            setSelectedBriefingId(anyDemo.id);
          }
        }
      }
    },
    [briefings, settings.defaultLength, settings.apiKey, findCachedBriefing, runLiveBriefing]
  );

  const handleSelectAngle = useCallback(
    (angleId: BriefingAngleId, forceRefresh = false) => {
      if (!selectedTopic) return;
      setSelectedAngle(angleId);
      setErrorMsg(null);
      setErrorHint(null);
      setErrorRawDetail(null);
      setChatError(null);
      setNoticeMsg(null);

      if (angleId === 'random' && !forceRefresh) {
        const nextQ = rollRandomQuestion(
          selectedTopic.category,
          selectedTopic.recentRandomQuestions
        );
        setRandomQuestion(nextQ);
        setSelectedBriefingId(null);
        return;
      }

      if (!forceRefresh) {
        const todayKey = getLocalDayKey();
        const cached = briefings.find(
          (b) =>
            b.topicId === selectedTopic.id &&
            b.angleId === angleId &&
            b.length === selectedLength &&
            (b.isDemo || getLocalDayKey(new Date(b.createdAt)) === todayKey)
        );
        if (cached) {
          setSelectedBriefingId(cached.id);
          setSettings((prev) => recordCacheHit(prev));
          return;
        }
      }

      if (settings.apiKey.trim()) {
        void runLiveBriefing(
          selectedTopic,
          angleId,
          selectedLength,
          angleId === 'random' ? randomQuestion : undefined
        );
      } else {
        const anyMatching = briefings.find(
          (b) => b.topicId === selectedTopic.id && b.angleId === angleId
        );
        setSelectedBriefingId(anyMatching?.id ?? null);
      }
    },
    [
      selectedTopic,
      briefings,
      selectedLength,
      settings.apiKey,
      randomQuestion,
      runLiveBriefing,
    ]
  );

  const handleChangeLength = useCallback(
    (len: BriefingLength) => {
      setSelectedLength(len);
      if (!selectedTopic) return;

      const todayKey = getLocalDayKey();
      const cached = briefings.find(
        (b) =>
          b.topicId === selectedTopic.id &&
          b.angleId === selectedAngle &&
          b.length === len &&
          (b.isDemo || getLocalDayKey(new Date(b.createdAt)) === todayKey)
      );

      if (cached) {
        setSelectedBriefingId(cached.id);
        setSettings((prev) => recordCacheHit(prev));
      } else if (settings.apiKey.trim()) {
        void runLiveBriefing(
          selectedTopic,
          selectedAngle,
          len,
          selectedAngle === 'random' ? randomQuestion : undefined
        );
      }
    },
    [
      selectedTopic,
      briefings,
      selectedAngle,
      settings.apiKey,
      randomQuestion,
      runLiveBriefing,
    ]
  );

  const handlePlayNative = useCallback(
    (briefing: Briefing, startIndex = 0) => {
      audioController.playNative({
        briefingId: briefing.id,
        briefingTitle: briefing.headline,
        topicTitle: briefing.topicTitle,
        segments: briefing.segments,
        startIndex,
        rate: settings.speechRate,
        voiceURI: settings.nativeVoiceURI,
      });
    },
    [settings.speechRate, settings.nativeVoiceURI]
  );

  const handlePlayHd = useCallback(
    async (briefing: Briefing) => {
      const cached = await getCachedAudio(briefing.id);
      if (cached?.blob) {
        setSettings((prev) => recordCacheHit(prev));
        audioController.playHdBlob({
          briefingId: briefing.id,
          briefingTitle: briefing.headline,
          topicTitle: briefing.topicTitle,
          segments: briefing.segments,
          blob: cached.blob,
          rate: settings.speechRate,
        });
        return;
      }

      if (!settings.apiKey.trim()) {
        setApiKeyModalOpen(true);
        return;
      }

      audioController.setLoadingHd(true);
      try {
        const res = await geminiProvider.generateSpeech(
          settings.apiKey,
          briefing.segments.map((s) => s.spokenText).join(' '),
          settings.ttsVoice,
          settings.ttsModelId
        );

        await saveCachedAudio({
          briefingId: briefing.id,
          blob: res.blob,
          mimeType: res.mimeType,
          createdAt: new Date().toISOString(),
        });

        const updatedBriefing: Briefing = { ...briefing, hasHdAudio: true };
        await saveBriefing(updatedBriefing);
        setBriefings((prev) =>
          prev.map((b) => (b.id === updatedBriefing.id ? updatedBriefing : b))
        );

        setSettings((prev) =>
          recordApiUsage(prev, {
            inputTokens: res.inputTokens,
            outputTokens: res.outputTokens,
            usedSearch: false,
          })
        );

        audioController.playHdBlob({
          briefingId: updatedBriefing.id,
          briefingTitle: updatedBriefing.headline,
          topicTitle: updatedBriefing.topicTitle,
          segments: updatedBriefing.segments,
          blob: res.blob,
          rate: settings.speechRate,
        });
      } catch (err) {
        audioController.setError(
          err instanceof Error
            ? err.message
            : 'No se pudo generar la nota de voz HD.'
        );
      }
    },
    [settings.apiKey, settings.ttsVoice, settings.ttsModelId, settings.speechRate]
  );

  const handleSendChat = useCallback(
    async (question: string, useWebSearch: boolean) => {
      if (!activeBriefing) return;
      if (!settings.apiKey.trim()) {
        setApiKeyModalOpen(true);
        return;
      }

      setIsSendingChat(true);
      setChatError(null);

      const previousHistory = activeBriefing.chat;
      const userTurn: ChatTurn = {
        id: makeId('turn'),
        role: 'user',
        text: question,
        usedWebSearch: useWebSearch,
        createdAt: new Date().toISOString(),
      };

      const withUser: Briefing = {
        ...activeBriefing,
        chat: [...previousHistory, userTurn],
      };
      await saveBriefing(withUser);
      setBriefings((prev) =>
        prev.map((b) => (b.id === withUser.id ? withUser : b))
      );

      try {
        const res = await geminiProvider.askFollowUp({
          apiKey: settings.apiKey,
          modelId: settings.modelId,
          topicTitle: activeBriefing.topicTitle,
          briefingHeadline: activeBriefing.headline,
          briefingText: activeBriefing.rawText,
          briefingSources: activeBriefing.sources,
          history: previousHistory,
          question,
          useWebSearch,
        });

        const assistantTurn: ChatTurn = {
          id: makeId('turn'),
          role: 'assistant',
          text: res.text,
          usedWebSearch: res.usedWebSearch,
          sources: res.sources,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          createdAt: new Date().toISOString(),
        };

        const updated: Briefing = {
          ...withUser,
          chat: [...withUser.chat, assistantTurn],
        };
        await saveBriefing(updated);
        setBriefings((prev) =>
          prev.map((b) => (b.id === updated.id ? updated : b))
        );

        setSettings((prev) =>
          recordApiUsage(prev, {
            inputTokens: res.inputTokens,
            outputTokens: res.outputTokens,
            usedSearch: res.usedWebSearch,
          })
        );
      } catch (err) {
        // Restore briefing without the failed dangling user message
        await saveBriefing(activeBriefing);
        setBriefings((prev) =>
          prev.map((b) => (b.id === activeBriefing.id ? activeBriefing : b))
        );

        if (err instanceof AIError) {
          setChatError(err.message);
        } else {
          setChatError('No se pudo responder la pregunta.');
        }
      } finally {
        setIsSendingChat(false);
      }
    },
    [activeBriefing, settings.apiKey, settings.modelId]
  );

  const handleSaveTopic = async (data: {
    id?: string;
    title: string;
    subtitle: string;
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
          category: data.category,
          tint: data.tint,
          pinned: data.pinned,
        }
      : {
          id: makeId('topic'),
          title: data.title,
          subtitle: data.subtitle || undefined,
          category: data.category,
          tint: data.tint,
          pinned: data.pinned,
          createdAt: new Date().toISOString(),
          recentRandomQuestions: [],
          preferredLength: settings.defaultLength,
        };

    await saveTopic(topic);
    const all = await getAllTopics();
    setTopics(all);
  };

  const handleTogglePin = async (topic: Topic) => {
    await saveTopic({ ...topic, pinned: !topic.pinned });
    setTopics(await getAllTopics());
  };

  const handleDeleteTopic = async (topicId: string) => {
    await deleteTopic(topicId);
    const updatedTopics = await getAllTopics();
    setTopics(updatedTopics);
    setSelectedTopicId(null);
    setSelectedBriefingId(null);
  };

  const handleToggleFavorite = async (briefing: Briefing) => {
    const updated: Briefing = { ...briefing, favorite: !briefing.favorite };
    await saveBriefing(updated);
    setBriefings((prev) =>
      prev.map((b) => (b.id === updated.id ? updated : b))
    );
  };

  const handleDeleteBriefing = async (briefingId: string) => {
    if (player.briefingId === briefingId) {
      audioController.stop();
    }
    await deleteBriefing(briefingId);
    setBriefings(await getAllBriefings());
    if (selectedBriefingId === briefingId) {
      setSelectedBriefingId(null);
    }
  };

  const handleOpenBriefingFromAnywhere = (briefing: Briefing) => {
    const t = topics.find((item) => item.id === briefing.topicId);
    setActiveTab('home');
    if (t) {
      setSelectedTopicId(t.id);
    }
    setSelectedAngle(briefing.angleId);
    setSelectedLength(briefing.length);
    setSelectedBriefingId(briefing.id);
    if (briefing.customPrompt) {
      setRandomQuestion(briefing.customPrompt);
    }
  };

  const handleOpenMiniPlayerBriefing = (briefingId: string) => {
    const found = briefings.find((b) => b.id === briefingId);
    if (found) {
      handleOpenBriefingFromAnywhere(found);
    }
  };

  const handleExportBackup = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quicknewsnow-respaldo-${getLocalDayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (jsonText: string) => {
    const res = await importBackupJson(jsonText);
    const [nextTopics, nextBriefings] = await Promise.all([
      getAllTopics(),
      getAllBriefings(),
    ]);
    setTopics(nextTopics);
    setBriefings(nextBriefings);
    return res;
  };

  const hasApiKey = Boolean(settings.apiKey.trim());
  const isDetailOpen = activeTab === 'home' && selectedTopic !== null;

  return (
    <div className="app-outer">
      <div className={`app-shell ${player.briefingId ? 'has-miniplayer' : ''}`}>
        {!isDetailOpen && (
          <header className="app-header">
            <div className="brand-lockup">
              <img
                src="./favicon.svg"
                alt="QuickNewsNow"
                className="brand-mark"
              />
              <div>
                <h1 className="brand-title">QuickNewsNow</h1>
                <p className="brand-sub">Audio al grano en 1 toque</p>
              </div>
            </div>

            <div className="header-actions">
              <button
                id="header-apikey-pill"
                type="button"
                className={`status-pill ${hasApiKey ? 'is-connected' : 'is-demo'}`}
                onClick={() => setApiKeyModalOpen(true)}
              >
                <KeyRound size={13} />
                <span>{hasApiKey ? 'BYOK Activa' : 'Modo Demo'}</span>
              </button>
            </div>
          </header>
        )}

        <main style={{ flex: 1 }}>
          {!ready ? (
            <div className="page-content">
              <div className="skeleton" style={{ height: 112 }} />
              <div className="skeleton" style={{ height: 140 }} />
            </div>
          ) : isDetailOpen && selectedTopic ? (
            <TopicDetailView
              topic={selectedTopic}
              activeBriefing={activeBriefing}
              selectedAngle={selectedAngle}
              selectedLength={selectedLength}
              randomQuestion={randomQuestion}
              isGenerating={isGenerating}
              isSendingChat={isSendingChat}
              errorMsg={errorMsg}
              errorHint={errorHint}
              errorRawDetail={errorRawDetail}
              chatError={chatError}
              noticeMsg={noticeMsg}
              activeModelId={settings.modelId}
              hasApiKey={hasApiKey}
              player={player}
              defaultSpeechRate={settings.speechRate}
              onBack={() => {
                setSelectedTopicId(null);
                setErrorMsg(null);
                setErrorHint(null);
                setErrorRawDetail(null);
                setChatError(null);
                setNoticeMsg(null);
              }}
              onEditTopic={() => {
                setEditingTopic(selectedTopic);
                setTopicModalOpen(true);
              }}
              onDeleteTopic={() => void handleDeleteTopic(selectedTopic.id)}
              onSelectAngle={handleSelectAngle}
              onChangeLength={handleChangeLength}
              onRollRandomQuestion={() => {
                setRandomQuestion(
                  rollRandomQuestion(
                    selectedTopic.category,
                    selectedTopic.recentRandomQuestions
                  )
                );
              }}
              onRefreshCurrent={() =>
                void runLiveBriefing(
                  selectedTopic,
                  selectedAngle,
                  selectedLength,
                  selectedAngle === 'random' ? randomQuestion : undefined
                )
              }
              onRetryWithoutSearch={() =>
                void runLiveBriefing(
                  selectedTopic,
                  selectedAngle,
                  selectedLength,
                  selectedAngle === 'random' ? randomQuestion : undefined,
                  false
                )
              }
              onOpenSettings={() => {
                setSelectedTopicId(null);
                setActiveTab('settings');
              }}
              onToggleFavorite={(b) => void handleToggleFavorite(b)}
              onPlayNative={handlePlayNative}
              onPlayHd={(b) => void handlePlayHd(b)}
              onChangeRate={(rate) => {
                updateSettings({ speechRate: rate });
                audioController.setRate(rate);
              }}
              onSendChat={handleSendChat}
              onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              topics={topics}
              hasApiKey={hasApiKey}
              usageStats={settings.usageStats}
              canInstallPwa={canInstall}
              onInstallPwa={() => void promptInstall()}
              onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
              onOpenNewTopic={() => {
                setEditingTopic(null);
                setTopicModalOpen(true);
              }}
              onSelectTopic={(topic) => openTopic(topic)}
              onQuickAngle={(topic, angle) => openTopic(topic, angle, true)}
              onTogglePin={(topic) => void handleTogglePin(topic)}
            />
          ) : activeTab === 'library' ? (
            <LibraryView
              briefings={briefings}
              onOpenBriefing={handleOpenBriefingFromAnywhere}
              onPlayBriefing={(b) => {
                handleOpenBriefingFromAnywhere(b);
                handlePlayNative(b, 0);
              }}
              onToggleFavorite={(b) => void handleToggleFavorite(b)}
              onDeleteBriefing={(id) => void handleDeleteBriefing(id)}
            />
          ) : (
            <SettingsView
              settings={settings}
              canInstallPwa={canInstall}
              onInstallPwa={() => void promptInstall()}
              onUpdateSettings={updateSettings}
              onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
              onClearApiKey={() => updateSettings({ apiKey: '' })}
              onResetUsage={() => setSettings((prev) => resetUsageStats(prev))}
              onClearAudioCache={async () => {
                await clearAudioCache();
                setBriefings(await getAllBriefings());
              }}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </main>

        <div className="floating-dock">
          <MiniPlayer
            player={player}
            onOpenBriefing={handleOpenMiniPlayerBriefing}
          />
          <BottomNav
            activeTab={activeTab}
            onSelectTab={(tab) => {
              setActiveTab(tab);
              if (tab !== 'home') {
                setSelectedTopicId(null);
              }
            }}
          />
        </div>

        <TopicModal
          isOpen={topicModalOpen}
          initialTopic={editingTopic}
          onClose={() => {
            setTopicModalOpen(false);
            setEditingTopic(null);
          }}
          onSave={handleSaveTopic}
        />

        <ApiKeyModal
          isOpen={apiKeyModalOpen}
          currentApiKey={settings.apiKey}
          onClose={() => setApiKeyModalOpen(false)}
          onSaveKey={(apiKey, detectedModelId) => {
            updateSettings({
              apiKey,
              ...(detectedModelId ? { modelId: detectedModelId } : {}),
            });
          }}
        />
      </div>
    </div>
  );
}

export default App;
