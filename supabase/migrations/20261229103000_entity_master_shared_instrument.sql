-- The invoker-rights drift query and the projection must use the same lead.
create or replace function public.instrument_lead_listing(p_instrument uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select l.id from public.listings l
  join public.stocks_universe s on s.listing_id=l.id
  where l.instrument_id=p_instrument
  order by (l.status is not distinct from 'delisted'), s.ticker collate "C"
  limit 1;
$$;
comment on function public.instrument_lead_listing(uuid) is
  'Hong Kong dual-counter convention: HKD codes sort before RMB codes. For future multi-listing cases change only this function.';
revoke execute on function public.instrument_lead_listing(uuid) from public, anon, authenticated;
grant execute on function public.instrument_lead_listing(uuid) to service_role;

create or replace function public.project_security(p_ticker text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s public.stocks_universe%rowtype;
  x public.issuer_securities%rowtype;
  v_exchange uuid;
  v_kind text;
  v_fund text;
  v_status text;
  v_listing uuid;
  v_current uuid;
  v_instrument uuid;
  v_owner uuid;
  v_start date;
  v_end date;
  v_from_method text;
  v_to_method text;
  v_scope text;
  v_code uuid;
begin
  select * into s from public.stocks_universe where ticker=p_ticker for no key update;
  if not found then return null; end if;
  select id into v_exchange from public.exchanges
    where country=case when s.market='A' then 'CN' else s.market::text end
      and mic=case s.exchange when 'SSE' then 'XSHG' when 'SZSE' then 'XSHE' when 'BSE' then 'BJSE'
        when 'HKEX' then 'XHKG' when 'NASDAQ' then 'XNAS' when 'NYSE' then 'XNYS' when 'AMEX' then 'XASE' end;
  if s.list_status='pending' or s.asset_type='index' or v_exchange is null
    or s.delist_date<=s.list_date
    or not exists (select 1 from public.identifier_schemes where code='OSA_TICKER' and p_ticker ~ pattern)
  then
    if s.listing_id is not null then
      update public.stocks_universe set listing_id=null where ticker=p_ticker;
    end if;
    return null;
  end if;

  v_kind := case when s.asset_type in ('fund','etf') then 'fund_unit'
    when s.asset_type='convertible_bond' then 'debt'
    when s.instrument_form='adr' then 'depositary_receipt' else 'equity' end;
  if v_kind='fund_unit' then
    v_fund := case s.fund_subtype when 'etf' then 'etf' when 'lof' then 'open_end'
      when 'closed_end' then 'closed_end' end;
  end if;
  v_status := case s.list_status when 'paused' then 'suspended' else s.list_status end;

  -- Newest first: adopt the provisional unlinked listing before filling in
  -- earlier ownership windows. LEFT JOIN emits one null link for unlinked stock.
  for x in select link.* from (values (p_ticker)) seed(ticker)
    left join public.issuer_securities link on link.ticker=seed.ticker and v_kind in ('equity','depositary_receipt')
    order by link.valid_from desc
  loop
    v_owner := x.issuer_id;
    v_start := coalesce(x.valid_from,s.list_date);
    -- An open issuer link cannot extend trading beyond delisting.
    v_end := coalesce(x.valid_to,s.delist_date);
    if v_end <= v_start then continue; end if;
    v_from_method := coalesce(x.valid_from_method,case when s.list_date is not null then 'listing_date' else 'first_observed' end);
    v_to_method := coalesce(x.valid_to_method,case when v_end is not null then 'delisting' end);

    select l.id,l.instrument_id into v_listing,v_instrument from public.identifiers d
      join public.listings l on l.id=d.target_id join public.instruments i on i.id=l.instrument_id
      where d.scheme='OSA_TICKER' and d.value=p_ticker
        and (
          -- Exact window, including an in-place correction to the owner.
          d.valid_from is not distinct from v_start
          -- A backdated start keeps the owner and the other end of the window.
          or (i.issuer_id=v_owner and d.valid_to is not distinct from v_end)
          -- Adopt the provisional listing, or refresh an unlinked stock.
          or ((d.valid_to is null or l.id=s.listing_id) and (i.issuer_id is null or v_owner is null))
        )
      order by (d.valid_from is not distinct from v_start) desc,(l.id=s.listing_id) desc limit 1;

    if v_listing is null then
      -- Leave conflicting external history for reconciliation. Never create
      -- an orphan pair that the next projection would be unable to find.
      if exists (select 1 from public.identifiers d where d.scheme='OSA_TICKER' and d.value=p_ticker
        and daterange(d.valid_from,d.valid_to,'[)') && daterange(v_start,v_end,'[)'))
      then continue; end if;
      insert into public.instruments(instrument_type,issuer_id,name_zh,name_en,currency,share_class,status,fund_kind)
        values(v_kind,v_owner,s.name,s.name_en,s.currency,nullif(x.share_class,'unknown'),'active',v_fund)
        returning id into v_instrument;
      insert into public.listings(instrument_id,exchange_id,trading_currency,status,valid_from,valid_to)
        values(v_instrument,v_exchange,s.currency,v_status,s.list_date,s.delist_date)
        returning id into v_listing;
    else
      -- Never repoint an existing listing, including a merged second counter.
      if public.instrument_lead_listing(v_instrument) is not distinct from v_listing then
        update public.instruments set instrument_type=v_kind,issuer_id=v_owner,name_zh=s.name,
          name_en=s.name_en,currency=s.currency,share_class=nullif(x.share_class,'unknown'),fund_kind=v_fund
          where id=v_instrument;
      end if;
      update public.listings set exchange_id=v_exchange,trading_currency=s.currency,status=v_status,
        valid_from=s.list_date,valid_to=s.delist_date where id=v_listing;
    end if;

    -- Narrow the provisional code interval before opening any older window.
    for v_code in select d.id from public.identifiers d
      where d.target_type='Listing' and d.target_id=v_listing and d.source='stocks_universe'
        and ((d.scheme='OSA_TICKER' and d.value=p_ticker) or (d.scheme='EXCH_LOCAL' and d.value=s.symbol))
        and (d.valid_from,d.valid_to,d.valid_from_method,d.valid_to_method)
          is distinct from (v_start,v_end,v_from_method,v_to_method)
        and (d.valid_to is null or d.valid_from is not distinct from v_start
             or d.valid_to is not distinct from v_end or d.scheme='OSA_TICKER')
    loop
      begin
        update public.identifiers set valid_from=v_start,valid_to=v_end,valid_from_method=v_from_method,
          valid_to_method=v_to_method,updated_at=now() where id=v_code;
      exception when exclusion_violation then
        -- Local symbols can collide across venues, even in concurrent syncs.
        -- Keep the last consistent assignment for reconciliation.
        null;
      end;
    end loop;
    update public.identifiers set valid_to=greatest(current_date,valid_from+1),valid_to_method='unrecorded',updated_at=now()
      where target_type='Listing' and target_id=v_listing and source='stocks_universe'
        and scheme='EXCH_LOCAL' and value<>s.symbol and valid_to is null;
    perform public.project_code('OSA_TICKER',p_ticker,'Listing',v_listing,'stocks_universe',
      v_start,v_end,v_from_method,v_to_method);
    perform public.project_code('EXCH_LOCAL',s.symbol,'Listing',v_listing,'stocks_universe',
      v_start,v_end,v_from_method,v_to_method);

    if x.valid_to is not null then
      perform public.project_retire_listing(v_listing,x.valid_to,x.valid_to_method);
    else
      v_current := v_listing;
    end if;
  end loop;

  if s.listing_id is distinct from v_current then
    update public.stocks_universe set listing_id=v_current where ticker=p_ticker;
    if v_current is not null then
      perform public.project_security_alias(p_ticker);
      for v_scope in select universe from public.security_universe_memberships
        where ticker=p_ticker and universe in ('csi300','star50','sp500')
      loop
        perform public.project_index_membership(p_ticker,v_scope);
      end loop;
    end if;
  end if;
  return v_current;
end $$;
revoke execute on function public.project_security(text) from public, anon, authenticated;
grant execute on function public.project_security(text) to service_role;

create or replace function public.project_retire_listing(p_listing uuid,p_end date,p_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_instrument uuid;
begin
  select instrument_id into v_instrument from public.listings where id=p_listing;
  if not found then return; end if;
  update public.identifiers set valid_to=greatest(p_end,valid_from+1),valid_to_method=p_method,updated_at=now()
    where target_type='Listing' and target_id=p_listing and valid_to is null
      and source in ('stocks_universe','security_aliases','issuer_securities','issuers');
  -- A sibling protects only the assignments it still supplies. On a stock
  -- deletion the membership cascade can no longer find OLD.listing_id.
  update public.identifiers d set valid_to=greatest(p_end,d.valid_from+1),valid_to_method=p_method,updated_at=now()
    where d.target_type='Instrument' and d.target_id=v_instrument and d.valid_to is null
      and d.source='issuer_securities'
      and not exists (
        select 1 from public.listings l join public.stocks_universe s on s.listing_id=l.id
        join public.issuer_securities x on x.ticker=s.ticker and x.valid_to is null
        where l.instrument_id=v_instrument and l.id<>p_listing and x.isin=d.value);
  update public.index_memberships m set valid_to=greatest(p_end,m.valid_from+1)
    where m.instrument_id=v_instrument and m.valid_to is null
      and not exists (
        select 1 from public.listings l join public.stocks_universe s on s.listing_id=l.id
        left join public.security_universe_memberships u on u.ticker=s.ticker and u.is_active
        where l.instrument_id=v_instrument and l.id<>p_listing
          and case m.index_id
            when 'a109ba61-01f9-4e1a-b209-000000000300' then u.universe='csi300'
            when 'a109ba61-01f9-4e1a-b209-000000000050' then u.universe='star50'
            when 'a109ba61-01f9-4e1a-b209-000000000500' then u.universe='sp500'
            else true end);
end $$;
revoke execute on function public.project_retire_listing(uuid,date,text) from public, anon, authenticated;
grant execute on function public.project_retire_listing(uuid,date,text) to service_role;

create or replace function public.project_link_codes(p_link public.issuer_securities,p_listing uuid,p_instrument uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  for c in select * from (values ('ISIN',p_link.isin,'Instrument',p_instrument),
    ('FIGI',p_link.figi,'Listing',p_listing)) as codes(scheme,val,kind,target)
  loop
    update public.identifiers d set valid_to=greatest(d.valid_from+1,coalesce(p_link.valid_to,current_date)),
      valid_to_method=coalesce(p_link.valid_to_method,'unrecorded'),updated_at=now()
      where d.target_type=c.kind and d.target_id=c.target and d.scheme=c.scheme
        and d.source='issuer_securities' and d.valid_to is null
        -- A null, different or closed link must not retire a sibling's ISIN.
        and (c.scheme <> 'ISIN' or not exists (
          select 1 from public.listings l join public.stocks_universe s on s.listing_id=l.id
          join public.issuer_securities x on x.ticker=s.ticker and x.valid_to is null
          where l.instrument_id=p_instrument and l.id<>p_listing and x.isin=d.value))
        and (d.value is distinct from c.val or p_link.valid_to is not null);
    perform public.project_code(c.scheme,c.val,c.kind,c.target,'issuer_securities',
      p_link.valid_from,p_link.valid_to,p_link.valid_from_method,p_link.valid_to_method);
  end loop;
end $$;
revoke execute on function public.project_link_codes(public.issuer_securities,uuid,uuid) from public, anon, authenticated;
grant execute on function public.project_link_codes(public.issuer_securities,uuid,uuid) to service_role;

create or replace function public.project_index_membership(p_ticker text,p_universe text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_index uuid := case p_universe
    when 'csi300' then 'a109ba61-01f9-4e1a-b209-000000000300'
    when 'star50' then 'a109ba61-01f9-4e1a-b209-000000000050'
    when 'sp500' then 'a109ba61-01f9-4e1a-b209-000000000500' end;
  v_instrument uuid;
  m public.security_universe_memberships%rowtype;
begin
  if v_index is null then return; end if;
  select l.instrument_id into v_instrument from public.stocks_universe s
    join public.listings l on l.id=s.listing_id where s.ticker=p_ticker;
  if not found then return; end if;
  select * into m from public.security_universe_memberships where ticker=p_ticker and universe=p_universe;
  if m.is_active then
    if exists (select 1 from public.index_memberships where index_id=v_index
               and instrument_id=v_instrument and valid_to is null) then return; end if;
    -- An unchanged as_of_date can also be replayed as active after a
    -- same-day reversal. Restore that observation rather than overlapping it.
    update public.index_memberships m0 set valid_to=null
      where m0.index_id=v_index and m0.instrument_id=v_instrument
        and m0.valid_from=m.as_of_date and m0.valid_to=m.as_of_date+1
        and not exists (select 1 from public.index_memberships later
          where later.index_id=v_index and later.instrument_id=v_instrument and later.valid_from>m.as_of_date);
    if found then return; end if;
    insert into public.index_memberships(index_id,instrument_id,valid_from,valid_from_method,source,available_at)
    values(v_index,v_instrument,m.as_of_date,'first_observed',m.source,m.updated_at)
    on conflict do nothing;
  else
    -- Membership belongs to the instrument while either counter is active.
    if exists (select 1 from public.listings l join public.stocks_universe s on s.listing_id=l.id
      join public.security_universe_memberships u on u.ticker=s.ticker
      where l.instrument_id=v_instrument and u.universe=p_universe and u.is_active)
    then return; end if;
    -- commit_security_sync can deactivate without advancing as_of_date.
    -- A same-day reversal has no representable nonempty half-open interval.
    update public.index_memberships set valid_to=greatest(coalesce(m.as_of_date,current_date),valid_from+1)
      where index_id=v_index and instrument_id=v_instrument and valid_to is null;
  end if;
end $$;
revoke execute on function public.project_index_membership(text,text) from public, anon, authenticated;
grant execute on function public.project_index_membership(text,text) to service_role;

create or replace function public.entity_master_drift()
returns table(category text, key text, detail jsonb)
language sql stable set search_path = '' as $$
  with eligible as (
    select s.ticker,s.symbol,s.market,s.exchange,s.listing_id,s.currency,s.list_date,s.delist_date,
      s.name,s.name_en,s.fund_subtype,e.id as venue,
      s.ticker ~ rules.pattern as valid_ticker,
      case s.list_status when 'paused' then 'suspended' else s.list_status end as expected_status,
      case when s.asset_type in ('fund','etf') then 'fund_unit'
        when s.asset_type='convertible_bond' then 'debt'
        when s.instrument_form='adr' then 'depositary_receipt' else 'equity' end as kind
    from public.stocks_universe s
    join public.identifier_schemes rules on rules.code='OSA_TICKER'
    left join public.exchanges e on e.country=case when s.market='A' then 'CN' else s.market::text end
      and e.mic=case s.exchange when 'SSE' then 'XSHG' when 'SZSE' then 'XSHE' when 'BSE' then 'BJSE'
        when 'HKEX' then 'XHKG' when 'NASDAQ' then 'XNAS' when 'NYSE' then 'XNYS' when 'AMEX' then 'XASE' end
    where s.list_status<>'pending' and s.asset_type<>'index'
  ), projected as (
    select s.*,l.instrument_id,x.issuer_id,nullif(x.share_class,'unknown') as share_class,
      x.isin,x.figi,x.is_primary,coalesce(x.valid_from,s.list_date) as code_start,
      s.delist_date as code_end,
      case when s.kind='fund_unit' then case s.fund_subtype when 'etf' then 'etf'
        when 'lof' then 'open_end' when 'closed_end' then 'closed_end' end end as fund_kind
    from eligible s join public.listings l on l.id=s.listing_id
    left join public.issuer_securities x on x.ticker=s.ticker and x.valid_to is null
      and s.kind in ('equity','depositary_receipt')
    where s.venue is not null and s.valid_ticker
  ), primary_hk as (
    select distinct on (i.issuer_id) s.listing_id,i.hkex_stock_code_primary as code
    from projected s join public.issuers i on i.issuer_id=s.issuer_id
    where s.market='HK' and i.hkex_stock_code_primary is not null
    order by i.issuer_id,(s.symbol=i.hkex_stock_code_primary) desc,s.is_primary desc,s.ticker
  ), expected_codes(target_type,target_id,scheme,val) as (
    select 'LegalEntity',i.issuer_id,c.scheme,c.val from public.issuers i
    cross join lateral (values ('CIK',i.cik),('LEI',i.lei),('USCI',i.usci),('CNINFO_ORG',i.cninfo_org_id)) c(scheme,val)
    where c.val is not null
    union
    select 'Listing',s.listing_id,c.scheme,c.val from projected s
    cross join lateral (values ('OSA_TICKER',s.ticker),('EXCH_LOCAL',s.symbol)) c(scheme,val)
    where s.code_end is null
    union
    select 'Listing',s.listing_id,case a.alias_type when 'symbol' then 'EXCH_LOCAL' else 'TUSHARE' end,a.alias
    from projected s join public.security_aliases a on a.ticker=s.ticker
    where a.alias_type='symbol' or (a.alias_type='vendor' and a.source='tushare')
    union
    select 'Listing',listing_id,'HKEX_CODE',code from primary_hk
    union
    select 'Listing',listing_id,'FIGI',figi from projected where figi is not null
    union
    select 'Instrument',instrument_id,'ISIN',isin from projected where isin is not null
  ), targets(target_type,target_id,ref) as (
    select 'LegalEntity',issuer_id,issuer_id::text from public.issuers
    union all select 'Listing',listing_id,ticker from projected
    union all select 'Instrument',instrument_id,min(ticker) from projected group by instrument_id
  ), actual_codes as (
    select d.target_type,d.target_id,d.scheme,d.value as val
    from public.identifiers d
    where d.valid_to is null and (
      (d.target_type='LegalEntity' and d.scheme in ('CIK','LEI','USCI','CNINFO_ORG'))
      or (d.target_type='Instrument' and d.scheme='ISIN')
      or (d.target_type='Listing' and d.scheme in ('OSA_TICKER','EXCH_LOCAL','TUSHARE','HKEX_CODE','FIGI')))
  ), scopes(universe,index_id) as (
    values ('csi300','a109ba61-01f9-4e1a-b209-000000000300'::uuid),
           ('star50','a109ba61-01f9-4e1a-b209-000000000050'::uuid),
           ('sp500','a109ba61-01f9-4e1a-b209-000000000500'::uuid)
  ), expected_members as (
    select distinct s.instrument_id,u.index_id from projected s
    join public.security_universe_memberships m on m.ticker=s.ticker and m.is_active
    join scopes u on u.universe=m.universe
  ), actual_members as (
    select instrument_id,index_id from public.index_memberships where valid_to is null
  )
  select case when s.valid_ticker and s.venue is null then 'unknown_exchange' else 'unprojected' end,
    s.ticker,jsonb_build_object('exchange',s.exchange,'valid_ticker',s.valid_ticker)
  from eligible s where s.listing_id is null or s.venue is null or not s.valid_ticker
  union all
  select 'listing_mismatch',s.ticker,jsonb_build_object('listing_id',l.id)
  from projected s join public.listings l on l.id=s.listing_id
  where (l.exchange_id,l.trading_currency,l.status,l.valid_from,l.valid_to)
    is distinct from (s.venue,s.currency,s.expected_status,s.list_date,s.delist_date)
  union all
  select 'instrument_mismatch',s.ticker,jsonb_build_object('instrument_id',i.id)
  from projected s join public.instruments i on i.id=s.instrument_id
  where s.listing_id=public.instrument_lead_listing(i.id)
    and (i.instrument_type,i.issuer_id,i.share_class,i.fund_kind,i.name_zh,i.name_en,i.currency)
    is distinct from (s.kind,s.issuer_id,s.share_class,s.fund_kind,s.name,s.name_en,s.currency)
  union all
  -- Set equality alone would accept two conflicting codes if both were projected.
  select 'identifier_mismatch',min(ticker),jsonb_build_object('scheme','ISIN','reason','conflicting_isins')
  from projected where isin is not null group by instrument_id having count(distinct isin)>1
  union all
  -- Unlinked history has no current legacy target. Only an open ticker on
  -- a live listing with no legacy stock on either key is unexpected.
  select 'identifier_mismatch',d.value,jsonb_build_object('scheme',d.scheme,'listing_id',l.id,'missing',false)
  from public.identifiers d join public.listings l on l.id=d.target_id
  where d.scheme='OSA_TICKER' and d.valid_to is null and l.status<>'delisted'
    and not exists (select 1 from public.stocks_universe s where s.ticker=d.value)
    and not exists (select 1 from public.stocks_universe s where s.listing_id=l.id)
  union all
  -- Compare sets in both directions, once per target even for shared instruments.
  select 'identifier_mismatch',t.ref,jsonb_build_object('scheme',scheme,'value',val,'missing',a.val is null)
  from expected_codes e full join actual_codes a using(target_type,target_id,scheme,val)
  join targets t using(target_type,target_id)
  where e.val is null or a.val is null
  union all
  select 'identifier_mismatch',s.ticker,jsonb_build_object('scheme','OSA_TICKER','reason','window')
  from projected s join public.identifiers d on d.target_type='Listing' and d.target_id=s.listing_id
    and d.scheme='OSA_TICKER' and d.value=s.ticker and d.valid_to is null
  where s.code_end is null and d.valid_from is distinct from s.code_start
  union all
  select 'membership_mismatch',t.ref,jsonb_build_object('universe',u.universe,'missing',a.index_id is null)
  from expected_members e full join actual_members a using(instrument_id,index_id)
  join scopes u using(index_id)
  join targets t on t.target_type='Instrument' and t.target_id=coalesce(e.instrument_id,a.instrument_id)
  where e.index_id is null or a.index_id is null;
$$;
revoke execute on function public.entity_master_drift() from public, anon, authenticated;
grant execute on function public.entity_master_drift() to service_role;

-- One transaction per pair, including cleanup, even over PostgREST. A disconnect
-- cannot commit a repoint without cleanup. A replay may also supply a
-- recorded former ID from a previously interrupted, non-atomic repoint.
create or replace function public.merge_dual_counter(
  p_hkd_ticker text, p_rmb_ticker text, p_hkd_listing uuid, p_rmb_listing uuid,
  p_hkd_instrument uuid, p_former uuid
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_rows integer;
  v_replay boolean;
begin
  if nullif(btrim(p_hkd_ticker),'') is null or nullif(btrim(p_rmb_ticker),'') is null
    or p_hkd_ticker=p_rmb_ticker or p_hkd_listing is null or p_rmb_listing is null
    or p_hkd_instrument is null or p_former is null
    or p_hkd_instrument=p_former or p_hkd_listing=p_rmb_listing
  then return 'invalid_arguments'; end if;
  perform 1 from public.stocks_universe
    where (ticker=p_hkd_ticker and listing_id=p_hkd_listing)
       or (ticker=p_rmb_ticker and listing_id=p_rmb_listing)
    order by ticker for update;
  get diagnostics v_rows = row_count;
  if v_rows<>2 then return 'stale_listing'; end if;

  perform 1 from public.listings
    where (id=p_hkd_listing and instrument_id=p_hkd_instrument)
       or (id=p_rmb_listing and instrument_id in (p_former,p_hkd_instrument))
    order by id for update;
  get diagnostics v_rows = row_count;
  if v_rows<>2 then return 'stale_instrument'; end if;

  -- Block concurrent FK and polymorphic identifier assignments before rechecking.
  perform 1 from public.instruments where id in (p_hkd_instrument,p_former) order by id for update;
  if exists (select 1 from public.instruments h, public.instruments r
             where h.id=p_hkd_instrument and r.id=p_former and h.issuer_id<>r.issuer_id)
  then return 'issuer_conflict'; end if;
  -- Only the lead projects the shared issuer. Preserve an RMB-only link for review.
  if exists (select 1 from public.instruments h, public.instruments r
             where h.id=p_hkd_instrument and r.id=p_former and h.issuer_id is null and r.issuer_id is not null)
  then return 'second_counter_issuer_only'; end if;
  if exists (select 1 from public.identifiers where target_type='Instrument' and target_id=p_former)
  then return 'former_has_identifiers'; end if;
  if exists (select 1 from public.index_memberships where instrument_id=p_former)
  then return 'former_has_index_memberships'; end if;

  select instrument_id=p_hkd_instrument into v_replay from public.listings where id=p_rmb_listing;
  if not v_replay then
    update public.listings set instrument_id=p_hkd_instrument
      where id=p_rmb_listing and instrument_id=p_former;
    if not found then return 'repoint_lost'; end if;
  end if;
  -- Any stocks_universe reference necessarily goes through a listing.
  delete from public.instruments where id=p_former
    and not exists (select 1 from public.listings where instrument_id=p_former);
  if v_replay then
    return case when found then 'cleaned_former' else 'replay_noop' end;
  end if;
  return case when found then 'merged' else 'retained_former' end;
end $$;
revoke execute on function public.merge_dual_counter(text,text,uuid,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.merge_dual_counter(text,text,uuid,uuid,uuid,uuid) to service_role;
