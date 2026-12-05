import type { ModelOption, VerifiedSource } from '../../types/models';
import { getAngleById } from '../../data/angles';
import { buildDateWindow, getDaysSince } from '../../utils/time';
import {
  cleanForSpeech,
  stripMarkdownPreservingCitations,
} from '../../utils/sentences';
import { buildGroundedSegments, type GeminiGroundingMetadata } from '../citations';
import { buildFreeNewsContextBlock, searchGdeltNews } from '../freeNewsSearch';
import {
  AIError,
  type FollowUpParams,
  type FollowUpResult,
  type GenerateBriefingParams,
  type GenerateBriefingResult,
  type NewsAIProvider,
  type SpeechSynthesisResult,
} from './types';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const FREE_TIER_MODEL_PRIORITY: string[] = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-4-hydrogen',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
  'gemma-3-27b-it',
];

export const PRESET_GEMINI_MODELS: ModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Recomendado Free Tier)',
    hint: 'Mayor cuota gratuita diaria, rápido y muy económico en tokens',
    supportsSearch: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    hint: 'Alternativa ligera con amplia cuota gratuita',
    supportsSearch: true,
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    hint: 'Modelo ligero de alta disponibilidad en cuentas previas',
    supportsSearch: true,
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    hint: 'Mayor calidad, pero cuota gratuita más baja',
    supportsSearch: true,
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash Preview',
    hint: 'Opción alternativa de la familia Gemini 3',
    supportsSearch: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    hint: 'Modelo gratuito de generación 4 con gran capacidad de síntesis',
    supportsSearch: true,
  },
  {
    id: 'gemma-4-31b-it',
    label: 'Gemma 4 31B (Gratis sin Grounding)',
    hint: 'Respaldo gratuito ideal junto con búsqueda GDELT',
    supportsSearch: false,
  },
];

export const GEMINI_TTS_MODELS: ModelOption[] = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash-Lite TTS',
    hint: 'Más ligero y rápido para notas de voz HD',
  },
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    hint: 'Mayor expresividad vocal',
  },
];

export const GEMINI_TTS_VOICES = [
  { id: 'Kore', label: 'Kore · Clara y natural' },
  { id: 'Aoede', label: 'Aoede · Cálida editorial' },
  { id: 'Charon', label: 'Charon · Informativa sobria' },
  { id: 'Puck', label: 'Puck · Dinámica y ágil' },
  { id: 'Fenrir', label: 'Fenrir · Profunda y directa' },
  { id: 'Zephyr', label: 'Zephyr · Serena y fluida' },
];

export function isTextFreeTierCandidate(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  if (!lower) return false;
  if (lower.startsWith('gemini-1.5') || lower.startsWith('gemini-2.0')) {
    return false;
  }
  const blockedSubstrings = [
    'embedding',
    'imagen',
    'image',
    'veo',
    'tts',
    'aqa',
    'live',
    'audio',
    'robotics',
    'computer-use',
    'lyria',
    'deep-research',
  ];
  return !blockedSubstrings.some((b) => lower.includes(b));
}

export function getFreeTierRank(modelId: string): number {
  const idx = FREE_TIER_MODEL_PRIORITY.indexOf(modelId);
  if (idx !== -1) return idx;
  const lower = modelId.toLowerCase();
  if (lower.includes('flash-lite')) return 100;
  if (lower.includes('flash')) return 200;
  if (lower.startsWith('gemma-')) return 300;
  return 500;
}

export function pickBestFreeModel(models: ModelOption[]): string {
  const eligible = models.filter((m) => isTextFreeTierCandidate(m.id));
  if (eligible.length === 0) {
    return FREE_TIER_MODEL_PRIORITY[0];
  }
  const sorted = [...eligible].sort(
    (a, b) => getFreeTierRank(a.id) - getFreeTierRank(b.id)
  );
  return sorted[0].id;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
    groundingMetadata?: GeminiGroundingMetadata;
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface InteractionsResponse {
  status?: string;
  outputs?: Array<{
    type?: string;
    data?: string;
    mime_type?: string;
    text?: string;
  }>;
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      data?: string;
      mime_type?: string;
      source?: { data?: string; mime_type?: string };
    }>;
  }>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
  };
  error?: {
    message?: string;
  };
}

