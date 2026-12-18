// Redacción de datos sensibles antes de guardar o enviar texto a la IA.
const PATTERNS = [
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]'],
  // Tarjetas (13-19 dígitos con espacios/guiones opcionales)
  [/\b(?:\d[ -]?){13,19}\b/g, '[número-largo]'],
  // Teléfonos (7+ dígitos con separadores y prefijo opcional)
  [/(?<!\w)\+?\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?!\w)/g, '[teléfono]'],
];

export function redactPII(text) {
  let out = String(text ?? '');
  for (const [re, label] of PATTERNS) out = out.replace(re, label);
  return out;
}
