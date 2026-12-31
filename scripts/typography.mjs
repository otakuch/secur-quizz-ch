/**
 * TYPOGRAPHIE : aucun tiret long ni demi-cadratin à l'écran.
 *
 * Demande explicite (décembre 2026) : le contenu hérité utilisait le tiret
 * long « — » comme ponctuation à tout faire (environ 630 occurrences). Il
 * est remplacé selon la phrase :
 *
 *   « X — Y — Z »   deux tirets dans la même phrase : incise → « X, Y, Z »
 *   « X — Y »       un seul, sans deux-points dans la phrase → « X : Y »
 *   « X : A — B »   phrase qui a déjà ses deux-points → « X : A, B »
 *   « NACA V – … »  demi-cadratin des libellés NACA → « NACA V : … »
 *
 * Après les deux-points, une majuscule de nom commun (« Homme 64 ans »)
 * passe en minuscule ; les noms propres et sigles restent intacts.
 *
 * Exécuté dans content:rebuild après content:adapt, donc aussi sur les
 * questions ajoutées. Idempotent. content:lint refuse tout tiret restant.
 *
 * Usage : node scripts/typography.mjs [dossier] [--apply | --check]
 * --check (CI) : échoue s'il reste un tiret dans le contenu.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] ?? 'content';
const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check');

export const DASHES = /\s+[—–]\s+/;

/** Noms communs qui ouvrent souvent un segment de titre ou d'état. */
const COMMON = new Set(
  'Homme Femme Enfant Adulte Adolescent Adolescente Jeune Bébé Nourrisson Fille Garçon Patient Patiente Personne Victime Victimes Groupe Famille Couple Senior Sujet'.split(
    ' '
  )
);

function lowerCommon(segment) {
  const m = /^(\s*)(\p{Lu}[\p{Ll}]+)(.*)$/su.exec(segment);
  if (m && COMMON.has(m[2])) return m[1] + m[2].toLowerCase() + m[3];
  return segment;
}

/** Remplace les tirets d'une phrase (sans point final interne). */
function fixSentence(s) {
  const parts = s.split(DASHES);
  if (parts.length === 1) return s;
  const hasColon = /\s:\s|:\s/.test(s);
  if (parts.length === 2 && !hasColon) return parts[0] + ' : ' + lowerCommon(parts[1]);
  // Incise, ou phrase qui a déjà ses deux-points : virgules.
  return parts.join(', ');
}

/** Remplace tous les tirets d'un texte, phrase par phrase et ligne par ligne. */
export function untangle(text) {
  if (!/[—–]/.test(text)) return text;
  return text
    .split('\n')
    .map((line) => {
      // Tiret en tête de ligne (liste) : supprimé.
      line = line.replace(/^(\s*)[—–]\s+/, '$1');
      // Découpe en phrases en gardant la ponctuation finale.
      return line
        .split(/(?<=[.!?…])\s+(?=\S)/)
        .map(fixSentence)
        .join(' ');
    })
    .join('\n')
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1 à $2')
    // Nom composé (« Lausanne–Ouchy ») : trait d'union.
    .replace(/(\p{L})[–—](\p{L})/gu, '$1-$2')
    .replace(/[—–]/g, ',');
}

export function typeset(node) {
  return walk(node);
}

function walk(node) {
  if (typeof node === 'string') return untangle(node);
  if (Array.isArray(node)) return node.map(walk);
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      // Identifiants et clés techniques : jamais touchés.
      out[k] = k === 'id' || k === 'question' || k === 'of' ? v : walk(v);
    }
    return out;
  }
  return node;
}

function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? e.name === 'adaptations'
          ? []
          : files(path.join(dir, e.name))
        : e.name.endsWith('.json') && !e.name.startsWith('.')
          ? [path.join(dir, e.name)]
          : []
    );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let changed = 0;
  let dashes = 0;
  for (const f of files(DIR)) {
    const raw = fs.readFileSync(f, 'utf8');
    dashes += (raw.match(/[—–]/g) ?? []).length;
    const next = JSON.stringify(walk(JSON.parse(raw)), null, 2) + '\n';
    if (next !== raw) {
      changed++;
      if (APPLY) fs.writeFileSync(f, next);
    }
  }
  if (CHECK) {
    if (dashes > 0) {
      console.error(`❌ ${dashes} tiret(s) long(s) dans le contenu : lancer npm run content:typo`);
      process.exit(1);
    }
    console.log('✅ aucun tiret long dans le contenu');
  } else {
    console.log(`Tirets trouvés : ${dashes} · fichiers ${APPLY ? 'réécrits' : 'à réécrire'} : ${changed}`);
  }
}
