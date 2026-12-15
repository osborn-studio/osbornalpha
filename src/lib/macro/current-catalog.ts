// Keep the frozen catalog.ts and its import paths byte-identical for v2 replay.
// The classifier's inputs, weights and transformations are unchanged.
import {MACRO_CATALOG as frozen,canonicalJson,sha256HexSync} from './catalog';
import type {Adapter,MacroSeriesDef,Official,Region,SeriesSource} from './current-types';
export {canonicalJson,sha256HexSync};
export const CURRENT_METHOD='v1.1';
const publishers = {
 federalreserve:['www.federalreserve.gov','美国联邦储备委员会','Board of Governors of the Federal Reserve System'],
 treasury:['home.treasury.gov','美国财政部','U.S. Department of the Treasury'],
 bls:['api.bls.gov','美国劳工统计局','U.S. Bureau of Labor Statistics'],
 eia:['www.eia.gov','美国能源信息署','U.S. Energy Information Administration'],
 nyfed:['markets.newyorkfed.org','纽约联邦储备银行','Federal Reserve Bank of New York'],
};
export function official(adapter:Official,seriesKey:string):SeriesSource{
 const [fetchHost,zh,en]=publishers[adapter];
 const restricted=adapter==='eia'||adapter==='nyfed';
 return Object.freeze({adapter,fetchHost,publisher:Object.freeze({zh,en}),seriesKey,rights:restricted?'third_party':'official_open',
  attribution:Object.freeze({zh:`来源：${zh}（${seriesKey}）`,en:`Source: ${en} (${seriesKey})`})});
}
const sources:Record<string,SeriesSource>={
 DFF:official('federalreserve','H15/RIFSPFF_N.D'),
 DFEDTARU:official('federalreserve','FOMC/upper'),
 DFEDTARL:official('federalreserve','FOMC/lower'),
 DFEDTAR:official('federalreserve','FOMC/target'),
 DTWEXBGS:official('federalreserve','H10/JRXWTFB_N.B'),
 DGS10:official('treasury','BC_10YEAR'),
 CPIAUCSL:official('bls','CUSR0000SA0'),PPIFIS:official('bls','WPSFD4'),UNRATE:official('bls','LNS14000000'),
 DCOILWTICO:official('eia','RWTC'),
};
export const MACRO_CATALOG:readonly MacroSeriesDef[]=Object.freeze(frozen.map(d=>{
 if(d.region!=='US'||d.status!=='active')return d;
 const source=sources[d.source!.seriesKey];
 if(!source)throw new Error('missing_official_source:'+d.id);
 return Object.freeze({...d,source,definitionVersion:d.definitionVersion+1});
}));
export const CATALOG_VERSION=`macro-catalog/${sha256HexSync(canonicalJson(MACRO_CATALOG)).slice(0,12)}`;

// ---------------------------------------------------------------- helpers
const BY_ID=new Map(MACRO_CATALOG.map(d=>[d.id,d]));
const DERIVE_INPUTS=new Set(MACRO_CATALOG.flatMap(d=>d.derive?[d.derive.from]:[]));
export const catalogById=(id:string):MacroSeriesDef|undefined=>BY_ID.get(id);
/** Display indicators of a region, catalog order: role indicator, not merely the input of a derived series (missing/restricted included). */
export const indicatorsOf=(region:Region):MacroSeriesDef[]=>MACRO_CATALOG.filter(d=>d.region===region&&d.role==='indicator'&&!DERIVE_INPUTS.has(d.id));
/** Judgment inputs (§0.2 M14/M15): active, weighted, monthly or quarterly (derived month-end included; daily natives never). */
export const regimeInputsOf=(region:Region):MacroSeriesDef[]=>indicatorsOf(region).filter(d=>d.status==='active'&&d.weight>0&&d.nativeFrequency!=='daily'&&d.nativeFrequency!=='event');
/** Series that own evidence for one adapter: active, not derived, not an alias. */
export const collectableOf=(adapter:Adapter):MacroSeriesDef[]=>MACRO_CATALOG.filter(d=>d.status==='active'&&!d.derive&&!d.aliasOf&&d.source?.adapter===adapter);
