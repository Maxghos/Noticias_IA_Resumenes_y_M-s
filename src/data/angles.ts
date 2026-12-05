import type { BriefingAngleId } from '../types/models';

export interface AngleDefinition {
  id: BriefingAngleId;
  emoji: string;
  label: string;
  shortDesc: string;
  promptDirective: string;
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
    label: 'Sorpréndeme',
    shortDesc: 'Pregunta aleatoria',
    promptDirective:
      'Responde con precisión y contexto actual la pregunta específica planteada para este tema.',
  },
];

export function getAngleById(id: BriefingAngleId): AngleDefinition {
  return BRIEFING_ANGLES.find((a) => a.id === id) ?? BRIEFING_ANGLES[0];
}
