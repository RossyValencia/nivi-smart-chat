// Control de repetición: compara candidatos contra respuestas recientes de Nivi.

const STOP = new Set(
  'a al ante con de del el en es la las lo los me mi no o para por que se si su te tu un una y ya más muy pero como qué'.split(' '),
);

export function tokenize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));
}

/** Similitud de Jaccard sobre palabras (0..1). */
export function similarity(a, b) {
  const A = new Set(tokenize(a));
  const B = new Set(tokenize(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function maxSimilarity(text, previous) {
  let best = 0;
  let match = null;
  for (const p of previous) {
    const s = similarity(text, p);
    if (s > best) {
      best = s;
      match = p;
    }
  }
  return { score: best, match };
}

/** Primeras n palabras literales (sin quitar palabras vacías): sirve para detectar aperturas repetidas. */
export function firstWords(text, n = 2) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, n)
    .join(' ');
}

/**
 * Evalúa un resultado generado y devuelve los problemas de repetición.
 * @param {{main_reply:string, alternatives:string[], follow_up:string}} gen
 * @param {{replies:string[], followUps:string[]}} recent
 */
export function detectRepetition(gen, recent, { replyThreshold = 0.55, questionThreshold = 0.5 } = {}) {
  const issues = [];
  const all = [gen.main_reply, ...(gen.alternatives || [])];

  for (const text of all) {
    const { score, match } = maxSimilarity(text, recent.replies);
    if (score >= replyThreshold) issues.push({ type: 'reply', text, similarTo: match, score });
  }

  if (gen.follow_up) {
    const { score, match } = maxSimilarity(gen.follow_up, recent.followUps);
    if (score >= questionThreshold) {
      issues.push({ type: 'follow_up', text: gen.follow_up, similarTo: match, score });
    }
  }

  // Las tres respuestas deben diferir entre sí.
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (similarity(all[i], all[j]) >= 0.7) {
        issues.push({ type: 'internal', text: all[j], similarTo: all[i], score: similarity(all[i], all[j]) });
      }
    }
  }

  // Aperturas idénticas a las últimas respuestas ("Ay, qué...").
  const recentOpenings = recent.replies.slice(0, 4).map((r) => firstWords(r, 2)).filter(Boolean);
  const opening = firstWords(gen.main_reply, 2);
  if (opening && recentOpenings.filter((o) => o === opening).length >= 2) {
    issues.push({ type: 'opening', text: gen.main_reply, similarTo: opening, score: 1 });
  }

  return issues;
}

export function describeIssues(issues) {
  return issues
    .map((i) => {
      if (i.type === 'follow_up') return `- La pregunta "${i.text}" es casi igual a una anterior ("${i.similarTo}"). Haz una pregunta de otro tipo y sobre otro ángulo.`;
      if (i.type === 'internal') return `- Dos de tus opciones son casi iguales ("${i.similarTo}" / "${i.text}"). Hazlas realmente distintas en enfoque y estructura.`;
      if (i.type === 'opening') return `- Estás abriendo con las mismas palabras que en tus últimas respuestas. Cambia la apertura.`;
      return `- La respuesta "${i.text}" se parece demasiado a una anterior ("${i.similarTo}"). Usa otras palabras, otra estructura y otro gancho.`;
    })
    .join('\n');
}
