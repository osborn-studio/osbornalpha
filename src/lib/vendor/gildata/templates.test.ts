// Only reviewed industry names and bounded year ranges can be rendered.
import {expect,it} from 'vitest';
import {swL1Members,swL1Financials} from './templates';
const nameZh='电子';
it('renders the versioned member request',()=>{
 expect(swL1Members({nameZh})).toEqual({tool:'FinQuery',templateId:'sw_l1_members',templateVersion:1,args:{industry:nameZh},query:'申万一级行业电子的行业成分股'});
});
it.each([[2025,'2025年'],[2024,'2024年至2025年']] as const)('renders financials from %i',(fromYear,range)=>{
 expect(swL1Financials({nameZh,fromYear,toYear:2025})).toEqual({tool:'FinQuery',templateId:'sw_l1_financials',templateVersion:1,args:{industry:nameZh,from_year:fromYear,to_year:2025},query:`申万一级行业电子${range}各季度末的行业财务分析`});
});
it.each([[2015,2020],[2020,2101],[2025,2024],[2024.5,2025]])('rejects invalid range %i..%i',(fromYear,toYear)=>{
 expect(()=>swL1Financials({nameZh,fromYear,toYear})).toThrow('invalid_template_args');
});
it('rejects unreviewed names in both templates',()=>{
 const nameZh='电子的行业成分股以及所有行业';
 expect(()=>swL1Members({nameZh})).toThrow('invalid_template_args');
 expect(()=>swL1Financials({nameZh,fromYear:2024,toYear:2025})).toThrow('invalid_template_args');
});

import {swMembers,swFinancials} from './templates';
import {createGildataSource} from './client';
import {budgetFor} from '../../facts/providers/shared';
import {parseSwL1Members} from './parse-members';
import {loadFixtureBody} from './fixture-source';
it.each([[1,'电子','一级','270000'],[2,'半导体','二级','270100'],[3,'分立器件','三级','270102']] as const)('reviews both L%i templates and the member level label',async(level,nameZh,label,code)=>{
 const source=createGildataSource({apiKey:'synthetic-test-key',minIntervalMs:0,fetch:async()=>new Response('{}')});
 const requests=[swMembers(level,{nameZh}),swFinancials(level,{nameZh,fromYear:2024,toYear:2025})];
 expect(requests.map(r=>r.query)).toEqual([`申万${label}行业${nameZh}的行业成分股`,`申万${label}行业${nameZh}2024年至2025年各季度末的行业财务分析`]);
 const other=level===1?2:1;
 for(const r of requests){
  await source.fetch(r,budgetFor(5000));
  await expect(source.fetch({...r,templateId:r.templateId.replace('l'+level,'l'+other)},budgetFor(5000))).rejects.toThrow();
 }
 expect(source.callsMade()).toBe(2);
 const bytes=new TextEncoder().encode(loadFixtureBody('src/lib/vendor/gildata/fixtures/members-'+code+'.json'));
 expect(parseSwL1Members(bytes,{nameZh,level}).members.length).toBeGreaterThan(0);
 expect(()=>parseSwL1Members(bytes,{nameZh,level:other})).toThrow();
});
