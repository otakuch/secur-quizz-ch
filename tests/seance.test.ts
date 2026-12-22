import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  caseHash,
  decodeResult,
  decodeSeance,
  encodeResult,
  encodeSeance,
  formatResult,
  formatSeance,
  type ParticipantResult,
} from '../src/engine/seance';
import {
  caseHistory,
  completed,
  inProgress,
  loadRecords,
  MAX_COMPLETED,
  saveRecords,
  STORAGE_KEY,
  upsertRecord,
  type SessionRecord,
} from '../src/engine/store';

const seance = {
  mode: 'catastrophe' as const,
  level: 'secouriste' as const,
  seed: 0xdeadbeef,
  difficulty: 'decouverte' as const,
};
const code = encodeSeance(seance);
const hash = caseHash('CAT-03');

const result = (pseudo: string, answers: boolean[], durationSec = 600): ParticipantResult => ({
  seance,
  caseHash: hash,
  pseudo,
  answers,
  durationSec,
});

describe('code de séance', () => {
  it('fait l’aller-retour pour tous les modes, niveaux et difficultés', () => {
    for (const mode of ['ias3', 'catastrophe'] as const) {
      for (const level of ['secouriste', 'sante'] as const) {
        for (const difficulty of ['decouverte', 'confirme', 'expert'] as const) {
          for (const seed of [0, 1, 0xffffffff, 123456789, 0x100000000, 0x1ffffffff]) {
            const s = { mode, level, seed, difficulty };
            expect(decodeSeance(encodeSeance(s))).toEqual(s);
            const r = { seance: s, caseHash: 7, pseudo: 'A', answers: [true], durationSec: 1 };
            expect(decodeResult(encodeResult(r))).toEqual(r);
          }
        }
      }
    }
  });

  it('un code créé avant les difficultés reste valide, en Découverte', () => {
    const legacy = encodeSeance({ mode: 'ias3', level: 'sante', seed: 42 });
    expect(decodeSeance(legacy)).toEqual({ mode: 'ias3', level: 'sante', seed: 42, difficulty: 'decouverte' });
  });

  it('refuse au tableau un code joué dans une autre difficulté', () => {
    const expert = { ...seance, difficulty: 'expert' as const };
    const other = encodeResult({ seance: expert, caseHash: hash, pseudo: 'Zoé', answers: [true], durationSec: 9 });
    const board = buildBoard(code, hash, [other]);
    expect(board.rejected.map((x) => x.reason)).toEqual(['Zoé : code d’une autre séance'.replace('’', "'")]);
  });

  it('se tape avec ou sans tirets, en minuscules', () => {
    expect(decodeSeance(formatSeance(code).toLowerCase())).toEqual(seance);
  });

  it('détecte une faute de frappe sur un caractère', () => {
    const typo = code.slice(0, 4) + (code[4] === '2' ? '3' : '2') + code.slice(5);
    expect(() => decodeSeance(typo)).toThrow(/faute de frappe/);
  });
});

describe('code de résultat', () => {
  it('restitue pseudo, réponses et durée', () => {
    const r = result('Léa Müller', [true, false, true, true, false, true, true, true, false, true, true, true, true, false, true], 734);
    expect(decodeResult(encodeResult(r))).toEqual(r);
  });

  it('reste court et lisible (groupes de 5)', () => {
    const c = encodeResult(result('Équipe B', Array(15).fill(true)));
    expect(c.length).toBeLessThan(60);
    expect(formatResult(c)).toMatch(/^([2-9A-Z]{1,5} )*[2-9A-Z]{1,5}$/);
    expect(decodeResult(formatResult(c).toLowerCase()).pseudo).toBe('Équipe B');
  });

  it('tronque un pseudo trop long sans couper un caractère accentué', () => {
    const r = decodeResult(encodeResult(result('é'.repeat(40), [true])));
    expect(new TextEncoder().encode(r.pseudo).length).toBeLessThanOrEqual(24);
    expect(r.pseudo).toBe('é'.repeat(12));
  });

  it('refuse un code mal recopié', () => {
    const c = encodeResult(result('Noé', [true, true, false]));
    const typo = c.slice(0, 10) + (c[10] === '2' ? '3' : '2') + c.slice(11);
    expect(() => decodeResult(typo)).toThrow();
  });
});

