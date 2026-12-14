-- US transition and stub periods are disclosures, never sequence or metric inputs.
alter table public.financial_facts drop constraint if exists financial_facts_duration_check,
  add constraint financial_facts_duration_check check (duration in ('3M','6M','9M','12M','INSTANT','NONSTANDARD')) not valid;

alter table public.financial_facts validate constraint financial_facts_duration_check;

-- read_facts delegates to read_facts_lineage. Filter before clashes, ranking and caps.
create or replace function public.read_facts_lineage(
  p_issuers uuid[], p_market text, p_concepts text[], p_as_of date,
  p_from date, p_to date, p_history boolean, p_limit int, p_include_non_ok boolean default false)
returns jsonb language sql stable security invoker set search_path = public as $$
with members as (
  select distinct u.m as issuer_id from unnest(coalesce(p_issuers, '{}'::uuid[])) as u(m) where u.m is not null
), base as (
  select f.fact_id, f.issuer_id, f.market, f.filing_id, f.run_id, f.concept, f.source_concept, f.statement,
         f.period_start, f.period_end, f.duration, f.value, f.value_text, f.unit, f.consolidation, f.available_date,
         f.mapping_gen, f.mapping_version, f.status, f.raw_hash, f.created_at
  from public.financial_facts f
  join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
  where f.duration <> 'NONSTANDARD' and f.issuer_id in (select issuer_id from members) and f.market = p_market
    and (p_concepts is null or f.concept = any(p_concepts))
    and f.available_date <= p_as_of
    and (p_from is null or f.period_end >= p_from)
    and (p_to is null or f.period_end <= p_to)
    and (f.status = 'ok' or coalesce(p_include_non_ok, false))
), clash as (
  select b.concept, b.period_start, b.period_end, b.consolidation, b.unit, b.available_date,
         jsonb_agg(to_jsonb(b.fact_id::text) order by b.fact_id) as fact_ids
  from base b
  where b.status = 'ok' and (select count(*) from members) > 1
  group by b.concept, b.period_start, b.period_end, b.consolidation, b.unit, b.available_date
  having count(distinct b.issuer_id) > 1 and count(distinct b.value) > 1
), eligible as (
  select b.* from base b
  where b.status <> 'ok' or not exists (
    select 1 from clash c
    where c.concept = b.concept and c.period_start is not distinct from b.period_start and c.period_end = b.period_end
      and c.consolidation = b.consolidation and c.unit = b.unit and c.available_date = b.available_date)
), seq as (
  select b.*,
         row_number() over w as disclosure_seq,
         (row_number() over w = count(*) over (partition by b.concept, b.period_start, b.period_end, b.consolidation, b.unit)) as is_current,
         (lag(b.value) over w is not null and b.value <> lag(b.value) over w) as is_revision
  from eligible b
  where b.status = 'ok'
  window w as (partition by b.concept, b.period_start, b.period_end, b.consolidation, b.unit order by b.available_date, b.created_at, b.fact_id)
  union all
  select b.*, null::bigint, false, false from eligible b where b.status <> 'ok'
), keyed as (
  select s.*,
         dense_rank() over (order by s.period_end desc, s.concept collate "C", s.period_start desc nulls last, s.consolidation collate "C", s.unit collate "C") as key_rank
  from seq s
), picked as (
  select * from keyed k
  where (coalesce(p_history, false) or k.is_current) and (p_limit is null or k.key_rank <= p_limit)
), capped as (
  select * from picked order by key_rank, available_date, created_at, fact_id limit 10001
), counted as (
  select count(*)::int as n from capped
)
select jsonb_build_object(
  'state_revs', (select coalesce(jsonb_agg(jsonb_build_object('issuer_id', m.issuer_id, 'state_rev', public.fact_state_rev(m.issuer_id, p_market)) order by m.issuer_id), '[]'::jsonb) from members m),
  'lineage', (select coalesce(jsonb_agg(to_jsonb(m.issuer_id::text) order by m.issuer_id), '[]'::jsonb) from members m),
  'conflicts', (select coalesce(jsonb_agg(jsonb_build_object(
                   'key', jsonb_build_object('concept', c.concept, 'period_start', c.period_start, 'period_end', c.period_end, 'consolidation', c.consolidation, 'unit', c.unit),
                   'available_date', c.available_date, 'fact_ids', c.fact_ids)
                 order by c.available_date, c.concept collate "C", c.period_end, c.period_start nulls first, c.consolidation collate "C", c.unit collate "C"), '[]'::jsonb) from clash c),
  'truncated', (select n from counted) > 10000,
  'row_count', case when (select n from counted) > 10000 then 0 else (select n from counted) end,
  'rows', case when (select n from counted) > 10000 then '[]'::jsonb
               else coalesce((select jsonb_agg((to_jsonb(c) - 'key_rank' - 'value') || jsonb_build_object('value', c.value_text) order by c.key_rank, c.available_date, c.created_at, c.fact_id) from capped c), '[]'::jsonb) end)
$$;

create or replace function public.read_facts_batch(
  p_issuers uuid[], p_market text, p_concepts text[], p_as_of date, p_history boolean)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_members uuid[]; v_result jsonb;
