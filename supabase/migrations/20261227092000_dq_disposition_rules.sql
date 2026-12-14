create table if not exists public.dq_disposition_rules (
 rule_id uuid primary key default gen_random_uuid(),
 reason_code text not null check(length(reason_code) between 1 and 64),
 dataset text not null check(length(dataset) between 1 and 64),
 selector_id text not null check(selector_id in ('all_open_for_reason','cn_update_flag_pair','us_nonstandard_period','gp_prior_period_or_mixed_basis','vendor_key_later_succeeded')),
 selector_params jsonb not null default '{}'::jsonb,
 action text not null check(action in ('auto_close_on_pass','adopt_candidate','accept','reject')),
 rationale text not null check(length(trim(rationale))>0),
 status text not null default 'draft' check(status in ('draft','approved','revoked')),
 approved_by uuid, approved_at timestamptz, preview_count integer, applied_count integer, applied_at timestamptz,
 created_by uuid not null, created_at timestamptz not null default now(),
 revoked_by uuid, revoked_at timestamptz
);
alter table public.dq_disposition_rules enable row level security;
revoke all on public.dq_disposition_rules from public,anon,authenticated,service_role;
grant select on public.dq_disposition_rules to service_role;

alter table public.dq_quarantine
 add column if not exists disposition_rule_id uuid references public.dq_disposition_rules(rule_id),
 add column if not exists resolution_kind text check(resolution_kind in ('rule','manual','auto'));
create index if not exists dq_disposition_items on public.dq_quarantine(disposition_rule_id) where disposition_rule_id is not null;

-- Preserve the actual delta, including skipped promotions and pre-existing ok members.
create table if not exists public.dq_disposition_changes (
 rule_id uuid references public.dq_disposition_rules, item_id uuid, prior_detail jsonb not null,
 promoted uuid[] not null, primary key(rule_id,item_id)
);
alter table public.dq_disposition_changes enable row level security;
revoke all on public.dq_disposition_changes from public,anon,authenticated,service_role;

-- Also covers existing single-item SQL resolvers, without replacing their implementations.
create or replace function public.dq_mark_manual() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if old.status='open' and new.status<>'open' and new.resolution_kind is null then new.resolution_kind:='manual'; end if;
 return new;
end $$;
drop trigger if exists dq_mark_manual on public.dq_quarantine;
create trigger dq_mark_manual before update of status on public.dq_quarantine for each row execute function public.dq_mark_manual();

