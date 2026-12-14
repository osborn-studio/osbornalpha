import {describe,expect,it,vi} from 'vitest';
import {GENESIS_PREV,JUDGMENT_LEAF_FIELDS,SETTLEMENT_LEAF_FIELDS,dayDigest,leafOf} from './ledger';
import type {LedgerRow} from './types';
import {verifyLedger,type VerifySource} from './verify';

const day='2028-02-28';
const blank=(fields:readonly string[])=>Object.fromEntries(fields.map(f=>[f,null]));
const j:LedgerRow={day,kind:'j',row_id:'a',payload:{...blank(JUDGMENT_LEAF_FIELDS),judgment_id:'a',claim:{selected:'A'}}};
const s:LedgerRow={day,kind:'s',row_id:'a',payload:{...blank(SETTLEMENT_LEAF_FIELDS),settlement_id:'a',judgment_id:'a',outcome:'hit'}};
const leaves=[leafOf(j),leafOf(s)];
const first=dayDigest(day,1,GENESIS_PREV,leaves);
const last=dayDigest('2028-02-29',2,first.digest,[]);
const source:VerifySource={
 digests:async()=>[first,last],
 leaves:async d=>d===day?leaves:[],
 publicRows:async d=>d===day?[j,s]:[],
 anchored:async()=>[first,last],
};
const check=(changes:Partial<VerifySource>)=>verifyLedger({...source,...changes},{});

describe('verifyLedger (§7.8)',()=>{
 it('checks both kinds even with the same id',async()=>{
  expect(await check({})).toEqual({ok:true,days:2,leaves:2,public_rows_checked:2,hidden_rows:0,problems:[]});
 });
 it('counts hidden leaves and tolerates one unpublished latest anchor',async()=>{
  expect(await check({publicRows:async d=>d===day?[j]:[],anchored:async()=>[first]}))
   .toMatchObject({ok:true,public_rows_checked:1,hidden_rows:1,problems:[]});
 });
 it('detects a changed judgment',async()=>{
  expect((await check({publicRows:async d=>d===day?[{...j,payload:{...j.payload,claim:'B'}},s]:[]})).problems)
   .toEqual([{day,code:'row_hash_mismatch',row_id:'a'}]);
 });
 it('detects a deleted settlement and its missing leaf',async()=>{
  expect((await check({leaves:async d=>d===day?[leaves[0]]:[]})).problems).toEqual(expect.arrayContaining([
   {day,code:'leaves_sha256_mismatch'},{day,code:'count_mismatch'},{day,code:'row_missing_leaf',row_id:'a'},
  ]));
 });
 it('checks the whole chain but only reads leaves and rows inside the range',async()=>{
  const read=vi.fn(source.leaves),rows=vi.fn(source.publicRows);
  const report=await verifyLedger({...source,leaves:read,publicRows:rows,digests:async()=>[{...first,digest:'bad'},last]},
   {from:last.day,to:last.day});
  expect(report.ok).toBe(false);
  expect(report.problems).toContainEqual({day,code:'digest_mismatch'});
  expect(report.problems).toContainEqual({day:last.day,code:'prev_mismatch'});
  for(const fn of [read,rows])expect(fn.mock.calls).toEqual([[last.day]]);
 });
 it('compares all anchor fields and flags missing earlier days',async()=>{
  expect((await check({anchored:async()=>[{...first,n_judgments:0},last]})).problems).toEqual([{day,code:'anchor_mismatch'}]);
  expect((await check({anchored:async()=>[last]})).problems).toEqual([{day,code:'anchor_missing'}]);
 });
});