begin
  if coalesce(cardinality(p_concepts), 0) = 0 then
    raise exception 'empty_concepts' using errcode = '22023';
  end if;
  select coalesce(array_agg(m order by m), '{}'::uuid[]) into v_members
  from (select distinct u.m from unnest(p_issuers) as u(m) where u.m is not null) members;
  if cardinality(v_members) > 200 then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;
  if cardinality(v_members) = 0 then return '[]'::jsonb; end if;

  with base as (
    select f.fact_id, f.issuer_id, f.market, f.filing_id, f.run_id, f.concept, f.source_concept, f.statement,
           f.period_start, f.period_end, f.duration, f.value, f.value_text, f.unit, f.consolidation, f.available_date,
           f.mapping_gen, f.mapping_version, f.status, f.raw_hash, f.created_at
    from public.financial_facts f
    join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
    where f.duration <> 'NONSTANDARD' and f.issuer_id = any(v_members) and f.market = p_market
      and f.concept = any(p_concepts) and f.available_date <= p_as_of and f.status = 'ok'
  ), seq as (
    select b.*,
           row_number() over w as disclosure_seq,
           (row_number() over w = count(*) over (partition by b.issuer_id, b.concept, b.period_start, b.period_end, b.consolidation, b.unit)) as is_current,
           (lag(b.value) over w is not null and b.value <> lag(b.value) over w) as is_revision
    from base b
    window w as (partition by b.issuer_id, b.concept, b.period_start, b.period_end, b.consolidation, b.unit order by b.available_date, b.created_at, b.fact_id)
  ), keyed as (
    select s.*,
           dense_rank() over (partition by s.issuer_id order by s.period_end desc, s.concept collate "C", s.period_start desc nulls last, s.consolidation collate "C", s.unit collate "C") as key_rank
    from seq s
  ), picked as (
    select * from keyed k where coalesce(p_history, false) or k.is_current
  ), numbered as (
    select p.*, row_number() over (partition by p.issuer_id order by p.key_rank, p.available_date, p.created_at, p.fact_id) as batch_row
    from picked p
  ), capped as (
    select * from numbered where batch_row <= 10001
  ), counted as (
    select issuer_id, count(*)::int as n from capped group by issuer_id
  ), envelopes as (
    select c.issuer_id,
           jsonb_agg((to_jsonb(c) - 'key_rank' - 'batch_row' - 'value') || jsonb_build_object('value', c.value_text)
                     order by c.key_rank, c.available_date, c.created_at, c.fact_id) as rows
    from capped c join counted n on n.issuer_id = c.issuer_id and n.n <= 10000
    group by c.issuer_id
  )
  select jsonb_agg(jsonb_build_object(
    'issuer_id', m.issuer_id::text, 'state_rev', public.fact_state_rev(m.issuer_id, p_market),
    'truncated', coalesce(n.n, 0) > 10000,
    'row_count', case when n.n > 10000 then 0 else coalesce(n.n, 0) end,
    'rows', coalesce(e.rows, '[]'::jsonb)) order by m.issuer_id)
  into v_result
  from unnest(v_members) as m(issuer_id)
  left join counted n on n.issuer_id = m.issuer_id
  left join envelopes e on e.issuer_id = m.issuer_id;
  return v_result;
end $$;

create or replace function public.read_facts_batch_slice(
  p_issuers uuid[], p_market text, p_concepts text[], p_as_of date, p_from date, p_to date, p_history boolean, p_durations text[])
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_members uuid[]; v_result jsonb;
begin
  if coalesce(cardinality(p_concepts), 0) = 0 then
    raise exception 'empty_concepts' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_durations), 0) = 0 then
    raise exception 'empty_durations' using errcode = '22023';
  end if;
  select coalesce(array_agg(m order by m), '{}'::uuid[]) into v_members
  from (select distinct u.m from unnest(p_issuers) as u(m) where u.m is not null) members;
  if cardinality(v_members) > 200 then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;
  if cardinality(v_members) = 0 then return '[]'::jsonb; end if;

  with base as (
    select f.fact_id, f.issuer_id, f.market, f.filing_id, f.run_id, f.concept, f.source_concept, f.statement,
           f.period_start, f.period_end, f.duration, f.value, f.value_text, f.unit, f.consolidation, f.available_date,
           f.mapping_gen, f.mapping_version, f.status, f.raw_hash, f.created_at
    from public.financial_facts f
    join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
    where f.duration <> 'NONSTANDARD' and f.issuer_id = any(v_members) and f.market = p_market
      and f.concept = any(p_concepts) and f.available_date <= p_as_of
      and (p_from is null or f.period_end >= p_from)
      and (p_to is null or f.period_end <= p_to) and f.status = 'ok'
  ), seq as (
    select b.*,
           row_number() over w as disclosure_seq,
           (row_number() over w = count(*) over (partition by b.issuer_id, b.concept, b.period_start, b.period_end, b.consolidation, b.unit)) as is_current,
           (lag(b.value) over w is not null and b.value <> lag(b.value) over w) as is_revision
    from base b
    window w as (partition by b.issuer_id, b.concept, b.period_start, b.period_end, b.consolidation, b.unit order by b.available_date, b.created_at, b.fact_id)
  ), keyed as (
    select s.*,
           dense_rank() over (partition by s.issuer_id order by s.period_end desc, s.concept collate "C", s.period_start desc nulls last, s.consolidation collate "C", s.unit collate "C") as key_rank
    from seq s
  ), picked as (
    select * from keyed k where (coalesce(p_history, false) or k.is_current) and k.duration = any(p_durations)
  ), numbered as (
    select p.*, row_number() over (partition by p.issuer_id order by p.key_rank, p.available_date, p.created_at, p.fact_id) as batch_row
    from picked p
  ), capped as (
    select * from numbered where batch_row <= 10001
  ), counted as (
    select issuer_id, count(*)::int as n from capped group by issuer_id
  ), envelopes as (
    select c.issuer_id,
           jsonb_agg((to_jsonb(c) - 'key_rank' - 'batch_row' - 'value') || jsonb_build_object('value', c.value_text)
                     order by c.key_rank, c.available_date, c.created_at, c.fact_id) as rows
    from capped c join counted n on n.issuer_id = c.issuer_id and n.n <= 10000
    group by c.issuer_id
  )
  select jsonb_agg(jsonb_build_object(
    'issuer_id', m.issuer_id::text, 'state_rev', public.fact_state_rev(m.issuer_id, p_market),
    'truncated', coalesce(n.n, 0) > 10000,
    'row_count', case when n.n > 10000 then 0 else coalesce(n.n, 0) end,
    'rows', coalesce(e.rows, '[]'::jsonb)) order by m.issuer_id)
  into v_result
  from unnest(v_members) as m(issuer_id)
  left join counted n on n.issuer_id = m.issuer_id
  left join envelopes e on e.issuer_id = m.issuer_id;
  return v_result;
