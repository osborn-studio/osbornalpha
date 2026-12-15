-- Apply only after SEC coverage review. search_securities runs with the caller's RLS.
alter policy "stocks_universe public read" on public.stocks_universe to anon, authenticated
  using ((select public.source_is_admin()) or source = any(((select public.allowed_sources()))::text[]));
alter policy "security aliases public read" on public.security_aliases to anon, authenticated
  using ((select public.source_is_admin()) or source = any(((select public.allowed_sources()))::text[]));
alter policy "active security memberships public read" on public.security_universe_memberships to anon, authenticated
  using ((select public.source_is_admin()) or
    (is_active and source = any(((select public.allowed_sources()))::text[])));

-- The local research runtime sets auth.uid() transactionally and never assumes
-- the authenticated role. Its existing self-read policy protects profiles.
grant execute on function public.allowed_sources() to alpha_s4_runtime;
drop policy if exists "research security identities" on public.stocks_universe;
create policy "research security identities" on public.stocks_universe
  for select to alpha_s4_runtime using (
    (select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin'))
    or source = any(((select public.allowed_sources()))::text[])
  );
drop policy if exists "research security aliases" on public.security_aliases;
create policy "research security aliases" on public.security_aliases
  for select to alpha_s4_runtime using (
    (select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin'))
    or source = any(((select public.allowed_sources()))::text[])
  );
