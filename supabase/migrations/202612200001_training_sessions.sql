-- All training records belong to one auth user; no public read or write.
create table if not exists public.training_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null check (length(session_id) between 1 and 96),
  updated_ms bigint not null check (updated_ms >= 0),
  deleted boolean not null default false,
  payload jsonb,
  primary key (user_id, session_id),
  check ((deleted and payload is null) or
    (not deleted and payload is not null and jsonb_typeof(payload) = 'object'
      and payload->>'id' = session_id and (payload->>'updatedAt')::bigint = updated_ms
      and octet_length(payload::text) <= 262144))
);

alter table public.training_sessions enable row level security;
revoke all on public.training_sessions from anon, authenticated;
grant select, insert, update on public.training_sessions to authenticated;

create policy "read own training sessions" on public.training_sessions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own training sessions" on public.training_sessions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own training sessions" on public.training_sessions
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- SECURITY INVOKER: RLS remains active. A stale token for another account
-- cannot write, even if a browser changes accounts during synchronization.
create or replace function public.sync_training_sessions(p_owner uuid, p_rows jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() <> p_owner then
    raise exception 'account mismatch' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 50 then
    raise exception 'invalid batch';
  end if;
  insert into public.training_sessions as current_row
    (user_id, session_id, updated_ms, deleted, payload)
  select p_owner, r.session_id, r.updated_ms, r.deleted, r.payload
  from jsonb_to_recordset(p_rows)
    as r(session_id text, updated_ms bigint, deleted boolean, payload jsonb)
  on conflict (user_id, session_id) do update
    set updated_ms = excluded.updated_ms, deleted = excluded.deleted, payload = excluded.payload
    where excluded.updated_ms > current_row.updated_ms
      or (excluded.updated_ms = current_row.updated_ms and excluded.deleted and not current_row.deleted);
end;
$$;
revoke all on function public.sync_training_sessions(uuid, jsonb) from public, anon;
grant execute on function public.sync_training_sessions(uuid, jsonb) to authenticated;
