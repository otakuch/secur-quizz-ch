import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { authClient, type AccountStorage } from './account';
import { isRecord, prune, type SessionRecord } from './store';

export type SyncStatus = 'guest' | 'pending' | 'synced' | 'offline' | 'error';
export type SyncRow = { session_id: string; updated_ms: number; deleted: boolean; payload: SessionRecord | null };
const TOMBSTONES = 'sq_deleted_sessions_v1';

export function loadTombstones(storage: AccountStorage): Record<string, number> {
  try {
    const data: unknown = JSON.parse(storage.getItem(TOMBSTONES) ?? '{}');
    return data && typeof data === 'object' && !Array.isArray(data)
      ? Object.fromEntries(Object.entries(data).filter(([id, ts]) => !!id && Number.isSafeInteger(ts) && ts >= 0))
      : {};
  } catch { return {}; }
}

export function markDeleted(storage: AccountStorage, id: string, now = Date.now()) {
  const tombstones = loadTombstones(storage);
  storage.setItem(TOMBSTONES, JSON.stringify({ ...tombstones, [id]: Math.max(now, tombstones[id] ?? 0) }));
}

export function sessionRows(records: readonly SessionRecord[], tombstones: Record<string, number>): SyncRow[] {
  return [
    ...records.map(r => ({ session_id: r.id, updated_ms: r.updatedAt, deleted: false, payload: r })),
    ...Object.entries(tombstones).map(([id, ts]) => ({ session_id: id, updated_ms: ts, deleted: true, payload: null })),
  ];
}

export function validRow(x: unknown): x is SyncRow {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<SyncRow>;
  return typeof r.session_id === 'string' && typeof r.updated_ms === 'number' &&
    Number.isSafeInteger(r.updated_ms) && r.updated_ms >= 0 && typeof r.deleted === 'boolean' &&
    (r.deleted ? r.payload === null : isRecord(r.payload) && r.payload.id === r.session_id && r.payload.updatedAt === r.updated_ms);
}

/** Newest update wins. At equal dates a deletion wins, so stale devices cannot resurrect a session. */
export function mergeRows(...lists: readonly SyncRow[][]): SyncRow[] {
  const result = new Map<string, SyncRow>();
  for (const row of lists.flat()) {
    if (!validRow(row)) continue;
    const prev = result.get(row.session_id);
    if (!prev || row.updated_ms > prev.updated_ms || (row.updated_ms === prev.updated_ms && row.deleted && !prev.deleted)) {
      result.set(row.session_id, row);
    }
  }
  return [...result.values()].sort((a, b) => b.updated_ms - a.updated_ms || a.session_id.localeCompare(b.session_id));
}
export function rowsToRecords(rows: SyncRow[]): SessionRecord[] {
  return prune(rows.flatMap(r => !r.deleted && r.payload ? [r.payload] : []));
}

export function useAccountSync(
  userId: string | undefined, storage: AccountStorage,
  records: SessionRecord[], setRecords: Dispatch<SetStateAction<SessionRecord[]>>,
) {
  const [status, setStatus] = useState<SyncStatus>(userId ? 'pending' : 'guest');
  const current = useRef(records);
  current.current = records;
  const busy = useRef(false);
  const trigger = useRef<() => void>(() => {});
  useEffect(() => {
    if (!userId || !authClient) return;
    const client = authClient;
    let alive = true;
    const sync = async () => {
      if (!alive || busy.current) return;
      if (!navigator.onLine) { setStatus('offline'); return; }
      busy.current = true;
      setStatus('pending');
      try {
        const remote: SyncRow[] = [];
        for (let from = 0; ; from += 200) {
          const { data, error } = await client.from('training_sessions')
            .select('session_id,updated_ms,deleted,payload').eq('user_id', userId)
            .order('session_id').range(from, from + 199);
          if (error) throw error;
          if (!alive) return;
          if (!data) throw new Error('Empty response');
          if (data.some(row => !validRow(row))) throw new Error('Invalid remote data');
          remote.push(...data as SyncRow[]);
          if (data.length < 200) break;
        }
        const tombstones = loadTombstones(storage);
        const local = sessionRows(current.current, tombstones);
        const merged = mergeRows(local, remote);
        const remoteById = new Map(remote.map(r => [r.session_id, r]));
        const upload = merged.filter(r => {
          const old = remoteById.get(r.session_id);
          return !old || r.updated_ms > old.updated_ms || (r.updated_ms === old.updated_ms && r.deleted && !old.deleted);
        });
        for (let i = 0; i < upload.length; i += 50) {
          if (!alive) return;
          // The database also checks p_owner == auth.uid(), including if the account changes mid-request.
          const { error } = await client.rpc('sync_training_sessions', { p_owner: userId, p_rows: upload.slice(i, i + 50) });
          if (error) throw error;
        }
        if (!alive) return;
        // A decision may have changed during the network request: merge with the latest local state again.
        const finalRows = mergeRows(sessionRows(current.current, loadTombstones(storage)), merged);
        const removed = Object.fromEntries(finalRows.filter(r => r.deleted).map(r => [r.session_id, r.updated_ms]));
        storage.setItem(TOMBSTONES, JSON.stringify(removed));
        setRecords(old => {
          const next = rowsToRecords(mergeRows(sessionRows(old, removed), finalRows));
          return JSON.stringify(old) === JSON.stringify(next) ? old : next;
        });
        setStatus('synced');
      } catch {
        if (alive) setStatus(navigator.onLine ? 'error' : 'offline');
      } finally { busy.current = false; }
    };
    trigger.current = sync;
    void sync();
    const online = () => { void sync(); };
    const offline = () => setStatus('offline');
    const period = window.setInterval(online, 30000);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', online);
    return () => {
      alive = false;
      trigger.current = () => {};
      window.clearInterval(period);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', online);
    };
  }, [userId, storage, setRecords]);
  useEffect(() => {
    if (!userId) return;
    const timer = window.setTimeout(() => trigger.current(), 650);
    return () => window.clearTimeout(timer);
  }, [userId, records]);
  return { status, retry: () => trigger.current() };
}
