-- Preserve latest-per-key dashboard semantics. The ruler scopes the same counts to a finished cycle.
-- The original dashboard has two columns. On replay the cycle overload has six.
-- Drop the wrapper before the overload it calls, then restore both ACLs below.
drop function if exists public.dq_reconcile_failed_counts();
drop function if exists public.dq_reconcile_failed_counts(text);
create function public.dq_reconcile_failed_counts(p_cycle_id text)
returns table(pair text, matched bigint, failed bigint, unlinked bigint, not_compared bigint)
language sql stable security definer set search_path = public as $$
  select l.pair,
         count(*) filter (where l.outcome = 'compared' and l.passed),
         count(*) filter (where l.outcome = 'compared' and not l.passed),
         count(*) filter (where l.outcome = 'left_unlinked'),
         count(*) filter (where l.outcome not in ('compared','left_unlinked'))
    from (select distinct on (r.pair, r.natural_key) r.pair, r.passed, r.outcome
            from public.dq_reconciliations r
           where p_cycle_id is null or r.cycle_id = p_cycle_id
           order by r.pair, r.natural_key, r.created_at desc, r.id desc) l
   group by l.pair
$$;
revoke execute on function public.dq_reconcile_failed_counts(text) from public, anon, authenticated;
grant execute on function public.dq_reconcile_failed_counts(text) to service_role;

create function public.dq_reconcile_failed_counts()
returns table(pair text, matched bigint, failed bigint, unlinked bigint, not_compared bigint)
language sql stable security definer set search_path = public as $$
  select * from public.dq_reconcile_failed_counts(null::text)
$$;
revoke execute on function public.dq_reconcile_failed_counts() from public, anon, authenticated;
grant execute on function public.dq_reconcile_failed_counts() to service_role;
