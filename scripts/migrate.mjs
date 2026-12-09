/**
 * MIGRATION — legacy index.html → contenu JSON normalisé
 * ------------------------------------------------------
 * Le monolithe legacy contient TROIS jeux de données :
 *   - SECUR_CASES  (actif)   : 8 cas ias3 + 14 cas catastrophe
 *   - IAS3_CASES   (orphelin): 4 cas jamais chargés
 *   - CAT_CASES    (orphelin): 4 cas jamais chargés
 *
 * Les orphelins sont récupérés et suffixés `-R` (Recovered) pour être
 * relus par un instructeur avant activation (`status: "draft"`).
 *
 * Usage : node scripts/migrate.mjs <chemin/vers/index.html> [dossier-sortie]
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const LEGACY = process.argv[2] ?? '../repo/index.html';
const OUT = process.argv[3] ?? 'content';

/* ── 1. Extraction des blocs <script> du monolithe ───────────────── */
function extractDatasets(html) {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (blocks.length < 2) throw new Error('Structure legacy inattendue : moins de 2 blocs <script>');

  // Le 2e bloc mélange données et moteur : on coupe avant la 1re fonction.
  const cut = blocks[1].indexOf('function toggleTheme');
  const dataOnly = cut === -1 ? blocks[1] : blocks[1].slice(0, cut);

  // Les datasets sont déclarés en `const` : ils ne remontent pas sur l'objet
  // global du sandbox. On concatène les deux blocs et on capture explicitement.
  const capture = `
    globalThis.__extracted = {
      SECUR_CASES: typeof SECUR_CASES !== 'undefined' ? SECUR_CASES : null,
      IAS3_CASES:  typeof IAS3_CASES  !== 'undefined' ? IAS3_CASES  : null,
      CAT_CASES:   typeof CAT_CASES   !== 'undefined' ? CAT_CASES   : null,
      PEDAGOGIC_KEYWORDS: typeof PEDAGOGIC_KEYWORDS !== 'undefined' ? PEDAGOGIC_KEYWORDS : {},
    };`;

  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext([blocks[0], dataOnly, capture].join('\n;\n'), sandbox, { timeout: 10_000 });

  const out = sandbox.__extracted;
  if (!out?.SECUR_CASES) throw new Error('SECUR_CASES introuvable dans le legacy');
  return out;
}

/* ── 2. Taxonomie : le heuristique devient de la donnée ──────────── *
 * Le legacy cherchait des mots-clés dans le texte des erreurs À CHAQUE
 * fin de session (faux positifs : « choc » ↔ « choc électrique »).
 * Ici on s'en sert UNE SEULE FOIS, à la migration, pour pré-taguer les
 * questions. Le résultat est relu à la main puis figé dans le JSON.       */
function suggestDomains(question, keywordMap) {
  const haystack = [
    question.text,
    ...(question.choices ?? []).map((c) => c.text),
    question.feedback?.correct ?? '',
  ]
    .join(' ')
    .toLowerCase();

  const found = [];
  for (const [domain, keywords] of Object.entries(keywordMap)) {
    // Frontières de mots : évite que « co » matche « collier » ou « score ».
    const hit = keywords.some((kw) => {
      const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'u').test(haystack);
    });
    if (hit) found.push(slugify(domain));
  }
  return found;
}

/**
 * ATTRIBUTION DU NIVEAU
 *
 * Par défaut une question s'adresse aux DEUX niveaux. On ne restreint au
 * niveau `sante` que lorsque la conduite attendue exige un acte médical
 * délégué : le secouriste IAS 3 n'a pas à être évalué sur un geste qu'il
 * n'est pas habilité à poser.
 *
 * Attention : une question qui parle d'un acte médical pour en marquer la
 * LIMITE (« ne pas donner d'aspirine sans ordre médical ») reste pertinente
 * au niveau secouriste — c'est même le cœur de son cadre. D'où la détection
 * sur la conduite attendue, et non sur l'énoncé entier.
 */
const MEDICAL_ACTS = [
  'intubation', 'intuber', 'intubé', 'cricothyro', 'exsufflation', 'drain thoracique',
  'décompression à l', 'intraveineu', 'intraosseu', 'perfusion', 'transfusion',
  'morphine', 'kétamine', 'midazolam', 'fentanyl', 'propofol', 'adrénaline',
  'noradrénaline', 'amiodarone', 'atropine', 'catécholamine', 'sédation', 'curare',
  'acide tranexamique', 'capnograph', 'ventilation mécanique', 'respirateur',
  'caisson hyperbare', 'thrombolyse', 'voie veineuse', 'anesthésie',
];

const SCOPE_LIMIT_MARKERS = [
  'sans ordre médical', 'sur délégation', 'sur ordre', 'ne pas administrer',
  'hors de vos compétences', 'attendre le smur', 'attendre le médecin',
];

