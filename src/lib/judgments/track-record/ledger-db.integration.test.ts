// The first ledger day depends on the entire judgments table. Isolate it from parallel suites.
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {PoolClient} from 'pg';
import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {freshMigratedDatabase,type FreshDatabase} from '../../documents/fresh-db';
import {judgmentFixture,methodologyFixture,settlementFixture,type MethodologySync} from '../db-contract';
import {dayDigest,GENESIS_PREV,JUDGMENT_LEAF_FIELDS,leafOf,SETTLEMENT_LEAF_FIELDS} from './ledger';
import {runLedger} from './ledger-job';
import type {DayDigest,Leaf,LedgerRow} from './types';

const enabled=!!process.env.S4_TEST_STATE;
const day='2026-01-02',next='2026-01-03',third='2026-01-04';
const stamp='2026-01-02T00:00:00.123456Z';
const utc=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const tables=['judgment_ledger_digests','judgment_ledger_leaves'];

describe.skipIf(!enabled)('judgment ledger on PostgreSQL',()=>{
 let db:FreshDatabase,c:PoolClient,batch:string,m:MethodologySync;
 const sync=(method:MethodologySync)=>c.query("select public.sync_methodology($1,'script',null)",[method]);
 beforeAll(async()=>{
  db=await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!,'utf8')).adminUrl);
 },120000);
 afterAll(async()=>{await db?.drop();});
 beforeEach(async()=>{
  c=await db.pool.connect();
  await c.query(`begin;
   set local time zone 'America/Los_Angeles';
   grant usage on schema public to anon,authenticated,service_role;
   grant select on public.judgments,public.judgment_settlements,public.judgment_methodologies to anon,authenticated,service_role`);
  batch=randomUUID();
  await c.query("insert into public.ingest_batches(batch_id,producer,dataset) values($1,'ts-judgments','judgments.ztest')",[batch]);
  m=methodologyFixture({publishable:true});
  await sync(m);
 });
 afterEach(async()=>{try{await c.query('rollback');}finally{c.release();}});

 async function rejected(run:()=>Promise<unknown>,message:string,code='23514'){
  await c.query('savepoint expected_error');
  try{await expect(run()).rejects.toMatchObject({code,message:expect.stringContaining(message)});}
  finally{await c.query('rollback to expected_error; release savepoint expected_error');}
 }
 async function judgment(method=m,registered_at=stamp){
  const {row}=judgmentFixture(method,batch);
  await c.query('insert into public.judgments select * from jsonb_populate_record(null::public.judgments,$1)',
   [{...row,registered_at,created_at:registered_at,retrospective:true}]);
  return row.judgment_id;
 }
 async function settlement(judgment_id:string,settled_at='2026-01-02T23:59:59.654321Z'){
  const settlement_id=randomUUID();
  await c.query('insert into public.judgment_settlements select * from jsonb_populate_record(null::public.judgment_settlements,$1)',
   [{...settlementFixture(batch),settlement_id,judgment_id,seq:1,settled_at,request_key:randomUUID(),request_digest:'a'.repeat(64)}]);
  return settlement_id;
 }
 const rows=async(d=day)=>(await c.query<LedgerRow>('select kind,row_id,day::text,payload from public.judgment_ledger_rows($1)',[d])).rows;
 const append=async(d:DayDigest,leaves:Leaf[])=>(await c.query('select public.append_ledger_digest($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) v',
  [d.day,d.seq,d.n_judgments,d.n_settlements,d.leaves_sha256,d.prev_digest,d.digest,d.algorithm_version,'abcdef1',JSON.stringify(leaves)])).rows[0].v;

 it('appends two consecutive UTC days and is idle on retry',async()=>{
  await settlement(await judgment(),next+'T00:00:00Z');
  await c.query('set local role service_role');
  const deps={
   now:()=>new Date(third),codeVersion:'abcdef1',rowsForDay:rows,append,
   firstJudgmentDay:async()=>(await c.query("select (min(registered_at) at time zone 'UTC')::date::text d from public.judgments")).rows[0].d,
   lastDigest:async()=>(await c.query('select day::text,seq,digest from public.judgment_ledger_digests order by day desc limit 1')).rows[0]??null,
  };
  const options={enabled:true,preview:false};
  expect(await runLedger(deps,options)).toMatchObject({status:'success',days:[
   {day,n_judgments:1,n_settlements:0},{day:next,n_judgments:0,n_settlements:1},
  ]});
  expect(await runLedger(deps,options)).toEqual({status:'idle',days:[],error:null});
  expect((await c.query('select day::text,kind from public.judgment_ledger_leaves order by day')).rows).toEqual([{day,kind:'j'},{day:next,kind:'s'}]);
 });

 it('freezes the claim at registration',async()=>{
  const {row,queue}=judgmentFixture(m,batch);
  await c.query('select public.register_judgment($1,$2)',[row,queue]);
  await rejected(()=>c.query("update public.judgments set claim='{}' where judgment_id=$1",[row.judgment_id]),'append_only:judgments');
 });

 it('reads exact UTC leaf fields under the caller’s visibility policy',async()=>{
  const hidden=methodologyFixture();await sync(hidden);
  const j=await judgment(),s=await settlement(j);
  const privateJ=await judgment(hidden),privateS=await settlement(privateJ);
  await judgment(m,next+'T00:00:00Z');
  await c.query('set local role service_role');
  const all=await rows();
  expect(all.map(r=>r.row_id).sort()).toEqual([j,s,privateJ,privateS].sort());
  for(const {kind,day:d,payload:p,row_id} of all){
   expect(d).toBe(day);
   expect(Object.keys(p).sort()).toEqual([...(kind==='j'?JUDGMENT_LEAF_FIELDS:SETTLEMENT_LEAF_FIELDS)].sort());
   if(kind==='j'){
    expect(p).toMatchObject({judgment_id:row_id,as_of:day,registered_at:stamp});
    for(const k of ['registered_at','settle_after','settle_by'])expect(p[k]).toMatch(utc);
   }else{
    expect(p).toMatchObject({settlement_id:row_id,settled_at:'2026-01-02T23:59:59.654321Z'});
    expect(p.settled_at).toMatch(utc);
   }
  }
  await c.query('set local role anon');
  expect((await rows()).map(r=>r.row_id).sort()).toEqual([j,s].sort());
 });

 it('validates genesis, continuity, exact multisets and per-kind counts before appending',async()=>{
  await settlement(await judgment());
  const leaves=(await rows()).map(leafOf),first=dayDigest(day,1,GENESIS_PREV,leaves);
  const bad=(patch:Partial<DayDigest>,error:string)=>rejected(()=>append({...first,...patch},leaves),error);
  for(const offset of [0,1]){
   const today=(await c.query("select ((now() at time zone 'UTC')::date + $1::integer)::text d",[offset])).rows[0].d;
   await bad({day:today},'ledger_day_not_closed');
  }
  await bad({day:next},'ledger_gap');
  await bad({seq:2},'ledger_seq');
  await bad({prev_digest:'a'.repeat(64)},'ledger_prev_mismatch');
  await bad({n_judgments:2,n_settlements:0},'ledger_leaves_mismatch');
  const extra={...leaves[0],row_id:randomUUID()};
  for(const wrong of [leaves.slice(1),[...leaves,extra],[extra,leaves[1]],[...leaves,leaves[0]]]){
   await rejected(()=>append(dayDigest(day,1,GENESIS_PREV,wrong),wrong),'ledger_leaves_mismatch');
  }
  await c.query('set local role service_role');
  expect(await append(first,leaves)).toEqual({status:'inserted'});
  const second=dayDigest(next,2,first.digest,[]);
  await rejected(()=>append({...second,day:third},[]),'ledger_gap');
  await rejected(()=>append({...second,seq:3},[]),'ledger_seq');
  await rejected(()=>append({...second,prev_digest:GENESIS_PREV},[]),'ledger_prev_mismatch');
  expect(await append(second,[])).toEqual({status:'inserted'});
  await rejected(()=>append(second,[]),'ledger_gap');
  expect((await c.query('select n_judgments,n_settlements from public.judgment_ledger_digests where seq=2')).rows).toEqual([{n_judgments:0,n_settlements:0}]);
 });

 it.each(['j','s'])('detects a late %s on an earlier UTC day',async kind=>{
  const id=await judgment();
  const leaves=(await rows()).map(leafOf),first=dayDigest(day,1,GENESIS_PREV,leaves);
  await append(first,leaves);
  const second=dayDigest(next,2,first.digest,[]);
  await append(second,[]);
  if(kind==='j')await judgment(m,day+'T12:00:00Z');else await settlement(id);
  await rejected(()=>append(dayDigest(third,3,second.digest,[]),[]),'unanchored_rows');
 });

 it('protects both tables even from owner mutations and limits app roles to reads',async()=>{
  await judgment();
  const leaves=(await rows()).map(leafOf),first=dayDigest(day,1,GENESIS_PREV,leaves);
  await append(first,leaves);
  for(const t of tables){
   for(const sql of [`update public.${t} set day=day`,`delete from public.${t}`,`truncate public.${t} cascade`]){
    await rejected(()=>c.query(sql),`append_only:${t}`);
   }
   expect((await c.query('select relrowsecurity from pg_class where oid=$1::regclass',['public.'+t])).rows[0].relrowsecurity).toBe(true);
  }
  for(const role of ['anon','authenticated','service_role']){
   await c.query(`set local role ${role}`);
   for(const t of tables){
    expect((await c.query(`select * from public.${t}`)).rows).toHaveLength(1);
    expect((await c.query("select has_table_privilege(current_user,$1,'INSERT,UPDATE,DELETE,TRUNCATE') writable",['public.'+t])).rows[0].writable).toBe(false);
   }
   if(role!=='service_role')await rejected(()=>append(first,leaves),'permission denied','42501');
  }
 });

 it('reports only formerly public versions with their count and visibility event time',async()=>{
  const never=methodologyFixture(),visible=methodologyFixture({publishable:true});
  await sync(never);await sync(visible);
  await judgment(never);await judgment(visible);await judgment();await judgment();
  await sync({...m,publishable:false});
  const event=(await c.query("select occurred_at from public.judgment_methodology_events where methodology_id=$1 and event='publishable_changed'",[m.methodology_id])).rows[0];
  await c.query('set local role anon');
  expect((await c.query('select * from public.track_record_hidden_methods()')).rows).toEqual([
   {methodology_id:m.methodology_id,version:m.version,n_judgments:'2',hidden_since:event.occurred_at},
  ]);
 });
});
