import { describe, it, expect } from 'vitest';
import { accountStorage, validConfig } from '../src/engine/account';
import { markDeleted, loadTombstones, sessionRows, mergeRows, rowsToRecords, validRow } from '../src/engine/accountSync';
import { startSession } from '../src/engine/session';
import type { SessionRecord } from '../src/engine/store';

const memory = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};
const record = (id: string, ts: number): SessionRecord => ({
  id, level: 'secouriste', caseTitle: 'Cas fictif', total: 3,
  state: startSession('ias3', 'IAS-001', 42, [], 1, 'decouverte'), seance: null, updatedAt: ts,
});

describe('comptes et historique', () => {
  it('n’accepte que la clé publiable et une URL HTTPS sans identifiants', () => {
    expect(validConfig('https://demo.supabase.co', 'sb_publishable_example_123')).toBe(true);
    expect(validConfig('https://demo.supabase.co', 'sb_secret_no')).toBe(false);
    expect(validConfig('http://demo.supabase.co', 'sb_publishable_example')).toBe(false);
    expect(validConfig('https://user:pass@demo.supabase.co', 'sb_publishable_example')).toBe(false);
  });
  it('isole le stockage invité et les deux comptes', () => {
    const root = memory(), guest = accountStorage(undefined, root), a = accountStorage('a', root), b = accountStorage('b', root);
    guest.setItem('sq_level', 'secouriste'); a.setItem('sq_level', 'sante');
    expect(guest.getItem('sq_level')).toBe('secouriste');
    expect(a.getItem('sq_level')).toBe('sante');
    expect(b.getItem('sq_level')).toBeNull();
    a.setItem('sq_sessions_v1', 'A');
    expect(b.getItem('sq_sessions_v1')).toBeNull();
  });
  it('fusionne les sessions et conserve la mise à jour la plus récente', () => {
    const local = sessionRows([record('a', 100), record('b', 200)], {});
    const remote = sessionRows([record('a', 300), record('c', 250)], {});
    expect(rowsToRecords(mergeRows(local, remote)).map(r => [r.id, r.updatedAt])).toEqual([['a',300],['c',250],['b',200]]);
  });
  it('une suppression gagne à date égale et ne ressuscite pas', () => {
    const storage = accountStorage('a', memory());
    markDeleted(storage, 'a', 100);
    const deleted = sessionRows([], loadTombstones(storage));
    const local = sessionRows([record('a', 100)], {});
    expect(rowsToRecords(mergeRows(local, deleted))).toEqual([]);
    expect(rowsToRecords(mergeRows(deleted, local))).toEqual([]);
  });
  it('rejette une ligne distante incohérente', () => {
    expect(validRow({ session_id: 'a', updated_ms: 10, deleted: false, payload: record('b', 10) })).toBe(false);
    expect(validRow({ session_id: 'a', updated_ms: 10, deleted: true, payload: record('a', 10) })).toBe(false);
  });
});