function assignLevels(question) {
  const correctText = (question.choices ?? [])
    .filter((c) => c.correct)
    .map((c) => c.text)
    .join(' ')
    .toLowerCase();

  // La question porte sur la LIMITE de compétence : elle reste au programme
  // du secouriste, c'est précisément ce qu'il doit savoir.
  if (SCOPE_LIMIT_MARKERS.some((mk) => correctText.includes(mk))) return ['secouriste', 'sante'];

  const requiresAct = MEDICAL_ACTS.some((act) => correctText.includes(act));
  return requiresAct ? ['sante'] : ['secouriste', 'sante'];
}

/**
 * IDENTITÉ PATIENT
 *
 * Au PMA, chaque question porte sur un patient distinct, et certains
 * reviennent en réévaluation (« Réévaluation Patient A après 15 min »).
 * Sans identifiant, impossible de rapprocher deux relevés du même patient
 * — or c'est précisément la question clinique au PMA : s'améliore-t-il ?
 *
 * Extraction heuristique, à relire : les cas non résolus restent `null`,
 * ce qui désactive simplement la comparaison plutôt que de risquer un
 * rapprochement erroné entre deux patients différents.
 */
function extractPatientRef(text) {
  // Normalisation NFC : « Émilie » peut être stocké en forme décomposée
  // (E + accent combinant), auquel cas les classes de caractères échouent.
  const t = text.normalize('NFC').trim();

  // Désignation codée : « Patient B », « Enfant A », « Patient P1 », « Victime 04 ».
  // Le refus de « enfant 10 ans » est délibéré : un âge n'est pas un identifiant.
  const coded = t.match(
    /\b(?:patients?|victimes?|enfants?|blessée?s?)\s+([A-Z]\d?|\d{1,2})\b(?!\s*(?:ans|mois|SA|jours|semaines))/i
  );
  if (coded) return coded[1].toUpperCase();

  // Patient nommé : « Léa, 5 ans », « Rosa Cordero, 51 ans ». On retient le
  // prénom, seul élément systématiquement présent.
  const named = t.match(/(\p{Lu}[\p{Ll}'’-]{2,})(?:\s+\p{Lu}[\p{Ll}'’-]+)?,\s*\d{1,3}\s*(?:ans|mois|SA)\b/u);
  if (named) return named[1];

  return null;
}

/**
 * Correction des caractères non latins hérités.
 *
 * Le legacy contient « Serингue » : le mot « Seringue » dont les lettres
 * i, n, g ont été saisies en cyrillique (и, н, г). La corruption est
 * PHONÉTIQUE — clavier russe translittéré — et non visuelle : и ne
 * ressemble pas à un i, il le remplace phonétiquement.
 *
 * D'où une table de corrections explicites plutôt qu'une translittération
 * générique : deviner la lettre latine visée produirait silencieusement un
 * autre mot faux (« Serungue » avec un mappage visuel). Tout caractère non
 * latin non listé ici est refusé bruyamment par lint-content, ce qui est
 * préférable à une correction approximative invisible.
 */
const TEXT_FIXES = [[/Ser[\u0400-\u04FF]{3}ue/g, 'Seringue']];

function fixLegacyText(text) {
  if (typeof text !== 'string') return text;
  return TEXT_FIXES.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text);
}

const slugify = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/* ── 3. Normalisation vers le schéma cible ──────────────────────── */
function normalizeVitals(p) {
  if (!p) return undefined;
  // Un objet patient sans aucune constante exploitable équivaut à pas de scope.
  const measurable = ['hr', 'spo2', 'rr', 'gcs', 'bp'].some((k) => p[k] !== undefined && p[k] !== null);
  if (!measurable) return undefined;
  const [systolic, diastolic] = String(p.bp ?? '').split('/').map((n) => parseInt(n, 10));
  return {
    hr: p.hr ?? null,
    spo2: p.spo2 ?? null,
    bp: Number.isFinite(systolic) && Number.isFinite(diastolic) ? { systolic, diastolic } : undefined,
    rr: p.rr ?? null,
    gcs: p.gcs ?? null,
    ecg: p.ecg ?? 'sinusal',
    state: p.state ?? undefined,
  };
}

function normalizeQuestion(q, caseId, index, keywordMap) {
  const qid = `${caseId}-Q${String(index + 1).padStart(2, '0')}`;
  const choices = (q.choices ?? []).map((c, i) => ({
    id: `${qid}-C${i + 1}`,
    text: fixLegacyText(c.text.trim()),
    correct: Boolean(c.correct),
  }));

  return {
    id: qid,
    text: fixLegacyText(q.text.trim()),
    phase: q.phase ?? undefined,
    multiSelect: Boolean(q.multiSelect) || choices.filter((c) => c.correct).length > 1,
    vitals: normalizeVitals(q.patient),
    choices,
    feedback: {
      correct: fixLegacyText((q.feedback?.correct ?? '').trim()),
      incorrect: fixLegacyText((q.feedback?.incorrect ?? '').trim()),
      // Chaîne vide = absence de cotation : on normalise en null.
      naca: (q.feedback?.naca ?? '').trim() || null,
    },
    domains: suggestDomains(q, keywordMap),
    levels: assignLevels(q),
    // Uniquement pertinent quand il y a un patient à évaluer.
    patientRef: q.patient ? extractPatientRef(q.text) : null,
    // Renseigné par lint-content, relu à la main. Sert de garde-fou :
    // tant que `reviewed` est false, la question est signalée en CI.
    reviewed: false,
  };
}

