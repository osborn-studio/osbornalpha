// Versioned allowlist of SW2021 FinQuery sentences.
import {swUniverse,type SwLevel} from '../../industry/vendor/sw2021-tree';
import type {VendorRequest} from '../source';
export const GILDATA_TOOL='FinQuery';
export const levelLabel={1:'一级行业',2:'二级行业',3:'三级行业'} as const;
function validateName(name:string,level:SwLevel){
 if(!swUniverse(level).some(r=>r.nameZh===name))throw Error('invalid_template_args');
}
export function swMembers(level:SwLevel,{nameZh}:{nameZh:string},version:1|2=1):VendorRequest{
 validateName(nameZh,level);
 if(version===2&&level===1)throw Error('invalid_template_args');
 return {tool:GILDATA_TOOL,templateId:`sw_l${level}_members`,templateVersion:version,args:{industry:nameZh},
  query:`申万${version===2?'行业分类':''}${levelLabel[level]}${nameZh}的行业成分股`};
}
export function swFinancials(level:SwLevel,{nameZh,fromYear,toYear}:{nameZh:string;fromYear:number;toYear:number}):VendorRequest{
 validateName(nameZh,level);
 if(!Number.isInteger(fromYear)||!Number.isInteger(toYear)||fromYear<2016||toYear>2100||fromYear>toYear)throw Error('invalid_template_args');
 const years=fromYear===toYear?`${fromYear}年`:`${fromYear}年至${toYear}年`;
 return {tool:GILDATA_TOOL,templateId:`sw_l${level}_financials`,templateVersion:1,args:{industry:nameZh,from_year:fromYear,to_year:toYear},query:`申万${levelLabel[level]}${nameZh}${years}各季度末的行业财务分析`};
}
export const swL1Members=(args:Parameters<typeof swMembers>[1])=>swMembers(1,args);
export const swL1Financials=(args:Parameters<typeof swFinancials>[1])=>swFinancials(1,args);
