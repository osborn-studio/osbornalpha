alter table public.ai_runs
  add column if not exists citation_contract text,
  add column if not exists provenance_summary jsonb,
  add column if not exists origin text not null default 'user' check (origin in ('user', 'eval')),
  add column if not exists eval_set text check (
    (origin = 'eval' and eval_set is not null) or (origin = 'user' and eval_set is null)
  ),
  add column if not exists provider text,
  add column if not exists model text,
  add column if not exists key_source text check (key_source is null or key_source in ('platform', 'byo'));

comment on column public.ai_runs.origin is 'Identifies a user request or an evaluation run.';
comment on column public.ai_runs.eval_set is 'Evaluation dataset name, required only for evaluation runs.';
comment on column public.ai_runs.provider is 'Provider of the last successful model call, or the last attempt if none succeeded.';
comment on column public.ai_runs.model is 'Model used by the recorded provider call.';
comment on column public.ai_runs.key_source is 'Whether the recorded call used a platform key or a user-supplied key.';

create index if not exists ai_runs_origin_created_idx on public.ai_runs (origin, created_at desc);

create table if not exists public.ai_run_steps (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.ai_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  seq integer not null check (seq >= 0),
  kind text not null check (kind in ('system_prompt', 'model_turn', 'tool_call', 'tool_result')),
  name text,
  payload jsonb not null,
  payload_sha256 text not null,
  created_at timestamptz not null default now(),
  unique (run_id, seq)
);

create table if not exists public.ai_run_citations (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.ai_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ordinal integer not null check (ordinal >= 0),
  char_start integer,
  char_end integer,
  number_text text not null,
  class text not null check (class in ('sourced', 'derived', 'live', 'unsourced', 'mismatch')),
  check_result text not null check (check_result in ('ok', 'mismatch', 'unknown_handle', 'unresolved', 'bad_expr', 'unmarked')),
  handle text,
  ref jsonb,
  ref_hash text,
  grade text check (grade is null or grade in ('value', 'file')),
  source_value_text text,
  source_unit text,
  expr text,
  inputs jsonb,
  live_source text,
  live_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  unique (run_id, ordinal)
);

comment on table public.ai_run_steps is 'Ordered prompts, model turns, tool calls and results for a run.';
comment on column public.ai_run_steps.payload_sha256 is 'SHA-256 of the redacted JSON text before truncation.';
comment on table public.ai_run_citations is 'Numeric claims and their source checks in answer order.';

create index if not exists ai_run_steps_user_created_idx on public.ai_run_steps (user_id, created_at desc);
create index if not exists ai_run_steps_created_idx on public.ai_run_steps (created_at);
create index if not exists ai_run_citations_user_created_idx on public.ai_run_citations (user_id, created_at desc);
create index if not exists ai_run_citations_created_idx on public.ai_run_citations (created_at);

alter table public.ai_run_steps enable row level security;
alter table public.ai_run_citations enable row level security;

drop policy if exists "ai_run_steps own select" on public.ai_run_steps;
create policy "ai_run_steps own select" on public.ai_run_steps for select using (auth.uid() = user_id);
drop policy if exists "ai_run_citations own select" on public.ai_run_citations;
create policy "ai_run_citations own select" on public.ai_run_citations for select using (auth.uid() = user_id);

revoke all on public.ai_run_steps, public.ai_run_citations from public, anon, authenticated;
grant select on public.ai_run_steps, public.ai_run_citations to authenticated;
grant select, insert on public.ai_run_steps, public.ai_run_citations to service_role;
