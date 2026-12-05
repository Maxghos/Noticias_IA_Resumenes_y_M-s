import type {
  BriefingAngleId,
  BriefingLength,
  ChatTurn,
  ModelOption,
  NewsArticle,
  NewsSearchMode,
  VerifiedSource,
} from '../../types/models';
import type { GeminiGroundingMetadata } from '../citations';

export type AIErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'QUOTA_EXCEEDED'
  | 'GROUNDING_UNAVAILABLE'
  | 'MODEL_NOT_FOUND'
  | 'NETWORK_ERROR'
  | 'TTS_UNAVAILABLE'
  | 'UNKNOWN';

export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly status?: number;
  readonly recoverableHint?: string;
  readonly rawDetail?: string;
  readonly modelId?: string;

  constructor(
    code: AIErrorCode,
    message: string,
    options?: {
      status?: number;
      recoverableHint?: string;
      rawDetail?: string;
      modelId?: string;
    }
  ) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.status = options?.status;
    this.recoverableHint = options?.recoverableHint;
    this.rawDetail = options?.rawDetail;
    this.modelId = options?.modelId;
  }
}

export interface GenerateBriefingParams {
  apiKey: string;
  modelId: string;
  article: NewsArticle;
  angleId: BriefingAngleId;
  length: BriefingLength;
  useWebSearch: boolean;
  searchMode?: NewsSearchMode;
  customQuestion?: string;
}

export interface GenerateBriefingResult {
  headline: string;
  rawText: string;
  groundingMetadata?: GeminiGroundingMetadata;
  prebuiltSources?: VerifiedSource[];
  searchQueries?: string[];
  sourceProvider?: 'article' | 'gdelt' | 'google_search' | 'none';
  fallbackNotice?: string;
  inputTokens: number;
  outputTokens: number;
  modelUsed: string;
  dateWindowLabel: string;
}

export interface FollowUpParams {
  apiKey: string;
  modelId: string;
  topicTitle: string;
  briefingHeadline: string;
  briefingText: string;
  briefingSources: VerifiedSource[];
  history: ChatTurn[];
  question: string;
  useWebSearch: boolean;
}

export interface FollowUpResult {
  text: string;
  sources: VerifiedSource[];
  groundingMetadata?: GeminiGroundingMetadata;
  inputTokens: number;
  outputTokens: number;
  usedWebSearch: boolean;
}

export interface SpeechSynthesisResult {
  blob: Blob;
  mimeType: string;
  inputTokens: number;
  outputTokens: number;
}

export interface NewsAIProvider {
  readonly id: string;
  readonly label: string;
  getPresetModels(): ModelOption[];
  listAvailableModels(apiKey: string): Promise<ModelOption[]>;
  probeModel(
    apiKey: string,
    modelId: string
  ): Promise<{ ok: boolean; modelId: string; detail: string }>;
  generateBriefing(params: GenerateBriefingParams): Promise<GenerateBriefingResult>;
  askFollowUp(params: FollowUpParams): Promise<FollowUpResult>;
  generateSpeech(
    apiKey: string,
    text: string,
    voiceName: string,
    ttsModelId: string
  ): Promise<SpeechSynthesisResult>;
}
