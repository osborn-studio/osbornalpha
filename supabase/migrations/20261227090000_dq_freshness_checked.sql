alter table public.dq_freshness add column if not exists last_checked_at timestamptz;
comment on column public.dq_freshness.status is
  'Value at write time. Readers must recompute from the dataset registry; do not treat as current.';
