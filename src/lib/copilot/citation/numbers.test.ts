import {it,expect} from 'vitest';
import {findNumbers} from './numbers';
it.each([['128.4 亿美元',128.4,1e8],['+1,234.5 million',1234.5,1e6],['3百万',3,1e6],['4千',4,1e3],['5万',5,1e4],['7bn',7,1e9],['3 K',3,1e3],['6B',6,1e9],['9M',9,1e6]] as const)('scales %s',(s,value,scale)=>{
 expect(findNumbers(s)).toMatchObject([{value,scale,decimals:Number(s.includes('.'))}]);
});
it.each(['-','−','－'])('reads %s0.4%%',sign=>expect(findNumbers(sign+'0.4%')).toMatchObject([{value:-0.4,percent:true}]));
it.each(['2026 2026-09 2026-09-01 FY2025 2026Q3 Q3 2026 年 9 月 3 日','1. list\n一、 第 3 步\n## 2. Title','600000.SH 000001.SZ 0700.HK [12345] (123456) （1234）','SIC 7372 10-Q 10 年期','```ts\n123\n```'])('skips %s',s=>expect(findNumbers(s)).toEqual([]));
it('retains range endpoints, decimals, plain amounts and Chinese estimates',()=>{
 expect(findNumbers('1.2 7372 999.8 5-10% 2026万元 两位数 约三成').map(n=>n.value)).toEqual([1.2,7372,999.8,5,10,2026,NaN,NaN]);
});
