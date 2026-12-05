import type { Briefing, Topic, VerifiedSource } from '../types/models';
import { formatApa7Reference } from '../services/citations';

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

export function createStarterTopics(): Topic[] {
  return [
    {
      id: 'topic-nvidia',
      title: 'Jensen Huang y Nvidia',
      subtitle: 'Chips de IA, Blackwell, Rubin y nube',
      category: 'person',
      tint: 'indigo',
      pinned: true,
      createdAt: daysAgoIso(18),
      lastCheckedAt: daysAgoIso(4),
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
    {
      id: 'topic-china-ai',
      title: 'IA en China (DeepSeek y chips)',
      subtitle: 'Modelos abiertos, semiconductores y regulación',
      category: 'tech',
      tint: 'mint',
      pinned: true,
      createdAt: daysAgoIso(14),
      lastCheckedAt: daysAgoIso(2),
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
    {
      id: 'topic-economy',
      title: 'Economía y tasas de interés',
      subtitle: 'Bancos centrales, inflación y empleo',
      category: 'economy',
      tint: 'peach',
      pinned: false,
      createdAt: daysAgoIso(12),
      lastCheckedAt: daysAgoIso(6),
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
    {
      id: 'topic-energy',
      title: 'Avances en baterías y energía',
      subtitle: 'Estado sólido, redes eléctricas y centros de datos',
      category: 'science',
      tint: 'sky',
      pinned: false,
      createdAt: daysAgoIso(9),
      lastCheckedAt: daysAgoIso(0),
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
  ];
}

function makeSource(
  index: number,
  publisher: string,
  title: string,
  url: string,
  domain: string,
  publishedYear: string,
  retrievedAt: string
): VerifiedSource {
  return {
    id: `demo-src-${index}`,
    index,
    title,
    publisher,
    url,
    domain,
    publishedYear,
    retrievedAt,
    apa7: formatApa7Reference({
      title,
      publisher,
      url,
      publishedYear,
      retrievedAt,
    }),
  };
}

export function createDemoBriefings(): Briefing[] {
  const nvidiaDate = daysAgoIso(0);
  const nvidiaSources: VerifiedSource[] = [
    makeSource(
      1,
      'NVIDIA Newsroom',
      'Actualizaciones de arquitectura y despliegue de centros de datos para IA',
      'https://nvidianews.nvidia.com/',
      'nvidianews.nvidia.com',
      '2026',
      nvidiaDate
    ),
    makeSource(
      2,
      'Reuters',
      'Cobertura de mercado sobre demanda de aceleradores de IA y cadena de suministro',
      'https://www.reuters.com/technology/',
      'reuters.com',
      '2026',
      nvidiaDate
    ),
    makeSource(
      3,
      'Financial Times',
      'Análisis sobre clientes cloud, consumo energético y competencia en semiconductores',
      'https://www.ft.com/technology',
      'ft.com',
      '2026',
      nvidiaDate
    ),
  ];

  const chinaDate = daysAgoIso(1);
  const chinaSources: VerifiedSource[] = [
    makeSource(
      1,
      'MIT Technology Review',
      'Panorama de laboratorios chinos de modelos abiertos y eficiencia de entrenamiento',
      'https://www.technologyreview.com/topic/artificial-intelligence/',
      'technologyreview.com',
      '2026',
      chinaDate
    ),
    makeSource(
      2,
      'BBC News',
      'Restricciones de exportación de chips avanzados e impacto en la industria tecnológica',
      'https://www.bbc.com/news/technology',
      'bbc.com',
      '2026',
      chinaDate
    ),
  ];

  return [
    {
      id: 'demo-briefing-nvidia',
      topicId: 'topic-nvidia',
      topicTitle: 'Jensen Huang y Nvidia',
      angleId: 'tldr',
      angleLabel: '⚡ Al grano',
      length: 'short',
      headline:
        'Ejemplo guiado: demanda de infraestructura IA, cuellos de botella eléctricos y presión competitiva',
      rawText:
        'Este es un resumen de demostración para que pruebes el reproductor y la transcripción en vivo antes de conectar tu API Key gratuita. En los últimos ciclos de infraestructura, Jensen Huang ha enfocado la estrategia de Nvidia en vender sistemas completos de centro de datos y no solo chips sueltos. El punto clave no es únicamente la velocidad de cómputo, sino el suministro eléctrico y la refrigeración líquida necesarios para escalar los nuevos racks. Al mismo tiempo, los grandes proveedores de nube siguen comprando hardware de Nvidia mientras aceleran sus propios chips internos para reducir costos en inferencia. Para obtener noticias reales de los últimos días con búsqueda de Google en vivo, agrega tu clave gratuita de Google AI Studio en Ajustes y pulsa Actualizar.',
      segments: [
        {
          id: 'seg-0',
          text: 'Este es un resumen de demostración para que pruebes el reproductor y la transcripción en vivo antes de conectar tu API Key gratuita.',
          spokenText:
            'Este es un resumen de demostración para que pruebes el reproductor y la transcripción en vivo antes de conectar tu API Key gratuita.',
          citationIndices: [],
        },
        {
          id: 'seg-1',
          text: 'En los últimos ciclos de infraestructura, Jensen Huang ha enfocado la estrategia de Nvidia en vender sistemas completos de centro de datos y no solo chips sueltos.',
          spokenText:
            'En los últimos ciclos de infraestructura, Jensen Huang ha enfocado la estrategia de Nvidia en vender sistemas completos de centro de datos y no solo chips sueltos.',
          citationIndices: [1],
        },
        {
          id: 'seg-2',
          text: 'El punto clave no es únicamente la velocidad de cómputo, sino el suministro eléctrico y la refrigeración líquida necesarios para escalar los nuevos racks.',
          spokenText:
            'El punto clave no es únicamente la velocidad de cómputo, sino el suministro eléctrico y la refrigeración líquida necesarios para escalar los nuevos racks.',
          citationIndices: [1, 2],
        },
        {
          id: 'seg-3',
          text: 'Al mismo tiempo, los grandes proveedores de nube siguen comprando hardware de Nvidia mientras aceleran sus propios chips internos para reducir costos en inferencia.',
          spokenText:
            'Al mismo tiempo, los grandes proveedores de nube siguen comprando hardware de Nvidia mientras aceleran sus propios chips internos para reducir costos en inferencia.',
          citationIndices: [2, 3],
        },
        {
          id: 'seg-4',
          text: 'Para obtener noticias reales de los últimos días con búsqueda de Google en vivo, agrega tu clave gratuita de Google AI Studio en Ajustes y pulsa Actualizar.',
          spokenText:
            'Para obtener noticias reales de los últimos días con búsqueda de Google en vivo, agrega tu clave gratuita de Google AI Studio en Ajustes y pulsa Actualizar.',
          citationIndices: [],
        },
      ],
      sources: nvidiaSources,
      searchQueries: ['Jensen Huang Nvidia novedades recientes centros de datos'],
      verifiedWithSearch: true,
      isDemo: true,
      favorite: false,
      createdAt: nvidiaDate,
      dateWindowLabel: 'Resumen de ejemplo (0 tokens)',
      modelUsed: 'demo-local',
      inputTokens: 0,
      outputTokens: 0,
      hasHdAudio: false,
      chat: [
        {
          id: 'demo-chat-1',
          role: 'user',
          text: '¿Por qué importa más la inferencia ahora?',
          usedWebSearch: false,
          createdAt: nvidiaDate,
        },
        {
          id: 'demo-chat-2',
          role: 'assistant',
          text: 'Porque entrenar un modelo ocurre una vez por versión, mientras que la inferencia se ejecuta millones de veces al día cada vez que un usuario hace una consulta, así que bajar el costo por token define la rentabilidad real.',
          usedWebSearch: false,
          inputTokens: 0,
          outputTokens: 0,
          createdAt: nvidiaDate,
        },
      ],
    },
    {
      id: 'demo-briefing-china',
      topicId: 'topic-china-ai',
      topicTitle: 'IA en China (DeepSeek y chips)',
      angleId: 'two_sides',
      angleLabel: '⚖️ Dos caras',
      length: 'short',
      headline:
        'Ejemplo guiado: eficiencia en modelos de pesos abiertos frente a restricciones de litografía avanzada',
      rawText:
        'Este resumen de ejemplo ilustra el formato Dos caras para comparar posturas sin ruido de redes sociales. Por un lado, los laboratorios chinos han demostrado que arquitecturas más eficientes y entrenamiento optimizado pueden competir con modelos de frontera usando menos presupuesto de cómputo. Por otro lado, analistas occidentales señalan que las restricciones a equipos de litografía avanzada siguen limitando la fabricación masiva de chips de última generación a escala global. Con tu API Key de Gemini configurada, QuickNewsNow consultará las noticias verificadas más recientes cada vez que toques un botón.',
      segments: [
        {
          id: 'seg-0',
          text: 'Este resumen de ejemplo ilustra el formato Dos caras para comparar posturas sin ruido de redes sociales.',
          spokenText:
            'Este resumen de ejemplo ilustra el formato Dos caras para comparar posturas sin ruido de redes sociales.',
          citationIndices: [],
        },
        {
          id: 'seg-1',
          text: 'Por un lado, los laboratorios chinos han demostrado que arquitecturas más eficientes y entrenamiento optimizado pueden competir con modelos de frontera usando menos presupuesto de cómputo.',
          spokenText:
            'Por un lado, los laboratorios chinos han demostrado que arquitecturas más eficientes y entrenamiento optimizado pueden competir con modelos de frontera usando menos presupuesto de cómputo.',
          citationIndices: [1],
        },
        {
          id: 'seg-2',
          text: 'Por otro lado, analistas occidentales señalan que las restricciones a equipos de litografía avanzada siguen limitando la fabricación masiva de chips de última generación a escala global.',
          spokenText:
            'Por otro lado, analistas occidentales señalan que las restricciones a equipos de litografía avanzada siguen limitando la fabricación masiva de chips de última generación a escala global.',
          citationIndices: [2],
        },
        {
          id: 'seg-3',
          text: 'Con tu API Key de Gemini configurada, QuickNewsNow consultará las noticias verificadas más recientes cada vez que toques un botón.',
          spokenText:
            'Con tu API Key de Gemini configurada, QuickNewsNow consultará las noticias verificadas más recientes cada vez que toques un botón.',
          citationIndices: [],
        },
      ],
      sources: chinaSources,
      searchQueries: ['China IA modelos abiertos restricciones chips'],
      verifiedWithSearch: true,
      isDemo: true,
      favorite: false,
      createdAt: chinaDate,
      dateWindowLabel: 'Resumen de ejemplo (0 tokens)',
      modelUsed: 'demo-local',
      inputTokens: 0,
      outputTokens: 0,
      hasHdAudio: false,
      chat: [],
    },
  ];
}
