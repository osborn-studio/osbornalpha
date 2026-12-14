import {describe,expect,it,vi} from 'vitest';
import {dayDigest,GENESIS_PREV,JUDGMENT_LEAF_FIELDS} from './ledger';
import {runLedger,type LedgerJobDeps} from './ledger-job';
import type {DayDigest,LedgerRow} from './types';

const apply={enabled:true,preview:false};
function memory(first:string|null='2026-04-01',last:DayDigest|null=null){
 const stored:DayDigest[]=last?[last]:[];
 return {
  stored,codeVersion:'abcdef1',now:vi.fn(()=>new Date('2026-04-05T17:01:00-07:00')),
  lastDigest:vi.fn(async()=>stored.at(-1)??null),firstJudgmentDay:vi.fn(async()=>first),
  rowsForDay:vi.fn(async(day:string):Promise<LedgerRow[]>=>day===first?[{day,kind:'j',row_id:'private',
   payload:Object.fromEntries(JUDGMENT_LEAF_FIELDS.map(k=>[k,null]))}]:[]),
  append:vi.fn<LedgerJobDeps['append']>(async d=>{stored.push(d);}),
 };
}

describe('daily ledger',()=>{
 it('does nothing when disabled',async()=>{
  const db=memory();
  expect(await runLedger(db,{...apply,enabled:false})).toEqual({status:'disabled',days:[],error:null});
  for(const fn of [db.now,db.lastDigest,db.firstJudgmentDay,db.rowsForDay,db.append])expect(fn).not.toHaveBeenCalled();
 });
 it('is idle without judgments',async()=>{
  expect((await runLedger(memory(null),apply)).status).toBe('idle');
 });
 it('continues through yesterday UTC exactly once',async()=>{
  const prev=dayDigest('2026-04-04',4,GENESIS_PREV,[]),db=memory(null,prev);
  expect((await runLedger(db,apply)).days).toHaveLength(1);
  expect(db.append).toHaveBeenCalledWith(dayDigest('2026-04-05',5,prev.digest,[]),[],db.codeVersion);
  expect((await runLedger(db,apply)).status).toBe('idle');
 });
 it('previews the same five days including empty days without writing',async()=>{
  const db=memory(),preview=await runLedger(db,{...apply,preview:true});
  expect(preview.status).toBe('preview');
  expect(db.append).not.toHaveBeenCalled();
  expect(preview.days.map(d=>d.n_judgments)).toEqual([1,0,0,0,0]);
  expect(preview.days[0]).toEqual({day:'2026-04-01',digest:expect.stringMatching(/^[a-f0-9]{64}$/),n_judgments:1,n_settlements:0});
  expect((await runLedger(db,apply)).days).toEqual(preview.days);
 });
 it('catches up in runs of at most 60 days',async()=>{
  const db=memory('2026-01-06'),first=await runLedger(db,apply);
  expect(first.status).toBe('success');expect(first.days).toHaveLength(60);
  expect((await runLedger(db,apply)).days).toHaveLength(30);
 });
 it('keeps only completed days and stops at the first refusal',async()=>{
  const db=memory();
  db.append.mockImplementationOnce(async()=>{}).mockRejectedValueOnce({code:'unanchored_rows',message:'private'});
  const r=await runLedger(db,apply);
  expect(r).toMatchObject({status:'error',error:{code:'unanchored_rows',day:'2026-04-02'}});
  expect(r.days.map(d=>d.day)).toEqual(['2026-04-01']);
  expect(db.rowsForDay).toHaveBeenCalledTimes(2);
 });
});
