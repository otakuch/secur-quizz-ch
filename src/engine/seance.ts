import { DIFFICULTIES, type Difficulty } from './difficulty';
import type { Level, Mode } from '../content/schema';
import { codeToSeed, seedToCode, isBankSeed, QUIZ_BANK_V1 } from './rng';

/**
 * SÉANCE DE GROUPE — sans serveur
 *
 * SECUR-QUIZ est un site statique : aucune donnée ne part vers un serveur.
 * La comparaison entre participants repose donc sur deux codes :
 *
 * 1. Le CODE DE SÉANCE, projeté par le formateur : mode, niveau et graine.
 *    Tous les participants jouent exactement le même tirage — même cas,
 *    mêmes questions, même ordre des propositions. Sans cela, comparer des
 *    scores n'aurait aucun sens.
 *
 * 2. Le CODE DE RÉSULTAT, affiché au participant en fin de session : pseudo,
 *    réussite question par question, durée. Le formateur colle les codes
 *    reçus dans son tableau comparatif.
 *
 * Le caractère de contrôle et la somme de contrôle détectent une faute de
 * frappe. Ils ne sont PAS une signature : un participant déterminé peut
 * fabriquer un code. Pour un entraînement entre pairs, c'est assumé ; pour
 * une évaluation certificative, ce dispositif ne convient pas.
 */

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const B = ALPHABET.length;

const MODES: readonly Mode[] = ['ias3', 'catastrophe'];
const LEVELS: readonly Level[] = ['secouriste', 'sante'];

export interface Seance {
  mode: Mode;
  level: Level;
  seed: number;
  /**
   * Conditions communes à tous les participants (chronomètre compris).
   * Absente des codes créés avant son ajout : Découverte.
   */
  difficulty?: Difficulty;
}

/**
 * En-tête (premier caractère du code de séance, deuxième octet du code de
 * résultat) : mode × 2 + niveau + 4 × difficulté, soit 0 à 11. Les codes
 * antérieurs (0 à 3) restent valides et se lisent en Découverte.
 */
function header(s: Seance): number {
  return (
    MODES.indexOf(s.mode) * 2 +
    LEVELS.indexOf(s.level) +
    4 * DIFFICULTIES.indexOf(s.difficulty ?? 'decouverte') +
    (isBankSeed(s.seed) ? 4 * DIFFICULTIES.length : 0)
  );
}
function fromHeader(h: number): Omit<Seance, 'seed'> {
  return {
    mode: MODES[Math.floor((h % 4) / 2)],
    level: LEVELS[h % 2],
    difficulty: DIFFICULTIES[Math.floor((h % (4 * DIFFICULTIES.length)) / 4)],
  };
}
const BANK_HEADER = 4 * DIFFICULTIES.length;
const MAX_HEADER = 2 * BANK_HEADER - 1;

/* ── Code de séance : 9 caractères, ex. « 3P4-K7M-2XQ » ───────────── */

function checkChar(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += (i + 1) * ALPHABET.indexOf(body[i]);
  return ALPHABET[sum % B];
}

const normalize = (code: string) => code.trim().toUpperCase().replace(/[\s-]/g, '');

export function encodeSeance(s: Seance): string {
  const body = ALPHABET[header(s)] + seedToCode(s.seed);
  return body + checkChar(body);
}

export const formatSeance = (code: string) => {
  const c = normalize(code);
  return `${c.slice(0, 3)}-${c.slice(3, 6)}-${c.slice(6)}`;
};

export function decodeSeance(code: string): Seance {
  const c = normalize(code);
  if (c.length !== 9) throw new Error('Code de séance : 9 caractères attendus');
  for (const ch of c) {
    if (!ALPHABET.includes(ch)) throw new Error(`Code de séance : caractère « ${ch} » invalide`);
  }
  if (checkChar(c.slice(0, 8)) !== c[8]) throw new Error('Code de séance : faute de frappe probable');
  const h = ALPHABET.indexOf(c[0]);
  if (h > MAX_HEADER) throw new Error('Code de séance : en-tête inconnu');
  const seed = codeToSeed(c.slice(1, 8));
  if (isBankSeed(seed) !== (h >= BANK_HEADER)) throw new Error('Code de séance : catalogue incohérent');
  return { ...fromHeader(h), seed };
}

