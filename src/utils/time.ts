const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function getLocalDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDaysSince(
  isoDate?: string,
  now: Date = new Date()
): number | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;

  const startOfThen = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();
  const startOfNow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const diffDays = Math.round((startOfNow - startOfThen) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

export function formatRelativeDays(
  isoDate?: string,
  now: Date = new Date()
): string {
  const days = getDaysSince(isoDate, now);
  if (days === null) return 'Primera vez';
  if (days === 0) return 'Visto hoy';
  if (days === 1) return 'Hace 1 día';
  return `Hace ${days} días`;
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.getDate();
  const month = SPANISH_MONTHS[date.getMonth()]?.slice(0, 3) ?? '';
  return `${day} ${month}`;
}

export function formatApaRetrievalDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'fecha desconocida';
  const day = date.getDate();
  const month = SPANISH_MONTHS[date.getMonth()] ?? '';
  const year = date.getFullYear();
  return `${day} de ${month} de ${year}`;
}

export function buildDateWindow(
  lastCheckedAt?: string,
  now: Date = new Date()
): { label: string; promptRange: string } {
  const todayStr = formatApaRetrievalDate(now.toISOString());
  const days = getDaysSince(lastCheckedAt, now);

  if (days === null) {
    return {
      label: 'Últimos 7 días',
      promptRange: `Prioriza novedades de los últimos 7 días hasta hoy (${todayStr}).`,
    };
  }

  if (days === 0) {
    return {
      label: 'Hoy',
      promptRange: `Prioriza las novedades de hoy (${todayStr}) y las últimas 24 horas.`,
    };
  }

  const clampedDays = Math.min(days, 30);
  const label =
    clampedDays === 1 ? 'Último 1 día' : `Últimos ${clampedDays} días`;

  return {
    label,
    promptRange: `Enfócate en lo ocurrido en los últimos ${clampedDays} días (desde la última revisión hasta hoy, ${todayStr}).`,
  };
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
