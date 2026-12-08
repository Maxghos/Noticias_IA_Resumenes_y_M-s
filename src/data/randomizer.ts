import type { TopicCategory } from '../types/models';

const CATEGORY_QUESTIONS: Record<TopicCategory, string[]> = {
  tech: [
    '¿Qué detalle técnico o cuello de botella está pasando desapercibido en los titulares?',
    '¿Quién tiene ventaja real hoy en infraestructura, costos o distribución en este tema?',
    '¿Qué anuncio reciente fue puro marketing y qué sí está funcionando en producción?',
    '¿Cómo afecta esto a desarrolladores, startups o usuarios comunes en los próximos 6 meses?',
    '¿Qué dependencia oculta (chips, energía, licencias o datos) puede frenar este avance?',
    '¿Qué competidor está respondiendo más rápido y con qué estrategia?',
  ],
  person: [
    '¿Qué decisión clave tomó recientemente esta persona y por qué generó debate?',
    '¿Qué dijo en sus últimas declaraciones públicas que contradice o cambia su postura anterior?',
    '¿Quiénes se benefician y quiénes se oponen a sus movimientos más recientes?',
    '¿Cuál ha sido su mayor acierto y su mayor tropiezo en los últimos meses?',
    '¿Qué alianza, proyecto o conflicto actual define su agenda en este momento?',
    '¿Qué antecedente de su trayectoria ayuda a entender lo que está haciendo ahora?',
  ],
  economy: [
    '¿Cómo impacta esto directamente en precios, tasas, empleo o el bolsillo de la gente común?',
    '¿Qué dato macroeconómico reciente sorprendió al mercado y por qué?',
    '¿Qué riesgo de segundo orden están subestimando los analistas optimistas?',
    '¿Qué sector sale fortalecido y cuál queda más expuesto si esta tendencia continúa?',
    '¿Qué señal hay que vigilar en las próximas dos semanas para saber hacia dónde va?',
    '¿Qué precedente histórico reciente se parece más a este escenario y qué pasó después?',
  ],
  science: [
    '¿Qué se comprobó con evidencia sólida y qué sigue siendo solo hipótesis o etapa temprana?',
    '¿Cuánto falta realmente para que este avance llegue a la vida cotidiana o al mercado?',
    '¿Cuál es la mayor limitación experimental, de costo o seguridad que aún falta resolver?',
    '¿Qué grupo de investigación o institución lidera este avance y con qué resultados verificados?',
    '¿Qué cambio concreto aporta frente a la tecnología o método que existía antes?',
    '¿Qué debate ético o regulatorio abrió este descubrimiento?',
  ],
  society: [
    '¿Qué cambió en la vida real de las personas afectadas más allá de la discusión en redes?',
    '¿Cuál es el argumento más fuerte de quienes apoyan esta medida y el de quienes la rechazan?',
    '¿Qué actor o institución tiene la última palabra para resolver o aprobar el siguiente paso?',
    '¿Qué dato verificable desmonta el mito o rumor más viral sobre este tema?',
    '¿Qué consecuencias prácticas tiene a corto plazo si no se llega a un acuerdo?',
    '¿Qué antecedente similar ocurrió antes en otro país o contexto y cómo terminó?',
  ],
  sports: [
    '¿Qué dato táctico, estadístico o físico explica lo que ocurrió en la cancha?',
    '¿Cómo afecta este resultado o decisión a la tabla, al torneo o al próximo partido clave?',
    '¿Qué declaró el protagonista o el cuerpo técnico después del partido que no es puro humo?',
    '¿Qué factor externo (lesiones, calendario, arbitraje o fichajes) está marcando el momento actual?',
    '¿Hay respaldo en cifras y hechos reales o se trata de una exageración mediática del momento?',
    '¿Qué antecedente reciente ayuda a medir si este rendimiento es racha pasajera o tendencia real?',
  ],
  general: [
    '¿Cuál es el dato clave que la mayoría de los resúmenes rápidos está pasando por alto?',
    '¿Qué cambió exactamente respecto a hace una semana y qué sigue igual?',
    '¿Quién gana y quién pierde si esta situación se mantiene los próximos meses?',
    '¿Cuál es el argumento más sólido en contra de la versión dominante?',
    '¿Qué pregunta práctica debería hacerse alguien que quiere entender esto en 60 segundos?',
    '¿Qué evento o fecha próxima va a definir el siguiente capítulo de esta historia?',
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
    sports: 'Deportes',
    general: 'Tema General',
  };
  return map[category];
}
