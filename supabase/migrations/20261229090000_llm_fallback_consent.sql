-- Existing personal configurations and new rows both require an explicit opt-in.
alter table public.llm_settings
  add column allow_platform_fallback boolean not null default false;