/**
 * Le legacy contient TROIS formats de briefing distincts, jamais unifiés :
 *   a) `situation:{}`  — cas catastrophe actifs
 *   b) `context:""`    — cas cliniques IAS3
 *   c) `scenario` + `location`/`difficulty` — 2 cas catastrophe orphelins,
 *      format plus riche que celui resté en production.
 */
function normalizeBriefing(c, mode) {
  if (c.situation) {
    return {
      kind: 'incident',
      time: c.situation.time,
      weather: c.situation.meteo,
      incident: c.situation.incident,
      estimatedVictims: c.situation.victimes_estimees,
      description: fixLegacyText(c.situation.description),
    };
  }

  // Format (c) : on reconstitue un briefing d'incident à partir de `scenario`.
  if (c.scenario) {
    return {
      kind: 'incident',
      time: 'Non précisé',
      weather: 'Non précisé',
      incident: c.title.trim(),
      estimatedVictims: 'Non précisé',
      description: String(c.scenario).trim(),
    };
  }

  return { kind: 'clinical', description: fixLegacyText((c.context ?? '').trim()) };
}

function normalizeCase(c, mode, keywordMap, { status = 'published', idSuffix = '' } = {}) {
  const id = c.id + idSuffix;
  return {
    id,
    mode,
    status,
    title: c.title.trim(),
    // Métadonnées présentes dans le format orphelin uniquement : récupérées
    // car elles permettront le filtrage par difficulté et par canton.
    difficulty: c.difficulty ?? null,
    location: c.location ?? null,
    briefing: normalizeBriefing(c, mode),
    questions: (c.questions ?? []).map((q, i) => normalizeQuestion(q, id, i, keywordMap)),
  };
}

/* ── 4. Exécution ───────────────────────────────────────────────── */
const html = fs.readFileSync(LEGACY, 'utf8');
const { SECUR_CASES, IAS3_CASES, CAT_CASES, PEDAGOGIC_KEYWORDS } = extractDatasets(html);

const cases = [
  ...SECUR_CASES.ias3.map((c) => normalizeCase(c, 'ias3', PEDAGOGIC_KEYWORDS)),
  ...SECUR_CASES.catastrophe.map((c) => normalizeCase(c, 'catastrophe', PEDAGOGIC_KEYWORDS)),
  // Contenu récupéré : jamais servi aux utilisateurs, donc jamais relu.
  ...(IAS3_CASES ?? []).map((c) =>
    normalizeCase(c, 'ias3', PEDAGOGIC_KEYWORDS, { status: 'draft', idSuffix: '-R' })
  ),
  ...(CAT_CASES ?? []).map((c) =>
    normalizeCase(c, 'catastrophe', PEDAGOGIC_KEYWORDS, { status: 'draft', idSuffix: '-R' })
  ),
];

fs.mkdirSync(OUT, { recursive: true });

// Un fichier par cas : diffs git lisibles, contributions ciblées,
// et chargement à la demande côté client.
for (const c of cases) {
  const dir = path.join(OUT, c.mode);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${c.id}.json`), JSON.stringify(c, null, 2) + '\n');
}

// Index léger (~4 Ko) : c'est le seul fichier chargé au démarrage.
const index = cases.map((c) => ({
  id: c.id,
  mode: c.mode,
  status: c.status,
  title: c.title,
  questionCount: c.questions.length,
  domains: [...new Set(c.questions.flatMap((q) => q.domains))].sort(),
}));
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n');

// La taxonomie devient un référentiel versionné.
const taxonomy = Object.keys(PEDAGOGIC_KEYWORDS).map((label) => ({ id: slugify(label), label }));
fs.writeFileSync(path.join(OUT, 'taxonomy.json'), JSON.stringify(taxonomy, null, 2) + '\n');

const pub = cases.filter((c) => c.status === 'published');
const draft = cases.filter((c) => c.status === 'draft');
const count = (arr) => arr.reduce((n, c) => n + c.questions.length, 0);

console.log(`✓ ${cases.length} cas → ${OUT}/`);
console.log(`  publiés   : ${pub.length} cas / ${count(pub)} questions`);
console.log(`  récupérés : ${draft.length} cas / ${count(draft)} questions (status draft)`);
console.log(`  taxonomie : ${taxonomy.length} domaines`);
console.log(`  index.json: ${(fs.statSync(path.join(OUT, 'index.json')).size / 1024).toFixed(1)} Ko`);
