import type { AppSettings, UsageStats } from '../types/models';
import { getLocalDayKey } from '../utils/time';

const SETTINGS_KEY = 'qnn_settings_v1';
const API_KEY_STORAGE = 'qnn_gemini_api_key_v1';

export function createEmptyUsageStats(dayKey: string = getLocalDayKey()): UsageStats {
  return {
    todayDate: dayKey,
    todayCalls: 0,
    todayInputTokens: 0,
    todayOutputTokens: 0,
    todaySearchCalls: 0,
    todayCacheHits: 0,
    totalCalls: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCacheHits: 0,
  };
}

export function getDefaultSettings(): AppSettings {
  return {
    apiKey: '',
    modelId: 'gemini-3.5-flash-lite',
    ttsModelId: 'gemini-3.8-flash-lite-tts',
    ttsVoice: 'Kore',
    nativeVoiceURI: '',
    defaultLength: 'short',
    useWebSearch: true,
    searchMode: 'auto_free',
    defaultAudioMode: 'native',
    theme: 'light',
    speechRate: 1,
    usageStats: createEmptyUsageStats(),
  };
}

function isStaleOrZeroQuotaModel(modelId?: string): boolean {
  if (!modelId || !modelId.trim()) return true;
  return (
    /^gemini-(1\.5|2\.0)/i.test(modelId) ||
    /(image|live|audio|tts|embedding|imagen|veo|aqa)/i.test(modelId)
  );
}

function normalizeUsageStats(stats?: Partial<UsageStats>): UsageStats {
  const today = getLocalDayKey();
  const base = createEmptyUsageStats(today);
  if (!stats) return base;

  const isSameDay = stats.todayDate === today;
  return {
    todayDate: today,
    todayCalls: isSameDay ? Number(stats.todayCalls) || 0 : 0,
    todayInputTokens: isSameDay ? Number(stats.todayInputTokens) || 0 : 0,
    todayOutputTokens: isSameDay ? Number(stats.todayOutputTokens) || 0 : 0,
    todaySearchCalls: isSameDay ? Number(stats.todaySearchCalls) || 0 : 0,
    todayCacheHits: isSameDay ? Number(stats.todayCacheHits) || 0 : 0,
    totalCalls: Number(stats.totalCalls) || 0,
    totalInputTokens: Number(stats.totalInputTokens) || 0,
    totalOutputTokens: Number(stats.totalOutputTokens) || 0,
    totalCacheHits: Number(stats.totalCacheHits) || 0,
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const rawSettings = localStorage.getItem(SETTINGS_KEY);
    const rawKey = localStorage.getItem(API_KEY_STORAGE) ?? '';
    if (!rawSettings) {
      return { ...defaults, apiKey: rawKey };
    }
    const parsed = JSON.parse(rawSettings) as Partial<AppSettings>;
    const migratedModel = isStaleOrZeroQuotaModel(parsed.modelId)
      ? defaults.modelId
      : (parsed.modelId as string);
    return {
      ...defaults,
      ...parsed,
      modelId: migratedModel,
      searchMode: parsed.searchMode ?? defaults.searchMode,
      apiKey: rawKey || (typeof parsed.apiKey === 'string' ? parsed.apiKey : ''),
      usageStats: normalizeUsageStats(parsed.usageStats),
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const normalized: AppSettings = {
    ...settings,
    usageStats: normalizeUsageStats(settings.usageStats),
  };
  const { apiKey, ...rest } = normalized;
  try {
    if (apiKey.trim()) {
      localStorage.setItem(API_KEY_STORAGE, apiKey.trim());
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
  } catch {
    // Ignore quota/storage errors in restricted browser contexts
  }
  return normalized;
}

export function recordApiUsage(
  settings: AppSettings,
  delta: { inputTokens?: number; outputTokens?: number; usedSearch?: boolean }
): AppSettings {
  const stats = normalizeUsageStats(settings.usageStats);
  const inTok = Math.max(0, delta.inputTokens ?? 0);
  const outTok = Math.max(0, delta.outputTokens ?? 0);
  const searchDelta = delta.usedSearch ? 1 : 0;

  const updated: AppSettings = {
    ...settings,
    usageStats: {
      ...stats,
      todayCalls: stats.todayCalls + 1,
      todayInputTokens: stats.todayInputTokens + inTok,
      todayOutputTokens: stats.todayOutputTokens + outTok,
      todaySearchCalls: stats.todaySearchCalls + searchDelta,
      totalCalls: stats.totalCalls + 1,
      totalInputTokens: stats.totalInputTokens + inTok,
      totalOutputTokens: stats.totalOutputTokens + outTok,
    },
  };
  return saveSettings(updated);
}

export function recordCacheHit(settings: AppSettings): AppSettings {
  const stats = normalizeUsageStats(settings.usageStats);
  const updated: AppSettings = {
    ...settings,
    usageStats: {
      ...stats,
      todayCacheHits: stats.todayCacheHits + 1,
      totalCacheHits: stats.totalCacheHits + 1,
    },
  };
  return saveSettings(updated);
}

export function resetUsageStats(settings: AppSettings): AppSettings {
  return saveSettings({
    ...settings,
    usageStats: createEmptyUsageStats(),
  });
}
