import type { Difficulty } from './difficulty';
import type { Case, CaseIndexEntry, Level, Mode, Question, Vitals } from '../content/schema';
import { createRng, shuffle, type Rng } from './rng';

/**
 * Moteur de session — fonctions pures, aucun accès au DOM.
 *
 * Tout l'état d'une session tient dans un objet sérialisable : on peut le
 * persister en IndexedDB et reprendre une session interrompue, ce que le
 * legacy perdait à chaque rafraîchissement de page.
 */

export interface AnsweredQuestion {
  questionId: string;
  caseId: string;
  /** Ordre d'affichage effectif : nécessaire pour rejouer le débriefing à l'identique. */
  presentedChoiceIds: string[];
  selectedChoiceIds: string[];
  correct: boolean;
  domains: string[];
  elapsedMs: number;
  /** Temps écoulé sans réponse : la question compte comme non réussie. */
  timedOut?: boolean;
}

export interface SessionState {
  mode: Mode;
  /** Conditions de jeu ; absent dans les sessions antérieures = Découverte. */
  difficulty?: Difficulty;
  seed: number;
  caseId: string;
  questionIndex: number;
  answers: AnsweredQuestion[];
  /** Cas déjà servis : garantit la rotation complète avant répétition. */
  history: string[];
  startedAt: number;
  finishedAt: number | null;
}

export interface PresentedQuestion {
  question: Question;
  choices: Question['choices'];
  position: number;
  total: number;
  isLast: boolean;
}

/* ── Suivi d'un patient au PMA ────────────────────────────────────── */

/**
 * Identité du patient évalué à une question donnée.
 *
 * En intervention individuelle, toutes les questions d'un cas portent sur
 * LE MÊME patient, dont l'état évolue au fil de la prise en charge — d'où
 * une clé unique pour tout le cas. En catastrophe, chaque question amène
 * un patient différent, sauf réévaluation explicite d'un patient identifié.
 *
 * `null` = patient non déterminable : aucune comparaison ne sera tentée,
 * ce qui vaut mieux qu'un rapprochement entre deux personnes différentes.
 */
export function patientKey(kase: Case, questionIndex: number): string | null {
  const q = kase.questions[questionIndex];
  if (!q?.vitals) return null;
  if (kase.mode === 'ias3') return `${kase.id}:patient`;
  return q.patientRef ? `${kase.id}:${q.patientRef}` : null;
}

/**
 * Dernier relevé connu du même patient, antérieur à la question courante.
 *
 * La question clinique n'est pas seulement « quel est son état » mais
 * « s'améliore-t-il ou se dégrade-t-il ». Sans point de comparaison, une
 * FC à 72 ne dit rien ; venant d'un arrêt cardiaque, elle dit tout.
 */
export function previousReading(kase: Case, questionIndex: number): Vitals | null {
  const key = patientKey(kase, questionIndex);
  if (!key) return null;

  for (let i = questionIndex - 1; i >= 0; i--) {
    if (kase.questions[i].vitals && patientKey(kase, i) === key) return kase.questions[i].vitals!;
  }
  return null;
}

/**
 * Le relevé des constantes est-il exigible avant de répondre ?
 *
 * Au PMA on reçoit un patient qu'on ne connaît pas : le trier sans l'avoir
 * évalué n'a pas de sens, l'évaluation EST la décision. En intervention
 * individuelle le patient est sous les yeux depuis le début : le scope est
 * une aide de surveillance, jamais un passage obligé.
 */
export function scopeRequired(question: Question): boolean {
  return question.phase === 'pma' && Boolean(question.vitals);
}

/**
 * Le scope reste-t-il posé d'une question à l'autre ?
 *
 * Oui en intervention individuelle : on ne repose pas un monitorage sur le
 * même patient à chaque décision, il reste branché et les valeurs évoluent.
 * Non en catastrophe : chaque question amène un nouveau patient, et une
 * réévaluation demande un nouveau relevé.
 */
export function scopePersists(kase: Case): boolean {
  return kase.mode === 'ias3';
}

/* ── Filtrage par niveau ──────────────────────────────────────────── */

/**
 * Restreint un cas aux questions du niveau demandé.
 *
 * Le niveau `sante` est un sur-ensemble : il voit tout. Le niveau
 * `secouriste` ne voit pas les questions exigeant un acte médical délégué,
 * qu'il n'est pas habilité à poser.
 */
export function applyLevel(kase: Case, level: Level): Case {
  const questions = kase.questions.filter((q) => q.levels.includes(level));
  return { ...kase, questions };
}

/** Un cas sans question au niveau demandé ne doit pas être tiré. */
export function hasQuestionsForLevel(kase: Case, level: Level): boolean {
  return kase.questions.some((q) => q.levels.includes(level));
}

/* ── Sélection du cas ─────────────────────────────────────────────── */

/**
 * Tire le prochain cas en épuisant tous les cas disponibles avant de répéter,
 * et sans jamais enchaîner deux fois le même en bout de rotation.
 * Les cas `draft` (contenu récupéré non relu) sont exclus.
 */
