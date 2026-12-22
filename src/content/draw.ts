import type { Case, Level, Mode } from './schema';
import { caseIndex, quizCaseIndex, loadCase } from './loader';
import { createRng, randomSeed, isBankSeed, QUIZ_BANK_V1 } from '../engine/rng';
import { quizSlots, quizVariant } from './quizBank';
import { applyLevel, hasQuestionsForLevel, pickNextCase } from '../engine/session';

/**
 * Tirage d'un cas pour une graine donnée.
 *
 * Partagé par le lancement d'une session ET par le tableau de séance du
 * formateur : les deux doivent aboutir au même cas pour la même graine,
 * sinon le tableau comparerait des réponses à des questions différentes.
 *
 * Un cas sans question au niveau demandé est retiré du tirage plutôt que
 * d'ouvrir un scénario vide.
 */
export async function drawCase(
  mode: Mode,
  seed: number,
  history: readonly string[],
  level: Level
): Promise<Case | null> {
  // Le slot est inscrit dans le code : même cas même si l'historique change.
  if (isBankSeed(seed)) {
    const id = quizSlots(mode)[(seed - QUIZ_BANK_V1) % 256];
    if (!id) return null;
    const candidate = await loadCase(mode, id);
    return hasQuestionsForLevel(candidate, level) ? applyLevel(candidate, level) : null;
  }

  // Compatibilité exacte des codes de session historiques.
  let hist = [...history];
  for (let attempt = 0; attempt < caseIndex.length; attempt++) {
    const entry = pickNextCase(caseIndex, mode, hist, createRng(seed + attempt));
    const candidate = await loadCase(mode, entry.id);
    if (hasQuestionsForLevel(candidate, level)) return applyLevel(candidate, level);
    hist = [...hist, entry.id];
  }
  return null;
}

/** Nouveau tirage : rotation des cas originaux et variantes, sans ambiguïté au rejeu. */
export function freshQuizSeed(mode: Mode, history: readonly string[], level: Level, entropy = randomSeed()): number {
  const slots = quizSlots(mode);
  const eligible = quizCaseIndex.filter(c => c.mode === mode && slots.includes(c.id) &&
    c.status === 'published' && (c.levelCounts?.[level] ?? c.questionCount) > 0);
  // Un cas original et son dérivé ne devraient pas se suivre si une autre famille reste disponible.
  const sourceOf = (id: string) => quizVariant(id)?.sourceId ?? id;
  const seen = new Set(history);
  const remaining = eligible.filter(c => !seen.has(c.id));
  const cycle = remaining.length ? remaining : eligible;
  const last = history.at(-1);
  const distinct = last ? cycle.filter(c => sourceOf(c.id) !== sourceOf(last)) : cycle;
  const chosen = pickNextCase(distinct.length ? distinct : cycle, mode, history, createRng(entropy));
  const slot = slots.indexOf(chosen.id);
  if (slot < 0 || slot > 255) throw new Error('Slot de quiz indisponible');
  return QUIZ_BANK_V1 + ((entropy >>> 8) * 256) + slot;
}
