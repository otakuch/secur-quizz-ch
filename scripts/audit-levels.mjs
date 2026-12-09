#!/usr/bin/env node
/**
 * AUDIT DU CHAMP DE COMPÉTENCE IAS 3
 *
 * Référence : Règlement de l'IAS pour la formation de secouristes, niveau 3
 * (https://www.144.ch/wp-content/uploads/2023/04/First-Aid-IVR-Doc.-30-Kursreglement-IVR-Stufe-3-f.pdf).
 * Le secouriste IAS 3 évalue selon X-ABCDE, surveille avec tensiomètre,
 * thermomètre et oxymètre, mesure la glycémie, administre l'oxygène SUR
 * DÉLÉGATION MÉDICALE, applique BLS-AED, pose un garrot, immobilise les
 * extrémités et assiste les professionnels. Il n'administre aucun médicament
 * de son propre chef, ne pose pas de voie veineuse, n'interprète pas d'ECG.
 *
 * Règle vérifiée : aucune question SERVIE au niveau secouriste ne doit
 * attendre, comme bonne réponse, un geste hors de ce champ. Les distracteurs
 * peuvent en contenir (c'est le piège à reconnaître), et une bonne réponse
 * peut nommer un acte pour en marquer la LIMITE (« sans ordre médical »).
 *
 * Usage : node scripts/audit-levels.mjs [dossier-contenu] [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'content';
const VERBOSE = process.argv.includes('--verbose');

/** Gestes et outils hors du champ IAS 3. */
export const OUT_OF_SCOPE = [
  ['voie veineuse', /\bVVP\b|voie veineuse|perfusion|\bNaCl\b|Ringer|remplissage|\bIV\b|intraveineu|intraosseu|\bIO\b/],
  ['voies aériennes avancées', /intub|\bIOT\b|cricothyr|Guedel|canule/i],
  ['ventilation au ballon', /\bBAVU\b|ballon/i],
  ['geste invasif', /exsufflation|\bdrain|ponction|\bsonde\b/i],
  [
    'médicament',
    /morphine|k[ée]tamine|fentanyl|midazolam|diaz[ée]pam|benzodiaz|propofol|adr[ée]naline|amiodarone|atropine|aspirine|trinitrine|salbutamol|glucagon|naloxone|parac[ée]tamol|antalgi|analg[ée]si|cortico|antihistamin|tranexamique|hydroxocobalamine|glucos[ée] \d|antiémétique/i,
  ],
  ['ECG / scope', /\bscope\b|\bECG\b|[ée]lectrocardiogramme|moniteur cardiaque|monitoring cardiaque/i],
  ['monitorage avancé', /capnogra|EtCO|ventilation m[ée]canique|respirateur|\bVNI\b|\bCPAP\b|s[ée]dation/i],
];

/** Formulations qui citent un acte pour en marquer la limite. */
export const LIMIT_MARKERS =
  /sans ordre médical|ne (?:pas|jamais) (?:administrer|donner)|aucun médicament|hors (?:de vos |des )?compétences?|pas dans vos compétences|par l['’]équipe (?:médicale|professionnelle)|par les professionnels/i;

/**
 * Énoncés qui supposent une compétence hors champ : lire un tracé ECG, ou
 * préparer un médicament. Une question qui commence par « le scope révèle
 * un sus-décalage ST » n'est pas traitable par un secouriste.
 */
export const OUT_OF_SCOPE_PROMPT =
  /\bECG\b|au scope|sur (?:le )?scope|le scope (?:révèle|montre)|vous préparez .*(?:morphine|midazolam|mg)|préparer le (?:midazolam|médicament)/i;

export function auditCase(data) {
  const findings = [];
  if (data.status !== 'published') return findings;
  for (const q of data.questions) {
    if (!q.levels.includes('secouriste')) continue;
    const prompt = q.text.match(OUT_OF_SCOPE_PROMPT);
    if (prompt) findings.push({ id: q.id, label: 'énoncé hors champ', term: prompt[0], text: q.text });
    for (const ch of q.choices.filter((c) => c.correct)) {
      if (LIMIT_MARKERS.test(ch.text)) continue;
      for (const [label, rx] of OUT_OF_SCOPE) {
        const m = ch.text.match(rx);
        if (m) findings.push({ id: q.id, label, term: m[0], text: ch.text });
      }
    }
  }
  return findings;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const findings = [];
  let served = 0;
  for (const mode of ['ias3', 'catastrophe']) {
    for (const f of fs.readdirSync(path.join(DIR, mode)).filter((x) => x.endsWith('.json'))) {
      const data = JSON.parse(fs.readFileSync(path.join(DIR, mode, f), 'utf8'));
      if (data.status === 'published') {
        served += data.questions.filter((q) => q.levels.includes('secouriste')).length;
      }
      findings.push(...auditCase(data));
    }
  }
  if (findings.length) {
    console.error(`❌ ${findings.length} élément(s) hors champ IAS 3 servi(s) au niveau secouriste :`);
    for (const f of findings) console.error(`  ${f.id} — ${f.label} (« ${f.term} ») : ${VERBOSE ? f.text : f.text.slice(0, 90)}`);
    process.exit(1);
  }
  console.log(`✅ Champ IAS 3 respecté : ${served} questions servies au niveau secouriste`);
}
