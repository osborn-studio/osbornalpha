// src/lib/judgments/track-record/ledger.test.ts
import {describe,expect,it} from 'vitest';
import {digest,sha256} from '../canonical';
import {GENESIS_PREV,JUDGMENT_LEAF_FIELDS,LEDGER_ALGORITHM,SETTLEMENT_LEAF_FIELDS,dayDigest,leafOf,leavesSha256,verifyChain} from './ledger';
import type {Leaf,LedgerRow} from './types';

const day='2028-02-28',instant=day+'T02:03:04.123456Z';
const judgment={
 judgment_id:'a',subject_type:'macro_region',subject_key:'CN',judgment_type:'macro_regime',
 methodology_id:'macro_regime',methodology_version:'v2',kind:'categorical',as_of:day,registered_at:instant,
 retrospective:false,inputs_hash:'abc',abstained:false,abstain_reason:null,claim:{selected:'A'},
 condition:{zh:'仍为 A',en:'Still A'},horizon:{n:3},target:{period:'2028-05'},label_policy:'cutoff_vintage',
 settle_after:null,settle_by:null,
};
const settlement={
 settlement_id:'b',judgment_id:'a',seq:1,kind:'settled',outcome:'hit',realized:{class:'A'},evidence:[],
 resolver:'macro_regime',resolver_version:'v2',reason:null,settled_at:instant,
};

describe('leafOf (§7.2)',()=>{
 for(const [kind,row_id,payload,fields] of [
  ['j','a',judgment,JUDGMENT_LEAF_FIELDS],['s','b',settlement,SETTLEMENT_LEAF_FIELDS],
 ] as const){
  it(`hashes exactly the canonical ${kind} fields, including nulls`,()=>{
   expect(fields).toEqual(Object.keys(payload));
   const row:LedgerRow={kind,row_id,day,payload};
   const leaf=leafOf(row);
   expect(leaf).toEqual({kind,row_id,row_sha256:digest(payload)});
   const reversed=Object.fromEntries(Object.entries(payload).reverse());
   expect(leafOf({...row,payload:reversed})).toEqual(leaf);
   expect(leafOf({...row,payload:{...payload,actor:'ignored'}})).toEqual(leaf);
   for(const field of fields){
    expect(leafOf({...row,payload:{...payload,[field]:'changed'}}).row_sha256).not.toBe(leaf.row_sha256);
    const incomplete={...row.payload};
    delete incomplete[field];
    expect(()=>leafOf({...row,payload:incomplete})).toThrow(field);
   }
  });
 }
});

const leaves:Leaf[]=[
 {kind:'s',row_id:'a',row_sha256:'1'},{kind:'j',row_id:'c',row_sha256:'2'},{kind:'j',row_id:'b',row_sha256:'3'},
];
describe('daily digest (§7.3)',()=>{
 it('orders by kind and id without a trailing newline or input mutation',()=>{
  const hash=sha256('j:b:3\nj:c:2\ns:a:1');
  expect(leavesSha256(leaves)).toBe(hash);
  expect(leaves[0].kind).toBe('s');
  expect(leavesSha256([...leaves].reverse())).toBe(hash);
  expect(leavesSha256([])).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
 });
 it('counts both kinds and hashes only the four specified lines',()=>{
  expect(LEDGER_ALGORITHM).toBe('ledger-digest/1');
  expect(GENESIS_PREV).toBe('0'.repeat(64));
  const hash=leavesSha256(leaves);
  expect(dayDigest(day,1,GENESIS_PREV,leaves)).toEqual({
   day,seq:1,n_judgments:2,n_settlements:1,leaves_sha256:hash,prev_digest:GENESIS_PREV,
   algorithm_version:LEDGER_ALGORITHM,digest:sha256([LEDGER_ALGORITHM,day,GENESIS_PREV,hash].join('\n')),
  });
 });
});

describe('verifyChain',()=>{
 const first=dayDigest(day,1,GENESIS_PREV,leaves);
 const second=dayDigest('2028-02-29',2,first.digest,[]);
 const third=dayDigest('2028-03-01',3,second.digest,leaves);
 it('includes empty days and crosses leap day',()=>{
  expect(verifyChain([first,second,third])).toEqual([]);
  expect(verifyChain([first,third])).toContainEqual({day:third.day,code:'gap'});
 });
 it('requires contiguous sequence numbers starting at one',()=>{
  expect(verifyChain([{...first,seq:2}])).toEqual([{day,code:'seq'}]);
  expect(verifyChain([first,{...second,seq:3}])).toEqual([{day:second.day,code:'seq'}]);
 });
 it('checks both the genesis and each subsequent link',()=>{
  expect(verifyChain([dayDigest(day,1,first.digest,[])])).toEqual([{day,code:'prev_mismatch'}]);
  expect(verifyChain([first,dayDigest(second.day,2,GENESIS_PREV,[])])).toEqual([{day:second.day,code:'prev_mismatch'}]);
 });
 it('recomputes the digest from each row',()=>{
  expect(verifyChain([{...first,leaves_sha256:second.leaves_sha256}])).toEqual([{day,code:'digest_mismatch'}]);
 });
});
