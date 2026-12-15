-- The authenticated role is assigned by PostgREST from verified JWTs.
create or replace function public.source_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select current_setting('role') = 'authenticated'
    and coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','') = 'aal2'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
$$;
