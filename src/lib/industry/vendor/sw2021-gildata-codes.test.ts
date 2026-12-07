// Reviewed mapping must stay in sync with the SW2021 classification fixture.
import {expect,it} from 'vitest';
import fixture from '../fixtures/tushare/index_classify-SW2021-L1.json';
import {SW2021_L1_GILDATA,byIndexCode,byGildataCode} from './sw2021-gildata-codes';

it('maps all 31 distinct codes in both directions',()=>{
 expect(SW2021_L1_GILDATA).toHaveLength(31);
 for(const [indexCode,nameZh,,,gildataCode] of fixture.data.items){
  const expected={indexCode,nameZh,gildataCode};
  expect(byIndexCode(String(indexCode))).toEqual(expected);
  expect(byGildataCode(String(gildataCode))).toEqual(expected);
 }
 for(const key of ['indexCode','gildataCode'] as const)
  expect(new Set(SW2021_L1_GILDATA.map(r=>r[key])).size).toBe(31);
});

it('has a reviewed English name for every index code',async()=>{
 const {SW2021_L1_NAME_EN}=await import('./sw2021-names-en');
 expect(Object.keys(SW2021_L1_NAME_EN).sort()).toEqual(SW2021_L1_GILDATA.map(r=>r.indexCode).sort());
});

import l2 from '../fixtures/tushare/index_classify-SW2021-L2.json';
import l3 from '../fixtures/tushare/index_classify-SW2021-L3.json';
import {swUniverse,ancestorsOf,childrenOf,byIndexCode as treeNode} from './sw2021-tree';
import {swNameEn} from './sw2021-names-en';
it('matches every public row, parent and English label in mapping order',()=>{
 const all=[...swUniverse(1),...swUniverse(2),...swUniverse(3)];
 for(const key of ['indexCode','gildataCode','nameZh'] as const)expect(new Set(all.map(r=>r[key])).size).toBe(511);
 for(const [level,source,parent,count] of [[2,l2,fixture,134],[3,l3,l2,346]] as const){
  const parents=new Map(parent.data.items.map(([index,,,,g])=>[g,index]));
  const expected=source.data.items.map(([indexCode,nameZh,p,,gildataCode])=>({indexCode,nameZh,gildataCode,level,parentCode:parents.get(p)}));
  expect(expected).toHaveLength(count);
  expect(swUniverse(level)).toEqual(expected.sort((a,b)=>a.gildataCode.localeCompare(b.gildataCode)));
 }
 for(const row of all){
  expect(treeNode(row.indexCode)).toEqual(row);expect(swNameEn(row.indexCode)?.trim()).toBeTruthy();
  const parents=ancestorsOf(row.indexCode);
  expect(parents.map(r=>r.level)).toEqual([1,2].slice(0,row.level-1));
  if(row.parentCode){
   expect(parents.at(-1)?.indexCode).toBe(row.parentCode);
   expect(childrenOf(row.parentCode)).toContainEqual(row);
   expect(swNameEn(row.indexCode)).not.toBe(swNameEn(row.parentCode));
  }
 }
});
