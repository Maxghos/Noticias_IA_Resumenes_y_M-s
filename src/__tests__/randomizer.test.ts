import { describe, expect, it } from 'vitest';
import { getCategoryLabel, rollRandomQuestion } from '../data/randomizer';

describe('zero-token question randomizer', () => {
  it('returns non-empty Spanish question and avoids recent repeats', () => {
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const next = rollRandomQuestion('tech', seen);
      expect(next.length).toBeGreaterThan(10);
      expect(seen.slice(-5)).not.toContain(next);
      seen.push(next);
    }
  });

  it('returns readable Spanish category labels', () => {
    expect(getCategoryLabel('person')).toBe('Persona / Líder');
    expect(getCategoryLabel('tech')).toBe('Tecnología e IA');
  });
});
