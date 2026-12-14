-- 判断记录每日存证 / Daily judgment ledger. Hashes are computed by the application.
create table if not exists public.judgment_ledger_digests (
  day               date primary key,
  seq               integer not null unique,
  n_judgments       integer not null,
  n_settlements     integer not null,
  leaves_sha256     text not null check (leaves_sha256 ~ '^[0-9a-f]{64}$'),
  prev_digest       text not null check (prev_digest ~ '^[0-9a-f]{64}$'),
  digest            text not null unique check (digest ~ '^[0-9a-f]{64}$'),
  algorithm_version text not null,
  code_version      text not null,
  created_at        timestamptz not null default now()
);

create table if not exists public.judgment_ledger_leaves (
  day        date not null references public.judgment_ledger_digests(day) on delete restrict,
  kind       text not null check (kind in ('j','s')),
  row_id     uuid not null,
  row_sha256 text not null check (row_sha256 ~ '^[0-9a-f]{64}$'),
  primary key (kind, row_id)
);
create index if not exists judgment_ledger_leaves_day_idx on public.judgment_ledger_leaves(day);

do $$
declare t text;
begin
  foreach t in array array['judgment_ledger_digests','judgment_ledger_leaves'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_append_only', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.judgments_append_only()', t || '_append_only', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_truncate', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function public.judgments_append_only()', t || '_no_truncate', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to anon, authenticated, service_role', t);
    execute format('drop policy if exists %I on public.%I', t || ' public read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated, service_role using (true)', t || ' public read', t);
  end loop;
end $$;

-- Invoker rights preserve F4 visibility. Keep the payload allowlists in sync with ledger.ts.
create or replace function public.judgment_ledger_rows(p_day date)
returns table(kind text, row_id uuid, day date, payload jsonb)
language sql stable security invoker set search_path = '' as $$
  select 'j'::text, j.judgment_id, p_day,
    jsonb_build_object(
      'judgment_id', j.judgment_id,
      'subject_type', j.subject_type,
      'subject_key', j.subject_key,
      'judgment_type', j.judgment_type,
      'methodology_id', j.methodology_id,
      'methodology_version', j.methodology_version,
      'kind', j.kind,
      'as_of', to_char(j.as_of, 'YYYY-MM-DD'),
      'registered_at', to_char(j.registered_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'retrospective', j.retrospective,
      'inputs_hash', j.inputs_hash,
      'abstained', j.abstained,
      'abstain_reason', j.abstain_reason,
      'claim', j.claim,
      'condition', j.condition,
      'horizon', j.horizon,
      'target', j.target,
      'label_policy', j.label_policy,
      'settle_after', to_char(j.settle_after at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'settle_by', to_char(j.settle_by at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    )
  from public.judgments j where (j.registered_at at time zone 'UTC')::date = p_day
  union all
  select 's'::text, s.settlement_id, p_day,
    jsonb_build_object(
      'settlement_id', s.settlement_id,
      'judgment_id', s.judgment_id,
      'seq', s.seq,
      'kind', s.kind,
      'outcome', s.outcome,
      'realized', s.realized,
      'evidence', s.evidence,
      'resolver', s.resolver,
      'resolver_version', s.resolver_version,
      'reason', s.reason,
      'settled_at', to_char(s.settled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    )
  from public.judgment_settlements s where (s.settled_at at time zone 'UTC')::date = p_day
$$;
revoke execute on function public.judgment_ledger_rows(date) from public, anon, authenticated, service_role;
grant execute on function public.judgment_ledger_rows(date) to anon, authenticated, service_role;

create or replace function public.append_ledger_digest(
  p_day date, p_seq integer, p_n_judgments integer, p_n_settlements integer, p_leaves_sha256 text,
  p_prev_digest text, p_digest text, p_algorithm_version text, p_code_version text, p_leaves jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_last public.judgment_ledger_digests;
  v_expected date;
begin
  perform pg_advisory_xact_lock(20261221090000);
  if p_day is null or p_day >= (now() at time zone 'UTC')::date then
    raise exception 'ledger_day_not_closed' using errcode = '23514';
  end if;
  select d.* into v_last from public.judgment_ledger_digests d order by d.day desc limit 1;
  if found then
    v_expected := v_last.day + 1;
  else
    select (min(j.registered_at) at time zone 'UTC')::date into v_expected from public.judgments j;
  end if;
  if p_day is distinct from v_expected then
    raise exception 'ledger_gap' using errcode = '23514';
  end if;
  if p_seq is distinct from coalesce(v_last.seq, 0) + 1 then
    raise exception 'ledger_seq' using errcode = '23514';
  end if;
  if p_prev_digest is distinct from coalesce(v_last.digest, repeat('0', 64)) then
    raise exception 'ledger_prev_mismatch' using errcode = '23514';
  end if;

  if jsonb_typeof(p_leaves) is distinct from 'array' then
    raise exception 'ledger_leaves_mismatch' using errcode = '23514';
  end if;
  -- Match canonical UUID text before casting. Grouping catches duplicate leaves even if
  -- the caller substituted a duplicate for another row and kept the counts unchanged.
  if exists (
    with supplied as (
      select l->>'kind' as kind, l->>'row_id' as row_id, count(*) as copies,
             bool_and(coalesce(l->>'row_sha256','') ~ '^[0-9a-f]{64}$') as valid_hash
      from jsonb_array_elements(p_leaves) l group by 1, 2
    ), expected as (
      select r.kind, r.row_id::text as row_id from public.judgment_ledger_rows(p_day) r
    )
    select 1 from expected e full join supplied s using (kind, row_id)
    having count(*) filter (where e.kind = 'j') is distinct from p_n_judgments
        or count(*) filter (where e.kind = 's') is distinct from p_n_settlements
        or bool_or(e.row_id is null or s.row_id is null or s.copies <> 1 or not s.valid_hash)
  ) then
    raise exception 'ledger_leaves_mismatch' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.judgments j
    where (j.registered_at at time zone 'UTC')::date < p_day
      and not exists (select 1 from public.judgment_ledger_leaves l where l.kind = 'j' and l.row_id = j.judgment_id)
  ) or exists (
    select 1 from public.judgment_settlements s
    where (s.settled_at at time zone 'UTC')::date < p_day
      and not exists (select 1 from public.judgment_ledger_leaves l where l.kind = 's' and l.row_id = s.settlement_id)
  ) then
    raise exception 'unanchored_rows' using errcode = '23514';
  end if;

  insert into public.judgment_ledger_digests
    (day, seq, n_judgments, n_settlements, leaves_sha256, prev_digest, digest, algorithm_version, code_version)
  values (p_day, p_seq, p_n_judgments, p_n_settlements, p_leaves_sha256, p_prev_digest, p_digest, p_algorithm_version, p_code_version);
  insert into public.judgment_ledger_leaves(day, kind, row_id, row_sha256)
  select p_day, l.kind, l.row_id, l.row_sha256
  from jsonb_to_recordset(p_leaves) as l(kind text, row_id uuid, row_sha256 text);
  return jsonb_build_object('status', 'inserted');
end $$;
revoke execute on function public.append_ledger_digest(date,integer,integer,integer,text,text,text,text,text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.append_ledger_digest(date,integer,integer,integer,text,text,text,text,text,jsonb)
  to service_role;

-- F4 records a publishable_changed event only on a transition. Ignore later resyncs.
create or replace function public.track_record_hidden_methods()
returns table(methodology_id text, version text, n_judgments bigint, hidden_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.methodology_id, m.version, count(*), hidden.occurred_at
  from public.judgment_methodologies m
  join lateral (
    select e.occurred_at from public.judgment_methodology_events e
    where e.methodology_id = m.methodology_id and e.version = m.version
      and e.event = 'publishable_changed' and not e.publishable
    order by e.seq desc limit 1
  ) hidden on true
  join public.judgments j on j.methodology_id = m.methodology_id and j.methodology_version = m.version
  where not m.publishable
  group by m.methodology_id, m.version, hidden.occurred_at
$$;
revoke execute on function public.track_record_hidden_methods() from public, anon, authenticated, service_role;
grant execute on function public.track_record_hidden_methods() to anon, authenticated, service_role;
