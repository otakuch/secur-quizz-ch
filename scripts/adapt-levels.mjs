#!/usr/bin/env node
/**
 * ADAPTATION AU NIVEAU SECOURISTE IAS 3 — couche rejouable
 *
 * Le contenu v4 est REGÉNÉRÉ depuis le monolithe v3 (`content:migrate`), puis
 * rééquilibré (`content:balance`). Toute retouche faite à la main dans
 * `content/` serait écrasée au prochain `content:rebuild`. Les adaptations
 * de niveau vivent donc dans un fichier déclaratif,
 * `content/adaptations/niveaux.json`, appliqué ici en dernier :
 *
 *   publish      cas à servir (contenu récupéré relu pour le niveau secouriste)
 *   levels       niveaux imposés à une question existante
 *   corrections  remplacements de texte ciblés (coquilles du legacy, réponses
 *                discutables) : énoncé, propositions et textes de correction
 *   additions    questions nouvelles (content/adaptations/*.json, clé
 *                « additions »), insérées avant une question donnée ou en
 *                fin de cas
 *   variants     version secouriste d'une question hors champ IAS 3 : la
 *                variante est insérée juste après l'original, au même rang
 *                dans le déroulé du cas ; l'original passe au niveau `sante`.
 *
 * Le script est idempotent : le relancer sur un contenu déjà adapté produit
 * le même résultat.
 *
 * Usage : node scripts/adapt-levels.mjs [dossier-contenu] [--apply]
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'content';
const APPLY = process.argv.includes('--apply');
const spec = JSON.parse(fs.readFileSync(path.join(DIR, 'adaptations/niveaux.json'), 'utf8'));
// Questions ajoutées : tout fichier d'adaptation peut en déclarer.
const additions = fs
  .readdirSync(path.join(DIR, 'adaptations'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(DIR, 'adaptations', f), 'utf8')).additions ?? []);

const files = ['ias3', 'catastrophe'].flatMap((mode) =>
  fs
    .readdirSync(path.join(DIR, mode))
    .filter((f) => f.endsWith('.json'))
    .map((f) => path.join(DIR, mode, f))
);
const cases = files.map((file) => ({ file, data: JSON.parse(fs.readFileSync(file, 'utf8')) }));

const byQuestion = new Map();
for (const c of cases) for (const q of c.data.questions) byQuestion.set(q.id, { c, q });

const errors = [];
const fail = (msg) => errors.push(msg);
const stats = { publish: 0, levels: 0, corrections: 0, variants: 0, additions: 0 };

// 0. Questions ajoutées — avant les variantes, qui peuvent les viser.
for (const a of additions) {
  const c = cases.find((k) => k.data.id === a.case);
  if (!c) {
    fail(`addition : cas inconnu ${a.case}`);
    continue;
  }
  const list = c.data.questions;
  const existing = list.findIndex((x) => x.id === a.id);
  if (existing >= 0) list.splice(existing, 1);
  const correct = a.choices.filter((ch) => ch.correct).length;
  if (correct === 0) fail(`${a.id} : aucune réponse correcte`);
  const question = {
    id: a.id,
    text: a.text,
    ...(a.phase ? { phase: a.phase } : {}),
    multiSelect: correct > 1,
    ...(a.vitals ? { vitals: a.vitals } : {}),
    choices: a.choices.map((ch, i) => ({ id: `${a.id}-C${i + 1}`, text: ch.text, correct: ch.correct })),
    feedback: { correct: a.feedback.correct, incorrect: a.feedback.incorrect, naca: a.feedback.naca ?? null },
    domains: a.domains,
    patientRef: a.patientRef ?? null,
    levels: a.levels ?? ['secouriste', 'sante'],
    reviewed: false,
  };
  const at = a.before ? list.findIndex((x) => x.id === a.before) : -1;
  if (a.before && at < 0) fail(`${a.id} : question « ${a.before} » introuvable pour l'insertion`);
  if (at >= 0) list.splice(at, 0, question);
  else list.push(question);
  byQuestion.set(question.id, { c, q: question });
  stats.additions++;
}

// 1. Publication
for (const id of spec.publish ?? []) {
  const c = cases.find((k) => k.data.id === id);
  if (!c) fail(`publish : cas inconnu ${id}`);
  else if (c.data.status !== 'published') {
    c.data.status = 'published';
    stats.publish++;
  }
}

// 2. Corrections de texte
for (const fix of spec.corrections ?? []) {
  const hit = byQuestion.get(fix.question);
  if (!hit) {
    fail(`correction : question inconnue ${fix.question}`);
    continue;
  }
  // Énoncé, propositions, puis textes de correction.
  const fb = hit.q.feedback;
  const targets = [
    hit.q,
    ...hit.q.choices,
    ...['correct', 'incorrect']
      .filter((k) => typeof fb[k] === 'string')
      .map((k) => ({ get text() { return fb[k]; }, set text(v) { fb[k] = v; } })),
  ];
  const holder = targets.find((t) => t.text.includes(fix.from));
  if (holder) {
    holder.text = holder.text.replace(fix.from, fix.to);
    stats.corrections++;
  } else if (!targets.some((t) => t.text.includes(fix.to))) {
    fail(`correction : « ${fix.from} » introuvable dans ${fix.question}`);
  }
}

// 3. Niveaux imposés
for (const [id, levels] of Object.entries(spec.levels ?? {})) {
  const hit = byQuestion.get(id);
  if (!hit) fail(`levels : question inconnue ${id}`);
  else {
    hit.q.levels = levels;
    stats.levels++;
  }
}

// 4. Variantes secouriste
for (const v of spec.variants ?? []) {
  const hit = byQuestion.get(v.of);
  if (!hit) {
    fail(`variante : original inconnu ${v.of}`);
    continue;
  }
  const { c, q } = hit;
  const id = `${v.of}-S`;
  const correct = v.choices.filter((ch) => ch.correct).length;
  const multiSelect = correct > 1;
  if (correct === 0) fail(`${id} : aucune réponse correcte`);
  const variant = {
    id,
    text: v.text ?? q.text,
    ...(q.phase ? { phase: q.phase } : {}),
    multiSelect,
    ...(v.vitals === null ? {} : q.vitals ? { vitals: v.vitals ?? q.vitals } : {}),
    choices: v.choices.map((ch, i) => ({ id: `${id}-C${i + 1}`, text: ch.text, correct: ch.correct })),
    feedback: {
      correct: v.feedback.correct,
      incorrect: v.feedback.incorrect,
      naca: v.feedback.naca === undefined ? q.feedback.naca : v.feedback.naca,
    },
    domains: v.domains ?? q.domains,
    patientRef: q.patientRef ?? null,
    levels: ['secouriste'],
    reviewed: false,
  };
  q.levels = ['sante'];
  const list = c.data.questions;
  const existing = list.findIndex((x) => x.id === id);
  if (existing >= 0) list.splice(existing, 1);
  list.splice(list.findIndex((x) => x.id === v.of) + 1, 0, variant);
  stats.variants++;
}

if (errors.length) {
  console.error(`❌ ${errors.length} erreur(s) d'adaptation :\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

// 5. Index : statut et nombre de questions par niveau
const indexFile = path.join(DIR, 'index.json');
const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
for (const entry of index) {
  const c = cases.find((k) => k.data.id === entry.id);
  if (!c) continue;
  entry.status = c.data.status;
  entry.questionCount = c.data.questions.length;
  entry.levelCounts = {
    secouriste: c.data.questions.filter((q) => q.levels.includes('secouriste')).length,
    sante: c.data.questions.filter((q) => q.levels.includes('sante')).length,
  };
}

const published = cases.filter((c) => c.data.status === 'published');
const count = (level) =>
  published.reduce((n, c) => n + c.data.questions.filter((q) => q.levels.includes(level)).length, 0);

if (APPLY) {
  for (const c of cases) fs.writeFileSync(c.file, JSON.stringify(c.data, null, 2) + '\n');
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
}
console.log(
  `${APPLY ? '✓ appliqué' : 'simulation (--apply pour écrire)'} : ` +
    `${stats.publish} cas publiés, ${stats.variants} variantes secouriste, ` +
    `${stats.levels} niveaux imposés, ${stats.corrections} corrections, ${stats.additions} questions ajoutées`
);
console.log(`  questions servies — secouriste : ${count('secouriste')}, santé : ${count('sante')}`);
