import {mayServe,viewerLevel,type ViewerLevel} from '../sources/audience';
import type {DataDomain,SourceId} from '../sources/catalog';
import {sourceRestricted} from '../sources/route';
import {SCHEME_VERSION,schemeReadKey,type DatasetKey} from './licenses';
import type {Scheme} from './types';

const datasets:Record<DatasetKey,[SourceId,DataDomain]>={
 'scheme:sw2021:2021':['gildata','industry_classification'],
 'tushare:sw2021:2021':['tushare','industry_classification'],
 'scheme:sic:sec-current':['sec','industry_classification'],
 'marks:tushare-daily_basic':['tushare','industry_marks'],
 'official:tushare-sw_daily':['tushare','industry_marks'],
};
export function datasetAllowed(key:DatasetKey,viewer:ViewerLevel){
 const [source,domain]=datasets[key];
 return mayServe(source,domain,viewer);
}
export async function industryGate(scheme:Scheme){
 const key=schemeReadKey(scheme,SCHEME_VERSION[scheme]);
 if(scheme!=='sw2021'&&datasetAllowed(key,'anon'))return null;
 const viewer=await viewerLevel();
 return datasetAllowed(key,viewer)
  && (scheme!=='sw2021'||datasetAllowed('marks:tushare-daily_basic',viewer))?null:sourceRestricted();
}
