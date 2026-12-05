import { afterEach, describe, expect, it, vi } from 'vitest';
import { geminiProvider } from '../services/ai/geminiProvider';
import type { NewsArticle, VerifiedSource } from '../types/models';

const SAMPLE_ARTICLE: NewsArticle = {
  id: 'art-test-1',
  title: 'Nvidia amplía infraestructura eléctrica para chips de IA',
  excerpt:
    'La compañía coordina nueva capacidad energética y refrigeración líquida para centros de datos de próxima generación.',
  publisher: 'Reuters',
  domain: 'reuters.com',
  url: 'https://www.reuters.com/tech/nvidia',
  publishedAt: '2026-12-04T10:00:00.000Z',
  publishedYear: '2026',
  category: 'tech',
  feedOrigin: 'rss',
  apa7: 'Reuters. (2026). Nvidia amplía infraestructura eléctrica para chips de IA. Recuperado el 4 de diciembre de 2026, de https://www.reuters.com/tech/nvidia',
};

const SAMPLE_SOURCES: VerifiedSource[] = [
  {
    id: 'src-1',
    index: 1,
    title: 'Nvidia amplía infraestructura eléctrica para IA',
    publisher: 'Reuters',
    url: 'https://www.reuters.com/tech/nvidia',
    domain: 'reuters.com',
    publishedYear: '2026',
    retrievedAt: '2026-12-04T12:00:00.000Z',
    apa7: 'Reuters. (2026). Nvidia amplía infraestructura eléctrica para IA. Recuperado el 4 de diciembre de 2026, de https://www.reuters.com/tech/nvidia',
  },
  {
    id: 'src-2',
    index: 2,
    title: 'Competencia en inferencia cloud',
    publisher: 'Financial Times',
    url: 'https://www.ft.com/tech',
    domain: 'ft.com',
    publishedYear: '2026',
    retrievedAt: '2026-12-04T12:00:00.000Z',
    apa7: 'Financial Times. (2026). Competencia en inferencia cloud. Recuperado el 4 de diciembre de 2026, de https://www.ft.com/tech',
  },
];

