import rawIndex from '../../content/index.json';
import { CaseSchema, type Case, type CaseIndexEntry, type Mode } from './schema';

/**
 * L'index (14 Ko) est le seul contenu embarqué au démarrage. Les cas sont
 * chargés à la demande : la v3 imposait 575 Ko avant le premier écran.
 */
export const caseIndex = rawIndex as CaseIndexEntry[];

const modules = import.meta.glob<{ default: unknown }>('../../content/*/*.json');

const cache = new Map<string, Case>();

/** Un scénario n'a pas pu être téléchargé (réseau coupé, version périmée). */
export class ContentLoadError extends Error {
  constructor(
    readonly caseId: string,
    readonly cause?: unknown
  ) {
    super(
      "Le contenu n'a pas pu être chargé. Vérifiez la connexion, puis rechargez la page."
    );
    this.name = 'ContentLoadError';
  }
}

const RELOAD_KEY = 'sq_reload_at';

/** Recharge la page, au plus une fois par minute. Renvoie true si le rechargement est lancé. */
function reloadOnce(): boolean {
  if (typeof window === 'undefined' || !navigator.onLine) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export async function loadCase(mode: Mode, id: string): Promise<Case> {
  const cached = cache.get(id);
  if (cached) return cached;

  const path = `../../content/${mode}/${id}.json`;
  const loader = modules[path];
  if (!loader) throw new Error(`Scénario introuvable : ${id}`);

  let raw: unknown;
  try {
    raw = (await loader()).default;
  } catch (cause) {
    // Le fichier du scénario n'a pas pu être récupéré. Cause la plus
    // fréquente : une page ouverte avant une mise en ligne, qui demande des
    // fichiers que le serveur ne publie plus. Un rechargement suffit ; il
    // n'est tenté qu'une fois par minute, pour ne jamais boucler hors ligne.
    if (reloadOnce()) await new Promise(() => {});
    throw new ContentLoadError(id, cause);
  }
  const parsed = CaseSchema.parse(raw);
  cache.set(id, parsed);
  return parsed;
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
