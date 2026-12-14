-- Match dq_reconcile_failed_counts(): filter only after selecting the latest result per key.
create or replace function public.dq_unlinked_reasons()
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 with latest as (
  select distinct on (r.pair,r.natural_key) r.pair,r.outcome,r.detail,r.created_at
  from public.dq_reconciliations r
  order by r.pair,r.natural_key,r.created_at desc,r.id desc
 ), reasons as (
  select pair,case when detail->>'unlinked_reason' in ('filing_absent','accession_mismatch','period_mismatch')
                   then detail->>'unlinked_reason' else 'unknown' end as reason,
         count(*) as n,min(created_at) as oldest_at
  from latest where outcome='left_unlinked'
  group by 1,2
 )
 select coalesce(jsonb_agg(r order by r.pair,r.reason),'[]'::jsonb) from reasons r
$$;
revoke execute on function public.dq_unlinked_reasons() from public,anon,authenticated;
grant execute on function public.dq_unlinked_reasons() to service_role;