describe('generateBriefing article grounding, 429 fallback & askFollowUp strict grounding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('in auto_free mode generates directly from the selected article without sending google_search tools (0 429s)', async () => {
    let capturedTools: unknown;
    let capturedPrompt = '';

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        tools?: unknown[];
        contents?: Array<{ parts: Array<{ text: string }> }>;
      };
      capturedTools = body.tools;
      capturedPrompt = body.contents?.[0]?.parts?.[0]?.text ?? '';

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'TITULAR: Demanda eléctrica y refrigeración líquida en Nvidia\nNvidia amplía su infraestructura energética para centros de datos de IA [1].',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 28 },
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await geminiProvider.generateBriefing({
      apiKey: 'AIzaSyTestKey123',
      modelId: 'gemini-3.5-flash-lite',
      article: SAMPLE_ARTICLE,
      angleId: 'tldr',
      length: 'short',
      useWebSearch: true,
      searchMode: 'auto_free',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedTools).toBeUndefined();
    expect(capturedPrompt).toContain(SAMPLE_ARTICLE.title);
    expect(capturedPrompt).toContain(SAMPLE_ARTICLE.url);
    expect(res.sourceProvider).toBe('article');
    expect(res.prebuiltSources).toHaveLength(1);
    expect(res.prebuiltSources?.[0].index).toBe(1);
    expect(res.prebuiltSources?.[0].url).toBe(SAMPLE_ARTICLE.url);
    expect(res.headline).toBe('Demanda eléctrica y refrigeración líquida en Nvidia');
  });

  it('embeds concise custom topic into prompt when angleId is custom', async () => {
    let capturedPrompt = '';

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        contents?: Array<{ parts: Array<{ text: string }> }>;
      };
      capturedPrompt = body.contents?.[0]?.parts?.[0]?.text ?? '';

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'TITULAR: Efecto en costos para usuarios\nEl anuncio impacta directamente tarifas y consumo eléctrico [1].',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 85, candidatesTokenCount: 25 },
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    await geminiProvider.generateBriefing({
      apiKey: 'AIzaSyTestKey123',
      modelId: 'gemini-3.5-flash-lite',
      article: SAMPLE_ARTICLE,
      angleId: 'custom',
      length: 'short',
      useWebSearch: false,
      customQuestion: 'Impacto en usuarios en Chile',
    });

    expect(capturedPrompt).toContain('Enfoque específico sobre esta noticia: "Impacto en usuarios en Chile".');
  });

  it('recovers automatically on the same model when google_grounding returns 429 and anchors back to article [1]', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        tools?: unknown[];
      };

      // First Gemini call has tools: [{ google_search: {} }] -> 429 RESOURCE_EXHAUSTED
      if (Array.isArray(body.tools) && body.tools.length > 0) {
        return new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: 'Resource exhausted. Please try again later.',
              status: 'RESOURCE_EXHAUSTED',
            },
          }),
          { status: 429 }
        );
      }

      // Fallback call without tools succeeds cleanly on the same model
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'TITULAR: Demanda de infraestructura IA en Nvidia\nNvidia concentra esfuerzos en centros de datos y refrigeración líquida [1].',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 30 },
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await geminiProvider.generateBriefing({
      apiKey: 'AIzaSyTestKey123',
      modelId: 'gemini-3.5-flash-lite',
      article: SAMPLE_ARTICLE,
      angleId: 'tldr',
      length: 'short',
      useWebSearch: true,
      searchMode: 'google_grounding',
    });

    expect(res.modelUsed).toBe('gemini-3.5-flash-lite');
    expect(res.sourceProvider).toBe('article');
    expect(res.prebuiltSources).toHaveLength(1);
    expect(res.prebuiltSources?.[0].url).toBe(SAMPLE_ARTICLE.url);
    expect(res.fallbackNotice).toContain('429');
    expect(res.headline).toBe('Demanda de infraestructura IA en Nvidia');

    const geminiCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes('generativelanguage.googleapis.com')
    );
    expect(geminiCalls).toHaveLength(2);
  });

  it('grounds askFollowUp strictly to headline+sources, avoids duplicate question, strips markdown, and maps cited sources', async () => {
    let capturedBody: {
      contents?: Array<{ role: string; parts: Array<{ text: string }> }>;
      tools?: unknown[];
      generationConfig?: { temperature?: number };
    } = {};

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'Según este resumen, **Nvidia** se enfoca en infraestructura eléctrica [1].',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 95, candidatesTokenCount: 22 },
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await geminiProvider.askFollowUp({
      apiKey: 'AIzaSyTestKey123',
      modelId: 'gemini-3.5-flash-lite',
      topicTitle: 'Jensen Huang y Nvidia',
      briefingHeadline: 'Demanda de centros de datos y energía',
      briefingText: 'Nvidia prioriza centros de datos y suministro eléctrico.',
      briefingSources: SAMPLE_SOURCES,
      history: [
        {
          id: 't1',
          role: 'user',
          text: '¿Qué prioriza Nvidia?',
          usedWebSearch: false,
          createdAt: '2026-12-04T12:00:00.000Z',
        },
      ],
      question: '¿Qué prioriza Nvidia?',
      useWebSearch: false,
    });

    expect(capturedBody.tools).toBeUndefined();
    expect(capturedBody.generationConfig?.temperature).toBe(0.15);

    const systemUserText = capturedBody.contents?.[0]?.parts[0]?.text ?? '';
    expect(systemUserText).toContain('Demanda de centros de datos y energía');
    expect(systemUserText).toContain('[1] Reuters (2026): Nvidia amplía infraestructura eléctrica para IA');
    expect(systemUserText).toContain('ESTÁ PROHIBIDO usar tu memoria previa');

    const userTurns = (capturedBody.contents ?? []).filter(
      (c) => c.role === 'user' && c.parts[0]?.text === '¿Qué prioriza Nvidia?'
    );
    expect(userTurns).toHaveLength(1);

    expect(res.text).toBe('Según este resumen, Nvidia se enfoca en infraestructura eléctrica.');
    expect(res.sources).toHaveLength(1);
    expect(res.sources[0].publisher).toBe('Reuters');
    expect(res.sources[0].index).toBe(1);
  });
});
