import type { TopicCategory } from '../types/models';

const CATEGORY_QUESTIONS: Record<TopicCategory, string[]> = {
  tech: [
    '¿Qué detalle técnico clave está pasando desapercibido hoy?',
    '¿Quién tiene ventaja real en costos o infraestructura?',
    '¿Qué es marketing y qué sí funciona hoy?',
    '¿Cómo afecta esto a usuarios en seis meses?',
    '¿Qué cuello de botella puede frenar este avance?',
    '¿Cómo están respondiendo los competidores directos ahora?',
  ],
  person: [
    '¿Qué decisión reciente tomó y por qué importa?',
    '¿En qué cambió su postura frente a antes?',
    '¿Quién gana y quién pierde con sus movimientos?',
    '¿Cuál fue su mayor acierto o tropiezo reciente?',
    '¿Qué proyecto o conflicto define su agenda hoy?',
    '¿Qué antecedente explica mejor su jugada actual?',
  ],
  economy: [
    '¿Cómo impacta esto en precios, tasas o empleo?',
    '¿Qué dato económico clave sorprendió al mercado hoy?',
    '¿Qué riesgo oculto están subestimando los analistas optimistas?',
    '¿Qué sector sale fortalecido y cuál más expuesto?',
    '¿Qué señal vigilar en las próximas dos semanas?',
    '¿Qué precedente histórico reciente se parece a esto?',
  ],
  science: [
    '¿Qué tiene evidencia sólida y qué es hipótesis?',
    '¿Cuánto falta para que llegue al uso diario?',
    '¿Cuál es la mayor barrera técnica o económica?',
    '¿Qué equipo o institución lidera este avance hoy?',
    '¿Qué mejora real aporta frente al método anterior?',
    '¿Qué debate ético o regulatorio abre este hallazgo?',
  ],
  society: [
    '¿Qué cambia en la vida diaria de la gente?',
    '¿Cuál es el argumento más fuerte en contra?',
    '¿Qué institución tiene la última palabra en esto?',
    '¿Qué dato concreto aclara el rumor más viral?',
    '¿Qué pasa a corto plazo si no acuerdan?',
    '¿Dónde ocurrió algo similar antes y cómo terminó?',
  ],
  general: [
    '¿Qué dato clave pasan por alto los titulares?',
    '¿Qué cambió exactamente en los últimos días?',
    '¿Quién gana y quién pierde con esta noticia?',
    '¿Cuál es el mejor argumento contra la versión oficial?',
    '¿Qué implica esto en términos simples y prácticos?',
    '¿Qué fecha o evento próximo define el siguiente paso?',
  ],
};

export function rollRandomQuestion(
  category: TopicCategory,
  recentQuestions: string[] = []
): string {
  const pool = [
    ...(CATEGORY_QUESTIONS[category] ?? []),
    ...CATEGORY_QUESTIONS.general,
  ];
  const recentSet = new Set(recentQuestions.slice(-5));
  const candidates = pool.filter((q) => !recentSet.has(q));
  const sourcePool = candidates.length > 0 ? candidates : pool;
  const index = Math.floor(Math.random() * sourcePool.length);
  return sourcePool[index];
}

export function getCategoryLabel(category: TopicCategory): string {
  const map: Record<TopicCategory, string> = {
    tech: 'Tecnología e IA',
    person: 'Persona / Líder',
    economy: 'Economía y Negocios',
    science: 'Ciencia y Energía',
    society: 'Sociedad y Política',
    general: 'Tema General',
  };
  return map[category];
}
