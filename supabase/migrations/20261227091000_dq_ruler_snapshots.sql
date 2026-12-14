create table if not exists public.dq_ruler_snapshots (
  snapshot_date date not null,
  ruler text not null check (ruler in ('gold','dual_source','provenance','calibration','freshness','quarantine')),
  status text not null check (status in ('pass','fail','unmeasured','stale')),
  value numeric,
  numerator bigint,
  denominator bigint,
  detail jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  code_version text,
  primary key (snapshot_date, ruler)
);
alter table public.dq_ruler_snapshots enable row level security;
revoke all on public.dq_ruler_snapshots from anon, authenticated;
