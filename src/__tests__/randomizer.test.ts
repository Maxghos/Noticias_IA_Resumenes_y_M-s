import { describe, expect, it } from 'vitest';
import {
  CUSTOM_ANGLE_MAX_WORDS,
  clampToMaxWords,
  countWords,
} from '../data/angles';
import { getCategoryLabel, rollRandomQuestion } from '../data/randomizer';
import type { TopicCategory } from '../types/models';

const ALL_CATEGORIES: TopicCategory[] = [
  'tech',
  'person',
  'economy',
  'science',
  'society',
  'general',
];

describe('zero-token question randomizer & custom 10-word cap', () => {
  it('returns non-empty Spanish questions within 10 words and avoids recent repeats', () => {
    for (const cat of ALL_CATEGORIES) {
      const seen: string[] = [];
      for (let i = 0; i < 6; i++) {
        const next = rollRandomQuestion(cat, seen);
        expect(next.length).toBeGreaterThan(10);
        expect(countWords(next)).toBeLessThanOrEqual(CUSTOM_ANGLE_MAX_WORDS);
        expect(seen.slice(-5)).not.toContain(next);
        seen.push(next);
      }
    }
  });

  it('counts words and clamps custom focus phrases strictly to 10 words', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   ')).toBe(0);
    expect(countWords('Impacto en consumidores')).toBe(3);

    const shortPhrase = 'Impacto en precios y empleo ';
    expect(clampToMaxWords(shortPhrase)).toBe(shortPhrase);

    const tooLong =
      'uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece';
    const clamped = clampToMaxWords(tooLong);
    expect(countWords(clamped)).toBe(10);
    expect(clamped).toBe('uno dos tres cuatro cinco seis siete ocho nueve diez');
  });

  it('returns readable Spanish category labels', () => {
    expect(getCategoryLabel('person')).toBe('Persona / Líder');
    expect(getCategoryLabel('tech')).toBe('Tecnología e IA');
  });
});
