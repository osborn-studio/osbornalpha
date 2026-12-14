-- Keep validation, supersession and the common activation stamp in one transaction.
create or replace function public.industry_rows_frozen() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
declare v_status text; v_activated timestamptz; v_found boolean := false;
begin
  if tg_table_name = 'industry_metrics' then
    select r.status, r.activated_at, true into v_status, v_activated, v_found from public.industry_metric_runs r where r.run_id = old.run_id;
  else
    select r.status, r.activated_at, true into v_status, v_activated, v_found from public.industry_valuation_runs r where r.run_id = old.run_id;
  end if;
  if tg_op = 'DELETE' then
    if v_found is not true or v_status in ('superseded','failed') then return old; end if;
    raise exception 'append_only: % rows of a % run cannot be deleted', tg_table_name, v_status using errcode = '23514';
  end if;
  if v_status = 'building' then return new; end if;
  -- Avoid four JSON conversions per metric during activation. Compare every stored
  -- input except updated_at; generated value_text is not available in BEFORE UPDATE.
  if tg_table_name = 'industry_metrics' then
    if v_status = 'active' and old.updated_at is null and new.updated_at = v_activated
       and (new.run_id, new.code, new.metric, new.period_start, new.period_end, new.duration, new.status,
            new.missing_reason, new.value, new.unit, new.n_members, new.n_with_data, new.n_unresolved, new.manifest_hash)
           is not distinct from
           (old.run_id, old.code, old.metric, old.period_start, old.period_end, old.duration, old.status,
            old.missing_reason, old.value, old.unit, old.n_members, old.n_with_data, old.n_unresolved, old.manifest_hash) then
      return new;
    end if;
  elsif v_status = 'active' and tg_table_name <> 'industry_valuation_pairs'
     and (to_jsonb(new) - 'updated_at' - 'value_text' - 'mcap_coverage_text') = (to_jsonb(old) - 'updated_at' - 'value_text' - 'mcap_coverage_text')
     and (to_jsonb(old) ->> 'updated_at') is null and (to_jsonb(new) ->> 'updated_at')::timestamptz = v_activated then
    return new;
  end if;
  raise exception 'append_only: % rows are frozen once the run is % (only activation stamps updated_at)', tg_table_name, coalesce(v_status, 'missing') using errcode = '23514';
end $$;

