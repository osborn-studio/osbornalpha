-- Keep the source audience gate and exclude nonstandard periods from evidence reads.
create or replace function public.company_fact_evidence(p_fact_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if coalesce(cardinality(p_fact_ids), 0) > 100 then
    raise exception 'invalid_read' using errcode = '22023', detail = 'at most 100 fact ids per call';
  end if;
  select coalesce(jsonb_object_agg(e.fact_id::text, jsonb_build_object(
      'fact_id', e.fact_id, 'raw_hash', e.raw_hash, 'snapshot_sha256', e.snapshot_sha256, 'snapshot_path', e.snapshot_path,
      'hash_locator', e.hash_locator, 'json_pointer', e.json_pointer, 'field', e.field, 'source', e.source, 'api', e.api, 'url', e.url,
      'params', e.params, 'captured_at', e.captured_at, 'http_status', e.http_status, 'page', e.page, 'index_version', e.index_version,
      'run_id', f.run_id, 'code_version', b.code_version, 'tool_versions', b.tool_versions, 'mapping_version', f.mapping_version)), '{}'::jsonb)
    into v
  from public.company_fact_evidence e
  join public.financial_facts f on f.fact_id = e.fact_id and f.duration <> 'NONSTANDARD' and f.status = 'ok'
  join public.filings g on g.filing_id = f.filing_id and g.mapping_gen = f.mapping_gen
  join public.fact_sync_runs r on r.run_id = f.run_id and r.status = 'published'
  join public.ingest_batches b on b.batch_id = r.batch_id
  where (current_setting('role') = 'service_role' or (select public.source_is_admin())
    or array[e.source,g.source] <@ ((select public.allowed_sources())::text[]))
    and e.fact_id = any(coalesce(p_fact_ids, '{}'::uuid[]));
  return v;
end $$;
