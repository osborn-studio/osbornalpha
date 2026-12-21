-- One caller-rights relation for both point lookups and paged directory reads.
-- Ownership comes from the instrument, ticker from its listing. Link-level
-- primary flags, share classes and ownership dates can differ across counters
-- or from trading dates. ISIN/FIGI remain the existing public link fields:
-- the corresponding identifier schemes are not served to anonymous callers.
create or replace view public.entity_master_securities with (security_invoker = true) as
select i.issuer_id, d.value as ticker, x.isin, x.figi, x.share_class, x.is_primary,
       x.valid_from, x.valid_to, x.valid_from_method, x.valid_to_method
from public.identifiers d
join public.listings l on l.id = d.target_id
join public.instruments i on i.id = l.instrument_id
join public.issuer_securities x on x.issuer_id = i.issuer_id
  and x.ticker = d.value and x.valid_from = d.valid_from
where d.target_type = 'Listing' and d.scheme = 'OSA_TICKER';

revoke all on public.entity_master_securities from public, anon, authenticated, service_role;
grant select on public.entity_master_securities to anon, authenticated, service_role;

create or replace function public.search_securities_v2(
  p_query text,
  p_limit integer default 10
)
returns table (
  t text,
  n text,
  py text,
  m public.market_t,
  asset_type text,
  exchange text,
  list_status text,
  match_kind text,
  verification_status text,
  selectable boolean
)
language sql
stable
set search_path = public, extensions
as $$
  with params as (
    select lower(trim(coalesce(p_query, ''))) as q,
           greatest(1, least(coalesce(p_limit, 10), 30)) as result_limit
  ), codes as (
    -- Match only the listing attached to the display row. A closed symbol
    -- cannot revive an old match after a rename. Retain exact delisted hits.
    select d.target_id, d.scheme, d.value, lower(d.value) as code
    from public.identifiers d cross join params p
    where d.target_type = 'Listing'
      and d.scheme in ('OSA_TICKER','EXCH_LOCAL','TUSHARE','HKEX_CODE')
      and p.q <> '' and lower(d.value) like p.q || '%'
  ), direct_matches as (
    select s.*,
      case
        when c.ticker = p.q then 120
        when c.symbol = p.q then 115
        when lower(s.name) = p.q or lower(coalesce(s.name_en, '')) = p.q then 105
        when c.ticker like p.q || '%' then 90
        when c.symbol like p.q || '%' then 88
        when lower(s.name) like p.q || '%' or lower(coalesce(s.name_en, '')) like p.q || '%' then 80
        when lower(coalesce(s.pinyin, '')) like p.q || '%' then 75
        when lower(s.name) like '%' || p.q || '%' or lower(coalesce(s.name_en, '')) like '%' || p.q || '%' then 60
        when lower(coalesce(s.pinyin, '')) like '%' || p.q || '%' then 55
        else greatest(
          similarity(lower(s.name), p.q),
          similarity(lower(coalesce(s.name_en, '')), p.q),
          similarity(lower(coalesce(s.pinyin, '')), p.q)
        ) * 50
      end::numeric as score,
      case
        when c.ticker = p.q then 'exact'
        when c.symbol = p.q then 'exact_symbol'
        when lower(s.name) = p.q or lower(coalesce(s.name_en, '')) = p.q then 'exact_name'
        when c.ticker like p.q || '%' or c.symbol like p.q || '%' then 'prefix'
        when lower(s.name) like '%' || p.q || '%' or lower(coalesce(s.name_en, '')) like '%' || p.q || '%' then 'name'
        when lower(coalesce(s.pinyin, '')) like '%' || p.q || '%' then 'pinyin'
        else 'fuzzy'
      end as matched_by
    from public.stocks_universe s cross join params p
    left join codes tc on tc.target_id=s.listing_id and tc.scheme='OSA_TICKER' and tc.value=s.ticker
    left join codes sc on sc.target_id=s.listing_id and sc.scheme in ('EXCH_LOCAL','HKEX_CODE') and sc.value=s.symbol
    -- Pending and unsupported listings have no projection.
    cross join lateral (select
      case when s.listing_id is null then lower(s.ticker) else tc.code end as ticker,
      case when s.listing_id is null then lower(s.symbol) else sc.code end as symbol
    ) c
    where p.q <> ''
      and (s.is_active or c.ticker = p.q)
      and (
        c.ticker = p.q or c.symbol = p.q
        or c.ticker like p.q || '%' or c.symbol like p.q || '%'
        or lower(s.name) like '%' || p.q || '%'
        or lower(coalesce(s.name_en, '')) like '%' || p.q || '%'
        or lower(coalesce(s.pinyin, '')) like '%' || p.q || '%'
        or (length(p.q) >= 2 and greatest(
          similarity(lower(s.name), p.q),
          similarity(lower(coalesce(s.name_en, '')), p.q),
          similarity(lower(coalesce(s.pinyin, '')), p.q)
        ) >= 0.2)
      )
  ), alias_matches as (
    select s.*, 110::numeric as score, 'exact_alias'::text as matched_by
    from public.security_aliases a
    join public.stocks_universe s on s.ticker = a.ticker
    cross join params p
    -- Require both the projected code and the caller-visible alias for
    -- projected symbol/vendor aliases. Other aliases remain name-table reads.
    where a.alias = p.q and (s.is_active or lower(s.ticker) = p.q)
      and (s.listing_id is null
        or not (a.alias_type='symbol' or (a.alias_type='vendor' and a.source='tushare'))
        or exists (
          select 1 from codes ac where ac.target_id=s.listing_id and ac.code=p.q
            and ((a.alias_type='symbol' and ac.scheme in ('EXCH_LOCAL','HKEX_CODE'))
              or (a.alias_type='vendor' and ac.scheme='TUSHARE'))
        ))
  ), all_matches as (
    select * from direct_matches
    union all
    select * from alias_matches
  ), best as (
    select distinct on (ticker) *
    from all_matches
    order by ticker, score desc, matched_by
  )
  select
    b.ticker as t,
    b.name as n,
    coalesce(b.pinyin, '') as py,
    b.market as m,
    b.asset_type,
    b.exchange,
    b.list_status,
    b.matched_by as match_kind,
    case when b.source = 'legacy-watchlist' or b.list_status = 'pending'
      then 'pending' else 'verified' end as verification_status,
    (b.is_active and b.list_status = 'listed' and b.source is distinct from 'legacy-watchlist') as selectable
  from best b cross join params p
  order by b.score desc, b.ticker
  limit (select result_limit from params);
$$;

revoke execute on function public.search_securities_v2(text, integer) from public;
grant execute on function public.search_securities_v2(text, integer) to anon, authenticated, service_role;
