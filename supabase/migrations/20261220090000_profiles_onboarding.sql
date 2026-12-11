do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'onboarding_dismissed_at') then
    alter table public.profiles add column onboarding_dismissed_at timestamptz;
    -- Only profiles present on first application should skip the guide.
    update public.profiles set onboarding_dismissed_at = now() where onboarding_dismissed_at is null;
  end if;
end $$;
