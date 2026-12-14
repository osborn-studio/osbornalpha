import type {PairRegistration} from './dual-source';

export const F6_PAIRS:readonly PairRegistration[]=[
 {pair_id:'us.companyfacts_vs_ixbrl',module:'facts',left:{source:'edgar.companyfacts',upstream:'sec.xbrl'},
  right:{source:'edgar.ixbrl',upstream:'sec.filing_html'},independence:'same_upstream_independent_extraction',tolerance:{rel:'0.005'}},
];
export const pairRegistration=(pairId:string,list:readonly PairRegistration[]=F6_PAIRS):PairRegistration|undefined=>list.find(r=>r.pair_id===pairId);
