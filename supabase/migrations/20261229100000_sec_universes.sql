alter table public.security_universe_memberships
  drop constraint security_universe_memberships_universe_check,
  add constraint security_universe_memberships_universe_check
    check (universe in ('a_stock','a_exchange_fund','a_cb','hk_main','sp500','nasdaq_top500','us_china','csi300','star50','us_sec_listed','us_sec_revenue_top500'));

alter table public.security_sync_runs
  drop constraint security_sync_runs_scope_check,
  add constraint security_sync_runs_scope_check
    check (scope in ('a_stock','a_exchange_fund','a_cb','hk_main','sp500','nasdaq_top500','us_china','us_sec_listed','us_sec_revenue_top500'));

-- Limit after joining the eligible SEC file and selecting one annual observation per issuer.
-- Numeric sorting stays in PostgreSQL. Never compare different reporting currencies.
create or replace function public.sec_revenue_leaders(p_ciks text[], p_as_of date)
returns table(cik text, rank_no bigint)
language sql stable security invoker set search_path = '' as $$
  with latest as (
    select distinct on (i.cik) i.cik, f.value, f.unit
    from public.financial_facts f
    join public.issuers i on i.issuer_id = f.issuer_id
    join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
    join public.fact_sync_runs r on r.run_id = f.run_id and r.status = 'published'
    where i.status = 'active' and i.cik = any(p_ciks)
      and f.market = 'US' and f.concept = 'revenue' and f.duration = '12M'
      and f.status = 'ok' and f.consolidation = 'consolidated'
      and f.period_end <= p_as_of and f.available_date <= p_as_of
      and g.source = 'edgar' and g.origin = 'sec'
      and g.form_type in ('10-K','10-K/A','20-F','20-F/A','40-F')
    order by i.cik, f.period_end desc, f.available_date desc,
      (f.unit = 'USD') desc, f.fact_id
  )
  select l.cik, row_number() over (order by l.value desc, l.cik)
  from latest l where l.unit = 'USD'
  order by l.value desc, l.cik limit 500
$$;
revoke all on function public.sec_revenue_leaders(text[], date) from public, anon, authenticated;
grant execute on function public.sec_revenue_leaders(text[], date) to service_role;

-- The existing master has one row per ticker. Preserve displaced restricted rows
-- separately, including colliding aliases and China memberships, before an SEC upsert.
create table if not exists public.security_source_history (
  archived_at timestamptz not null default now(),
  relation_name text not null,
  ticker text not null,
  payload jsonb not null
);
alter table public.security_source_history enable row level security;
revoke all on public.security_source_history from public, anon, authenticated;
grant select on public.security_source_history to authenticated, service_role;
drop policy if exists "admin security history" on public.security_source_history;
create policy "admin security history" on public.security_source_history for select
  to authenticated using ((select public.source_is_admin()));

create or replace function public.archive_replaced_security() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.security_source_history(relation_name,ticker,payload)
    values (tg_table_name,old.ticker,to_jsonb(old));
  if tg_table_name = 'stocks_universe' then
    new.last_price := null;
  end if;
  return new;
end $$;
revoke all on function public.archive_replaced_security() from public, anon, authenticated;
create or replace trigger archive_sec_identity before update of source on public.stocks_universe
  for each row when (new.source = 'sec_company_tickers_exchange' and old.source is distinct from new.source)
  execute function public.archive_replaced_security();
create or replace trigger archive_sec_alias before update of source on public.security_aliases
  for each row when (new.source = 'sec_company_tickers_exchange' and old.source is distinct from new.source)
  execute function public.archive_replaced_security();
create or replace trigger archive_sec_membership before update of source on public.security_universe_memberships
  for each row when (new.source = 'sec_submissions' and old.source is distinct from new.source)
  execute function public.archive_replaced_security();
