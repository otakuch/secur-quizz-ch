/**
 * RÉÉQUILIBRAGE DES PROPOSITIONS
 * ------------------------------
 * Dans le contenu hérité, la bonne réponse contenait à la fois la conduite
 * à tenir ET sa justification complète (posologies, demi-vies, références
 * de protocole). Résultat : elle était la plus longue dans 100 % des cas,
 * et le quiz se résolvait sans lire l'énoncé.
 *
 * Ce script sépare les deux :
 *   - la proposition ne garde que LA CONDUITE (première action énoncée) ;
 *   - la justification est déplacée en tête de `feedback.correct`, là où
 *     elle est pédagogiquement utile — après la décision, pas pendant.
 *
 * AUCUN TEXTE N'EST SUPPRIMÉ : tout est relocalisé. Chaque question touchée
 * repasse en `reviewed: false` et doit être relue par un instructeur, car
 * découper une phrase clinique reste un geste éditorial.
 *
 * Usage : node scripts/balance-choices.mjs [dossier] [--apply]
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] ?? 'content';
const APPLY = process.argv.includes('--apply');

/** Au-delà de ce rapport à la moyenne des distracteurs, on découpe. */
const TRIGGER_RATIO = 1.35;
/** En dessous, la proposition est déjà courte : on n'y touche pas. */
const MIN_LENGTH = 90;

/**
 * Coupe après la première unité de sens complète.
 * On privilégie une fin de phrase ; à défaut, la première parenthèse
 * explicative ou le premier point-virgule, qui introduisent presque
 * toujours la justification dans ce corpus.
 */
function splitAction(text) {
  const trimmed = text.trim();

  // 1) Fin de phrase : point, point d'exclamation, suivis d'une majuscule.
  const sentence = trimmed.match(/^(.{25,200}?[.!])\s+(?=[A-ZÀ-ÖØ-Þ0-9])/);
  if (sentence) return [sentence[1].trim(), trimmed.slice(sentence[0].length).trim()];

  // 2) Parenthèse explicative en fin de conduite.
  const paren = trimmed.match(/^([^(]{25,200}?)\s*\((.+)\)?\s*$/s);
  if (paren) return [paren[1].replace(/[,;:]\s*$/, '').trim(), `(${paren[2]}`.replace(/\)?$/, ')')];

  // 3) Point-virgule.
  const semi = trimmed.indexOf(' ; ');
  if (semi > 25) return [trimmed.slice(0, semi).trim(), trimmed.slice(semi + 3).trim()];

  return [trimmed, ''];
}

const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
let touched = 0;
let skipped = 0;

for (const entry of index) {
  const file = path.join(DIR, entry.mode, `${entry.id}.json`);
  const kase = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = false;

  for (const q of kase.questions) {
    if (q.multiSelect) continue;
    const correct = q.choices.filter((c) => c.correct);
    const wrong = q.choices.filter((c) => !c.correct);
    if (correct.length !== 1 || wrong.length === 0) continue;

    const good = correct[0];
    const avgWrong = wrong.reduce((n, c) => n + c.text.length, 0) / wrong.length;
    if (good.text.length < MIN_LENGTH) continue;
    if (good.text.length / Math.max(avgWrong, 1) < TRIGGER_RATIO) continue;

    const [action, justification] = splitAction(good.text);

    // Un découpage qui ne raccourcit pas assez ne sert à rien : on le signale
    // pour réécriture manuelle plutôt que d'appliquer une coupe hasardeuse.
    if (!justification || action.length > avgWrong * 1.6) {
      skipped++;
      continue;
    }

    good.text = action;
    q.feedback.correct = `${justification}\n\n${q.feedback.correct}`.trim();
    q.reviewed = false;
    changed = true;
    touched++;
  }

  if (changed && APPLY) fs.writeFileSync(file, JSON.stringify(kase, null, 2) + '\n');
}

console.log(`\n${APPLY ? '✏️  Appliqué' : '🔍 Simulation (ajouter --apply pour écrire)'}`);
console.log(`  Propositions rééquilibrées : ${touched}`);
console.log(`  Nécessitant une réécriture manuelle : ${skipped}`);
console.log(`\n  Aucun texte supprimé — la justification est déplacée dans feedback.correct.`);
console.log(`  Les questions touchées repassent en reviewed:false.\n`);
