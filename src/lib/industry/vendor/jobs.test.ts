import {expect,it} from 'vitest';
import {parseVendorSyncArgs,productionVendorDeps,vendorJobGate} from './jobs';
const job='gildata-memberships';
it.each([
 ['plan',{},false,null],['apply',{},false,'job_disabled'],['apply',{INDUSTRY_CN_VENDOR_ENABLED:'1'},false,'gildata_unavailable'],
 ['dry-run',{},false,'gildata_unavailable'],['dry-run',{},true,null],['apply',{},true,'job_disabled'],
 ['apply',{INDUSTRY_CN_VENDOR_ENABLED:'1',GILDATA_API_KEY:'dummy'},false,null]
] as const)('gates %s %o fixtures=%s', (mode,env,fixtures,code)=>expect(vendorJobGate(job,env,{mode,fixtures})?.code??null).toBe(code));
it('defaults to dry-run and supports repeated mapped industries and fixture directories',()=>{
 expect(parseVendorSyncArgs(['--job',job,'--fixtures','fixtures','--l1','801080.SI','--l1','801780.SI']))
 .toMatchObject({mode:'dry-run',job,fixtures:'fixtures',l1Codes:['801080.SI','801780.SI']});
 expect(productionVendorDeps({mode:'dry-run',env:{},codeVersion:null}).db).toBeUndefined();
});
it.each([[],['--job','bad'],['--job',job,'--plan','--apply'],['--job',job,'--from-year','2025'],
 ['--job',job,'--l1','no'],['--job',job,'--fixtures'],['--job','gildata-industry-financials','--from-year','2026','--to-year','2024']])
 ('rejects malformed args %#',(...argv)=>expect(()=>parseVendorSyncArgs(argv)).toThrow());

it('validates levels, codes, paging and resume independently of flag order',()=>{
 const parse=(...args:string[])=>parseVendorSyncArgs(['--job',job,...args]);
 expect(parse('--code','801081.SI','--code','801083.SI','--page','2','--level','2')).toMatchObject({level:2,page:2,codes:['801081.SI','801083.SI']});
 expect(parse('--apply','--level','2').resumeHours).toBe(72);
 for(const n of [0,1,72])expect(parse('--resume-hours',String(n),'--apply','--level','3').resumeHours).toBe(n);
 for(const n of ['-1','73','1.5','x'])expect(()=>parse('--apply','--level','2','--resume-hours',n)).toThrow('invalid_arguments');
 for(const args of [['--level','4'],['--level','2','--l1','801080.SI'],['--level','2','--code','801080.SI'],
  ['--page','1'],['--resume-hours','0'],['--level','2','--resume-hours','0'],['--level','3','--page','0'],['--level','2','--apply','--page','1'],
  ['--level','2','--plan','--page','1'],['--apply','--resume-hours','0'],['--level','2','--code','801081.SI','--apply']])expect(()=>parse(...args)).toThrow('invalid_arguments');
});
