import {expect,it} from 'vitest';
import {buildDigest,type DigestInput} from './digest';
import {unmeasured} from './rulers/types';

const base:DigestInput={date:'2026-12-09',adminUrl:'https://example.test/admin/dq',
 yesterday:{'facts.cn':'fresh'},today:{'facts.cn':'fresh'},unresolvedSince:{},readings:[]};
it('stays quiet on an unchanged Wednesday',()=>{
 expect(buildDigest(base).send).toBe(false);
});
it('reports deterioration, recovery and the five rulers in canvas order',()=>{
 const d=buildDigest({...base,yesterday:{'industry.agg.sic':'fresh','facts.cn':'stale'},
  today:{'industry.agg.sic':'stale','facts.cn':'fresh'},unresolvedSince:{'industry.agg.sic':base.date},
  readings:[{...unmeasured('freshness'),numerator:1,denominator:2,value:0.5,status:'fail'},
   {...unmeasured('gold'),value:1,status:'pass'},{...unmeasured('dual_source'),value:0.91,status:'fail'}]});
 expect(d).toMatchObject({send:true,worsened:['industry.agg.sic'],recovered:['facts.cn']});
 expect(d.body).toBe(['OsbornAlpha 数据质量 · 2026-12-09','变差 1 项','· industry.agg.sic 新鲜 → 过期',
  '恢复 1 项','· facts.cn 过期 → 新鲜','仍未解决 1 项（最久 0 天）',
  '尺子：① 100% 通过 · ② 91% 不通过 · ③ 未量 · ④ 未量 · ⑤ 1/2',base.adminUrl].join('\n'));
});
it.each([3,4,6])('reminds after %i elapsed days',days=>{
 const today={sample:'error'} as const;
 const d=buildDigest({...base,today,yesterday:today,unresolvedSince:{sample:'2026-12-0'+(9-days)}});
 expect(d.reminders).toEqual(days===4?[]:['sample']);
 expect(d.send).toBe(days!==4);
});
it('sends on Monday even without changes',()=>{
 const d=buildDigest({...base,date:'2026-12-07'});
 expect(d.send).toBe(true);
 expect(d.subject).toContain('周报');
});
it('lists every non-fresh first reading without treating inactive rows as incidents',()=>{
 const d=buildDigest({...base,yesterday:null,today:{a:'never_ok',b:'disabled',c:'one_off',d:'fresh'}});
 expect(d).toMatchObject({send:true,worsened:['a'],recovered:[]});
 expect(d.subject).toContain('首次读数');
 for(const line of ['a 从未成功','b 已停用','c 一次性'])expect(d.body).toContain(line);
});
it('only alerts for newly registered problems',()=>{
 expect(buildDigest({...base,today:{a:'fresh',b:'disabled',c:'one_off',d:'review_due'}}))
  .toMatchObject({send:true,worsened:['d'],recovered:[]});
});
it('includes last success, failure notes and consecutive errors',()=>{
 const d=buildDigest({...base,yesterday:{a:'fresh',b:'fresh'},today:{a:'stale',b:'error'},
  attempts:{a:{lastOkAt:'2026-12-01T05:00:00Z',lastErrorNote:'timeout',consecutiveErrors:1},
   b:{lastOkAt:null,lastErrorNote:'offline',consecutiveErrors:2}}});
 expect(d.body).toContain('· a 新鲜 → 过期（上次成功 2026-12-01；上次失败：timeout）');
 expect(d.body).toContain('· b 新鲜 → 失败 ×2（offline）');
});

it('shows the excluded count beside ruler five without raising an incident',()=>{
 const d=buildDigest({...base,yesterday:null,today:{pending:'not_started'},
  readings:[{...unmeasured('freshness',{not_started:10}),numerator:18,denominator:34}]});
 expect(d.body).toContain('⑤ 18/34 · 另 10 个未启动');
 expect(d.body).toContain('仍未解决 0 项');
 expect(d.worsened).toEqual([]);
});
