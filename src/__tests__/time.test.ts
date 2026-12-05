import { describe, expect, it } from 'vitest';
import {
  buildDateWindow,
  formatApaRetrievalDate,
  formatClock,
  formatRelativeDays,
} from '../utils/time';

describe('time utilities', () => {
  const now = new Date('2026-12-04T20:00:00.000Z');

  it('formats relative days cleanly in Spanish', () => {
    expect(formatRelativeDays(undefined, now)).toBe('Primera vez');
    expect(formatRelativeDays('2026-12-04T08:00:00.000Z', now)).toBe('Visto hoy');
    expect(formatRelativeDays('2026-12-03T12:00:00.000Z', now)).toBe('Hace 1 día');
    expect(formatRelativeDays('2026-11-30T12:00:00.000Z', now)).toBe('Hace 4 días');
  });

  it('builds bounded date windows for Gemini Search prompts', () => {
    const first = buildDateWindow(undefined, now);
    expect(first.label).toBe('Últimos 7 días');

    const fourDays = buildDateWindow('2026-11-30T12:00:00.000Z', now);
    expect(fourDays.label).toBe('Últimos 4 días');
    expect(fourDays.promptRange).toContain('últimos 4 días');

    const clamped = buildDateWindow('2025-01-01T12:00:00.000Z', now);
    expect(clamped.label).toBe('Últimos 30 días');
  });

  it('formats APA retrieval dates and audio clocks', () => {
    expect(formatApaRetrievalDate('2026-12-04T15:00:00.000Z')).toContain('de diciembre de 2026');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(5)).toBe('0:05');
  });
});
