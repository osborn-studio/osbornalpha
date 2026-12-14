create table if not exists public.source_audience (
  source text primary key,
  audience text not null check (audience in ('public','signed_in','admin'))
);
alter table public.source_audience enable row level security;
revoke all on public.source_audience from public, anon, authenticated, service_role;
grant select on public.source_audience to service_role;
drop policy if exists "source_audience service read" on public.source_audience;
create policy "source_audience service read" on public.source_audience for select to service_role using (true);

insert into public.source_audience (source, audience) values
  ('eastmoney', 'admin'),
  ('sina', 'admin'),
  ('tencent', 'admin'),
  ('twse', 'admin'),
  ('tpex', 'admin'),
  ('eodhd', 'admin'),
  ('datagateway', 'admin'),
  ('datagateway-wind', 'admin'),
  ('tushare', 'admin'),
  ('tushare_stock_basic', 'admin'),
  ('tushare_hk_basic', 'admin'),
  ('tushare:stock_basic', 'admin'),
  ('tushare:index_weight', 'admin'),
  ('tushare:index_member_all', 'admin'),
  ('tushare:daily_basic', 'admin'),
  ('tushare:sw_daily', 'admin'),
  ('gildata', 'admin'),
  ('datamap-mcp', 'admin'),
  ('sec', 'public'),
  ('edgar', 'public'),
  ('sec_submissions', 'public'),
  ('sec:submissions', 'public'),
  ('sec_company_tickers_exchange', 'public'),
  ('cninfo', 'admin'),
  ('cninfo_topsearch', 'admin'),
  ('hkexnews', 'admin'),
  ('openfigi', 'public'),
  ('gleif', 'public'),
  ('hkex', 'admin'),
  ('hkex_list_of_securities', 'admin'),
  ('hkex_isin_hkex', 'admin'),
  ('hkex_isin_other_agencies', 'admin'),
  ('hkex_list_name_match', 'admin'),
  ('nasdaq', 'admin'),
  ('sp-global', 'admin'),
  ('fred', 'admin'),
  ('fred_csv', 'admin'),
  ('akshare', 'admin'),
  ('nbs', 'admin'),
  ('chinabond', 'admin'),
  ('safe', 'admin'),
  ('pboc', 'admin'),
  ('cfets', 'admin'),
  ('federalreserve', 'public'),
  ('opm', 'admin')
on conflict (source) do update set audience = excluded.audience;

-- SET ROLE survives entry into a definer function, whereas current_user changes.
create or replace function public.source_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select current_setting('role') = 'authenticated' and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  )
$$;

create or replace function public.allowed_sources()
returns text[] language sql stable security definer set search_path = '' as $$
  select array(select source from public.source_audience where audience = 'public'
    or (audience = 'signed_in' and current_setting('role') = 'authenticated' and (select auth.uid()) is not null))
$$;

create or replace function public.may_serve_source(p_source text)
returns boolean language sql stable security invoker as $$
  select public.source_is_admin() or coalesce(p_source = any(public.allowed_sources()),false)
$$;
revoke all on function public.source_is_admin(), public.allowed_sources(), public.may_serve_source(text) from public;
grant execute on function public.source_is_admin(), public.allowed_sources(), public.may_serve_source(text) to anon, authenticated;

-- Malformed and absent IDs yield NULL and cannot match a permitted filing.
create or replace function public.source_uuid(p_id text)
returns uuid language sql immutable security invoker as $$
  select case when p_id ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then p_id::uuid end
$$;
revoke all on function public.source_uuid(text) from public, anon, authenticated, service_role;
grant execute on function public.source_uuid(text) to anon, authenticated;

-- Split former TO PUBLIC policies so the service retains unrestricted reads.
drop policy if exists "filings service read" on public.filings;
create policy "filings service read" on public.filings for select to service_role using (true);
drop policy if exists "filings public read" on public.filings;
create policy "filings public read" on public.filings for select to anon, authenticated
  using ((select public.source_is_admin()) or source = any(((select public.allowed_sources()))::text[]));

drop policy if exists "financial_facts public read" on public.financial_facts;
create policy "financial_facts public read" on public.financial_facts for select to anon, authenticated
  using (status = 'ok' and exists (
    select 1 from public.filings g where g.filing_id = financial_facts.filing_id
  ));