function classifyGeminiHttpError(
  status: number,
  rawMessage: string,
  modelId?: string
): AIError {
  const lower = rawMessage.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied')
  ) {
    return new AIError(
      'INVALID_KEY',
      'Tu API Key de Google Gemini no es válida o no tiene permisos para este endpoint.',
      {
        status,
        rawDetail: rawMessage,
        modelId,
        recoverableHint:
          'Verifica que copiaste la clave completa desde Google AI Studio sin espacios extra.',
      }
    );
  }

  if (
    lower.includes('google_search') ||
    lower.includes('search grounding') ||
    lower.includes('grounding') ||
    lower.includes('tool use') ||
    (lower.includes('tool') && lower.includes('not supported'))
  ) {
    return new AIError(
      'GROUNDING_UNAVAILABLE',
      'Tu cuenta o modelo gratuito no permite Google Search Grounding directo en esta llamada.',
      {
        status,
        rawDetail: rawMessage,
        modelId,
        recoverableHint:
          'Usa el modo "Auto gratis (GDELT + respaldo)" en Ajustes o reintenta sin búsqueda de Google.',
      }
    );
  }

  if (status === 429 || lower.includes('quota') || lower.includes('resource_exhausted')) {
    const isZeroLimit =
      /limit\s*:\s*0\b/i.test(rawMessage) ||
      lower.includes('free_tier') ||
      lower.includes('free tier');

    if (isZeroLimit) {
      return new AIError(
        'QUOTA_EXCEEDED',
        `El modelo ${modelId ?? 'seleccionado'} (o su búsqueda Google) tiene cuota gratuita en 0 para esta clave nueva.`,
        {
          status,
          rawDetail: rawMessage,
          modelId,
          recoverableHint:
            'En cuentas nuevas de AI Studio sin tarjeta, Google asigna cuota 0 a varios modelos o a Google Search Grounding. Prueba Gemini 3.5 Flash-Lite, Gemma 4 o "Auto gratis (GDELT)".',
        }
      );
    }

    return new AIError(
      'QUOTA_EXCEEDED',
      `Alcanzaste el límite de solicitudes por minuto o del día en ${modelId ?? 'tu API Key'}.`,
      {
        status,
        rawDetail: rawMessage,
        modelId,
        recoverableHint:
          'Espera 1 minuto si fue por RPM o cambia a Flash-Lite / Gemma en Ajustes.',
      }
    );
  }

  if (status === 404 || lower.includes('not found') || lower.includes('no longer available')) {
    return new AIError(
      'MODEL_NOT_FOUND',
      `El modelo ${modelId ?? ''} no está disponible para tu proyecto.`,
      {
        status,
        rawDetail: rawMessage,
        modelId,
        recoverableHint:
          'Abre Ajustes y pulsa "Detectar (0 tok)" para elegir uno activo en tu cuenta.',
      }
    );
  }

  return new AIError(
    'UNKNOWN',
    rawMessage || `Error HTTP ${status} de Gemini.`,
    { status, rawDetail: rawMessage, modelId }
  );
}

