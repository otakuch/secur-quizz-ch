/**
 * LINT CONTENU — garde-fou pédagogique, exécuté en CI.
 *
 * Le défaut le plus grave du legacy n'était pas technique mais pédagogique :
 * dans 99 % des questions, la bonne réponse était la plus longue. Un stagiaire
 * pouvait obtenir 100 % sans lire l'énoncé. Aucun test unitaire classique
 * n'attrape ça — d'où ce linter dédié.
 *
 * Usage : node scripts/lint-content.mjs [dossier] [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] ?? 'content';
const STRICT = process.argv.includes('--strict');

/** Au-delà de ce rapport, la longueur devient un indice exploitable. */
const MAX_LENGTH_RATIO = 1.6;
/** Objectif à terme. Tant qu'il n'est pas atteint, le cliquet ci-dessous protège. */
const TARGET_LONGEST_SHARE = 0.5;

/**
 * CLIQUET DE DETTE DE CONTENU
 * La dette héritée ne se résorbe pas en une passe : les questions restantes
 * demandent un arbitrage médical (convertir en réponses multiples, ou écrire
 * des distracteurs de richesse comparable). Plutôt que de bloquer indéfiniment
 * la CI, on fige le niveau actuel : toute régression échoue, toute amélioration
 * abaisse le seuil.
 */
const BASELINE_FILE = path.join(DIR, '.length-bias-baseline.json');

const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
const cases = index.map((e) => JSON.parse(fs.readFileSync(path.join(DIR, e.mode, `${e.id}.json`), 'utf8')));

const errors = [];
const warnings = [];
let longestCount = 0;
let singleChoiceCount = 0;
let correctChars = 0;
let distractorChars = 0;
let distractorCount = 0;

for (const kase of cases) {
  for (const q of kase.questions) {
    const correct = q.choices.filter((c) => c.correct);
    const wrong = q.choices.filter((c) => !c.correct);

    /* ── Intégrité structurelle ── */
    if (correct.length === 0) errors.push(`${q.id} : aucune bonne réponse`);
    if (!q.multiSelect && correct.length > 1)
      errors.push(`${q.id} : ${correct.length} bonnes réponses sans multiSelect`);
    if (!q.feedback?.correct || !q.feedback?.incorrect)
      errors.push(`${q.id} : feedback incomplet`);
    // GCS null = non cotable (néonatologie) : légitime, pas une erreur.
    if (q.vitals && q.vitals.gcs !== null && (q.vitals.gcs < 3 || q.vitals.gcs > 15))
      errors.push(`${q.id} : GCS ${q.vitals.gcs} hors échelle (3–15)`);
    if (q.domains.length === 0) warnings.push(`${q.id} : aucun domaine pédagogique tagué`);
    if (!q.reviewed) warnings.push(`${q.id} : non relu (reviewed: false)`);

    /* ── Biais de longueur ── */
    if (!q.multiSelect && correct.length === 1 && wrong.length > 0) {
      singleChoiceCount++;
      const good = correct[0].text.length;
      const maxWrong = Math.max(...wrong.map((c) => c.text.length));
      const avgWrong = wrong.reduce((n, c) => n + c.text.length, 0) / wrong.length;

      correctChars += good;
      distractorChars += wrong.reduce((n, c) => n + c.text.length, 0);
      distractorCount += wrong.length;

      if (good > maxWrong) longestCount++;
      if (good / Math.max(avgWrong, 1) > MAX_LENGTH_RATIO) {
        warnings.push(
          `${q.id} : bonne réponse ${(good / avgWrong).toFixed(1)}× plus longue que les distracteurs ` +
            `(${good} vs ${avgWrong.toFixed(0)} car.) — déplacer la justification dans feedback.correct`
        );
      }
    }

    /* ── Homoglyphes ──
       Un caractère cyrillique dans un mot français passe inaperçu à la
       relecture mais casse le rendu typographique et la recherche. */
    const texts = [q.text, ...q.choices.map((c) => c.text), q.feedback.correct, q.feedback.incorrect];
    for (const t of texts) {
      const found = t.match(/[\u0400-\u04FF\u0370-\u03FF]/g);
      if (found) {
        errors.push(
          `${q.id} : caractère non latin dans un texte français (${[...new Set(found)].join(' ')})`
        );
        break;
      }
    }

    /* ── Distracteurs paresseux ── */
    for (const c of wrong) {
      if (/^(rien|aucune|ne rien faire)/i.test(c.text.trim()) && c.text.length < 40)
        warnings.push(`${q.id} : distracteur trop évident — « ${c.text.slice(0, 40)} »`);
    }
  }
}

/* ── Rapport ── */
const longestShare = singleChoiceCount ? longestCount / singleChoiceCount : 0;
const ratio = distractorCount ? correctChars / singleChoiceCount / (distractorChars / distractorCount) : 0;

console.log(`\n📋 ${cases.length} cas · ${cases.reduce((n, c) => n + c.questions.length, 0)} questions\n`);
console.log('── Biais de longueur ──────────────────────────────');
console.log(`  Bonne réponse = la plus longue : ${longestCount}/${singleChoiceCount} (${(longestShare * 100).toFixed(0)}%)`);
console.log(`  Cible à terme                  : ${(TARGET_LONGEST_SHARE * 100).toFixed(0)}%  ·  hasard ≈ 33%`);
console.log(`  Ratio longueur correcte/fausse : ${ratio.toFixed(2)}× (cible ≤ ${MAX_LENGTH_RATIO})`);

/* ── Cliquet ── */
let baseline = null;
if (fs.existsSync(BASELINE_FILE)) baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));

if (ratio > MAX_LENGTH_RATIO) {
  errors.push(`Ratio de longueur ${ratio.toFixed(2)}× au-dessus de la cible ${MAX_LENGTH_RATIO}`);
}

if (baseline === null) {
  fs.writeFileSync(BASELINE_FILE, JSON.stringify({ longestCount, singleChoiceCount }, null, 2) + '\n');
  console.log(`\n  Cliquet initialisé à ${longestCount} questions.`);
} else if (longestCount > baseline.longestCount) {
  errors.push(
    `RÉGRESSION : ${longestCount} questions biaisées contre ${baseline.longestCount} au niveau de référence`
  );
} else {
  const gained = baseline.longestCount - longestCount;
  console.log(
    `  Dette restante : ${longestCount} questions` +
      (gained > 0 ? ` (${gained} résorbées depuis la référence — pensez à abaisser le cliquet)` : '')
  );
  if (longestShare > TARGET_LONGEST_SHARE) {
    console.log(`  ⓘ Objectif non atteint : ces questions énumèrent plusieurs actions justes`);
    console.log(`    quand les distracteurs n'en proposent qu'une. Arbitrage médical requis.`);
  }
}

const shown = STRICT ? warnings : warnings.slice(0, 8);
if (warnings.length) {
  console.log(`\n⚠️  ${warnings.length} avertissements${STRICT ? '' : ` (8 premiers)`} :`);
  shown.forEach((w) => console.log('   · ' + w));
}
if (errors.length) {
  console.log(`\n❌ ${errors.length} erreurs bloquantes :`);
  errors.slice(0, 10).forEach((e) => console.log('   · ' + e));
}

console.log(
  errors.length ? `\n❌ ÉCHEC — ${errors.length} erreur(s)\n` : `\n✅ Contenu valide (${warnings.length} avertissements)\n`
);
process.exit(errors.length ? 1 : 0);