drop policy if exists "financial_metrics service read" on public.financial_metrics;
create policy "financial_metrics service read" on public.financial_metrics for select to service_role using (true);
drop policy if exists "financial_metrics public read" on public.financial_metrics;
create policy "financial_metrics public read" on public.financial_metrics for select to anon, authenticated
  using ((select public.source_is_admin()) or (
    jsonb_array_length(inputs) > 0 and not exists (
      select 1 from jsonb_array_elements(inputs) i
      where (public.source_uuid(i->>'filing_id') in (select filing_id from public.filings)) is not true
    )
  ));

drop policy if exists "macro_series service read" on public.macro_series;
create policy "macro_series service read" on public.macro_series for select to service_role using (true);
drop policy if exists "macro_series public read" on public.macro_series;
create policy "macro_series public read" on public.macro_series for select to anon, authenticated
  using ((select public.source_is_admin()) or source->>'adapter' = any(((select public.allowed_sources()))::text[]));

drop policy if exists "macro_evidence_objects service read" on public.macro_evidence_objects;
create policy "macro_evidence_objects service read" on public.macro_evidence_objects for select to service_role using (true);
drop policy if exists "macro_evidence_objects public read" on public.macro_evidence_objects;
create policy "macro_evidence_objects public read" on public.macro_evidence_objects for select to anon, authenticated
  using ((select public.source_is_admin()) or adapter = any(((select public.allowed_sources()))::text[]));

drop policy if exists "macro_retrievals service read" on public.macro_retrievals;
create policy "macro_retrievals service read" on public.macro_retrievals for select to service_role using (true);
drop policy if exists "macro_retrievals public read" on public.macro_retrievals;
create policy "macro_retrievals public read" on public.macro_retrievals for select to anon, authenticated
  using (exists (select 1 from public.macro_evidence_objects e where e.sha256 = macro_retrievals.sha256));

-- These set functions run outside recursive RLS. Keep them out of the API schema.
create schema if not exists source_policy;
revoke all on schema source_policy from public;
grant usage on schema source_policy to anon, authenticated;

create or replace function source_policy.eligible_batches()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select batch_id from public.ingest_batches where status in ('success','partial')
$$;

-- Only derived rows need a walk. Expand the graph once per statement, deduplicating
-- shared paths per root and depth. Match the publication depth limit (8). Missing
-- nodes, cycles and paths beyond the limit invalidate the entire root.
create or replace function source_policy.visible_observations()
returns setof uuid language sql stable security definer set search_path = '' as $$
  with recursive nodes as materialized (
    select o.observation_id id, o.derived_from parents,
      coalesce((s.source->>'adapter') = any(((select public.allowed_sources()))::text[])
        and (case when o.retrieval_id is not null
          then e.adapter = any(((select public.allowed_sources()))::text[])
          else cardinality(o.derived_from)>0 end),false) permitted
    from public.macro_observations o
    join public.macro_series s on s.id=o.series_id
    left join public.macro_retrievals r on r.retrieval_id=o.retrieval_id
    left join public.macro_evidence_objects e on e.sha256=r.sha256
  ), walk(root,id,depth) as (
    select id,unnest(parents),1 from nodes where permitted and parents is not null
    union
    select w.root,unnest(o.derived_from),w.depth+1 from walk w
      join public.macro_observations o on o.observation_id=w.id where w.depth<8
  ), invalid as (
    select w.root from walk w left join nodes n on n.id=w.id
    where n.permitted is not true or (w.depth=8 and n.parents is not null)
  )
  select id from nodes where permitted and id not in (select root from invalid)
$$;
revoke all on function source_policy.eligible_batches(), source_policy.visible_observations() from public;
grant execute on function source_policy.eligible_batches(), source_policy.visible_observations() to anon, authenticated;

drop policy if exists "macro_observations public read" on public.macro_observations;
create policy "macro_observations public read" on public.macro_observations for select to anon, authenticated
  using (status = 'ok' and batch_id in (select source_policy.eligible_batches()) and (
    (select public.source_is_admin()) or observation_id in (select source_policy.visible_observations())
  ));

drop policy if exists "macro_snapshots service read" on public.macro_snapshots;
create policy "macro_snapshots service read" on public.macro_snapshots for select to service_role using (true);
drop policy if exists "macro_snapshots public read" on public.macro_snapshots;
create policy "macro_snapshots public read" on public.macro_snapshots for select to anon, authenticated
  using ((select public.source_is_admin()) or (
    cardinality(observation_ids || history_ids) > 0
    and not exists (
      select 1 from unnest(observation_ids || history_ids) i(id)
      where i.id is null or i.id not in (select source_policy.visible_observations())
    )
  ));

