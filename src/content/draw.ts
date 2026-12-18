import type { Case, Level, Mode } from './schema';
import { caseIndex, loadCase } from './loader';
import { createRng } from '../engine/rng';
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
  let hist = [...history];
  for (let attempt = 0; attempt < caseIndex.length; attempt++) {
    const entry = pickNextCase(caseIndex, mode, hist, createRng(seed + attempt));
    const candidate = await loadCase(mode, entry.id);
    if (hasQuestionsForLevel(candidate, level)) return applyLevel(candidate, level);
    hist = [...hist, entry.id];
  }
  return null;
}
