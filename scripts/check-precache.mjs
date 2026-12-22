/**
 * CONTRÔLE DU PRÉCACHE HORS LIGNE — exécuté après chaque build.
 *
 * Le hors-ligne est le cas d'usage de SECUR-QUIZ, pas un mode dégradé. Or
 * un précache cassé ne produit aucune erreur de build : Workbox rejette la
 * liste à l'exécution, dans le navigateur, et l'application cesse
 * silencieusement de fonctionner sans réseau. C'est arrivé à l'intégration
 * du pack graphique v4 (doublons à révisions contradictoires).
 *
 * Vérifie dans dist/sw.js :
 *   1. aucune URL listée deux fois ;
 *   2. chaque fichier listé existe dans dist/ ;
 *   3. `revision: null` réservé aux fichiers hachés par Vite ;
 *   4. les ressources indispensables sont bien présentes.
 *
 * Usage : node scripts/check-precache.mjs [dossier-dist]
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const sw = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');

const entries = [...sw.matchAll(/\{url:"([^"]+)",revision:(null|"[^"]*")\}/g)].map((m) => ({
  url: m[1],
  revision: m[2] === 'null' ? null : m[2].slice(1, -1),
}));

const errors = [];
if (entries.length === 0) errors.push('aucune entrée de précache trouvée dans sw.js');

// 1. Doublons
const seen = new Map();
for (const e of entries) {
  if (seen.has(e.url)) errors.push(`doublon : ${e.url}`);
  seen.set(e.url, e);
}

// 2. Fichiers présents
for (const e of entries) {
  if (!fs.existsSync(path.join(DIST, e.url))) errors.push(`fichier absent : ${e.url}`);
}

// 3. revision:null uniquement pour les fichiers hachés par Vite
const HASHED = /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.\w+$/;
for (const e of entries) {
  if (e.revision === null && !HASHED.test(e.url)) {
    errors.push(`révision manquante (mise à jour jamais propagée) : ${e.url}`);
  }
}

// 4. Indispensables hors ligne
const REQUIRED = [
  'index.html',
  'manifest.webmanifest',
  'assets/secur-quiz/icons/sprite.svg',
  'assets/secur-quiz/brand/mark.svg',
  'assets/secur-quiz/anatomy/mannequin-front.svg',
  'assets/secur-quiz/flashcards/frame-front.svg',
  'assets/secur-quiz/monitor/grid.svg',
  'assets/secur-quiz/pwa/icon-192.png',
  'assets/secur-quiz/pwa/icon-512-maskable.png',
];
// Illustrations de cas affectées : un briefing hors ligne sans son image
// afficherait un cadre vide.
const illustrations = JSON.parse(fs.readFileSync('content/illustrations.json', 'utf8'));
for (const moments of Object.values(illustrations.cases)) {
  for (const id of Object.values(moments)) {
    for (const w of [400, 800]) REQUIRED.push(`assets/secur-quiz/cases/${id}-${w}.webp`);
  }
}
// Les briefings des incidents du pré-triage utilisent les illustrations locales.
for (const name of fs.readdirSync('content/incidents').filter((n) => /^MCI-\d{3}\.json$/.test(n))) {
  const id = name.replace(/\.json$/, '').toLowerCase();
  for (const w of [400, 800]) REQUIRED.push(`assets/secur-quiz/incident/cases/${id}-${w}.webp`);
}
// Le mannequin 3D suit l'interrupteur des ateliers pratiques.
const features = JSON.parse(fs.readFileSync('src/config/features.json', 'utf8'));
const glb = 'models/practice/mannequin.glb';
if (features.practice) REQUIRED.push(glb);
else if (seen.has(glb)) errors.push(`mannequin précaché alors que les ateliers 3D sont désactivés : ${glb}`);
// Les GLB procéduraux du kit ne sont utilisés nulle part : jamais précachés.
for (const e of entries) if (e.url.startsWith('models/secur-quiz/')) errors.push(`précaché sans usage : ${e.url}`);
for (const r of REQUIRED) if (!seen.has(r)) errors.push(`absent du précache : ${r}`);
// Le corpus est désormais inclus dans le bundle de l'application. Un bundle
// JS trop volumineux peut être ignoré par Workbox : ne jamais publier dans ce cas.
for (const name of fs.readdirSync(path.join(DIST, 'assets'))) {
  if (/\.(js|css)$/.test(name) && !seen.has(`assets/${name}`)) {
    errors.push(`bundle absent du précache : assets/${name}`);
  }
}
if (!entries.some((e) => /\.woff2$/.test(e.url))) errors.push('aucune police dans le précache');

const pack = entries.filter((e) => e.url.startsWith('assets/secur-quiz/')).length;
console.log(`précache : ${entries.length} entrées, dont ${pack} du pack graphique`);
if (errors.length) {
  console.error(`\n❌ ${errors.length} problème(s) :`);
  errors.slice(0, 20).forEach((e) => console.error('   · ' + e));
  process.exit(1);
}
console.log('✅ précache cohérent : aucune entrée en double, toutes révisées, tout présent');
