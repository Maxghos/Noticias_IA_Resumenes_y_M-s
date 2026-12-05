import type { ModelOption } from '../../types/models';
import { getAngleById } from '../../data/angles';
import { buildDateWindow } from '../../utils/time';
import { cleanForSpeech } from '../../utils/sentences';
import { buildGroundedSegments, type GeminiGroundingMetadata } from '../citations';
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

export const PRESET_GEMINI_MODELS: ModelOption[] = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    hint: 'Recomendado · Equilibrio ideal entre calidad y velocidad',
    supportsSearch: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    hint: 'Ahorro máximo de cuota gratuita y respuestas muy rápidas',
    supportsSearch: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    hint: 'Modelo gratuito de generación 4 con gran capacidad de síntesis',
    supportsSearch: true,
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    hint: 'Alternativa ligera compatible con cuentas y proyectos previos',
    supportsSearch: true,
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

function classifyGeminiHttpError(status: number, rawMessage: string): AIError {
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
        recoverableHint:
          'Verifica que copiaste la clave completa desde Google AI Studio sin espacios extra.',
      }
    );
  }

  if (status === 429 || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return new AIError(
      'QUOTA_EXCEEDED',
      'Alcanzaste el límite gratuito por minuto o del día de tu API Key.',
      {
        status,
        recoverableHint:
          'Espera 1 minuto o cambia en Ajustes a Flash-Lite (tiene mayor cuota gratuita).',
      }
    );
  }

  if (
    lower.includes('google_search') ||
    lower.includes('search grounding') ||
    lower.includes('grounding') ||
    lower.includes('tool')
  ) {
    return new AIError(
      'GROUNDING_UNAVAILABLE',
      'Este modelo o nivel de clave no permitió búsqueda web de Google en esta llamada.',
      {
        status,
        recoverableHint:
          'Prueba desactivar temporalmente "Búsqueda web" o cambia a otro modelo en Ajustes.',
      }
    );
  }

  if (status === 404 || lower.includes('not found') || lower.includes('no longer available')) {
    return new AIError(
      'MODEL_NOT_FOUND',
      'El modelo seleccionado no está disponible para tu proyecto.',
      {
        status,
        recoverableHint:
          'Abre Ajustes y pulsa "Detectar modelos disponibles" para elegir uno activo en tu cuenta.',
      }
    );
  }

  return new AIError(
    'UNKNOWN',
    rawMessage || `Error HTTP ${status} de Gemini.`,
    { status }
  );
}