create or replace function public.company_fact_evidence(p_fact_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if coalesce(cardinality(p_fact_ids), 0) > 100 then
    raise exception 'invalid_read' using errcode = '22023', detail = 'at most 100 fact ids per call';
  end if;
  select coalesce(jsonb_object_agg(e.fact_id::text, jsonb_build_object(
      'fact_id', e.fact_id, 'raw_hash', e.raw_hash, 'snapshot_sha256', e.snapshot_sha256, 'snapshot_path', e.snapshot_path,
      'hash_locator', e.hash_locator, 'json_pointer', e.json_pointer, 'field', e.field, 'source', e.source, 'api', e.api, 'url', e.url,
      'params', e.params, 'captured_at', e.captured_at, 'http_status', e.http_status, 'page', e.page, 'index_version', e.index_version,
      'run_id', f.run_id, 'code_version', b.code_version, 'tool_versions', b.tool_versions, 'mapping_version', f.mapping_version)), '{}'::jsonb)
    into v
  from public.company_fact_evidence e
  join public.financial_facts f on f.fact_id = e.fact_id and f.status = 'ok'
  join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
  join public.fact_sync_runs r on r.run_id = f.run_id and r.status = 'published'
  join public.ingest_batches b on b.batch_id = r.batch_id
  where (current_setting('role') = 'service_role' or (select public.source_is_admin())
    or array[e.source,g.source] <@ ((select public.allowed_sources())::text[]))
    and e.fact_id = any(coalesce(p_fact_ids, '{}'::uuid[]));
  return v;
end $$;

-- Cold strategy reads: compact histories for at most 64 series, under the caller's table RLS.
-- Keep this positional projection in sync with strategy/history-rpc.ts. availability_basis is
-- constrained to first_seen on the table and status is filtered to ok, so neither needs transport.
create or replace function public.macro_strategy_histories(
  p_series text[], p_as_of timestamptz, p_from date default null, p_to date default null
) returns json
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
begin
  if p_series is null or cardinality(p_series) = 0 or cardinality(p_series) > 64 then
    raise exception 'invalid_argument' using errcode = '22023';
  end if;

  return (
    select json_agg(result.body)
    from (
      select json_build_object(
        'series_id', requested.series_id,
        -- Count every visible vintage, exactly like the legacy counted table read. A separate
        -- index scan avoids materializing/sorting all raw rows just to obtain this count.
        'raw_count', (
          select count(*) from public.macro_observations o
          where o.series_id = requested.series_id and o.status = 'ok'
            and public.macro_batch_eligible(o.batch_id)
            and o.available_at <= p_as_of
            and (p_from is null or o.period_end >= p_from)
            and (p_to is null or o.period_end <= p_to)
        ),
        'rows', (
          select coalesce(json_agg(json_build_array(
            latest.observation_id, latest.period_end, latest.value_text, latest.version,
            latest.available_at, latest.ingested_at, latest.retrieval_id,
            latest.derived_from, latest.transform
          )), '[]'::json)
          from (
            select distinct on (o.period_end)
              o.observation_id, o.period_end, o.value_text, o.version, o.available_at,
              o.ingested_at, o.retrieval_id, o.derived_from, o.transform
            from public.macro_observations o
            where o.series_id = requested.series_id and o.status = 'ok'
            and public.macro_batch_eligible(o.batch_id)
              and o.available_at <= p_as_of
              and (p_from is null or o.period_end >= p_from)
              and (p_to is null or o.period_end <= p_to)
            order by o.period_end, o.version desc
          ) latest
        )
      ) as body
      from unnest(p_series) with ordinality as requested(series_id, ordinal)
      order by requested.ordinal
    ) result
  );
end;
$$;

revoke execute on function public.macro_strategy_histories(text[],timestamptz,date,date) from public;
grant execute on function public.macro_strategy_histories(text[],timestamptz,date,date) to anon, authenticated, service_role;

alter table public.recommendations add column if not exists price_source text;
alter table public.recommendation_scores add column if not exists price_source text;

notify pgrst, 'reload schema';
