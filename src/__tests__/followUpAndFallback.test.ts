import { afterEach, describe, expect, it, vi } from 'vitest';
import { geminiProvider } from '../services/ai/geminiProvider';
import type { Topic, VerifiedSource } from '../types/models';

const SAMPLE_TOPIC: Topic = {
  id: 'topic-test',
  title: 'Jensen Huang y Nvidia',
  subtitle: 'Chips de IA',
  category: 'person',
  tint: 'indigo',
  pinned: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  lastCheckedAt: '2026-12-01T10:00:00.000Z',
  recentRandomQuestions: [],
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

describe('generateBriefing 429 grounding fallback & askFollowUp strict grounding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('recovers automatically on the same model when google_search returns generic 429 without "limit: 0" text', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      // GDELT returns empty so generateBriefing tries google_search tool
      if (url.includes('api.gdeltproject.org')) {
        return new Response(JSON.stringify({ articles: [] }), { status: 200 });
      }

      const body = JSON.parse(String(init?.body ?? '{}')) as {
        tools?: unknown[];
      };

      // First Gemini call has tools: [{ google_search: {} }] -> generic 429 without literal "limit: 0"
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

      // Second Gemini call without tools succeeds cleanly on the same model
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'TITULAR: Demanda de infraestructura IA en Nvidia\nNvidia concentra esfuerzos en centros de datos y refrigeración líquida.',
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
      topic: SAMPLE_TOPIC,
      angleId: 'tldr',
      length: 'short',
      useWebSearch: true,
      searchMode: 'auto_free',
    });

    expect(res.modelUsed).toBe('gemini-3.5-flash-lite');
    expect(res.sourceProvider).toBe('none');
    expect(res.fallbackNotice).toContain('429');
    expect(res.headline).toBe('Demanda de infraestructura IA en Nvidia');

    // Only 1 GDELT call + 1 failed google_search call + 1 fallback call without tools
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

    // Question must NOT appear twice consecutively when trailing history matches question
    const userTurns = (capturedBody.contents ?? []).filter(
      (c) => c.role === 'user' && c.parts[0]?.text === '¿Qué prioriza Nvidia?'
    );
    expect(userTurns).toHaveLength(1);

    // Markdown ** must be stripped and [1] mapped back to SAMPLE_SOURCES[0]
    expect(res.text).toBe('Según este resumen, Nvidia se enfoca en infraestructura eléctrica.');
    expect(res.sources).toHaveLength(1);
    expect(res.sources[0].publisher).toBe('Reuters');
    expect(res.sources[0].index).toBe(1);
  });
});
