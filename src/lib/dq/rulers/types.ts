export const RULERS=['gold','dual_source','provenance','calibration','freshness','quarantine'] as const;
export type RulerId=typeof RULERS[number];
export type RulerStatus='pass'|'fail'|'unmeasured'|'stale';
export interface RulerReading{
 ruler:RulerId;status:RulerStatus;
 value:number|null;numerator:number|null;denominator:number|null;
 passLine:string;measuredAt:string|null;detail:Record<string,unknown>;
}
export const DAY=86_400_000;

export function unmeasured(ruler:RulerId,detail:Record<string,unknown>={}):RulerReading{
 return {ruler,status:'unmeasured',value:null,numerator:null,denominator:null,
  passLine:`dq.rulers.${ruler}.passLine`,measuredAt:null,detail};
}
