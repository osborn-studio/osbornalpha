-- Replace only the original single-column level checks, independent of their names.
do $$
declare t regclass; c record;
begin
 foreach t in array array['public.industry_vendor_runs'::regclass,'public.industry_vendor_classifications'::regclass] loop
  for c in select conname from pg_constraint
   where conrelid=t and contype='c' and conkey=array[(select attnum from pg_attribute where attrelid=t and attname='level')]
  loop
   execute format('alter table %s drop constraint %I',t,c.conname);
  end loop;
  execute format('alter table %s add constraint vendor_level_range check (level between 1 and 3)',t);
 end loop;
end $$;

alter table public.industry_vendor_classifications add column if not exists parent_code text;
alter table public.industry_vendor_classifications drop constraint if exists vendor_classification_parent;
alter table public.industry_vendor_classifications add constraint vendor_classification_parent check ((level=1) = (parent_code is null));

create index if not exists vendor_retrievals_template_fetched on public.vendor_retrievals(query_template_id,fetched_at desc);

create or replace function public.stage_industry_vendor_rows(p_run uuid,p_table text,p_rows jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, public as $$
declare r public.industry_vendor_runs; n integer;
begin
 if p_table is null or p_table not in ('memberships','observations','classifications') then raise exception 'invalid_table' using errcode='23514'; end if;
 select * into r from public.industry_vendor_runs where run_id=p_run for update;
 if r.status is distinct from 'building' then raise exception 'run_not_building' using errcode='23514'; end if;
 if (p_table='memberships')<>(r.kind='memberships') then raise exception 'wrong_run_kind' using errcode='23514'; end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x
  where (x->>'retrieval_id' is not null or p_table<>'observations' or x->>'status'='ok')
   and not exists(select 1 from public.vendor_retrievals v where v.retrieval_id=(x->>'retrieval_id')::uuid and v.vendor=r.vendor and v.outcome='ok'))
 then raise exception 'retrieval_not_ok' using errcode='23514'; end if;
 if p_table='memberships' then
  insert into public.industry_vendor_memberships select p_run,code,security_code,security_name,retrieval_id,locator
   from jsonb_to_recordset(p_rows) x(code text,security_code text,security_name text,retrieval_id uuid,locator jsonb);
 elsif p_table='classifications' then
  insert into public.industry_vendor_classifications(run_id,code,vendor_code,name_zh,scheme_label,level,retrieval_id,parent_code)
   select p_run,code,vendor_code,name_zh,scheme_label,level,retrieval_id,parent_code
   from jsonb_to_recordset(p_rows) x(code text,vendor_code text,name_zh text,scheme_label text,level integer,retrieval_id uuid,parent_code text);
 else
  insert into public.industry_vendor_observations select p_run,code,metric,period_start,period_end,duration,status,missing_reason,
   value_text,value_text::numeric,unit,vendor_as_of,retrieval_id,locator from jsonb_to_recordset(p_rows)
   x(code text,metric text,period_start date,period_end date,duration text,status text,missing_reason text,value_text text,unit text,vendor_as_of timestamptz,retrieval_id uuid,locator jsonb);
 end if;
 get diagnostics n=row_count; return n;
end $$;
revoke execute on function public.stage_industry_vendor_rows(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.stage_industry_vendor_rows(uuid,text,jsonb) to service_role;
