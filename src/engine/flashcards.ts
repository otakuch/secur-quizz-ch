import type { Case, Level, Mode, Question } from '../content/schema';
import { shuffle, type Rng } from './rng';

/**
 * MODE RÉVISION — cartes
 *
 * Une carte n'est pas un QCM : elle demande de RESTITUER la conduite, pas de
 * la reconnaître parmi des propositions. C'est un test plus exigeant, et il a
 * un effet secondaire utile ici — le biais de longueur du corpus hérité
 * n'existe pas en restitution, puisqu'il n'y a aucun distracteur à comparer.
 *
 * L'auto-évaluation est assumée : personne ne se ment durablement en révision,
 * et le coût d'une correction automatique sur du texte libre médical serait
 * une fausse précision.
 */

export interface Flashcard {
  id: string;
  caseId: string;
  caseTitle: string;
  /**
   * La situation du scénario, rappelée au recto.
   *
   * Sortie de son scénario, une question perdait tout son sens (« Face à ces
   * trois situations, dans quel ordre intervenez-vous ? » sans les trois
   * situations) : premier retour des testeurs. Pour un afflux de victimes,
   * c'est l'événement lui-même, plus court que la description complète.
   */
  situation: string | null;
  mode: Mode;
  prompt: string;
  /** Conduite attendue : les propositions correctes, restituées telles quelles. */
  answer: string[];
  explanation: string;
  naca: string | null;
  domains: string[];
  /** Constantes disponibles, affichées au verso comme éléments du bilan. */
  vitals: Question['vitals'];
}

export interface DeckFilters {
  level: Level;
  mode?: Mode | 'tous';
  domain?: string | null;
  /** Inclure le contenu récupéré non relu. Faux par défaut. */
  includeDrafts?: boolean;
}

export function buildDeck(cases: readonly Case[], filters: DeckFilters): Flashcard[] {
  const { level, mode = 'tous', domain = null, includeDrafts = false } = filters;
  const cards: Flashcard[] = [];

  for (const kase of cases) {
    if (!includeDrafts && kase.status !== 'published') continue;
    if (mode !== 'tous' && kase.mode !== mode) continue;

    for (const q of kase.questions) {
      if (!q.levels.includes(level)) continue;
      if (domain && !q.domains.includes(domain)) continue;

      const correct = q.choices.filter((c) => c.correct);
      if (correct.length === 0) continue;

      cards.push({
        id: q.id,
        caseId: kase.id,
        caseTitle: kase.title,
        situation: situationOf(kase),
        mode: kase.mode,
        prompt: q.text,
        answer: correct.map((c) => c.text),
        explanation: q.feedback.correct,
        naca: q.feedback.naca,
        domains: q.domains,
        vitals: q.vitals,
      });
    }
  }

  return cards;
}

export function situationOf(kase: Case): string | null {
  const b = kase.briefing;
  const text = b.kind === 'incident' ? b.incident || b.description : b.description;
  return text.trim() || null;
}

/**
 * Ordre du paquet : les scénarios sont mélangés, mais les questions d'un même
 * scénario restent dans leur ordre. Deux cartes qui se suivent partagent
 * ainsi le plus souvent la même situation, comme dans le déroulé réel.
 */
export function deckOrder(cards: readonly Flashcard[], rng: Rng): string[] {
  const groups = new Map<string, string[]>();
  for (const c of cards) {
    const g = groups.get(c.caseId);
    if (g) g.push(c.id);
    else groups.set(c.caseId, [c.id]);
  }
  return shuffle([...groups.keys()], rng).flatMap((k) => groups.get(k)!);
}

/* ── Progression ──────────────────────────────────────────────────── */

export type Grade = 'acquis' | 'a-revoir';

export interface DeckState {
  /** File d'attente : identifiants restant à voir dans ce tour. */
  queue: string[];
  /** Cartes jugées acquises pendant la session. */
  learned: string[];
  /** Nombre de passages par carte, pour mesurer l'effort réel. */
  attempts: Record<string, number>;
}

/**
 * Une carte à revoir est réinsérée quelques positions plus loin — assez pour
 * que d'autres s'intercalent (sinon on récite la réponse qu'on vient de lire),
 * pas assez pour la renvoyer en fin de paquet et ne jamais la retravailler.
 */
const REINSERT_GAP = 4;

export function initDeck(cards: readonly Flashcard[], order: readonly string[]): DeckState {
  const ids = new Set(cards.map((c) => c.id));
  return {
    queue: order.filter((id) => ids.has(id)),
    learned: [],
    attempts: {},
  };
}

export function gradeCard(state: DeckState, cardId: string, grade: Grade): DeckState {
  const queue = state.queue.filter((id) => id !== cardId);
  const attempts = { ...state.attempts, [cardId]: (state.attempts[cardId] ?? 0) + 1 };

  if (grade === 'acquis') {
    return { queue, learned: [...state.learned, cardId], attempts };
  }

  const at = Math.min(REINSERT_GAP, queue.length);
  return {
    queue: [...queue.slice(0, at), cardId, ...queue.slice(at)],
    learned: state.learned,
    attempts,
  };
}

export const currentCardId = (state: DeckState): string | null => state.queue[0] ?? null;
export const isComplete = (state: DeckState): boolean => state.queue.length === 0;

export interface DeckProgress {
  total: number;
  learned: number;
  remaining: number;
  /** Cartes ayant demandé plus d'un passage : la matière à retravailler. */
  struggled: number;
}

export function deckProgress(state: DeckState, total: number): DeckProgress {
  return {
    total,
    learned: state.learned.length,
    remaining: state.queue.length,
    struggled: Object.values(state.attempts).filter((n) => n > 1).length,
  };
}

/** Domaines réellement présents dans un paquet, pour alimenter le filtre. */
export function deckDomains(cards: readonly Flashcard[]): string[] {
  return [...new Set(cards.flatMap((c) => c.domains))].sort();
}
