-- Client sessions can only create user runs at the current time. Keep the
-- clock immutable: editing a run must never extend its retention.
create or replace function public.guard_run_retention()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.created_at, new.origin, new.user_id, new.id)
      is distinct from (old.created_at, old.origin, old.user_id, old.id) then
    raise exception 'immutable run identity';
  end if;
  if tg_op = 'INSERT' and current_user = 'authenticated' then
    new.created_at := clock_timestamp();
  end if;
  return new;
end
$$;
drop trigger if exists guard_run_retention on public.ai_runs;
create trigger guard_run_retention before insert or update on public.ai_runs
  for each row execute function public.guard_run_retention();
alter policy "ai_runs own insert" on public.ai_runs with check (auth.uid() = user_id and origin = 'user');
alter policy "ai_runs own update" on public.ai_runs using (auth.uid() = user_id and origin = 'user')
  with check (auth.uid() = user_id and origin = 'user');
grant select, delete on public.ai_runs to authenticated;
drop policy if exists "delete own user runs" on public.ai_runs;
create policy "delete own user runs" on public.ai_runs for delete to authenticated
  using (auth.uid() = user_id and origin = 'user');

-- Child steps and citations already reference ai_runs ON DELETE CASCADE.
create or replace function public.expire_assistant_runs()
returns bigint language plpgsql security definer set search_path = '' as $$
declare removed bigint;
begin
  delete from public.ai_runs where origin = 'user' and created_at <= now() - interval '90 days';
  get diagnostics removed = row_count;
  return removed;
end
$$;
revoke all on function public.expire_assistant_runs() from public, anon, authenticated;
grant execute on function public.expire_assistant_runs() to service_role;

-- A retry after a dropped HTTP response cannot record the same card twice.
create unique index if not exists decision_confirmation_once
on public.decisions(user_id, (source_ref->>'confirmation'))
where source_type = 'copilot' and source_ref ? 'confirmation';
