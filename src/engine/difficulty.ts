/**
 * NIVEAUX DE DIFFICULTÉ
 *
 * Indépendants du niveau de compétence (secouriste / santé), qui décide des
 * questions servies. La difficulté décide des conditions :
 *
 *   Découverte  sans chronomètre, toutes les aides
 *   Confirmé    chronomètre par question, calé sur le temps de lecture
 *   Expert      chronomètre serré, sans le moniteur d'aide facultatif en
 *               urgence individuelle (au PMA, l'évaluation reste exigée :
 *               c'est un geste, pas une aide)
 *
 * Temps écoulé : la question est verrouillée et comptée comme non réussie.
 */
import type { Question } from '../content/schema';

export const DIFFICULTIES = ['decouverte', 'confirme', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  decouverte: 'Découverte',
  confirme: 'Confirmé',
  expert: 'Expert',
};

export const DIFFICULTY_HINT: Record<Difficulty, string> = {
  decouverte: 'Sans chronomètre, toutes les aides.',
  confirme: 'Un temps limité par question, calé sur sa longueur.',
  expert: 'Temps serré, sans le moniteur d’aide en urgence individuelle.',
};

export const isDifficulty = (v: unknown): v is Difficulty =>
  typeof v === 'string' && (DIFFICULTIES as readonly string[]).includes(v);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Temps accordé pour une question, en secondes ; `null` sans chronomètre.
 *
 * Base : 15 s de décision, plus un temps de lecture d'environ 12 caractères
 * par seconde (énoncé et propositions). Une évaluation exigée au PMA ajoute
 * 10 s, une question à réponses multiples 15 s. Expert : 60 % du temps
 * Confirmé.
 */
export function timeLimitSec(
  q: Pick<Question, 'text' | 'choices' | 'multiSelect'>,
  difficulty: Difficulty,
  opts: { mustAssess?: boolean } = {}
): number | null {
  if (difficulty === 'decouverte') return null;
  const chars = q.text.length + q.choices.reduce((n, c) => n + c.text.length, 0);
  let base = 15 + chars / 12;
  if (opts.mustAssess) base += 10;
  if (q.multiSelect) base += 15;
  const confirmed = clamp(Math.round(base), 30, 90);
  return difficulty === 'confirme' ? confirmed : clamp(Math.round(confirmed * 0.6), 20, 60);
}

/** Moniteur d'aide facultatif (urgence individuelle) : masqué en Expert. */
export const showsOptionalMonitor = (d: Difficulty) => d !== 'expert';
