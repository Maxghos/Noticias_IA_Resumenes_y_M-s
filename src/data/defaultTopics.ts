import type { Topic } from '../types/models';

export function createStarterTopics(): Topic[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'topic-nvidia',
      title: 'Jensen Huang y Nvidia',
      subtitle: 'Chips de IA, Blackwell, Rubin y nube',
      category: 'person',
      tint: 'indigo',
      pinned: true,
      createdAt: now,
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
    {
      id: 'topic-china-ai',
      title: 'IA en China',
      subtitle: 'DeepSeek, modelos abiertos y semiconductores',
      category: 'tech',
      tint: 'mint',
      pinned: true,
      createdAt: now,
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
    {
      id: 'topic-economy',
      title: 'Economía y tasas',
      subtitle: 'Bancos centrales, inflación y mercados',
      category: 'economy',
      tint: 'peach',
      pinned: false,
      createdAt: now,
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
    {
      id: 'topic-energy',
      title: 'Baterías y energía',
      subtitle: 'Estado sólido, redes eléctricas y centros de datos',
      category: 'science',
      tint: 'sky',
      pinned: false,
      createdAt: now,
      recentRandomQuestions: [],
      preferredLength: 'short',
    },
  ];
}
