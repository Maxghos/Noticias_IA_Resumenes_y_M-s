import type {
  BriefingAngleId,
  BriefingLength,
  ChatTurn,
  ModelOption,
  Topic,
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

  constructor(
    code: AIErrorCode,
    message: string,
    options?: { status?: number; recoverableHint?: string }
  ) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.status = options?.status;
    this.recoverableHint = options?.recoverableHint;
  }
}

export interface GenerateBriefingParams {
  apiKey: string;
  modelId: string;
  topic: Topic;
  angleId: BriefingAngleId;
  length: BriefingLength;
  useWebSearch: boolean;
  customQuestion?: string;
}

export interface GenerateBriefingResult {
  headline: string;
  rawText: string;
  groundingMetadata?: GeminiGroundingMetadata;
  inputTokens: number;
  outputTokens: number;
  modelUsed: string;
  dateWindowLabel: string;
}

export interface FollowUpParams {
  apiKey: string;
  modelId: string;
  topicTitle: string;
  briefingText: string;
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
  generateBriefing(params: GenerateBriefingParams): Promise<GenerateBriefingResult>;
  askFollowUp(params: FollowUpParams): Promise<FollowUpResult>;
  generateSpeech(
    apiKey: string,
    text: string,
    voiceName: string,
    ttsModelId: string
  ): Promise<SpeechSynthesisResult>;
}