create or replace function public.activate_industry_metric_run(p_run uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare r public.industry_metric_runs; a public.industry_metric_runs; v_t timestamptz;
begin
  select * into r from public.industry_metric_runs where run_id = p_run;
  if not found then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtext('industry-run:aggregate:' || r.scheme || ':' || r.version || ':' || r.level));
  r := public.industry_metric_run_lock(p_run);
  if r.status <> 'building' then raise exception 'run_not_building' using errcode = 'P0001'; end if;
  if r.expected_grid ->> 'membership_on' is not null then
    if (r.expected_grid ->> 'membership_on')::date > r.facts_as_of or r.history_class <> 'reconstruction' or r.scheme <> 'sic' then
      raise exception 'invalid_membership_basis' using errcode = 'P0001';
    end if;
  end if;
  if r.expected_grid ->> 'cell_rule' = 'fiscal_year_bucket/1' and r.expected_grid ->> 'membership_on' is null then
    raise exception 'invalid_membership_basis' using errcode = 'P0001';
  end if;
  if r.expected_grid ->> 'cell_rule' is null then
  if exists (
    select 1
    from jsonb_array_elements_text(coalesce(r.expected_grid -> 'codes', '[]'::jsonb)) c(code)
    cross join jsonb_array_elements_text(coalesce(r.expected_grid -> 'period_ends', '[]'::jsonb)) p(period_end)
    cross join jsonb_array_elements_text(coalesce(r.expected_grid -> 'metrics', '[]'::jsonb)) m(metric)
    join (values ('revenue_sum','3M',false),('revenue_sum','12M',true),('net_income_parent_sum','3M',false),('net_income_parent_sum','12M',true),
                 ('gross_margin','12M',true),('roe','TTM',false),('revenue_yoy','3M',false),('revenue_yoy','12M',true),
                 ('net_income_yoy','3M',false),('net_income_yoy','12M',true),('member_count','INSTANT',false)) s(metric, duration, dec_only)
      on s.metric = m.metric
    where (not s.dec_only or to_char(p.period_end::date, 'MM-DD') = '12-31')
      and not exists (select 1 from public.industry_metrics x where x.run_id = p_run and x.code = c.code and x.metric = m.metric
                        and x.duration = s.duration and x.period_end = p.period_end::date)) then
    raise exception 'incomplete_run' using errcode = 'P0001';
  end if;
  elsif r.expected_grid ->> 'cell_rule' = 'fiscal_year_bucket/1' then
    -- Compare the grid in one pass; period_start is deliberately not a bucket key.
    if exists (
      select c.code, m.metric, case when m.metric = 'member_count' then 'INSTANT' else '12M' end, p.period_end::date
      from jsonb_array_elements_text(coalesce(r.expected_grid -> 'codes', '[]'::jsonb)) c(code)
      cross join jsonb_array_elements_text(coalesce(r.expected_grid -> 'period_ends', '[]'::jsonb)) p(period_end)
      cross join jsonb_array_elements_text(coalesce(r.expected_grid -> 'metrics', '[]'::jsonb)) m(metric)
      except
      select code, metric, duration, period_end from public.industry_metrics where run_id = p_run) then
      raise exception 'incomplete_run' using errcode = 'P0001';
    end if;
  else
    raise exception 'invalid_cell_rule' using errcode = 'P0001';
  end if;
  -- Batch by industry: resolve each snapshot once, including codes with no members.
  -- Compare sorted UUID sets (the dependency PK excludes duplicates) and reject orphan cells.
  if r.expected_grid ->> 'cell_rule' = 'fiscal_year_bucket/1' then
    if exists (
      with cells as materialized (
        select code, code || ':' || to_char(period_end,'YYYY-MM-DD') as cell_key, max(n_members) as n
        from public.industry_metrics where run_id = p_run group by code, period_end
      ), members as materialized (
        select c.code, array(select issuer_id from public.industry_candidate_members(
          r.scheme, r.version, r.level, c.code, (r.expected_grid ->> 'membership_on')::date, r.facts_as_of
        ) w(issuer_id) order by issuer_id) as ids from (select distinct code from cells) c
      ), have as (
        select cell_key, array_agg(issuer_id order by issuer_id) as ids
        from public.industry_run_dependencies where run_kind = 'aggregate' and run_id = p_run group by cell_key
      )
      select 1 from cells c join members m using(code) full join have h using(cell_key)
      where c.code is null or c.n <> cardinality(m.ids) or m.ids <> coalesce(h.ids, '{}'::uuid[])) then
      raise exception 'dependencies_incomplete' using errcode = 'P0001';
    end if;
  else
    -- dependency set equality (Codex review P1): per cell the dependency issuers equal the candidate members (ok memberships
    -- that are members on period_end as known by facts_as_of), in both directions; no dependency of a cell without rows
    if exists (
      select 1 from (select code, period_end, max(n_members) n from public.industry_metrics where run_id = p_run group by code, period_end) g
      where g.n <> (select count(*) from public.industry_run_dependencies d where d.run_kind = 'aggregate' and d.run_id = p_run
                    and d.cell_key = g.code || ':' || to_char(g.period_end, 'YYYY-MM-DD'))) then
      raise exception 'dependencies_incomplete' using errcode = 'P0001';
    end if;
    if exists (
      with cells as (select distinct code, period_end from public.industry_metrics where run_id = p_run),
      want as (select c.code || ':' || to_char(c.period_end, 'YYYY-MM-DD') as cell_key, w.issuer_id
               from cells c cross join lateral public.industry_candidate_members(r.scheme, r.version, r.level, c.code, coalesce((r.expected_grid ->> 'membership_on')::date, c.period_end), r.facts_as_of) as w(issuer_id)),
      have as (select d.cell_key, d.issuer_id from public.industry_run_dependencies d where d.run_kind = 'aggregate' and d.run_id = p_run)
      select 1 from ((select * from want except select * from have) union all (select * from have except select * from want)) diff) then
      raise exception 'dependencies_incomplete' using errcode = 'P0001';
    end if;
  end if;
  select * into a from public.industry_metric_runs where scheme = r.scheme and version = r.version and level = r.level and status = 'active' for update;
  if found then
    if r.generation <= a.generation or r.facts_as_of < a.facts_as_of then raise exception 'obsolete_run' using errcode = 'P0001'; end if;
    if exists (select 1 from public.industry_run_dependencies o join public.industry_run_dependencies n
                 on n.run_kind = 'aggregate' and n.run_id = p_run and n.cell_key = o.cell_key and n.issuer_id = o.issuer_id
               where o.run_kind = 'aggregate' and o.run_id = a.run_id and n.state_rev < o.state_rev) then
      raise exception 'dependency_regression' using errcode = 'P0001';
    end if;
    update public.industry_metric_runs set status = 'superseded' where run_id = a.run_id;
  end if;
  v_t := clock_timestamp();
  update public.industry_metric_runs set status = 'active', activated_at = v_t where run_id = p_run;
  update public.industry_metrics set updated_at = v_t where run_id = p_run;
  return jsonb_build_object('activated_at', v_t);
end $$;
revoke execute on function public.activate_industry_metric_run(uuid) from public, anon, authenticated;
grant execute on function public.activate_industry_metric_run(uuid) to service_role;
