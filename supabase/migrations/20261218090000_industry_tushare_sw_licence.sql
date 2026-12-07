-- Separate public Tushare Shenwan reads from the signed-in Gildata pages.
insert into public.industry_dataset_licenses(dataset_key,status,decided_by,note)
values ('tushare:sw2021:2021','internal','migration:20261218090000','Tushare Shenwan redistribution pending')
on conflict (dataset_key) do nothing;

create or replace function public.industry_scheme_read_key(p_scheme text, p_version text)
returns text language sql immutable set search_path = pg_catalog, public as $$
  select case when p_scheme = 'sw2021' then 'tushare:sw2021:' || p_version else 'scheme:' || p_scheme || ':' || p_version end
$$;
revoke execute on function public.industry_scheme_read_key(text,text) from public, anon, authenticated, service_role;
grant execute on function public.industry_scheme_read_key(text,text) to anon, authenticated, service_role;

create or replace function public.industry_metric_run_visible(p_run uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((select r.status = 'active' and public.industry_dataset_is_public(public.industry_scheme_read_key(r.scheme, r.version))
                   from public.industry_metric_runs r where r.run_id = p_run), false)
$$;
revoke execute on function public.industry_metric_run_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function public.industry_metric_run_visible(uuid) to anon, authenticated, service_role;

create or replace function public.industry_valuation_run_visible(p_run uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((select r.status = 'active' and public.industry_dataset_is_public(public.industry_scheme_read_key(r.scheme, r.version))
                   from public.industry_valuation_runs r where r.run_id = p_run), false)
$$;
revoke execute on function public.industry_valuation_run_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function public.industry_valuation_run_visible(uuid) to anon, authenticated, service_role;

drop policy if exists "industry_classifications licensed read" on public.industry_classifications;
create policy "industry_classifications licensed read" on public.industry_classifications for select to anon, authenticated
  using (public.industry_dataset_is_public(public.industry_scheme_read_key(scheme, version)));

drop policy if exists "issuer_industry_memberships licensed read" on public.issuer_industry_memberships;
create policy "issuer_industry_memberships licensed read" on public.issuer_industry_memberships for select to anon, authenticated
  using (status = 'ok' and public.industry_dataset_is_public(public.industry_scheme_read_key(scheme, version)));

drop policy if exists "industry_metric_runs licensed read" on public.industry_metric_runs;
create policy "industry_metric_runs licensed read" on public.industry_metric_runs for select to anon, authenticated
  using (status = 'active' and public.industry_dataset_is_public(public.industry_scheme_read_key(scheme, version)));

drop policy if exists "industry_valuation_runs licensed read" on public.industry_valuation_runs;
create policy "industry_valuation_runs licensed read" on public.industry_valuation_runs for select to anon, authenticated
  using (status = 'active' and public.industry_dataset_is_public(public.industry_scheme_read_key(scheme, version)));
