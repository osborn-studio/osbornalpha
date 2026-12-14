import type {FactsDb} from './types';

// Keep sync diagnostics outside the published macro_regime@v2 formula hash.
export interface AbandonDetail{reason:string;completed_steps:string[]}
export interface SyncFactsDb extends FactsDb{
 abandonRun(run:string,detail?:AbandonDetail):Promise<void>;
}
