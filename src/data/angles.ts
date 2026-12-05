import type { BriefingAngleId } from '../types/models';

export interface AngleDefinition {
  id: BriefingAngleId;
  emoji: string;
  label: string;
  shortDesc: string;
  promptDirective: string;
}

export const CUSTOM_ANGLE_MAX_WORDS = 10;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function clampToMaxWords(
  text: string,
  maxWords = CUSTOM_ANGLE_MAX_WORDS
): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return text;
  }
  return words.slice(0, maxWords).join(' ');
}

export const BRIEFING_ANGLES: AngleDefinition[] = [
  {
    id: 'tldr',
    emoji: '⚡',
    label: 'Al grano',
    shortDesc: 'Qué pasó exactamente',
    promptDirective:
      'Resume directamente qué pasó, los hechos concretos más importantes, fechas y cifras clave sin relleno.',
  },
  {
    id: 'effects',
    emoji: '💥',
    label: 'Qué efectos tiene',
    shortDesc: 'Consecuencias prácticas',
    promptDirective:
      'Explica qué efectos e implicaciones prácticas tiene esto ahora y en los próximos meses: quién gana, quién pierde y qué cambia.',
  },
  {
    id: 'two_sides',
    emoji: '⚖️',
    label: 'Dos caras',
    shortDesc: 'Posturas opuestas',
    promptDirective:
      'Presenta de forma equilibrada los dos lados del debate: los argumentos a favor y las críticas o posturas opuestas más sólidas.',
  },
  {
    id: 'background',
    emoji: '🌍',
    label: 'El trasfondo',
    shortDesc: 'Contexto completo',
    promptDirective:
      'Explica el trasfondo necesario para entender la noticia desde cero: origen del tema, actores clave y por qué importa hoy.',
  },
  {
    id: 'mistake',
    emoji: '❌',
    label: 'Qué salió mal',
    shortDesc: 'Fallas y tropiezos',
    promptDirective:
      'Enfócate en el error, fallo técnico, controversia o punto débil principal de lo ocurrido y qué lo provocó.',
  },
  {
    id: 'random',
    emoji: '🎲',
    label: 'Aleatorio',
    shortDesc: 'Tópico aleatorio',
    promptDirective:
      'Responde con precisión y contexto actual la pregunta específica planteada para esta noticia.',
  },
  {
    id: 'custom',
    emoji: '✨',
    label: 'Personalizado',
    shortDesc: 'Tu enfoque breve',
    promptDirective:
      'Analiza la noticia enfocándote específicamente en el tópico breve indicado por el usuario.',
  },
];

export const SUGGESTED_ANGLE_IDS: BriefingAngleId[] = [
  'effects',
  'two_sides',
  'background',
  'mistake',
];

export const SUGGESTED_ANGLES: AngleDefinition[] = SUGGESTED_ANGLE_IDS.map((id) =>
  getAngleById(id)
);

export function getAngleById(id: BriefingAngleId): AngleDefinition {
  return BRIEFING_ANGLES.find((a) => a.id === id) ?? BRIEFING_ANGLES[0];
}
