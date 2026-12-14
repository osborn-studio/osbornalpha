-- Keep the manifest array contract. Only abandoned runs carry a diagnostic object.
-- A takeover can attest only to persisted stages, before their rows are pruned.
create or replace function public.fact_abandon_run(p_run uuid, p_prune_filings boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.fact_sync_runs set status = 'abandoned',
    manifest = case when manifest <> '[]'::jsonb then manifest else jsonb_build_array(jsonb_build_object(
      'reason', case when p_prune_filings then 'superseded' else 'explicit_abandon' end,
      'completed_steps', array_remove(array['begin_run',
        case when exists(select 1 from public.filings where run_id = p_run) then 'stage_filings' end,
        case when exists(select 1 from public.financial_facts where run_id = p_run) then 'stage_facts' end
      ], null))) end
  where run_id = p_run and status = 'staged';
  delete from public.financial_facts where run_id = p_run;
  if p_prune_filings then
    perform set_config('facts.allow_filing_delete', 'on', true);
    delete from public.filings g
    where g.run_id = p_run and g.mapping_gen = 0
      and not exists (select 1 from public.financial_facts f where f.filing_id = g.filing_id);
    perform set_config('facts.allow_filing_delete', 'off', true);
  end if;
end $$;
revoke execute on function public.fact_abandon_run(uuid, boolean) from public, anon, authenticated, service_role;

-- Keep the original one-argument RPC for existing callers. Same scope lock and
-- idempotency checks prevent a late retry from replacing the first reason.
create or replace function public.abandon_sync_run(p_run uuid, p_reason text, p_steps text[])
returns void language plpgsql security definer set search_path = public as $$
declare r public.fact_sync_runs;
begin
  select * into r from public.fact_sync_runs where run_id = p_run;
  if not found then raise exception 'run_not_found' using errcode = 'P0002'; end if;
  perform public.fact_scope_lock(r.issuer_id, r.market, r.batch_id);
  select * into r from public.fact_sync_runs where run_id = p_run for update;
  if r.status = 'published' then raise exception 'run_published' using errcode = 'P0001'; end if;
  if r.status = 'abandoned' then return; end if;
  update public.fact_sync_runs set manifest = jsonb_build_array(jsonb_build_object(
    'reason', p_reason, 'completed_steps', p_steps)) where run_id = p_run;
  perform public.fact_abandon_run(p_run, false);
end $$;
revoke execute on function public.abandon_sync_run(uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.abandon_sync_run(uuid, text, text[]) to service_role;
