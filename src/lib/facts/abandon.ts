import type {Disclosed,DisclosedFact} from './period-class';
import type {FactsDb,FactInsert,Market,ReadFactsOptions,ReadFactsResult} from './types';

// Keep sync diagnostics outside the published macro_regime@v2 formula hash.
export interface AbandonDetail{reason:string;completed_steps:string[]}
export interface SyncFactsDb extends FactsDb{
 stageFacts(run:string,rows:Disclosed<FactInsert>[]):Promise<number>;
 readFacts(issuer:string,market:Market,opts:ReadFactsOptions&{forWrite?:boolean}):Promise<ReadFactsResult&{writeKeys?:DisclosedFact[]}>;
 abandonRun(run:string,detail?:AbandonDetail):Promise<void>;
}
