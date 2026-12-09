/**
 * Synthèse de tracés physiologiques.
 *
 * Chaque fonction rend une amplitude normalisée (-1 → +1) pour une phase
 * donnée du cycle cardiaque (0 → 1). Le rendu reste une approximation
 * pédagogique : elle doit être reconnaissable par un secouriste formé,
 * pas servir à poser un diagnostic.
 */

export type EcgRhythm =
  | 'sinusal'
  | 'sinusal_tachy'
  | 'sinusal_brady'
  | 'fv'
  | 'tv'
  | 'asystolie'
  | 'fa'
  | 'bav3'
  | 'supra_st';

/** Bosse gaussienne : brique de base des ondes P, Q, R, S et T. */
const bump = (t: number, center: number, width: number, amp: number) =>
  amp * Math.exp(-((t - center) ** 2) / (2 * width ** 2));

/**
 * Complexe PQRST standard.
 * `stElevation` décale le segment ST : c'est ce qui distingue visuellement
 * un tracé normal d'un sus-décalage (STEMI).
 */
function pqrst(t: number, opts: { p?: number; stElevation?: number; tWave?: number } = {}) {
  const { p = 0.12, stElevation = 0, tWave = 0.22 } = opts;
  let y = 0;
  y += bump(t, 0.16, 0.028, p); // onde P
  y += bump(t, 0.3, 0.008, -0.09); // Q
  y += bump(t, 0.33, 0.009, 1); // R
  y += bump(t, 0.37, 0.011, -0.22); // S
  // Segment ST : plateau entre S et T
  if (stElevation !== 0 && t > 0.38 && t < 0.56) y += stElevation;
  y += bump(t, 0.56, 0.038, tWave + stElevation * 0.5); // onde T
  return y;
}

/** Bruit déterministe : évite qu'une FV scintille différemment à chaque frame. */
const noise = (x: number) => {
  const s = Math.sin(x * 12.9898) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

export function ecgSample(rhythm: EcgRhythm, cyclePhase: number, absoluteTime: number): number {
  switch (rhythm) {
    case 'sinusal':
    case 'sinusal_tachy':
    case 'sinusal_brady':
      return pqrst(cyclePhase);

    case 'supra_st':
      // Sus-décalage ST marqué + onde T ample : morphologie d'infarctus.
      return pqrst(cyclePhase, { stElevation: 0.3, tWave: 0.34 });

    case 'fa':
      // Pas d'onde P organisée, ligne de base ondulante irrégulière.
      return pqrst(cyclePhase, { p: 0 }) + noise(absoluteTime * 60) * 0.05;

    case 'bav3':
      // Dissociation auriculo-ventriculaire : les P défilent à leur rythme
      // propre, indépendamment des QRS, échappement large et lent.
      return (
        bump(cyclePhase, (absoluteTime * 0.42) % 1, 0.025, 0.14) +
        bump(cyclePhase, 0.35, 0.03, 0.75) +
        bump(cyclePhase, 0.55, 0.05, 0.2)
      );

    case 'tv':
      // Tachycardie ventriculaire : ondes larges, monomorphes, sans P ni T.
      return Math.sin(cyclePhase * Math.PI * 2) * 0.82;

    case 'fv':
      // Fibrillation ventriculaire : chaotique, sans complexe identifiable.
      return (
        Math.sin(absoluteTime * 26) * 0.34 +
        Math.sin(absoluteTime * 41.7) * 0.26 +
        noise(absoluteTime * 90) * 0.3
      );

    case 'asystolie':
      // Ligne isoélectrique : jamais parfaitement plate (bruit de captation).
      return noise(absoluteTime * 30) * 0.018;
  }
}

/** Fréquence de cycle affichée par le tracé, indépendante de la FC mesurée. */
export function rhythmRate(rhythm: EcgRhythm, hr: number | null | undefined): number {
  if (rhythm === 'asystolie') return 0;
  if (rhythm === 'fv') return 0; // pas de cycle organisé
  if (rhythm === 'tv') return 180 / 60;
  return Math.max(20, hr ?? 70) / 60;
}

/**
 * Onde de pléthysmographie (SpO₂) : montée systolique rapide, incisure
 * dicrote, décroissance diastolique.
 */
export function plethSample(cyclePhase: number): number {
  const t = cyclePhase;
  if (t < 0.16) return Math.sin((t / 0.16) * (Math.PI / 2)) * 0.92;
  const decay = Math.exp(-(t - 0.16) * 3.1);
  const dicrotic = bump(t, 0.42, 0.045, 0.2);
  return 0.92 * decay + dicrotic;
}
