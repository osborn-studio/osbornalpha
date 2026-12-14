// src/lib/macro/deps.ts
// Production wiring for the macro write paths (spec §4.4): MacroDb over Supabase (service reads and writes), the private macro-raw
// evidence store, the DQ TableClient, the global fetch and the real clock. Used by
// /api/cron/macro-sync and /api/macro/ingest; tests mock this module and inject memory doubles.
import {getAdminSupabase} from '../supabase/admin';
import {supabaseTableClient} from '../db/table-client';
import {supabaseMacroDb} from './db';
import {supabaseEvidenceStore} from './evidence';
import {productionMacroJudgmentHook} from '../judgments/on-macro-published';
import type {OnPublished} from './snapshots';
import type {IngestDeps} from './ingest';

export interface MacroDeps extends IngestDeps{onPublished?:OnPublished;fetch:typeof fetch;sleep:(ms:number)=>Promise<void>}

export function productionMacroDeps(opts:{codeVersion:string;triggeredBy?:'cron'|'script'}):MacroDeps{
 const admin=getAdminSupabase();
 return {
  db:supabaseMacroDb({admin,anon:admin}),
  evidence:supabaseEvidenceStore(admin),
  tables:supabaseTableClient(admin),
  codeVersion:opts.codeVersion,
  onPublished:productionMacroJudgmentHook({codeVersion:opts.codeVersion,triggeredBy:opts.triggeredBy??'script'}),
  now:()=>new Date(),
  fetch:(input,init)=>globalThis.fetch(input,init),
  sleep:(ms)=>new Promise<void>(r=>setTimeout(r,ms)),
 };
}