/* ── Code de résultat ─────────────────────────────────────────────── */

export interface ParticipantResult {
  seance: Seance;
  /** Empreinte du cas joué : détecte un contenu différent (version de l'application). */
  caseHash: number;
  pseudo: string;
  /** Réussite question par question, dans l'ordre du cas. */
  answers: boolean[];
  durationSec: number;
}

const VERSION = 1;
export const MAX_PSEUDO_BYTES = 24;
const MAX_QUESTIONS = 32;

/** FNV-1a 32 bits, replié selon le besoin. */
function fnv1a(bytes: Iterable<number>): number {
  let h = 0x811c9dc5;
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const caseHash = (caseId: string) => fnv1a(new TextEncoder().encode(caseId)) & 0xffff;

function truncateUtf8(text: string, max: number): Uint8Array {
  const enc = new TextEncoder();
  let s = text.trim().normalize('NFC');
  let bytes = enc.encode(s);
  while (bytes.length > max) {
    s = [...s].slice(0, -1).join('');
    bytes = enc.encode(s);
  }
  return bytes;
}

function toBase31(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = '';
  while (n > 0n) {
    out = ALPHABET[Number(n % BigInt(B))] + out;
    n /= BigInt(B);
  }
  return out;
}

function fromBase31(text: string): Uint8Array {
  let n = 0n;
  for (const ch of text) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error(`Code de résultat : caractère « ${ch} » invalide`);
    n = n * BigInt(B) + BigInt(i);
  }
  const out: number[] = [];
  while (n > 0n) {
    out.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  return Uint8Array.from(out);
}

export function encodeResult(r: ParticipantResult): string {
  if (r.answers.length === 0 || r.answers.length > MAX_QUESTIONS) {
    throw new Error(`Code de résultat : 1 à ${MAX_QUESTIONS} questions`);
  }
  const pseudo = truncateUtf8(r.pseudo, MAX_PSEUDO_BYTES);
  const mask = new Uint8Array(Math.ceil(r.answers.length / 8));
  r.answers.forEach((ok, i) => {
    if (ok) mask[i >> 3] |= 1 << (i & 7);
  });
  const duration = Math.max(0, Math.min(0xffff, Math.round(r.durationSec)));
  const body = [
    VERSION,
    header(r.seance),
    (r.seance.seed >>> 24) & 0xff,
    (r.seance.seed >>> 16) & 0xff,
    (r.seance.seed >>> 8) & 0xff,
    r.seance.seed & 0xff,
    (r.caseHash >>> 8) & 0xff,
    r.caseHash & 0xff,
    r.answers.length,
    ...mask,
    duration >>> 8,
    duration & 0xff,
    pseudo.length,
    ...pseudo,
  ];
  const sum = fnv1a(body) & 0xffff;
  return toBase31(Uint8Array.from([...body, sum >>> 8, sum & 0xff]));
}

/** Groupes de 5 caractères : se lit, se dicte, se recopie sans erreur. */
export const formatResult = (code: string) => normalize(code).match(/.{1,5}/g)?.join(' ') ?? '';

export function decodeResult(code: string): ParticipantResult {
  const c = normalize(code);
  if (c.length < 20) throw new Error('Code de résultat incomplet');
  const bytes = fromBase31(c);
  if (bytes.length < 14) throw new Error('Code de résultat incomplet');
  const body = bytes.slice(0, -2);
  const sum = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
  if ((fnv1a(body) & 0xffff) !== sum) throw new Error('Code de résultat : faute de frappe probable');
  if (body[0] !== VERSION) throw new Error(`Code de résultat : version ${body[0]} inconnue`);
  if (body[1] > MAX_HEADER) throw new Error('Code de résultat : en-tête inconnu');

  const seed = (((body[2] << 24) | (body[3] << 16) | (body[4] << 8) | body[5]) >>> 0) + (body[1] >= BANK_HEADER ? QUIZ_BANK_V1 : 0);
  const count = body[8];
  const maskLen = Math.ceil(count / 8);
  let p = 9;
  const answers = Array.from({ length: count }, (_, i) => (body[p + (i >> 3)] & (1 << (i & 7))) !== 0);
  p += maskLen;
  const durationSec = (body[p] << 8) | body[p + 1];
  p += 2;
  const len = body[p];
  p += 1;
  if (p + len !== body.length) throw new Error('Code de résultat : longueur incohérente');
  return {
    seance: { ...fromHeader(body[1]), seed },
    caseHash: (body[6] << 8) | body[7],
    pseudo: new TextDecoder().decode(body.slice(p, p + len)),
    answers,
    durationSec,
  };
}

/* ── Tableau comparatif ───────────────────────────────────────────── */

export interface RankedParticipant {
  rank: number;
  pseudo: string;
  score: number;
  total: number;
  durationSec: number;
  answers: boolean[];
}

export interface SeanceBoard {
  participants: RankedParticipant[];
  /** Taux de réussite du groupe, question par question. */
  questionSuccess: number[];
  rejected: { code: string; reason: string }[];
}

const samePseudo = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('fr-CH') === b.trim().toLocaleLowerCase('fr-CH');

/**
 * Agrège les codes reçus pour UNE séance.
 *
 * Un code d'une autre séance, d'une autre version du contenu ou mal recopié
 * est écarté avec sa raison, jamais mélangé silencieusement au classement.
 * Un même pseudo envoyé deux fois : le dernier code reçu fait foi.
 *
 * Classement : score décroissant, puis durée croissante ; ex æquo strict =
 * même rang.
 */
export function buildBoard(seanceCode: string, expectedCaseHash: number | null, codes: readonly string[]): SeanceBoard {
  const seance = decodeSeance(seanceCode);
  const rejected: SeanceBoard['rejected'] = [];
  const kept: ParticipantResult[] = [];

  for (const code of codes) {
    if (!normalize(code)) continue;
    let r: ParticipantResult;
    try {
      r = decodeResult(code);
    } catch (e) {
      rejected.push({
        code,
        reason: e instanceof Error ? e.message : 'code illisible',
      });
      continue;
    }
    if (
      r.seance.seed !== seance.seed ||
      r.seance.mode !== seance.mode ||
      r.seance.level !== seance.level ||
      (r.seance.difficulty ?? 'decouverte') !== (seance.difficulty ?? 'decouverte')
    ) {
      rejected.push({ code, reason: `${r.pseudo} : code d'une autre séance` });
      continue;
    }
    if (expectedCaseHash !== null && r.caseHash !== expectedCaseHash) {
      rejected.push({
        code,
        reason: `${r.pseudo} : cas différent (version de l'application ?)`,
      });
      continue;
    }
    const dup = kept.findIndex((k) => samePseudo(k.pseudo, r.pseudo));
    if (dup >= 0) kept.splice(dup, 1);
    kept.push(r);
  }

  const rows = kept
    .map((r) => ({
      pseudo: r.pseudo,
      score: r.answers.filter(Boolean).length,
      total: r.answers.length,
      durationSec: r.durationSec,
      answers: r.answers,
    }))
    .sort((a, b) => b.score - a.score || a.durationSec - b.durationSec || a.pseudo.localeCompare(b.pseudo, 'fr'));

  const participants: RankedParticipant[] = [];
  rows.forEach((row, i) => {
    const prev = participants[i - 1];
    const tie = prev && prev.score === row.score && prev.durationSec === row.durationSec;
    participants.push({ ...row, rank: tie ? prev.rank : i + 1 });
  });

  const width = Math.max(0, ...rows.map((r) => r.total));
  const questionSuccess = Array.from({ length: width }, (_, q) => {
    const answered = rows.filter((r) => q < r.answers.length);
    return answered.length ? answered.filter((r) => r.answers[q]).length / answered.length : 0;
  });

  return { participants, questionSuccess, rejected };
}