async function fetchGeminiJson<T>(
  url: string,
  apiKey: string,
  init: RequestInit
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
      'No se pudo conectar con la API de Google Gemini. Revisa tu conexión a internet.'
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
    throw classifyGeminiHttpError(response.status, msg);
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

  // Raw PCM (default 24 kHz 16-bit mono from Gemini audio outputs)
  const wav = wrapPcm16AsWav(bytes, 24000, 1);
  const wavAb = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
  return {
    blob: new Blob([wavAb], { type: 'audio/wav' }),
    mimeType: 'audio/wav',
  };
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
      `${GEMINI_BASE}/models?pageSize=60`,
      apiKey,
      { method: 'GET' }
    );

    const models = (data.models ?? [])
      .filter((m) => {
        const id = (m.name ?? '').replace(/^models\//, '');
        const methods = m.supportedGenerationMethods ?? [];
        const isTextCandidate =
          methods.includes('generateContent') &&
          !id.includes('embedding') &&
          !id.includes('imagen') &&
          !id.includes('veo') &&
          !id.includes('tts') &&
          !id.includes('aqa');
        return Boolean(id) && isTextCandidate;
      })
      .map((m) => {
        const id = (m.name ?? '').replace(/^models\//, '');
        const preset = PRESET_GEMINI_MODELS.find((p) => p.id === id);
        return {
          id,
          label: preset?.label ?? m.displayName ?? id,
          hint: preset?.hint ?? 'Disponible en tu cuenta de AI Studio',
          supportsSearch: true,
        } satisfies ModelOption;
      });

    return models.length > 0 ? models : PRESET_GEMINI_MODELS;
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

    const promptText = [
      `Tema: "${params.topic.title}"${params.topic.subtitle ? ` (${params.topic.subtitle})` : ''}.`,
      promptRange,
      focusLine,
      `Extensión estricta: ${wordBudget}.`,
      `Formato exacto:`,
      `TITULAR: <frase corta de máximo 12 palabras con el dato central>`,
      `<párrafo(s) corridos listos para leerse en voz alta como nota de voz, con oraciones claras y bien puntuadas, sin viñetas ni markdown ni URLs>.`,
      params.useWebSearch
        ? 'Basa cada afirmación en información verificada reciente y prioriza fuentes periodísticas u oficiales confiables.'
        : 'Si no tienes certeza de un evento posterior a tu conocimiento, dilo honestamente sin inventar.',
    ].join('\n');

    const body: Record<string, unknown> = {
      systemInstruction: {
        parts: [
          {
            text: 'Eres el editor de audio de QuickNewsNow. Hablas en español claro, directo y natural, pensado para escucharse en celular. Cero viñetas, cero asteriscos, cero saludos de relleno, cero URLs habladas.',
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens,
      },
    };

    if (params.useWebSearch) {
      body.tools = [{ google_search: {} }];
    }

    const data = await fetchGeminiJson<GeminiGenerateResponse>(
      `${GEMINI_BASE}/models/${encodeURIComponent(params.modelId)}:generateContent`,
      params.apiKey,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );

    const candidate = data.candidates?.[0];
    const rawOutput = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawOutput) {
      throw new AIError(
        'UNKNOWN',
        'Gemini devolvió una respuesta vacía. Intenta actualizar nuevamente.'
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
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      modelUsed: params.modelId,
      dateWindowLabel,
    };
  }

  async askFollowUp(params: FollowUpParams): Promise<FollowUpResult> {
    const compactContext = cleanForSpeech(params.briefingText).slice(0, 1800);
    const recentHistory = params.history.slice(-6).map((turn) => ({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text }],
    }));

    const contents = [
      {
        role: 'user',
        parts: [
          {
            text: `Contexto del tema "${params.topicTitle}":\n${compactContext}\n\nResponde dudas puntuales del usuario sobre este tema en español directo, breve (máx. 120 palabras) y sin relleno.`,
          },
        ],
      },
      {
        role: 'model',
        parts: [{ text: 'Entendido, responderé directo y conciso sobre este contexto.' }],
      },
      ...recentHistory,
      {
        role: 'user',
        parts: [{ text: params.question }],
      },
    ];

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 450,
      },
    };

    if (params.useWebSearch) {
      body.tools = [{ google_search: {} }];
    }

    const data = await fetchGeminiJson<GeminiGenerateResponse>(
      `${GEMINI_BASE}/models/${encodeURIComponent(params.modelId)}:generateContent`,
      params.apiKey,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );

    const candidate = data.candidates?.[0];
    const rawText = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawText) {
      throw new AIError('UNKNOWN', 'No se recibió respuesta en el chat.');
    }

    const grounded = buildGroundedSegments(rawText, candidate?.groundingMetadata);

    return {
      text: rawText.replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, '').trim(),
      sources: grounded.sources,
      groundingMetadata: candidate?.groundingMetadata,
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      usedWebSearch: params.useWebSearch,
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

    // Try Gemini 3.8 Interactions API first (literal transcript, no spoken style bleed)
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
          }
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
        // Otherwise fall back cleanly to generateContent audio endpoint
      }
    }

    // Fallback to generateContent with AUDIO responseModalities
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
      }
    );

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    if (!audioPart?.inlineData?.data) {
      throw new AIError(
        'TTS_UNAVAILABLE',
        'No se pudo generar la nota de voz HD con tu clave actual. Usa la voz instantánea del celular.',
        {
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
