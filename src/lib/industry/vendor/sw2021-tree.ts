import {SW2021_L1_GILDATA,SW2021_GILDATA_MAPPING_VERSION} from './sw2021-gildata-codes';
import {SW2021_L2_GILDATA} from './sw2021-gildata-codes-l2';
import {SW2021_L3_GILDATA} from './sw2021-gildata-codes-l3';
export type SwLevel=1|2|3;
const tree={
 1:SW2021_L1_GILDATA.map(row=>({...row,parentCode:null,level:1 as const})),
 2:SW2021_L2_GILDATA.map(row=>({...row,level:2 as const})),
 3:SW2021_L3_GILDATA.map(row=>({...row,level:3 as const})),
};
export const swUniverse=(level:SwLevel)=>tree[level];
export const swMappingVersion=(level:SwLevel)=>level===1?SW2021_GILDATA_MAPPING_VERSION:`sw2021-l${level}-gildata/1`;
const nodes=Object.values(tree).flat();
const byCode=new Map(nodes.map(r=>[r.indexCode,r]));
export const byIndexCode=(code:string)=>byCode.get(code);
export const childrenOf=(code:string)=>nodes.filter(r=>r.parentCode===code);
export function ancestorsOf(code:string){
 const parents=[];
 let parent=byIndexCode(code)?.parentCode;
 while(parent){
  const row=byCode.get(parent)!;
  parents.unshift(row);parent=row.parentCode;
 }
 return parents;
}
