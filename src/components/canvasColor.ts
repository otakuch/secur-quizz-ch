/**
 * Résolution des couleurs destinées au canvas.
 *
 * BUG CORRIGÉ : le contexte 2D n'interprète pas les variables CSS.
 * `ctx.strokeStyle = 'var(--scope-ecg)'` est une affectation invalide, que
 * l'API ignore SANS lever d'erreur — la propriété conserve sa valeur
 * précédente, noir par défaut. Sur un moniteur au fond quasi noir, le tracé
 * était donc dessiné en noir sur noir : parfaitement invisible, et sans le
 * moindre signal dans la console.
 *
 * Toute couleur passée au canvas doit traverser cette fonction.
 */

/** Repli si la variable est absente ou le DOM indisponible (tests, SSR). */
const FALLBACK: Record<string, string> = {
  '--scope-bg': '#05090c',
  '--scope-grid': '#14232c',
  '--scope-ecg': '#4ade80',
  '--scope-pleth': '#38bdf8',
  '--scope-bp': '#f87171',
  '--scope-rr': '#fbbf24',
};

/**
 * Convertit `var(--nom)` en sa valeur calculée. Les couleurs littérales
 * (`#4ade80`, `rgb(...)`) traversent inchangées.
 */
export function canvasColor(value: string, root?: Element | null): string {
  const match = value.trim().match(/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+?))?\s*\)$/);
  if (!match) return value;

  const [, name, inlineFallback] = match;

  const element = root ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (element && typeof getComputedStyle === 'function') {
    const computed = getComputedStyle(element).getPropertyValue(name).trim();
    if (computed) return computed;
  }

  // Blanc en dernier recours : une trace visible mais fausse vaut mieux
  // qu'une trace invisible, qui passerait de nouveau inaperçue.
  return inlineFallback?.trim() || FALLBACK[name] || '#ffffff';
}
