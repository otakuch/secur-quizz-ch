import rawIndex from '../../content/index.json';
import { expandedQuizIndex, materializeQuizVariant, quizVariant } from './quizBank';
import { CaseSchema, type Case, type CaseIndexEntry, type Mode } from './schema';

/**
 * Le corpus est embarqué dans le même bundle que l'application. La révision
 * traverse tous les cas publiés : les charger via des imports dynamiques
 * pouvait laisser une ancienne page attendre des fichiers retirés du serveur.
 * Aucun accès réseau supplémentaire n'est requis après l'ouverture de l'app.
 */
export const caseIndex = rawIndex as CaseIndexEntry[];
/** La révision garde le corpus source, sans cartes artificiellement doublées. */
export const quizCaseIndex = expandedQuizIndex(caseIndex);

const modules = import.meta.glob<unknown>(
  ['../../content/ias3/*.json', '../../content/catastrophe/*.json'],
  { eager: true, import: 'default' }
);

const cache = new Map<string, Case>();

/** Contenu absent ou invalide dans cette version du corpus. */
export class ContentLoadError extends Error {
  constructor(
    readonly caseId: string,
    readonly cause?: unknown
  ) {
    super(`Le scénario ${caseId} n'a pas pu être chargé. Rechargez la page pour vérifier la version.`);
    this.name = 'ContentLoadError';
  }
}

export async function loadCase(mode: Mode, id: string): Promise<Case> {
  const key = `${mode}/${id}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const variant = quizVariant(id);
  if (variant) {
    try {
      if (variant.mode !== mode) throw new Error('Mode incompatible.');
      const original = await loadCase(mode, variant.sourceId);
      const parsed = CaseSchema.parse(materializeQuizVariant(original, id));
      cache.set(key, parsed);
      return parsed;
    } catch (cause) {
      throw new ContentLoadError(id, cause);
    }
  }

  const path = `../../content/${mode}/${id}.json`;
  const raw = modules[path];
  if (raw === undefined) throw new ContentLoadError(id);

  try {
    const parsed = CaseSchema.parse(raw);
    if (parsed.id !== id || parsed.mode !== mode) throw new Error('Identité du scénario incohérente.');
    cache.set(key, parsed);
    return parsed;
  } catch (cause) {
    throw new ContentLoadError(id, cause);
  }
}

export function publishedQuizCases(mode: Mode) {
  return quizCaseIndex.filter(c => c.mode === mode && c.status === 'published');
}

export function publishedCases(mode: Mode) {
  return caseIndex.filter((c) => c.mode === mode && c.status === 'published');
}

/** Libellés lisibles des domaines, pour le débriefing. */
export const DOMAIN_LABELS: Record<string, string> = Object.fromEntries(
  (
    [
      ['approche-c-abcde-et-hemorragies', 'Approche <C>ABCDE et hémorragies'],
      ['algorithme-start-et-triage-imv', 'Algorithme START et triage IMV'],
      ['protocole-methane-et-transmission-imv', 'METHANE et transmission IMV'],
      ['tracer-et-suivi-des-victimes-au-pma', 'TRACER et suivi au PMA'],
      ['reanimation-cardiopulmonaire-src-2021', 'Réanimation cardiopulmonaire (SRC)'],
      ['protocole-brulures-bsc-geneve', 'Protocole brûlures (BSC Genève)'],
      ['inhalation-de-fumee-et-co', 'Inhalation de fumée et CO'],
      ['gestion-de-l-airway-et-spo', 'Voies aériennes et oxygénation'],
      ['triage-pediatrique-et-specificites-enfant', 'Spécificités pédiatriques'],
      ['ethique-medicale-et-consentement', 'Éthique et consentement'],
      ['score-naca-et-classification-de-gravite', 'Score NACA et gravité'],
      ['protocoles-traumatologie-et-immobilisation', 'Traumatologie et immobilisation'],
      ['gestion-psychologique-des-victimes-et-collegues', 'Gestion psychologique'],
      ['alerte-et-transmission-du-bilan', 'Alerte et transmission du bilan'],
    ] as const
  ).map(([k, v]) => [k, v])
);

export const domainLabel = (id: string) =>
  DOMAIN_LABELS[id] ?? id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