end $$;

create or replace function public.read_filing_facts(p_filing uuid, p_include_non_ok boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('rows', coalesce(jsonb_agg((to_jsonb(f) - 'value') || jsonb_build_object('value', f.value_text, 'run_status', r.status)
           order by f.mapping_gen, f.concept collate "C", f.period_end, f.period_start nulls first, f.unit collate "C", f.created_at, f.fact_id), '[]'::jsonb))
  from public.financial_facts f
  join public.fact_sync_runs r on r.run_id = f.run_id
  where f.duration <> 'NONSTANDARD' and f.filing_id = p_filing and (f.status = 'ok' or coalesce(p_include_non_ok, false))
$$;

-- Sync alone needs active nonstandard keys for duplicate and same-day conflict detection.
-- Keep them outside every window, and bind both reads to the same statement snapshot.
create or replace function public.read_facts_for_write(
  p_issuer uuid, p_market text, p_concepts text[], p_as_of date,
  p_from date, p_to date, p_history boolean, p_limit int, p_include_non_ok boolean)
returns jsonb language sql stable security invoker set search_path = '' as $$
with standard as (
  select public.read_facts(p_issuer,p_market,p_concepts,p_as_of,p_from,p_to,p_history,p_limit,p_include_non_ok) as v
), extra as (
  select coalesce(jsonb_agg(to_jsonb(f) - 'value'), '[]'::jsonb) as rows
  from public.financial_facts f
  join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
  where f.issuer_id = p_issuer and f.market = p_market and f.duration = 'NONSTANDARD'
    and f.available_date <= p_as_of and (p_concepts is null or f.concept = any(p_concepts))
    and (p_include_non_ok or f.status = 'ok')
    and (p_from is null or f.period_end >= p_from) and (p_to is null or f.period_end <= p_to)
)
select v || jsonb_build_object('write_keys', extra.rows) from standard cross join extra
$$;
revoke execute on function public.read_facts_for_write(uuid,text,text[],date,date,date,boolean,int,boolean) from public, anon, authenticated;
grant execute on function public.read_facts_for_write(uuid,text,text[],date,date,date,boolean,int,boolean) to service_role;

-- Keep event validation and evidence visibility aligned with the snapshot.
create or replace function public.company_ev_fact(p_issuer uuid, p_market text, p_ref jsonb, p_today date, p_what text)
returns public.financial_facts language plpgsql stable set search_path = '' as $$
declare v_id uuid := public.company_ev_uuid(p_ref, false, p_what); f public.financial_facts;
begin
  select x.* into f
  from public.financial_facts x join public.filings g on g.filing_id = x.filing_id and g.mapping_gen = x.mapping_gen
  where x.duration <> 'NONSTANDARD' and x.fact_id = v_id and x.issuer_id = p_issuer and x.market = p_market and x.status = 'ok' and x.available_date <= p_today;
  if not found then
    raise exception 'invalid_event' using errcode = '22023', detail = p_what || ': fact not visible in this stream (ok, current generation, available by today)';
  end if;
  return f;
end $$;

create or replace function public.company_ev_check(p_issuer uuid, p_market text, e jsonb, p_today date)
returns void language plpgsql stable set search_path = '' as $$
declare
  c_headline constant text[] := array['revenue','revenue_operating','net_income_parent','operating_cash_flow'];
  v_kind text; v_nk text; v_occ date; v_pend date; v_concept text; v_filing uuid;
  p jsonb; m jsonb; g public.filings; f public.financial_facts; t public.financial_facts;
  v_ps date; v_pe date; v_dur text; v_n bigint; h record;
begin
  perform public.company_ev_keys(e, array['kind','natural_key','occurred_on','period_end','concept','filing_id','payload','meta'], null, 'event');
  v_kind := public.company_ev_text(e -> 'kind', false, 'kind');
  v_nk := public.company_ev_text(e -> 'natural_key', false, 'natural_key');
  v_occ := public.company_ev_date(e -> 'occurred_on', false, 'occurred_on');
  v_pend := public.company_ev_date(e -> 'period_end', true, 'period_end');
  v_concept := public.company_ev_text(e -> 'concept', true, 'concept');
  v_filing := public.company_ev_uuid(e -> 'filing_id', true, 'filing_id');
  p := e -> 'payload'; m := e -> 'meta';
  if v_occ > p_today then
    raise exception 'invalid_event' using errcode = '22023', detail = 'occurred_on: after today';
  end if;

  if v_kind = 'filing_published' then
    perform public.company_ev_keys(p, array['formType','fiscalYear','fiscalPeriod','periodEnd','availableDate','sourceRef','factCount'], null, 'payload');
    perform public.company_ev_keys(m, '{}'::text[], null, 'meta');
    g := public.company_ev_filing(p_issuer, p_market, e -> 'filing_id', p_today, 'filing_id');
    if v_nk <> g.filing_id::text or v_occ <> g.available_date or v_pend is distinct from g.period_end or v_concept is not null then
      raise exception 'invalid_event' using errcode = '22023', detail = 'filing_published: natural_key/occurred_on/period_end/concept must be filing_id/available_date/period_end/null';
    end if;
    if public.company_ev_text(p -> 'formType', false, 'payload.formType') <> g.form_type
       or public.company_ev_int(p -> 'fiscalYear', true, 0, 'payload.fiscalYear') is distinct from g.fiscal_year::bigint
       or public.company_ev_text(p -> 'fiscalPeriod', true, 'payload.fiscalPeriod') is distinct from g.fiscal_period
       or public.company_ev_date(p -> 'periodEnd', true, 'payload.periodEnd') is distinct from g.period_end
       or public.company_ev_date(p -> 'availableDate', false, 'payload.availableDate') <> g.available_date
       or public.company_ev_text(p -> 'sourceRef', false, 'payload.sourceRef') <> g.source_ref then
      raise exception 'invalid_event' using errcode = '22023', detail = 'filing_published: payload differs from the filing';
    end if;
    select count(*) into v_n from public.financial_facts x where x.duration <> 'NONSTANDARD' and x.filing_id = g.filing_id and x.status = 'ok' and x.mapping_gen = g.mapping_gen;
    if public.company_ev_int(p -> 'factCount', false, 0, 'payload.factCount') <> v_n then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload.factCount: differs from the visible facts of the filing';
    end if;

  elsif v_kind = 'period_first_seen' then
    perform public.company_ev_keys(p, array['periodStart','periodEnd','duration','filingId','conceptCount','headline','ambiguousUnits'], null, 'payload');
    perform public.company_ev_keys(m, array['headlineAsOf'], null, 'meta');
    v_ps := public.company_ev_date(p -> 'periodStart', false, 'payload.periodStart');
    v_pe := public.company_ev_date(p -> 'periodEnd', false, 'payload.periodEnd');
    v_dur := public.company_ev_text(p -> 'duration', false, 'payload.duration');
    if v_dur not in ('3M','6M','9M','12M','INSTANT') or (v_dur = 'INSTANT') <> (v_ps = v_pe) or v_ps > v_pe then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload.duration: 3M/6M/9M/12M/INSTANT with periodStart = periodEnd exactly for INSTANT';
    end if;
    if v_nk <> to_char(v_ps, 'YYYY-MM-DD') || ':' || to_char(v_pe, 'YYYY-MM-DD') || ':' || v_dur or v_pend is distinct from v_pe or v_concept is not null then
      raise exception 'invalid_event' using errcode = '22023', detail = 'period_first_seen: natural_key/period_end/concept must be periodStart:periodEnd:duration/periodEnd/null';
    end if;
    g := public.company_ev_filing(p_issuer, p_market, p -> 'filingId', p_today, 'payload.filingId');
    if v_filing is distinct from g.filing_id or v_occ <> g.available_date then
      raise exception 'invalid_event' using errcode = '22023', detail = 'period_first_seen: filing_id/occurred_on must be payload.filingId and its available_date';
    end if;
    perform public.company_ev_int(p -> 'conceptCount', false, 1, 'payload.conceptCount');
    if public.company_ev_date(m -> 'headlineAsOf', false, 'meta.headlineAsOf') > p_today then
      raise exception 'invalid_event' using errcode = '22023', detail = 'meta.headlineAsOf: after today';
    end if;
    perform public.company_ev_keys(p -> 'headline', '{}'::text[], c_headline, 'payload.headline');
    for h in select x.key, x.value from jsonb_each(p -> 'headline') x loop
      perform public.company_ev_keys(h.value, array['factId','value','unit'], null, 'payload.headline.' || h.key);
      f := public.company_ev_fact(p_issuer, p_market, h.value -> 'factId', p_today, 'payload.headline.' || h.key || '.factId');
      if f.concept <> h.key
         or f.value_text <> public.company_ev_text(h.value -> 'value', false, 'payload.headline.' || h.key || '.value')
         or f.unit <> public.company_ev_text(h.value -> 'unit', false, 'payload.headline.' || h.key || '.unit')
         or coalesce(f.period_start, f.period_end) <> v_ps or f.period_end <> v_pe or f.duration <> v_dur or f.consolidation <> 'consolidated' then
        raise exception 'invalid_event' using errcode = '22023', detail = 'payload.headline.' || h.key || ': value differs from value_text, or the fact is not this concept and period';
      end if;
    end loop;
    if jsonb_typeof(p -> 'ambiguousUnits') <> 'array' then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload.ambiguousUnits: distinct headline concepts absent from headline expected';
    end if;
    if exists (select 1 from jsonb_array_elements(p -> 'ambiguousUnits') x
                  where jsonb_typeof(x) <> 'string' or not ((x #>> '{}') = any(c_headline)) or (p -> 'headline') ? (x #>> '{}'))
       or (select count(*) from jsonb_array_elements(p -> 'ambiguousUnits')) <> (select count(distinct x) from jsonb_array_elements(p -> 'ambiguousUnits') x) then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload.ambiguousUnits: distinct headline concepts absent from headline expected';
    end if;

  elsif v_kind = 'fact_revised' then
    perform public.company_ev_keys(p, array['concept','statement','periodStart','periodEnd','duration','consolidation','unit','from','to'], array['relChange'], 'payload');
    perform public.company_ev_keys(m, '{}'::text[], null, 'meta');
    f := public.company_ev_side(p_issuer, p_market, p -> 'from', p_today, 'payload.from');
    t := public.company_ev_side(p_issuer, p_market, p -> 'to', p_today, 'payload.to');
    v_ps := public.company_ev_date(p -> 'periodStart', false, 'payload.periodStart');
    v_pe := public.company_ev_date(p -> 'periodEnd', false, 'payload.periodEnd');
    v_dur := public.company_ev_text(p -> 'duration', false, 'payload.duration');
    if f.fact_id = t.fact_id or f.available_date > t.available_date or f.value = t.value then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload.from/to: not a revision (distinct facts, from no later than to, different values)';
    end if;
    if public.company_ev_text(p -> 'concept', false, 'payload.concept') <> t.concept or f.concept <> t.concept
       or public.company_ev_text(p -> 'statement', false, 'payload.statement') <> t.statement or f.statement <> t.statement
       or v_ps <> coalesce(t.period_start, t.period_end) or v_ps <> coalesce(f.period_start, f.period_end)
       or v_pe <> t.period_end or v_pe <> f.period_end or v_dur <> t.duration or v_dur <> f.duration
       or public.company_ev_text(p -> 'consolidation', false, 'payload.consolidation') <> 'consolidated' or t.consolidation <> 'consolidated' or f.consolidation <> 'consolidated'
       or public.company_ev_text(p -> 'unit', false, 'payload.unit') <> t.unit or f.unit <> t.unit then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload: from/to and the payload are not one natural key';
    end if;
    if v_nk <> t.concept || ':' || to_char(v_ps, 'YYYY-MM-DD') || ':' || to_char(v_pe, 'YYYY-MM-DD') || ':consolidated:' || t.unit || ':' || to_char(t.available_date, 'YYYY-MM-DD')
       or v_occ <> t.available_date or v_pend is distinct from v_pe or v_concept is distinct from t.concept or v_filing is distinct from t.filing_id then
      raise exception 'invalid_event' using errcode = '22023', detail = 'fact_revised: natural_key/occurred_on/period_end/concept/filing_id must follow the to side';
    end if;
    if (p ? 'relChange') <> (f.value <> 0) then
      raise exception 'invalid_event' using errcode = '22023', detail = 'payload.relChange: present exactly when from is non-zero, as a plain decimal';
    end if;
    if p ? 'relChange' then   -- nested, not AND: plpgsql does not guarantee short-circuit order
      if public.company_ev_text(p -> 'relChange', false, 'payload.relChange') !~ '^-?[0-9]+(\.[0-9]+)?$' then
        raise exception 'invalid_event' using errcode = '22023', detail = 'payload.relChange: present exactly when from is non-zero, as a plain decimal';
      end if;
    end if;

  else
    raise exception 'invalid_event' using errcode = '22023', detail = 'kind: unknown event kind';
  end if;
end $$;

create or replace function public.company_evidence_check(p_issuer uuid, p_market text, r jsonb)
returns void language plpgsql stable set search_path = '' as $$
declare
  c_keys constant text[] := array['fact_id','raw_hash','snapshot_sha256','snapshot_path','hash_locator','json_pointer','field','source','api','url','params','captured_at','http_status','page','index_version'];
  f public.financial_facts; v_source text; v_ts timestamptz; v_bad text;
begin
  if r is null or jsonb_typeof(r) <> 'object'
     or exists (select 1 from jsonb_object_keys(r) k where not (k = any(c_keys)))
     or exists (select 1 from unnest(c_keys) k where not (r ? k)) then
    v_bad := 'row: exactly the EvidenceIndexRow keys expected';
  elsif jsonb_typeof(r -> 'fact_id') <> 'string' or (r ->> 'fact_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_bad := 'fact_id: uuid expected';
  end if;
  if v_bad is null then
    select x.* into f from public.financial_facts x where x.duration <> 'NONSTANDARD' and x.fact_id = (r ->> 'fact_id')::uuid;
    if not found or f.issuer_id is distinct from p_issuer or f.market is distinct from p_market then v_bad := 'fact_id: not a fact of this stream'; end if;
  end if;
  if v_bad is null then
    select g.source into v_source from public.filings g where g.filing_id = f.filing_id;
    if jsonb_typeof(r -> 'snapshot_sha256') <> 'string' or (r ->> 'snapshot_sha256') !~ '^[0-9a-f]{64}$' then
      v_bad := 'snapshot_sha256: 64 lowercase hex expected';
    elsif jsonb_typeof(r -> 'hash_locator') <> 'string' or length(r ->> 'hash_locator') not between 1 and 1024 then
      v_bad := 'hash_locator: string of 1..1024 characters expected';
    elsif jsonb_typeof(r -> 'raw_hash') <> 'string' or (r ->> 'raw_hash') <> f.raw_hash then
      v_bad := 'raw_hash: differs from the fact';
    elsif f.raw_hash <> encode(sha256(convert_to((r ->> 'snapshot_sha256') || chr(10) || (r ->> 'hash_locator'), 'UTF8')), 'hex') then
      v_bad := 'raw_hash: not sha256(snapshot_sha256 \n hash_locator)';
    elsif jsonb_typeof(r -> 'source') <> 'string' or (r ->> 'source') is distinct from v_source then
      v_bad := 'source: differs from the filing';
    elsif (r ->> 'snapshot_path') is distinct from v_source || '/' || p_issuer::text || '/' || (r ->> 'snapshot_sha256') || '.json' then
      v_bad := 'snapshot_path: <source>/<issuer_id>/<snapshot_sha256>.json expected';
    elsif jsonb_typeof(r -> 'json_pointer') <> 'string' or (r ->> 'json_pointer') !~ '^/' or length(r ->> 'json_pointer') > 1024 then
      v_bad := 'json_pointer: JSON pointer expected';
    elsif jsonb_typeof(r -> 'field') not in ('null','string') or (jsonb_typeof(r -> 'field') = 'string' and length(r ->> 'field') not between 1 and 64) then
      v_bad := 'field: null or string of 1..64 characters expected';
    elsif jsonb_typeof(r -> 'api') not in ('null','string') or (jsonb_typeof(r -> 'api') = 'string' and length(r ->> 'api') not between 1 and 64) then
      v_bad := 'api: null or string of 1..64 characters expected';
    elsif jsonb_typeof(r -> 'url') not in ('null','string') or (jsonb_typeof(r -> 'url') = 'string' and length(r ->> 'url') not between 1 and 2048) then
      v_bad := 'url: null or string of 1..2048 characters expected';
    elsif jsonb_typeof(r -> 'params') not in ('null','object') then
      v_bad := 'params: null or object expected';
    elsif jsonb_typeof(r -> 'params') = 'object' and exists (
            select 1 from jsonb_path_query(r -> 'params', 'strict $.**') w,
              lateral jsonb_object_keys(case when jsonb_typeof(w) = 'object' then w else '{}'::jsonb end) k where k ilike '%token%') then
      v_bad := 'params: must not carry a token';
    elsif jsonb_typeof(r -> 'captured_at') not in ('null','string')
          or (jsonb_typeof(r -> 'captured_at') = 'string' and (r ->> 'captured_at') !~ '^\d{4}-\d{2}-\d{2}T[0-9:.]+(Z|[+-]\d{2}:?\d{2})$') then
      v_bad := 'captured_at: timestamp or null expected';
    elsif jsonb_typeof(r -> 'http_status') not in ('null','number')
          or (jsonb_typeof(r -> 'http_status') = 'number' and ((r ->> 'http_status')::numeric not between 100 and 599 or (r ->> 'http_status')::numeric <> trunc((r ->> 'http_status')::numeric))) then
      v_bad := 'http_status: integer 100..599 or null expected';
    elsif jsonb_typeof(r -> 'page') not in ('null','number')
          or (jsonb_typeof(r -> 'page') = 'number' and ((r ->> 'page')::numeric < 0 or (r ->> 'page')::numeric > 2147483647 or (r ->> 'page')::numeric <> trunc((r ->> 'page')::numeric))) then
      v_bad := 'page: non-negative integer or null expected';
    elsif jsonb_typeof(r -> 'index_version') <> 'string' or length(r ->> 'index_version') not between 1 and 64 then
      v_bad := 'index_version: string of 1..64 characters expected';
    end if;
  end if;
  if v_bad is null and jsonb_typeof(r -> 'captured_at') = 'string' then
    begin
      v_ts := (r ->> 'captured_at')::timestamptz;
    exception when others then
      v_bad := 'captured_at: timestamp or null expected';
    end;
  end if;
  if v_bad is not null then raise exception 'invalid_evidence' using errcode = '22023', detail = v_bad; end if;
end $$;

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
  join public.financial_facts f on f.fact_id = e.fact_id and f.duration <> 'NONSTANDARD' and f.status = 'ok'
  join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
  join public.fact_sync_runs r on r.run_id = f.run_id and r.status = 'published'
  join public.ingest_batches b on b.batch_id = r.batch_id
  where e.fact_id = any(coalesce(p_fact_ids, '{}'::uuid[]));
  return v;
end $$;

create or replace function public.company_read_snapshot(
  p_issuer uuid, p_market text, p_concepts text[], p_as_of date, p_from date, p_to date, p_history boolean, p_limit int)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'facts', public.read_facts(p_issuer, p_market, p_concepts, p_as_of, p_from, p_to, p_history, p_limit, false),
    'filings', coalesce((
      select jsonb_agg(jsonb_build_object(
          'filingId', g.filing_id, 'formType', g.form_type, 'fiscalYear', g.fiscal_year, 'fiscalPeriod', g.fiscal_period,
          'periodEnd', g.period_end, 'availableDate', g.available_date, 'sourceRef', g.source_ref, 'source', g.source,
          'url', g.url, 'documentUrl', g.document_url,
          'citation', case when g.market = 'US' then 'edgar' when coalesce(g.document_ref, '') <> '' then 'linked' else 'pending' end,
          'linkAttempts', g.link_attempts,
          'factCount', (select count(*) from public.financial_facts f
                        where f.filing_id = g.filing_id and f.duration <> 'NONSTANDARD' and f.status = 'ok' and f.mapping_gen = g.mapping_gen and f.available_date <= p_as_of),
          'mappingGen', g.mapping_gen)
        order by g.available_date desc, g.filing_id)
      from public.filings g
      where g.issuer_id = p_issuer and g.market = p_market and g.mapping_gen > 0 and g.available_date <= p_as_of), '[]'::jsonb))
$$;

-- Filing detail only. The facts envelope stays standard; the extra values live on the filing.
create or replace function public.company_filing_snapshot(
  p_issuer uuid, p_market text, p_concepts text[], p_as_of date, p_from date, p_to date, p_history boolean, p_limit int)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'facts', public.read_facts(p_issuer, p_market, p_concepts, p_as_of, p_from, p_to, p_history, p_limit, false),
    'filings', coalesce((
      select jsonb_agg(jsonb_build_object(
          'filingId', g.filing_id, 'formType', g.form_type, 'fiscalYear', g.fiscal_year, 'fiscalPeriod', g.fiscal_period,
          'periodEnd', g.period_end, 'availableDate', g.available_date, 'sourceRef', g.source_ref, 'source', g.source,
          'url', g.url, 'documentUrl', g.document_url,
          'citation', case when g.market = 'US' then 'edgar' when coalesce(g.document_ref, '') <> '' then 'linked' else 'pending' end,
          'linkAttempts', g.link_attempts,
          'factCount', (select count(*) from public.financial_facts f
                        where f.filing_id = g.filing_id and f.status = 'ok' and f.mapping_gen = g.mapping_gen and f.available_date <= p_as_of),
          'nonstandard', (select jsonb_agg(jsonb_build_object('concept', f.concept, 'duration', f.duration,
              'start', f.period_start, 'end', f.period_end, 'value', f.value_text, 'unit', f.unit)
              order by f.period_end, f.period_start, f.concept, f.unit, f.fact_id)
            from public.financial_facts f
            where f.filing_id = g.filing_id and f.status = 'ok' and f.mapping_gen = g.mapping_gen
              and f.available_date <= p_as_of and f.duration = 'NONSTANDARD'),
          'mappingGen', g.mapping_gen)
        order by g.available_date desc, g.filing_id)
      from public.filings g
      where g.issuer_id = p_issuer and g.market = p_market and g.mapping_gen > 0 and g.available_date <= p_as_of), '[]'::jsonb))
$$;

revoke execute on function public.company_filing_snapshot(uuid,text,text[],date,date,date,boolean,int) from public;
grant execute on function public.company_filing_snapshot(uuid,text,text[],date,date,date,boolean,int) to anon, authenticated, service_role;

-- Ambiguous EDGAR candidates (including old quarantine payloads) carry a nearest-band
-- placeholder. Recheck the dates on adoption, matching facts/period-class.ts.
create or replace function public.adopt_candidate(p_item uuid, p_index int, p_batch uuid, p_expected_rev bigint, p_resolved_by uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q public.dq_quarantine; c jsonb; g public.filings; r public.fact_sync_runs; b public.ingest_batches;
        v_source text; v_market text; v_gen int; v_nk_gen int; v_versions text[]; v_rev bigint;
        v_ps date; v_pe date; v_value numeric; v_run uuid := gen_random_uuid(); v_fact uuid := gen_random_uuid(); v_t uuid; v_k text;
        v_lineage uuid[]; v_now uuid[]; v_locked int;
begin
  if p_resolved_by is null then raise exception 'invalid_resolver' using errcode = '22023'; end if;
  select * into q from public.dq_quarantine where id = p_item;
  if not found or q.status <> 'open' then raise exception 'item_not_open' using errcode = 'P0001'; end if;
  if q.table_name <> 'financial_facts' or q.reason_code <> 'ambiguous_value' or q.dataset not in ('facts.us','facts.cn') then
    raise exception 'invalid_choice' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(q.payload -> 'candidates'), '') <> 'array' or p_index is null or p_index < 0 or p_index >= jsonb_array_length(q.payload -> 'candidates') then
    raise exception 'invalid_choice' using errcode = '22023';
  end if;
  c := q.payload -> 'candidates' -> p_index;
  if jsonb_typeof(c) <> 'object'
     or coalesce(jsonb_typeof(c -> 'concept'), '') <> 'string' or coalesce(jsonb_typeof(c -> 'sourceConcept'), '') <> 'string'
     or coalesce(jsonb_typeof(c -> 'unit'), '') <> 'string' or coalesce(jsonb_typeof(c -> 'filingRef'), '') <> 'string'
     or coalesce(jsonb_typeof(c -> 'rawHash'), '') <> 'string' or coalesce(jsonb_typeof(c -> 'value'), '') <> 'string'
     or coalesce(jsonb_typeof(c -> 'periodEnd'), '') <> 'string' or coalesce(jsonb_typeof(c -> 'periodStart'), 'missing') not in ('null', 'string')
     or coalesce(c ->> 'statement', '') not in ('IS','BS','CF','DEI')
     or coalesce(c ->> 'duration', '') not in ('3M','6M','9M','12M','INSTANT')
     or coalesce(c ->> 'consolidation', '') not in ('consolidated','parent') then
    raise exception 'invalid_candidate' using errcode = '22023';
  end if;
  if length(c ->> 'concept') not between 1 and 64 or length(c ->> 'sourceConcept') not between 1 and 256
     or length(c ->> 'unit') not between 1 and 16 or length(c ->> 'rawHash') not between 1 and 128
     or (c ->> 'value') !~ '^-?[0-9]+(\.[0-9]+)?$' or (c ->> 'periodEnd') !~ '^\d{4}-\d{2}-\d{2}$'
     or (jsonb_typeof(c -> 'periodStart') = 'string' and (c ->> 'periodStart') !~ '^\d{4}-\d{2}-\d{2}$')
     or ((jsonb_typeof(c -> 'periodStart') = 'null') <> ((c ->> 'duration') = 'INSTANT')) then
    raise exception 'invalid_candidate' using errcode = '22023';
  end if;
  begin
    v_pe := (c ->> 'periodEnd')::date;
    v_ps := (c ->> 'periodStart')::date;
    v_value := (c ->> 'value')::numeric;
  exception when others then
    raise exception 'invalid_candidate' using errcode = '22023';
  end;
  if v_ps is not null and not (v_ps < v_pe) then raise exception 'invalid_candidate' using errcode = '22023'; end if;
  v_market := case q.dataset when 'facts.us' then 'US' else 'CN' end;
  if v_market = 'US' and v_ps is not null then
    if v_pe - v_ps > 400 then raise exception 'invalid_candidate' using errcode = '22023'; end if;
    if not (v_pe - v_ps between 75 and 105 or v_pe - v_ps between 165 and 200
         or v_pe - v_ps between 255 and 290 or v_pe - v_ps between 350 and 380) then
      c := c || jsonb_build_object('duration', 'NONSTANDARD');
    end if;
  end if;
  v_source := case q.dataset when 'facts.us' then 'edgar' else 'tushare' end;
  select * into g from public.filings where source = v_source and source_ref = c ->> 'filingRef';
  if not found or g.market <> v_market then raise exception 'filing_not_found' using errcode = 'P0001'; end if;
  if coalesce(q.payload ->> 'run_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'generation_moved' using errcode = 'P0001';
  end if;
  select * into r from public.fact_sync_runs where run_id = (q.payload ->> 'run_id')::uuid;
  if not found then raise exception 'generation_moved' using errcode = 'P0001'; end if;
  v_gen := r.mapping_gen;
  v_nk_gen := substring(q.natural_key from ':([0-9]+)$')::int;
  if v_nk_gen is distinct from v_gen or g.mapping_gen is distinct from v_gen or v_gen <= 0 or r.market <> g.market then
    raise exception 'generation_moved' using errcode = 'P0001';
  end if;
  select array_agg(distinct f.mapping_version) into v_versions from public.financial_facts f where f.run_id = r.run_id;
  if v_versions is null then
    select array_agg(distinct f.mapping_version) into v_versions from public.financial_facts f where f.filing_id = g.filing_id and f.mapping_gen = v_gen;
  end if;
  if v_versions is null or cardinality(v_versions) <> 1 then raise exception 'replay_required' using errcode = 'P0001'; end if;
  select * into b from public.ingest_batches where batch_id = p_batch;
  if not found or b.status <> 'running' or b.dataset <> q.dataset then raise exception 'batch_mismatch' using errcode = 'P0001'; end if;
  -- lock the whole lineage of the filing issuer's target (sorted by issuer_id; no cycle lock is taken here), then revalidate membership
  v_t := coalesce((select i.merged_into from public.issuers i where i.issuer_id = g.issuer_id), g.issuer_id);
  v_lineage := array(select l.i from (select v_t as i union select issuer_id from public.issuers where merged_into = v_t) l order by l.i);
  select count(*) into v_locked from (
    select 1 from public.fact_sync_scope s where s.issuer_id = any(v_lineage) and s.market = g.market order by s.issuer_id for update) x;
  if v_locked <> cardinality(v_lineage) then raise exception 'scope_missing' using errcode = 'P0001'; end if;
  v_now := array(select l.i from (select v_t as i union select issuer_id from public.issuers where merged_into = v_t) l order by l.i);
  if v_now <> v_lineage or not (g.issuer_id = any(v_now))
     or v_t is distinct from coalesce((select i.merged_into from public.issuers i where i.issuer_id = g.issuer_id), g.issuer_id)
     or not exists (select 1 from public.issuers i where i.issuer_id = v_t and i.status = 'active') then
    raise exception 'lineage_changed' using errcode = 'P0001';
  end if;
  select s.state_rev into v_rev from public.fact_sync_scope s where s.issuer_id = g.issuer_id and s.market = g.market;
  if not found then raise exception 'scope_missing' using errcode = 'P0001'; end if;
  if v_rev is distinct from p_expected_rev then raise exception 'stale_evaluation' using errcode = 'P0001'; end if;
  select * into q from public.dq_quarantine where id = p_item for update;
  if q.status <> 'open' then raise exception 'item_not_open' using errcode = 'P0001'; end if;
  if exists (select 1 from public.financial_facts f
             where f.issuer_id = g.issuer_id and f.concept = c ->> 'concept' and f.period_start is not distinct from v_ps and f.period_end = v_pe
               and f.consolidation = c ->> 'consolidation' and f.unit = c ->> 'unit' and f.filing_id = g.filing_id and f.mapping_gen = v_gen) then
    raise exception 'duplicate' using errcode = 'P0001';
  end if;
  v_k := (c ->> 'concept') || ':' || coalesce(c ->> 'periodStart', '') || ':' || (c ->> 'periodEnd') || ':' || (c ->> 'consolidation') || ':' || (c ->> 'unit');
  if exists (select 1 from public.financial_facts f join public.filings fg on fg.filing_id = f.filing_id and fg.mapping_gen = f.mapping_gen
             where f.issuer_id = any(v_lineage) and f.market = g.market and f.status = 'ok' and f.concept = c ->> 'concept'
               and f.period_start is not distinct from v_ps and f.period_end = v_pe and f.consolidation = c ->> 'consolidation' and f.unit = c ->> 'unit'
               and f.available_date = g.available_date and f.value <> v_value)
     or exists (select 1 from public.dq_quarantine d
                where d.table_name = 'financial_facts' and d.status = 'open' and d.reason_code = 'same_day_conflict'
                  and d.payload -> 'key' ->> 'issuer_id' in (select l::text from unnest(v_lineage) l) and d.payload -> 'key' ->> 'market' = g.market
                  and d.payload -> 'key' ->> 'concept' = c ->> 'concept'
                  and coalesce(d.payload -> 'key' ->> 'period_start', '') = coalesce(c ->> 'periodStart', '')
                  and d.payload -> 'key' ->> 'period_end' = c ->> 'periodEnd'
                  and d.payload -> 'key' ->> 'consolidation' = c ->> 'consolidation' and d.payload -> 'key' ->> 'unit' = c ->> 'unit'
                  and (d.payload -> 'key' ->> 'available_date') ~ '^\d{4}-\d{2}-\d{2}$' and (d.payload -> 'key' ->> 'available_date')::date = g.available_date)
     or exists (select 1 from public.dq_quarantine d
                where d.table_name = 'financial_facts' and d.status = 'open' and d.reason_code = 'lineage_conflict'
                  and d.natural_key = v_t::text || ':' || v_k || ':' || to_char(g.available_date, 'YYYY-MM-DD')) then
    raise exception 'conflict_exists' using errcode = 'P0001';
  end if;
  insert into public.fact_sync_runs (run_id, issuer_id, market, batch_id, mapping_gen, status, manifest, started_at, published_at)
  values (v_run, g.issuer_id, g.market, p_batch, v_gen, 'published', '[]'::jsonb, now(), now());
  insert into public.financial_facts (fact_id, issuer_id, market, filing_id, run_id, concept, source_concept, statement, period_start, period_end, duration, value, unit, consolidation, available_date, mapping_gen, mapping_version, raw_hash)
  values (v_fact, g.issuer_id, g.market, g.filing_id, v_run, c ->> 'concept', c ->> 'sourceConcept', c ->> 'statement', v_ps, v_pe, c ->> 'duration', v_value,
          c ->> 'unit', c ->> 'consolidation', g.available_date, v_gen, v_versions[1], c ->> 'rawHash');
  update public.financial_facts set status = 'ok' where fact_id = v_fact;
  update public.dq_quarantine
  set status = 'resolved_accept', resolved_by = p_resolved_by, resolved_at = now(),
      detail = detail || jsonb_build_object('chosen_candidate_index', p_index, 'adopted_fact_id', v_fact, 'run_id', v_run, 'issuer_id', g.issuer_id,
                                            'market', g.market, 'batch_id', p_batch, 'hook', jsonb_build_object('stage', 'materialize', 'state', 'pending', 'at', to_jsonb(now())))
  where id = p_item;
  update public.fact_sync_scope set state_rev = state_rev + 1, updated_at = now() where issuer_id = g.issuer_id and market = g.market;
  return jsonb_build_object('fact_id', v_fact, 'run_id', v_run, 'issuer_id', g.issuer_id, 'market', g.market);
end $$;