export function pickNextCase(
  index: readonly CaseIndexEntry[],
  mode: Mode,
  history: readonly string[],
  rng: Rng
): CaseIndexEntry {
  const pool = index.filter((c) => c.mode === mode && c.status === 'published');
  if (pool.length === 0) throw new Error(`Aucun cas publié pour le mode « ${mode} »`);

  const seen = new Set(history);
  let remaining = pool.filter((c) => !seen.has(c.id));

  // Rotation épuisée : on repart d'un cycle complet.
  if (remaining.length === 0) remaining = pool;

  const last = history.at(-1);
  if (remaining.length > 1 && last) {
    const withoutLast = remaining.filter((c) => c.id !== last);
    if (withoutLast.length > 0) remaining = withoutLast;
  }

  return shuffle(remaining, rng)[0];
}

/* ── Cycle de vie ─────────────────────────────────────────────────── */

export function startSession(
  mode: Mode,
  caseId: string,
  seed: number,
  history: readonly string[] = [],
  now = Date.now(),
  difficulty: Difficulty = 'decouverte'
): SessionState {
  return {
    mode,
    difficulty,
    seed,
    caseId,
    questionIndex: 0,
    answers: [],
    history: [...history, caseId],
    startedAt: now,
    finishedAt: null,
  };
}

/**
 * Prépare la question courante. L'ordre des propositions est mélangé, mais
 * dérivé de la graine + l'index : rejouer la même session redonne le même
 * ordre, ce qui est indispensable pour un débriefing collectif.
 */
export function presentQuestion(state: SessionState, kase: Case): PresentedQuestion {
  const question = kase.questions[state.questionIndex];
  if (!question) throw new Error(`Index de question hors limites : ${state.questionIndex}`);

  const rng = createRng(state.seed + state.questionIndex * 7919);
  return {
    question,
    choices: shuffle(question.choices, rng),
    position: state.questionIndex + 1,
    total: kase.questions.length,
    isLast: state.questionIndex === kase.questions.length - 1,
  };
}

/**
 * Une réponse multiple n'est juste que si elle est exacte : toutes les bonnes
 * propositions et aucune mauvaise. En triage, cocher « garrot » ET « attendre
 * les renforts » n'est pas à moitié juste — c'est faux.
 */
export function gradeAnswer(question: Question, selectedChoiceIds: readonly string[]): boolean {
  const expected = new Set(question.choices.filter((c) => c.correct).map((c) => c.id));
  const given = new Set(selectedChoiceIds);
  return expected.size === given.size && [...expected].every((id) => given.has(id));
}

export function answerQuestion(
  state: SessionState,
  presented: PresentedQuestion,
  selectedChoiceIds: readonly string[],
  elapsedMs: number,
  opts: { timedOut?: boolean } = {}
): SessionState {
  const { question } = presented;
  const timedOut = Boolean(opts.timedOut);
  const entry: AnsweredQuestion = {
    questionId: question.id,
    caseId: state.caseId,
    presentedChoiceIds: presented.choices.map((c) => c.id),
    selectedChoiceIds: timedOut ? [] : [...selectedChoiceIds],
    correct: timedOut ? false : gradeAnswer(question, selectedChoiceIds),
    domains: question.domains,
    elapsedMs,
    ...(timedOut ? { timedOut: true } : {}),
  };
  return { ...state, answers: [...state.answers, entry] };
}

export function advance(state: SessionState, total: number, now = Date.now()): SessionState {
  const next = state.questionIndex + 1;
  return next >= total
    ? { ...state, finishedAt: now }
    : { ...state, questionIndex: next };
}

/* ── Analyse de fin de session ────────────────────────────────────── */

export interface DomainResult {
  domain: string;
  attempted: number;
  correct: number;
  mastery: number;
}

export interface SessionSummary {
  score: number;
  total: number;
  ratio: number;
  durationMs: number;
  domains: DomainResult[];
  /** Domaines réellement travaillés et échoués, triés par priorité de révision. */
  weakDomains: DomainResult[];
  missedQuestionIds: string[];
}

/**
 * Remplace la détection par mots-clés du legacy.
 *
 * L'ancien code cherchait des sous-chaînes dans le texte des erreurs
 * (`allText.includes('choc')`), ce qui confondait « état de choc » et « choc
 * électrique », et pouvait signaler un domaine jamais abordé. Ici on agrège
 * les tags posés sur les questions : un domaine n'est signalé que s'il a été
 * effectivement travaillé et majoritairement échoué.
 */
export function summarize(state: SessionState, now = Date.now()): SessionSummary {
  const total = state.answers.length;
  const score = state.answers.filter((a) => a.correct).length;

  const stats = new Map<string, { attempted: number; correct: number }>();
  for (const answer of state.answers) {
    for (const domain of answer.domains) {
      const s = stats.get(domain) ?? { attempted: 0, correct: 0 };
      s.attempted += 1;
      if (answer.correct) s.correct += 1;
      stats.set(domain, s);
    }
  }

  const domains: DomainResult[] = [...stats.entries()]
    .map(([domain, s]) => ({
      domain,
      attempted: s.attempted,
      correct: s.correct,
      mastery: s.correct / s.attempted,
    }))
    .sort((a, b) => a.mastery - b.mastery || b.attempted - a.attempted);

  return {
    score,
    total,
    ratio: total > 0 ? score / total : 0,
    durationMs: (state.finishedAt ?? now) - state.startedAt,
    domains,
    // Seuil 2/3 : sous ce niveau la maîtrise n'est pas acquise. Un domaine vu
    // une seule fois n'est pas assez significatif pour conclure.
    weakDomains: domains.filter((d) => d.mastery < 2 / 3 && d.attempted >= 2),
    missedQuestionIds: state.answers.filter((a) => !a.correct).map((a) => a.questionId),
  };
}
