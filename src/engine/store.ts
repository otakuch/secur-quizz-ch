import type { Level } from '../content/schema';
import type { SessionState } from './session';

/**
 * SESSIONS PERSISTÉES — plusieurs sessions en cours et historique
 *
 * Avant : une seule session, en mémoire React. Un rechargement de page, un
 * onglet fermé sur tablette, et la session disparaissait. Ici chaque session
 * est un enregistrement sérialisable, conservé sur l'appareil.
 *
 * Fonctions pures sur un tableau d'enregistrements ; l'accès au stockage est
 * isolé dans `loadRecords` / `saveRecords`, tolérant à un stockage absent ou
 * corrompu (navigation privée, quota, version antérieure).
 */

/** Rattachement à une séance de groupe animée (voir seance.ts). */
export interface SeanceLink {
  code: string;
  pseudo: string;
}

export interface SessionRecord {
  id: string;
  /** Niveau de la session : il peut différer du niveau courant (séance imposée). */
  level: Level;
  caseTitle: string;
  /** Nombre de questions du cas au niveau de la session. */
  total: number;
  state: SessionState;
  seance: SeanceLink | null;
  updatedAt: number;
}

export const STORAGE_KEY = 'sq_sessions_v1';
/** Au-delà, les sessions terminées les plus anciennes sont oubliées. */
export const MAX_COMPLETED = 50;

export const isFinished = (r: SessionRecord): boolean => r.state.finishedAt !== null;

export function newRecordId(now = Date.now()): string {
  const rand =
    typeof crypto !== 'undefined' && 'getRandomValues' in crypto
      ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36)
      : Math.floor(Math.random() * 1e9).toString(36);
  return `${now.toString(36)}-${rand}`;
}

/** Ajoute ou remplace, puis élague l'historique. L'ordre est le plus récent d'abord. */
export function upsertRecord(records: readonly SessionRecord[], record: SessionRecord): SessionRecord[] {
  const others = records.filter((r) => r.id !== record.id);
  return prune([record, ...others].sort((a, b) => b.updatedAt - a.updatedAt));
}

export function removeRecord(records: readonly SessionRecord[], id: string): SessionRecord[] {
  return records.filter((r) => r.id !== id);
}

export function prune(records: readonly SessionRecord[]): SessionRecord[] {
  let completed = 0;
  return records.filter((r) => !isFinished(r) || ++completed <= MAX_COMPLETED);
}

export const inProgress = (records: readonly SessionRecord[]) => records.filter((r) => !isFinished(r));
export const completed = (records: readonly SessionRecord[]) => records.filter(isFinished);

/**
 * Cas déjà servis, du plus ancien au plus récent : la rotation des cas
 * survit désormais au rechargement de la page.
 */
export function caseHistory(records: readonly SessionRecord[], mode: SessionState['mode']): string[] {
  return records
    .filter((r) => r.state.mode === mode && r.seance === null)
    .sort((a, b) => a.state.startedAt - b.state.startedAt)
    .map((r) => r.state.caseId);
}

/* ── Stockage ─────────────────────────────────────────────────────── */

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

export function isRecord(x: unknown): x is SessionRecord {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<SessionRecord>;
  return (
    typeof r.id === 'string' &&
    (r.level === 'secouriste' || r.level === 'sante') &&
    typeof r.caseTitle === 'string' &&
    typeof r.total === 'number' &&
    !!r.state &&
    typeof r.state.caseId === 'string' &&
    Array.isArray(r.state.answers)
  );
}

export function loadRecords(storage: KeyValue | null = safeStorage()): SessionRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    // Un enregistrement illisible est écarté seul : il ne doit pas emporter
    // tout l'historique avec lui.
    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return [];
  }
}

export function saveRecords(records: readonly SessionRecord[], storage: KeyValue | null = safeStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(records));
    return true;
  } catch {
    // Quota dépassé ou stockage refusé : l'application continue en mémoire.
    return false;
  }
}

export function safeStorage(): KeyValue | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