async function fetchGeminiJson<T>(
  url: string,
  apiKey: string,
  init: RequestInit,
  modelId?: string
): Promise<T> {
  if (!apiKey.trim()) {
    throw new AIError(
      'MISSING_KEY',
      'Necesitas pegar tu API Key gratuita de Google Gemini para actualizar en vivo.',
      {
        recoverableHint: 'Consíguela gratis en aistudio.google.com/apikey y pégala en Ajustes.',
      }
    );
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new AIError(
      'NETWORK_ERROR',
      'No se pudo conectar con la API de Google Gemini. Revisa tu conexión a internet.',
      { modelId }
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errObj = (payload as { error?: { message?: string } } | null)?.error;
    const msg = errObj?.message || response.statusText || 'Error en la solicitud';
    throw classifyGeminiHttpError(response.status, msg, modelId);
  }

  return payload as T;
}

function extractHeadlineAndBody(rawOutput: string, fallbackTopic: string): {
  headline: string;
  body: string;
} {
  const trimmed = rawOutput.trim();
  const lines = trimmed
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2 && lines[0].toUpperCase().startsWith('TITULAR:')) {
    const headline = lines[0].replace(/^TITULAR:\s*/i, '').trim();
    const body = lines.slice(1).join(' ').trim();
    return {
      headline: headline || fallbackTopic,
      body: body || trimmed,
    };
  }

  const firstLine = lines[0] ?? fallbackTopic;
  const shortTitle =
    firstLine.length > 92 ? `${firstLine.slice(0, 89).trim()}...` : firstLine;
  return {
    headline: shortTitle,
    body: trimmed,
  };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isWavBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

function wrapPcm16AsWav(pcmBytes: Uint8Array, sampleRate = 24000, channels = 1): Uint8Array {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const buffer = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmBytes.length, true);

  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Uint8Array(buffer);
}

function buildAudioBlobFromBytes(bytes: Uint8Array, mimeType?: string): {
  blob: Blob;
  mimeType: string;
} {
  const cleanMime = (mimeType ?? '').toLowerCase();
  if (isWavBytes(bytes) || cleanMime.includes('wav')) {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return {
      blob: new Blob([ab], { type: 'audio/wav' }),
      mimeType: 'audio/wav',
    };
  }

  if (cleanMime.includes('mpeg') || cleanMime.includes('mp3')) {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return {
      blob: new Blob([ab], { type: 'audio/mpeg' }),
      mimeType: 'audio/mpeg',
    };
  }

  const wav = wrapPcm16AsWav(bytes, 24000, 1);
  const wavAb = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
  return {
    blob: new Blob([wavAb], { type: 'audio/wav' }),
    mimeType: 'audio/wav',
  };
}

function isRetryableModelFailure(err: unknown): boolean {
  if (!(err instanceof AIError)) return false;
  if (err.code === 'MODEL_NOT_FOUND') return true;
  if (err.code === 'QUOTA_EXCEEDED') {
    const raw = err.rawDetail ?? '';
    return /limit\s*:\s*0\b/i.test(raw) || /free_tier/i.test(raw);
  }
  return false;
}

export class GeminiNewsProvider implements NewsAIProvider {
  readonly id = 'gemini';
  readonly label = 'Google Gemini (BYOK)';

  getPresetModels(): ModelOption[] {
    return PRESET_GEMINI_MODELS;
  }

  async listAvailableModels(apiKey: string): Promise<ModelOption[]> {
    interface ListModelsResponse {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        supportedGenerationMethods?: string[];
      }>;
    }

    const data = await fetchGeminiJson<ListModelsResponse>(
      `${GEMINI_BASE}/models?pageSize=200`,
      apiKey,
      { method: 'GET' }
    );

