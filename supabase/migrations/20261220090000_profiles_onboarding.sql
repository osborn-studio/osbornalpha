alter table public.profiles add column if not exists onboarding_dismissed_at timestamptz;
update public.profiles set onboarding_dismissed_at = now() where onboarding_dismissed_at is null;