create or replace function public.dq_disposition_stats(p_now timestamptz default now()) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(s order by s.dataset,s.reason_code),'[]') from (
  select q.dataset,q.reason_code,count(*) as open,
   count(distinct coalesce(q.payload#>>'{key,issuer_id}',q.detail->>'issuer_id',q.payload->>'issuer_id',case when q.table_name='financial_facts' and pg_input_is_valid(split_part(q.natural_key,':',1),'uuid') then split_part(q.natural_key,':',1) end)) as issuers,
   min(q.created_at) oldest_at,count(*) filter(where q.created_at<p_now-interval '336 hours') over_14d,
   exists(select 1 from public.dq_disposition_rules r where r.dataset=q.dataset and r.reason_code=q.reason_code and r.status='approved') approved
  from public.dq_quarantine q where q.status='open' group by q.dataset,q.reason_code
 ) s
$$;

-- Quarantine stores retrieval IDs. A retry has a new ID but the same canonical request.
create or replace function public.dq_vendor_pass(q public.dq_quarantine,p_keys jsonb) returns boolean
language sql stable set search_path=pg_catalog,public as $$
 select exists(select 1 from public.vendor_retrievals a join public.vendor_retrievals b
  on (b.vendor,b.product,b.interface,b.query_template_id,b.query_template_version,b.request_canonical)
    =(a.vendor,a.product,a.interface,a.query_template_id,a.query_template_version,a.request_canonical)
  join public.ingest_batches i on i.batch_id=b.batch_id and i.dataset=q.dataset
  where a.retrieval_id=case when pg_input_is_valid(q.natural_key,'uuid') then q.natural_key::uuid end and a.outcome<>'ok' and b.outcome='ok' and b.fetched_at>a.fetched_at
   and (p_keys is null or p_keys ? b.retrieval_id::text))
$$;

create or replace function public.dq_disposition_matches(q public.dq_quarantine,p_selector text) returns boolean
language plpgsql stable set search_path=pg_catalog,public as $$
declare k jsonb:=q.payload->'key'; c jsonb:=q.payload->'candidates'; g public.filings; rev text; cost text;
begin
 if q.status<>'open' then return false; end if;
 case p_selector
 when 'all_open_for_reason' then return true;
 when 'cn_update_flag_pair' then
  if q.dataset<>'facts.cn' or q.reason_code<>'ambiguous_value' or jsonb_typeof(c) is distinct from 'array' then return false; end if;
  return (select coalesce(array_agg(flag order by flag)=array['0','1'],false) from (
   select coalesce(x->>'update_flag',substring(x->>'locator' from '(?:^|[,\[[:space:]])update_flag=([01])(?:[,\]]|$)')) flag from jsonb_array_elements(c) x
  ) flags);
 when 'us_nonstandard_period' then
  if q.dataset<>'facts.us' or q.reason_code<>'odd_duration' then return false; end if;
  if coalesce(k->>'period_start','') !~ '^\d{4}-\d\d-\d\d$' or coalesce(k->>'period_end','') !~ '^\d{4}-\d\d-\d\d$' then return false; end if;
  return (k->>'period_end')::date-(k->>'period_start')::date between 1 and 400;
 when 'gp_prior_period_or_mixed_basis' then
  if q.dataset<>'facts.us' or q.reason_code<>'identity_gp' or k->>'period_end' is null then return false; end if;
  select * into g from public.filings where filing_id=case when pg_input_is_valid(k->>'filing_id','uuid') then (k->>'filing_id')::uuid end and market='US';
  if g.period_end is null then return false; end if;
  if g.period_end<>(k->>'period_end')::date then return true; end if;
  select max(source_concept) filter(where concept='revenue'),max(source_concept) filter(where concept='cost_of_revenue')
   into rev,cost from public.financial_facts f where f.filing_id=g.filing_id and f.mapping_gen=g.mapping_gen
    and f.period_start is not distinct from nullif(k->>'period_start','')::date and f.period_end=g.period_end and f.unit=k->>'unit'
    and (f.status='ok' or (q.payload->'fact_ids') ? f.fact_id::text);
  return rev is not null and cost is not null and (rev,cost) not in (
   ('us-gaap:Revenues','us-gaap:CostOfRevenue'),
   ('us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax','us-gaap:CostOfGoodsAndServicesSold'),
   ('us-gaap:SalesRevenueNet','us-gaap:CostOfGoodsSold'));
 when 'vendor_key_later_succeeded' then return q.dataset like 'vendor.%' and public.dq_vendor_pass(q,null);
 else return false;
 end case;
exception when datetime_field_overflow or invalid_datetime_format then return false;
end $$;

create or replace function public.dq_preview_disposition(p_rule jsonb,p_actor uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.dq_disposition_rules; n int; companies int; samples jsonb;
begin
 insert into public.dq_disposition_rules(dataset,reason_code,selector_id,selector_params,action,rationale,created_by)
 values(p_rule->>'dataset',p_rule->>'reason_code',p_rule->>'selector_id',coalesce(p_rule->'selector_params','{}'),p_rule->>'action',p_rule->>'rationale',p_actor)
 returning * into r;
 with matched as materialized (
  select q.id,coalesce(q.payload#>>'{key,issuer_id}',q.detail->>'issuer_id',q.payload->>'issuer_id',case when q.table_name='financial_facts' and pg_input_is_valid(split_part(q.natural_key,':',1),'uuid') then split_part(q.natural_key,':',1) end) issuer
  from public.dq_quarantine q where q.status='open' and q.dataset=r.dataset and q.reason_code=r.reason_code and public.dq_disposition_matches(q,r.selector_id)
 ), sample as (select * from matched order by random() limit 5)
 select count(*),count(distinct issuer),(select jsonb_agg(to_jsonb(q)||jsonb_build_object('original_url',coalesce(g.document_url,g.url),'vendor_path',v.object_path))
  from sample s join public.dq_quarantine q on q.id=s.id
  left join lateral (select f.document_url,f.url from public.filings f where f.filing_id::text=q.payload#>>'{key,filing_id}'
    or (f.source=case q.dataset when 'facts.us' then 'edgar' when 'facts.cn' then 'tushare' end and
     f.source_ref=coalesce(q.payload#>>'{candidate,filingRef}',q.payload#>>'{candidates,0,filingRef}',q.payload#>>'{key,source_ref}'))
    or f.filing_id in (select filing_id from public.financial_facts where fact_id=any(public.fact_item_members(q.payload))) limit 1) g on true
  left join public.vendor_retrievals t on t.retrieval_id::text=q.natural_key and q.table_name='vendor_retrievals'
  left join public.vendor_evidence_objects v on v.sha256=t.sha256)
 into n,companies,samples from matched;
 update public.dq_disposition_rules set preview_count=n where rule_id=r.rule_id;
 return jsonb_build_object('rule_id',r.rule_id,'preview_count',n,'issuers',companies,'samples',coalesce(samples,'[]'));
end $$;

-- Only adoption needs a statement-rule preflight. The final locked selection and every
-- write happen together. A changed candidate or revision invalidates the evaluation.
create or replace function public.dq_adoption_inputs(p_rule_id uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'dataset',q.dataset,'candidate',q.payload->'candidates'->((r.selector_params->>'candidate_index')::int)) order by q.id),'[]')
 from public.dq_disposition_rules r join public.dq_quarantine q using(dataset,reason_code)
 where r.rule_id=p_rule_id and r.status='draft' and r.action='adopt_candidate' and q.status='open' and public.dq_disposition_matches(q,r.selector_id)
$$;

create or replace function public.dq_apply_disposition(p_rule_id uuid,p_expected_count integer,p_actor uuid,p_checks jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.dq_disposition_rules; q public.dq_quarantine; ids uuid[]; n int; delta uuid[]; b uuid;
 idx int; verdict jsonb; checked jsonb; offsets jsonb:='{}'; issuer text; hooks jsonb:='[]';
begin
 select * into r from public.dq_disposition_rules where rule_id=p_rule_id for update;
 if not found or r.status<>'approved' or r.applied_at is not null or p_actor is null then raise exception 'not_applicable'; end if;
 if r.dataset in ('broker_research','judgments') then raise exception 'use_dedicated_resolver'; end if;
 if p_expected_count is null or p_expected_count<0 or r.preview_count is distinct from p_expected_count then raise exception 'preview_drift'; end if;
 select coalesce(array_agg(x.id),'{}') into ids from (
  select d.id from public.dq_quarantine d where d.dataset=r.dataset and d.reason_code=r.reason_code and d.status='open'
   and public.dq_disposition_matches(d,r.selector_id) order by d.id for update
 ) x;
 n:=cardinality(ids);
 -- Spec §9 and the explicit 10 -> 13 acceptance case also protect small previews.
 if abs(n-p_expected_count)>p_expected_count*0.05 then raise exception 'preview_drift'; end if;
 -- A standing policy never treats approval itself as evidence of a passing write.
 if r.action='auto_close_on_pass' then n:=0; ids:='{}'; end if;
 if r.action='adopt_candidate' and (select count(*) from jsonb_object_keys(p_checks))<>n then raise exception 'stale_evaluation'; end if;
 if r.action='adopt_candidate' then
  idx:=(r.selector_params->>'candidate_index')::int;
  if idx is null or idx<0 or r.reason_code<>'ambiguous_value' then raise exception 'invalid_choice'; end if;
  b:=gen_random_uuid();
  insert into public.ingest_batches(batch_id,producer,dataset,triggered_by) values(b,'dq-resolver',r.dataset,'manual');
 end if;
 for q in select * from public.dq_quarantine where id=any(ids) order by id loop
  delta:='{}';
  if r.action='adopt_candidate' then
   checked:=p_checks->(q.id::text);
   if checked->>'rev' is null or checked->>'issuer' is null or checked->'candidate' is distinct from q.payload->'candidates'->idx then raise exception 'stale_evaluation'; end if;
   issuer:=checked->>'issuer';
   verdict:=public.adopt_candidate(q.id,idx,b,(checked->>'rev')::bigint+coalesce((offsets->>issuer)::int,0),p_actor);
   if issuer is distinct from verdict->>'issuer_id' then raise exception 'stale_evaluation'; end if;
   offsets:=offsets||jsonb_build_object(issuer,coalesce((offsets->>issuer)::int,0)+1);
   delta:=array[(verdict->>'fact_id')::uuid];
  elsif r.action='accept' and q.table_name='financial_facts' and q.reason_code<>'reconcile_review' then
   if q.reason_code in ('same_day_conflict','reconcile_mismatch','lineage_conflict') then raise exception 'use_dedicated_resolver'; end if;
   perform 1 from public.fact_sync_scope s join public.financial_facts f using(issuer_id,market)
    where f.fact_id=any(public.fact_item_members(q.payload)) order by s.issuer_id for update of s;
   delta:=array(select fact_id from public.financial_facts where fact_id=any(public.fact_item_members(q.payload)) and status='quarantined');
   if q.dataset='facts.hk' then
    verdict:=public.resolve_hk_facts_quarantine(q.id,'{}'::uuid[],p_actor);
   else
    verdict:=public.resolve_facts_quarantine(q.id,'{}'::uuid[],p_actor);
   end if;
   delta:=array(select fact_id from public.financial_facts where fact_id=any(delta) and status='ok');
   if cardinality(delta)<>(verdict->>'promoted')::int then raise exception 'stale_evaluation'; end if;
  else
   update public.dq_quarantine set status=case r.action when 'reject' then 'resolved_reject' else 'resolved_accept' end,
    resolved_by=p_actor,resolved_at=now() where id=q.id;
  end if;
  update public.dq_quarantine set disposition_rule_id=r.rule_id,resolution_kind='rule' where id=q.id;
  insert into public.dq_disposition_changes values(r.rule_id,q.id,q.detail,delta);
 end loop;
 if b is not null then
  update public.ingest_batches set status='success',finished_at=clock_timestamp(),counts=jsonb_build_object('fetched',n,'inserted',n) where batch_id=b;
 end if;
 update public.dq_disposition_rules set applied_at=now(),applied_count=n where rule_id=r.rule_id;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'issuer',coalesce(d.detail->>'issuer_id',d.payload#>>'{key,issuer_id}'),
  'market',coalesce(d.detail->>'market',d.payload#>>'{key,market}'),'at',d.detail#>>'{hook,at}')),'[]') into hooks
 from public.dq_quarantine d where d.disposition_rule_id=r.rule_id and d.status='resolved_accept' and d.detail#>>'{hook,state}'='pending';
 return jsonb_build_object('rule_id',r.rule_id,'applied_count',n,'hooks',hooks);
end $$;

create or replace function public.dq_apply_disposition(p_rule_id uuid,p_expected_count integer,p_actor uuid) returns jsonb
language sql security definer set search_path=pg_catalog,public as $$
 select public.dq_apply_disposition(p_rule_id,p_expected_count,p_actor,'{}')
$$;

create or replace function public.dq_decide_disposition(p_rule_id uuid,p_op text,p_actor uuid,p_checks jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.dq_disposition_rules; ids uuid[]; targets jsonb; n int;
begin
 select * into r from public.dq_disposition_rules where rule_id=p_rule_id for update;
 if not found or p_actor is null then raise exception 'not_applicable'; end if;
 if p_op='approve' and r.status='draft' then
  update public.dq_disposition_rules set status='approved',approved_at=now(),approved_by=p_actor where rule_id=p_rule_id;
  return public.dq_apply_disposition(p_rule_id,r.preview_count,p_actor,p_checks);
 end if;
 if p_op is distinct from 'revoke' or r.status<>'approved' then raise exception 'not_applicable'; end if;
 ids:=array(select unnest(promoted) from public.dq_disposition_changes where rule_id=p_rule_id);
 perform 1 from public.fact_sync_scope s join public.financial_facts f using(issuer_id,market)
  where f.fact_id=any(ids) order by s.issuer_id for update of s;
 with changed as (
  update public.financial_facts set status='quarantined' where fact_id=any(ids) and status='ok' returning issuer_id,market
 ), bumped as (
  update public.fact_sync_scope s set state_rev=state_rev+1,updated_at=now()
   where (issuer_id,market) in (select issuer_id,market from changed) returning s.issuer_id,s.market
 ) select coalesce(jsonb_agg(jsonb_build_object('issuer',issuer_id,'market',market)),'[]') into targets from bumped where market in ('US','CN');
 update public.dq_quarantine d set status='open',resolved_by=null,resolved_at=null,disposition_rule_id=null,resolution_kind=null,
  detail=coalesce((select prior_detail from public.dq_disposition_changes where rule_id=p_rule_id and item_id=d.id),d.detail)
 where d.disposition_rule_id=p_rule_id;
 get diagnostics n=row_count;
 update public.dq_disposition_rules set status='revoked',revoked_by=p_actor,revoked_at=now() where rule_id=p_rule_id;
 return jsonb_build_object('rule_id',p_rule_id,'reopened',n,'hooks',targets);
end $$;

create or replace function public.dq_auto_close_on_pass(p_dataset text,p_keys jsonb) returns integer
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.dq_disposition_rules; n int; total int:=0;
begin
 for r in select * from public.dq_disposition_rules where dataset=p_dataset and action='auto_close_on_pass' and status='approved'
  and applied_at is not null order by approved_at,rule_id for update loop
  update public.dq_quarantine q set status='resolved_accept',resolved_by=r.approved_by,resolved_at=now(),disposition_rule_id=r.rule_id,resolution_kind='auto'
  where q.dataset=p_dataset and q.status='open' and q.reason_code=r.reason_code
   and case when q.table_name='vendor_retrievals' then public.dq_vendor_pass(q,p_keys) else p_keys ? q.natural_key end
   and public.dq_disposition_matches(q,r.selector_id);
  get diagnostics n=row_count;
  update public.dq_disposition_rules set applied_count=applied_count+n where rule_id=r.rule_id;
  total:=total+n;
 end loop;
 return total;
end $$;

revoke all on function public.dq_mark_manual(),public.dq_vendor_pass(public.dq_quarantine,jsonb),
 public.dq_disposition_matches(public.dq_quarantine,text),public.dq_apply_disposition(uuid,integer,uuid,jsonb)
 from public,anon,authenticated;
revoke all on function public.dq_disposition_stats(timestamptz),public.dq_preview_disposition(jsonb,uuid),
 public.dq_adoption_inputs(uuid),public.dq_apply_disposition(uuid,integer,uuid),
 public.dq_decide_disposition(uuid,text,uuid,jsonb),public.dq_auto_close_on_pass(text,jsonb) from public,anon,authenticated;
grant execute on function public.dq_disposition_stats(timestamptz),public.dq_preview_disposition(jsonb,uuid),
 public.dq_adoption_inputs(uuid),public.dq_apply_disposition(uuid,integer,uuid),
 public.dq_decide_disposition(uuid,text,uuid,jsonb),public.dq_auto_close_on_pass(text,jsonb) to service_role;
