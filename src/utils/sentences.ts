const ABBREVIATIONS = [
  'EE. UU.',
  'EE.UU.',
  'U.S.',
  'U.K.',
  'Dr.',
  'Dra.',
  'Sr.',
  'Sra.',
  'Srta.',
  'Prof.',
  'Ing.',
  'Lic.',
  'p. ej.',
  's. f.',
  'etc.',
  'vs.',
  'aprox.',
  'núm.',
  'art.',
  'Inc.',
  'Corp.',
  'Ltd.',
  'S.A.',
  'S. A.',
];

export function cleanForSpeech(text: string): string {
  return text
    .replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_{1,2}([^_]+)_{1,2}/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function stripMarkdownPreservingCitations(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_{1,2}([^_]+)_{1,2}/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function splitIntoSentences(text: string): string[] {
  const cleaned = stripMarkdownPreservingCitations(text);
  if (!cleaned) return [];

  let masked = cleaned;
  const tokens: string[] = [];

  for (const abbr of ABBREVIATIONS) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    masked = masked.replace(regex, (match) => {
      const token = `__ABBR_${tokens.length}__`;
      tokens.push(match);
      return token;
    });
  }

  // Mask decimal numbers and version dots like 3.8 or 20.5
  masked = masked.replace(/(\d)\.(\d)/g, '$1__DOT__$2');

  // Split by sentence punctuation or paragraph breaks
  const rawParts = masked
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);

  return rawParts.map((part) => {
    let restored = part.replace(/__DOT__/g, '.');
    tokens.forEach((abbr, idx) => {
      restored = restored.replace(new RegExp(`__ABBR_${idx}__`, 'g'), abbr);
    });
    return restored.trim();
  });
}
