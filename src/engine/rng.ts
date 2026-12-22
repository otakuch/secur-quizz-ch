/**
 * PRNG déterministe (mulberry32).
 *
 * Pourquoi ne pas utiliser Math.random ? Parce qu'une graine explicite rend
 * chaque session reproductible : un instructeur partage `?s=A7F2K9` et les 12
 * stagiaires passent exactement le même tirage — mêmes cas, même ordre des
 * propositions. Le legacy, avec Math.random, ne permettait ni de rejouer une
 * session ni de la débriefer collectivement.
 */

export type Rng = () => number;

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Graine lisible et dictable à l'oral (pas de 0/O ni 1/I/L ambigus). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * 7 caractères, pas 6 : 31⁶ ≈ 887 millions ne couvre pas l'espace uint32
 * (4,29 milliards). Avec 6 caractères, une graine sur cinq était tronquée
 * et le code partagé ne rejouait pas la bonne session.
 */
const CODE_LENGTH = 7;

/** Espace réservé aux codes du catalogue v1 ; les graines 32 bits historiques restent inchangées. */
export const QUIZ_BANK_V1 = 0x100000000;
export const MAX_SESSION_SEED = 2 * QUIZ_BANK_V1 - 1;
export const isBankSeed = (seed: number) => seed >= QUIZ_BANK_V1 && seed <= MAX_SESSION_SEED;

export function seedToCode(seed: number): string {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > MAX_SESSION_SEED) throw new Error('Graine hors plage');
  let n = seed;
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    out = ALPHABET[n % ALPHABET.length] + out;
    n = Math.floor(n / ALPHABET.length);
  }
  return out;
}

export function codeToSeed(code: string): number {
  const normalized = code.trim().toUpperCase().replace(/[\s-]/g, '');
  if (normalized.length !== CODE_LENGTH) {
    throw new Error(`Code de session invalide : ${CODE_LENGTH} caractères attendus`);
  }
  let n = 0;
  for (const ch of normalized) {
    const i = ALPHABET.indexOf(ch);
    if (i === -1) throw new Error(`Code de session invalide : caractère « ${ch} »`);
    n = n * ALPHABET.length + i;
  }
  if (n > MAX_SESSION_SEED) throw new Error('Code de session invalide : hors plage');
  return n;
}

export function randomSeed(): number {
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return Math.floor(Math.random() * 0xffffffff);
}

/** Fisher-Yates, non destructif. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
