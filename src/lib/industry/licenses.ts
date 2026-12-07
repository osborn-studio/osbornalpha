// scheme:sw2021:2021 gates only the Gildata pages. Their licence can open independently
// of the sign-in-free Tushare Shenwan data, which has its own read key.
import type {DatasetKey as PinnedKey,LicenseStatus,Scheme,SchemeVersion} from './types';

export type DatasetKey=PinnedKey|'tushare:sw2021:2021';
export const DATASET_KEYS:readonly DatasetKey[]=['scheme:sw2021:2021','tushare:sw2021:2021','scheme:sic:sec-current','marks:tushare-daily_basic','official:tushare-sw_daily'];
/** Migration defaults preserve existing admin decisions on replay. */
export const DEFAULT_LICENSES:Readonly<Record<DatasetKey,LicenseStatus>>={'scheme:sw2021:2021':'internal','tushare:sw2021:2021':'internal','scheme:sic:sec-current':'public','marks:tushare-daily_basic':'internal','official:tushare-sw_daily':'internal'};
/** The one version per scheme this module loads. */
export const SCHEME_VERSION:Readonly<Record<Scheme,SchemeVersion>>={sw2021:'2021',sic:'sec-current'};

export const storedSchemeReadKey=(scheme:Scheme,version:string)=>scheme==='sw2021'?`tushare:sw2021:${version}`:`scheme:${scheme}:${version}`;
export function schemeReadKey(scheme:Scheme,version:SchemeVersion):DatasetKey{
 if(SCHEME_VERSION[scheme]!==version)throw new Error(`invalid_scheme_version:${scheme}:${version}`);
 return storedSchemeReadKey(scheme,version) as DatasetKey;
}
export const isDatasetKey=(v:unknown):v is DatasetKey=>typeof v==='string'&&(DATASET_KEYS as readonly string[]).includes(v);
export const isLicensedStatus=(v:unknown):v is LicenseStatus=>v==='internal'||v==='public';