    const models = (data.models ?? [])
      .filter((m) => {
        const id = (m.name ?? '').replace(/^models\//, '');
        const methods = m.supportedGenerationMethods ?? [];
        return methods.includes('generateContent') && isTextFreeTierCandidate(id);
      })
      .map((m) => {
        const id = (m.name ?? '').replace(/^models\//, '');
        const preset = PRESET_GEMINI_MODELS.find((p) => p.id === id);
        return {
          id,
          label: preset?.label ?? m.displayName ?? id,
          hint: preset?.hint ?? 'Disponible en tu cuenta de AI Studio',
          supportsSearch: preset?.supportsSearch ?? !id.toLowerCase().startsWith('gemma-'),
        } satisfies ModelOption;
      })
      .sort((a, b) => getFreeTierRank(a.id) - getFreeTierRank(b.id));

    return models.length > 0 ? models : PRESET_GEMINI_MODELS;
  }

  async probeModel(
    apiKey: string,
    modelId: string
  ): Promise<{ ok: boolean; modelId: string; detail: string }> {
    try {
      const data = await fetchGeminiJson<GeminiGenerateResponse>(
        `${GEMINI_BASE}/models/${encodeURIComponent(modelId)}:generateContent`,
        apiKey,
        {
          method: 'POST',
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Responde solo: OK' }] }],
            generationConfig: { maxOutputTokens: 8, temperature: 0 },
          }),
        },
        modelId
      );
      const reply = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      return {
        ok: true,
        modelId,
        detail: `Modelo ${modelId} activo y respondiendo (${reply || 'OK'}).`,
      };
    } catch (err) {
      if (err instanceof AIError) {
        return {
          ok: false,
          modelId,
          detail: err.rawDetail
            ? `${err.message} (${err.rawDetail})`
            : err.message,
        };
      }
      return {
        ok: false,
        modelId,
        detail: 'No se pudo probar el modelo seleccionado.',
      };
    }
  }

  private async callTextGeneration(params: {
    apiKey: string;
    preferredModelId: string;
    systemText: string;
    promptText: string;
    maxOutputTokens: number;
    useGoogleSearchTool: boolean;
  }): Promise<{ data: GeminiGenerateResponse; modelUsed: string }> {
    const backups = params.useGoogleSearchTool
      ? []
      : FREE_TIER_MODEL_PRIORITY.filter((id) => id !== params.preferredModelId).slice(0, 2);

    const candidates = [params.preferredModelId, ...backups];
    let lastError: unknown;

    for (const modelId of candidates) {
      const isGemma = modelId.toLowerCase().startsWith('gemma-');
      const useSearch = params.useGoogleSearchTool && !isGemma;

      const userPrompt = isGemma
        ? `${params.systemText}\n\n${params.promptText}`
        : params.promptText;

      const body: Record<string, unknown> = {
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: params.maxOutputTokens,
        },
      };

      if (!isGemma) {
        body.systemInstruction = {
          parts: [{ text: params.systemText }],
        };
      }

      if (useSearch) {
        body.tools = [{ google_search: {} }];
      }

      try {
        const data = await fetchGeminiJson<GeminiGenerateResponse>(
          `${GEMINI_BASE}/models/${encodeURIComponent(modelId)}:generateContent`,
          params.apiKey,
          {
            method: 'POST',
            body: JSON.stringify(body),
          },
          modelId
        );
        return { data, modelUsed: modelId };
      } catch (err) {
        lastError = err;
        if (err instanceof AIError && err.code === 'INVALID_KEY') {
          throw err;
        }
        if (err instanceof AIError && err.code === 'GROUNDING_UNAVAILABLE') {
          throw err;
        }
        if (params.useGoogleSearchTool || !isRetryableModelFailure(err)) {
          throw err;
        }
      }
    }

    throw lastError;
  }

  async generateBriefing(
    params: GenerateBriefingParams
  ): Promise<GenerateBriefingResult> {
    const angle = getAngleById(params.angleId);
    const { label: dateWindowLabel, promptRange } = buildDateWindow(
      params.topic.lastCheckedAt
    );

    const isShort = params.length === 'short';
    const wordBudget = isShort ? '115 a 165 palabras' : '300 a 420 palabras';
    const maxOutputTokens = isShort ? 560 : 1280;

    const focusLine =
      params.angleId === 'random' && params.customQuestion
        ? `Pregunta específica a responder: "${params.customQuestion}".`
        : `Enfoque (${angle.label}): ${angle.promptDirective}`;

    const systemText =
      'Eres el editor de audio de QuickNewsNow. Hablas en español claro, directo y natural, pensado para escucharse en celular. Cero viñetas, cero asteriscos, cero saludos de relleno, cero URLs habladas.';

    const buildPrompt = (extraContext?: string, hasGroundedSources?: boolean) =>
      [
        `Tema: "${params.topic.title}"${params.topic.subtitle ? ` (${params.topic.subtitle})` : ''}.`,
        promptRange,
        focusLine,
        extraContext ? `\n${extraContext}\n` : '',
        `Extensión estricta: ${wordBudget}.`,
        `Formato exacto:`,
        `TITULAR: <frase corta de máximo 12 palabras con el dato central>`,
        `<párrafo(s) corridos listos para leerse en voz alta como nota de voz, con oraciones claras y bien puntuadas, sin viñetas ni markdown ni URLs>.`,
        hasGroundedSources
          ? 'Basa cada afirmación en los titulares entregados e incluye las referencias [1], [2] al final de las oraciones correspondientes. No inventes hechos fuera de esas fuentes.'
          : params.useWebSearch
            ? 'Basa cada afirmación en información verificada reciente y prioriza fuentes periodísticas u oficiales confiables.'
            : 'Si no tienes certeza de un evento posterior a tu conocimiento, dilo honestamente sin inventar.',
      ]
        .filter(Boolean)
        .join('\n');

    const daysAgo = getDaysSince(params.topic.lastCheckedAt);
    const searchDays = daysAgo === null ? 7 : Math.max(2, Math.min(30, daysAgo + 1));
    const searchMode = params.searchMode ?? 'auto_free';

    let finalData: GeminiGenerateResponse | null = null;
    let modelUsed = params.modelId;
    let prebuiltSources: GenerateBriefingResult['prebuiltSources'];
    let searchQueries: string[] | undefined;
    let sourceProvider: GenerateBriefingResult['sourceProvider'] = 'none';
    let fallbackNotice: string | undefined;

    if (params.useWebSearch && (searchMode === 'auto_free' || searchMode === 'gdelt')) {
      const gdelt = await searchGdeltNews({
        topicTitle: params.topic.title,
        subtitle: params.topic.subtitle,
        days: searchDays,
        maxRecords: 7,
      });

      if (gdelt.sources.length > 0) {
        const contextBlock = buildFreeNewsContextBlock(gdelt.sources);
        const res = await this.callTextGeneration({
          apiKey: params.apiKey,
          preferredModelId: params.modelId,
          systemText,
          promptText: buildPrompt(contextBlock, true),
          maxOutputTokens,
          useGoogleSearchTool: false,
        });
        finalData = res.data;
        modelUsed = res.modelUsed;
        prebuiltSources = gdelt.sources;
        searchQueries = [gdelt.query];
        sourceProvider = 'gdelt';
      } else if (searchMode === 'gdelt') {
        const res = await this.callTextGeneration({
          apiKey: params.apiKey,
          preferredModelId: params.modelId,
          systemText,
          promptText: buildPrompt(undefined, false),
          maxOutputTokens,
          useGoogleSearchTool: false,
        });
        finalData = res.data;
        modelUsed = res.modelUsed;
        sourceProvider = 'none';
        fallbackNotice =
          'GDELT no encontró titulares recientes exactos; se generó el resumen directo sin búsqueda web.';
      }
    }

    if (!finalData && params.useWebSearch) {
      // Either google_grounding mode, or auto_free when GDELT returned 0 articles
      try {
        const res = await this.callTextGeneration({
          apiKey: params.apiKey,
          preferredModelId: params.modelId,
          systemText,
          promptText: buildPrompt(undefined, false),
          maxOutputTokens,
          useGoogleSearchTool: true,
        });
        finalData = res.data;
        modelUsed = res.modelUsed;
        sourceProvider = 'google_search';
      } catch (err) {
        const groundingBlocked =
          err instanceof AIError &&
          (err.code === 'GROUNDING_UNAVAILABLE' || err.code === 'QUOTA_EXCEEDED');

        if (!groundingBlocked) {
          throw err;
        }

        // Try GDELT if we were in google_grounding mode, otherwise degrade to pure model text
        if (searchMode === 'google_grounding') {
          const gdelt = await searchGdeltNews({
            topicTitle: params.topic.title,
            subtitle: params.topic.subtitle,
            days: searchDays,
            maxRecords: 7,
          });
          if (gdelt.sources.length > 0) {
            const contextBlock = buildFreeNewsContextBlock(gdelt.sources);
            const res = await this.callTextGeneration({
              apiKey: params.apiKey,
              preferredModelId: params.modelId,
              systemText,
              promptText: buildPrompt(contextBlock, true),
              maxOutputTokens,
              useGoogleSearchTool: false,
            });
            finalData = res.data;
            modelUsed = res.modelUsed;
            prebuiltSources = gdelt.sources;
            searchQueries = [gdelt.query];
            sourceProvider = 'gdelt';
            fallbackNotice =
              'Tu clave gratuita no permitió Google Search Grounding; se usaron noticias gratis vía GDELT (0 tokens).';
          }
        }

        if (!finalData) {
          const res = await this.callTextGeneration({
            apiKey: params.apiKey,
            preferredModelId: params.modelId,
            systemText,
            promptText: buildPrompt(undefined, false),
            maxOutputTokens,
            useGoogleSearchTool: false,
          });
          finalData = res.data;
          modelUsed = res.modelUsed;
          sourceProvider = 'none';
          fallbackNotice =
            'Tu clave gratuita rechazó la búsqueda de Google (429); se actualizó usando el modelo sin búsqueda web.';
        }
      }
    }

    if (!finalData) {
      const res = await this.callTextGeneration({
        apiKey: params.apiKey,
        preferredModelId: params.modelId,
        systemText,
        promptText: buildPrompt(undefined, false),
        maxOutputTokens,
        useGoogleSearchTool: false,
      });
      finalData = res.data;
      modelUsed = res.modelUsed;
      sourceProvider = 'none';
    }

    if (modelUsed !== params.modelId && !fallbackNotice) {
      fallbackNotice = `Se cambió automáticamente a ${modelUsed} porque ${params.modelId} no tenía cuota gratuita activa.`;
    }

    const candidate = finalData.candidates?.[0];
    const rawOutput = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawOutput) {
      throw new AIError(
        'UNKNOWN',
        'Gemini devolvió una respuesta vacía. Intenta actualizar nuevamente.',
        { modelId: modelUsed }
      );
    }

    const { headline, body: narrative } = extractHeadlineAndBody(
      rawOutput,
      params.topic.title
    );

    return {
      headline,
      rawText: narrative,
      groundingMetadata: candidate?.groundingMetadata,
      prebuiltSources,
      searchQueries,
      sourceProvider,
      fallbackNotice,
      inputTokens: finalData.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: finalData.usageMetadata?.candidatesTokenCount ?? 0,
      modelUsed,
      dateWindowLabel,
    };
  }

  async askFollowUp(params: FollowUpParams): Promise<FollowUpResult> {
    const compactContext = cleanForSpeech(params.briefingText).slice(0, 1800);
    const trimmedQuestion = params.question.trim();

    // Defensively drop trailing user turn if caller already appended the current question
    const historyWithoutDuplicate = [...params.history];
    const lastTurn = historyWithoutDuplicate[historyWithoutDuplicate.length - 1];
    if (
      lastTurn &&
      lastTurn.role === 'user' &&
      lastTurn.text.trim() === trimmedQuestion
    ) {
      historyWithoutDuplicate.pop();
    }

    const recentHistory = historyWithoutDuplicate.slice(-6).map((turn) => ({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text }],
    }));

    const isGemma = params.modelId.toLowerCase().startsWith('gemma-');
    const useSearch = params.useWebSearch && !isGemma;

    const sourcesBlock =
      params.briefingSources.length > 0
        ? params.briefingSources
            .map(
              (s) =>
                `[${s.index}] ${s.publisher} (${s.publishedYear ?? 's. f.'}): ${s.title} — ${s.domain}`
            )
            .join('\n')
        : 'Sin fuentes externas adjuntas.';

    const strictRules = useSearch
      ? [
          `Tema: "${params.topicTitle}".`,
          `Titular del resumen actual: "${params.briefingHeadline}".`,
          `Resumen actual:\n${compactContext}`,
          `Fuentes ya citadas:\n${sourcesBlock}`,
          `Reglas: Responde en español directo (máx. 120 palabras), en texto plano sin markdown (cero **, cero *, cero #). Prioriza los hechos del resumen y compleméntalos solo con búsqueda web verificada.`,
        ].join('\n\n')
      : [
          `Tema: "${params.topicTitle}".`,
          `Titular del resumen actual: "${params.briefingHeadline}".`,
          `Resumen actual:\n${compactContext}`,
          `Fuentes citadas en este resumen:\n${sourcesBlock}`,
          `REGLAS ESTRICTAS (OBLIGATORIAS):`,
          `1. Responde EXCLUSIVAMENTE usando los hechos que aparecen en el "Resumen actual" y las "Fuentes citadas en este resumen".`,
          `2. Cuando menciones un dato del resumen, incluye su número de fuente [1], [2] correspondiente al final de la oración.`,
          `3. ESTÁ PROHIBIDO usar tu memoria previa, conocimiento general o agregar datos biográficos/externos que NO estén en este resumen o sus fuentes.`,
          `4. Si el usuario pregunta algo que NO aparece en este resumen ni en sus fuentes citadas, responde con honestidad y brevedad: "Ese dato no aparece en este resumen ni en sus fuentes citadas. Este resumen solo cubre ..." y menciona que puede activar "Web ON" si quiere buscar fuera de esta noticia.`,
          `5. Escribe en español plano y directo (máx. 120 palabras). Cero markdown: no uses **negritas**, *cursivas*, # títulos ni viñetas.`,
        ].join('\n\n');

    const contents = [
      {
        role: 'user',
        parts: [{ text: strictRules }],
      },
      {
        role: 'model',
        parts: [
          {
            text: useSearch
              ? 'Entendido, responderé breve y sin markdown combinando el resumen con búsqueda verificada.'
              : 'Entendido. Responderé exclusivamente con los datos de este resumen y sus fuentes citadas, sin usar memoria externa ni markdown.',
          },
        ],
      },
      ...recentHistory,
      {
        role: 'user',
        parts: [{ text: trimmedQuestion }],
      },
    ];

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: useSearch ? 0.25 : 0.15,
        maxOutputTokens: 450,
      },
    };

    if (useSearch) {
      body.tools = [{ google_search: {} }];
    }

    let data: GeminiGenerateResponse;
    try {
      data = await fetchGeminiJson<GeminiGenerateResponse>(
        `${GEMINI_BASE}/models/${encodeURIComponent(params.modelId)}:generateContent`,
        params.apiKey,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
        params.modelId
      );
    } catch (err) {
      if (
        useSearch &&
        err instanceof AIError &&
        (err.code === 'QUOTA_EXCEEDED' || err.code === 'GROUNDING_UNAVAILABLE')
      ) {
        throw new AIError(
          'GROUNDING_UNAVAILABLE',
          'Tu clave gratuita no permitió búsqueda web en vivo para el chat (429). Apaga "Web ON" para preguntar solo sobre este resumen.',
          {
            status: err.status,
            rawDetail: err.rawDetail,
            modelId: params.modelId,
          }
        );
      }
      throw err;
    }

    const candidate = data.candidates?.[0];
    const rawText = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawText) {
      throw new AIError('UNKNOWN', 'No se recibió respuesta en el chat.', {
        modelId: params.modelId,
      });
    }

    const cleanedText = stripMarkdownPreservingCitations(rawText);

    let citedSources: VerifiedSource[];
    if (useSearch) {
      const grounded = buildGroundedSegments(
        cleanedText,
        candidate?.groundingMetadata
      );
      citedSources = grounded.sources;
    } else {
      const matchedIndices = new Set<number>();
      for (const m of cleanedText.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
        m[1]
          .split(',')
          .map((n) => Number.parseInt(n.trim(), 10))
          .filter((n) => Number.isFinite(n))
          .forEach((n) => matchedIndices.add(n));
      }
      citedSources = params.briefingSources.filter((s) =>
        matchedIndices.has(s.index)
      );
    }

    return {
      text: cleanedText
        .replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, '')
        .replace(/\s+([.,;!?])/g, '$1')
        .trim(),
      sources: citedSources,
      groundingMetadata: candidate?.groundingMetadata,
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      usedWebSearch: useSearch,
    };
  }

  async generateSpeech(
    apiKey: string,
    text: string,
    voiceName: string,
    ttsModelId: string
  ): Promise<SpeechSynthesisResult> {
    const cleanTranscript = cleanForSpeech(text).slice(0, 3800);
    if (!cleanTranscript) {
      throw new AIError('TTS_UNAVAILABLE', 'No hay texto disponible para convertir a audio.');
    }

    if (ttsModelId.startsWith('gemini-3.8')) {
      try {
        const res = await fetchGeminiJson<InteractionsResponse>(
          `${GEMINI_BASE}/interactions`,
          apiKey,
          {
            method: 'POST',
            body: JSON.stringify({
              model: ttsModelId,
              input: cleanTranscript,
              response_modalities: ['audio'],
              generation_config: {
                speech_config: {
                  voice: voiceName || 'Kore',
                  language: 'es-419',
                },
              },
            }),
          },
          ttsModelId
        );

        let b64: string | undefined;
        let mime: string | undefined;

        for (const out of res.outputs ?? []) {
          if (out.type === 'audio' && out.data) {
            b64 = out.data;
            mime = out.mime_type;
            break;
          }
        }

        if (!b64) {
          for (const step of res.steps ?? []) {
            for (const block of step.content ?? []) {
              const dataStr = block.data ?? block.source?.data;
              const blockMime = block.mime_type ?? block.source?.mime_type;
              if ((block.type === 'audio' || blockMime?.includes('audio')) && dataStr) {
                b64 = dataStr;
                mime = blockMime;
                break;
              }
            }
            if (b64) break;
          }
        }

        if (b64) {
          const bytes = base64ToUint8Array(b64);
          const { blob, mimeType } = buildAudioBlobFromBytes(bytes, mime);
          return {
            blob,
            mimeType,
            inputTokens: res.usage?.total_input_tokens ?? 0,
            outputTokens: res.usage?.total_output_tokens ?? 0,
          };
        }
      } catch (err) {
        if (err instanceof AIError && (err.code === 'INVALID_KEY' || err.code === 'QUOTA_EXCEEDED')) {
          throw err;
        }
      }
    }

    const data = await fetchGeminiJson<GeminiGenerateResponse>(
      `${GEMINI_BASE}/models/${encodeURIComponent(ttsModelId)}:generateContent`,
      apiKey,
      {
        method: 'POST',
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: cleanTranscript }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voiceName || 'Kore',
                },
              },
            },
          },
        }),
      },
      ttsModelId
    );

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    if (!audioPart?.inlineData?.data) {
      throw new AIError(
        'TTS_UNAVAILABLE',
        'No se pudo generar la nota de voz HD con tu clave actual. Usa la voz instantánea del celular.',
        {
          modelId: ttsModelId,
          recoverableHint:
            'El modo "Voz celular" funciona siempre sin conexión ni cuota adicional.',
        }
      );
    }

    const bytes = base64ToUint8Array(audioPart.inlineData.data);
    const { blob, mimeType } = buildAudioBlobFromBytes(
      bytes,
      audioPart.inlineData.mimeType
    );

    return {
      blob,
      mimeType,
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
    };
  }
}

export const geminiProvider = new GeminiNewsProvider();