describe('tableau de séance', () => {
  it('classe par score puis par durée, ex æquo au même rang', () => {
    const codes = [
      encodeResult(result('Ana', [true, true, false], 300)),
      encodeResult(result('Ben', [true, true, true], 500)),
      encodeResult(result('Cléo', [true, true, false], 300)),
      encodeResult(result('Dan', [true, true, false], 200)),
    ];
    const board = buildBoard(code, hash, codes);
    expect(board.participants.map((p) => [p.rank, p.pseudo])).toEqual([
      [1, 'Ben'],
      [2, 'Dan'],
      [3, 'Ana'],
      [3, 'Cléo'],
    ]);
    expect(board.questionSuccess).toEqual([1, 1, 0.25]);
  });

  it('écarte, avec sa raison, un code d’une autre séance ou d’un autre cas', () => {
    const other = encodeResult({ ...result('Eva', [true]), seance: { ...seance, seed: 42 } });
    const otherCase = encodeResult({ ...result('Fred', [true]), caseHash: caseHash('CAT-04') });
    const board = buildBoard(code, hash, [other, otherCase, 'XXXXX', '']);
    expect(board.participants).toHaveLength(0);
    expect(board.rejected.map((r) => r.reason)).toEqual([
      expect.stringMatching(/autre séance/),
      expect.stringMatching(/cas différent/),
      expect.stringMatching(/./),
    ]);
  });

  it('garde le dernier code reçu pour un même pseudo', () => {
    const board = buildBoard(code, hash, [
      encodeResult(result('Gil', [false, false])),
      encodeResult(result('gil ', [true, true])),
    ]);
    expect(board.participants).toHaveLength(1);
    expect(board.participants[0].score).toBe(2);
  });
});

/* ── Sessions persistées ─────────────────────────────────────────── */

const record = (id: string, finished: boolean, updatedAt: number, caseId = 'IAS3-01'): SessionRecord => ({
  id,
  level: 'secouriste',
  caseTitle: caseId,
  total: 5,
  seance: null,
  updatedAt,
  state: {
    mode: 'ias3',
    seed: 1,
    caseId,
    questionIndex: 0,
    answers: [],
    history: [caseId],
    startedAt: updatedAt,
    finishedAt: finished ? updatedAt : null,
  },
});

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

describe('sessions persistées', () => {
  it('conserve plusieurs sessions en cours et l’historique, le plus récent d’abord', () => {
    let rs: SessionRecord[] = [];
    rs = upsertRecord(rs, record('a', false, 1));
    rs = upsertRecord(rs, record('b', true, 2));
    rs = upsertRecord(rs, record('c', false, 3));
    expect(inProgress(rs).map((r) => r.id)).toEqual(['c', 'a']);
    expect(completed(rs).map((r) => r.id)).toEqual(['b']);
  });

  it('borne l’historique sans jamais perdre une session en cours', () => {
    let rs: SessionRecord[] = [record('en-cours', false, 0)];
    for (let i = 1; i <= MAX_COMPLETED + 10; i++) rs = upsertRecord(rs, record(`f${i}`, true, i));
    expect(completed(rs)).toHaveLength(MAX_COMPLETED);
    expect(rs.some((r) => r.id === 'en-cours')).toBe(true);
    expect(rs.some((r) => r.id === 'f1')).toBe(false);
  });

  it('survit à un stockage corrompu ou partiellement illisible', () => {
    const s = memoryStorage();
    s.setItem(STORAGE_KEY, '{pas du json');
    expect(loadRecords(s)).toEqual([]);
    s.setItem(STORAGE_KEY, JSON.stringify([record('ok', false, 1), { id: 3 }, null]));
    expect(loadRecords(s).map((r) => r.id)).toEqual(['ok']);
  });

  it('fait l’aller-retour par le stockage', () => {
    const s = memoryStorage();
    const rs = [record('x', true, 5)];
    expect(saveRecords(rs, s)).toBe(true);
    expect(loadRecords(s)).toEqual(rs);
  });

  it('la rotation des cas ignore les séances imposées', () => {
    const rs = [record('a', true, 1, 'IAS3-01'), { ...record('b', true, 2, 'IAS3-02'), seance: { code: 'x', pseudo: 'p' } }];
    expect(caseHistory(rs, 'ias3')).toEqual(['IAS3-01']);
  });
});
