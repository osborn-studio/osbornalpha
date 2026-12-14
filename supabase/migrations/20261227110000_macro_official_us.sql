insert into public.source_audience(source,audience) values
 ('treasury','public'),('bls','public'),('eia','admin'),('nyfed','admin')
on conflict (source) do update set audience=excluded.audience;

alter table public.macro_evidence_objects
 drop constraint macro_evidence_objects_adapter_check,
 add constraint macro_evidence_objects_adapter_check check
 (adapter in ('fred_csv','akshare','federalreserve','treasury','bls','eia','nyfed'));

-- Preserve old vintages and their RLS. Equal values need a new vintage once
-- when evidence changes publisher, and again when derived inputs change.
-- Refuse to patch an unknown function body. Keep locking, fencing, rejected
-- values and revision policy exactly as installed.
do $migration$
declare
 original text := pg_get_functiondef('public.macro_write_observations(uuid,text,jsonb,uuid)'::regprocedure);
 marker text := $old$elsif cur.value = v_new then v_action := 'duplicate';$old$;
 replacement text := $new$elsif cur.value = v_new and v_avail >= cur.available_at and (
      (v_native and exists (
        select 1 from public.macro_retrievals r
        join public.macro_evidence_objects old_e on old_e.sha256 = r.sha256
        join public.macro_evidence_objects new_e on new_e.sha256 = v_ret.sha256
        where r.retrieval_id = cur.retrieval_id and old_e.adapter = 'fred_csv'
          and new_e.adapter in ('federalreserve','treasury','bls','eia','nyfed')))
      or (not v_native and g.series_id like 'US\_%' and cur.derived_from is distinct from v_inputs)
    ) then v_action := 'versioned';
    elsif cur.value = v_new then v_action := 'duplicate';$new$;
begin
 if strpos(original,replacement)>0 then return; end if;
 if strpos(original,marker)=0 then raise exception 'unexpected macro writer definition'; end if;
 execute replace(original,marker,replacement);
end
$migration$;

-- One grouped v1 POST per run. Reserve before network I/O even on failures.
create table if not exists public.macro_bls_budget (
 day date primary key, calls integer not null, last_call timestamptz not null
);
alter table public.macro_bls_budget enable row level security;
revoke all on public.macro_bls_budget from public,anon,authenticated;
create or replace function public.macro_reserve_bls() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.macro_bls_budget as b values ((now() at time zone 'UTC')::date,1,now())
 on conflict (day) do update set calls=b.calls+1,last_call=now()
 where b.calls<20 and b.last_call<=now()-interval '10 seconds';
 return found;
end
$$;
revoke all on function public.macro_reserve_bls() from public,anon,authenticated;
grant execute on function public.macro_reserve_bls() to service_role;
