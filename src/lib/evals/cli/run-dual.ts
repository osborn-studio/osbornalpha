import {randomUUID} from 'node:crypto';
import {sha256Hex} from '../canonical-json';
import {EvalError} from '../errors';
import {dualSourceSummaryContext,runDualSource} from '../kinds/dual-source';
import {pairRegistration} from '../kinds/pairs';
import {buildReport} from '../report';
import {exitCodeOf,summarize,ZERO_FAIL_THRESHOLDS} from '../summary';
import type {CaseReport,GoldSet} from '../types';
import type {KindRunner} from './run-cli';

export const runDual:KindRunner=async(args,deps)=>{
 const reg=pairRegistration(args.pair??'us.companyfacts_vs_ixbrl');
 if(!reg||reg.module!==args.module)throw new EvalError('gold_invalid','unknown pair for module',{pair:args.pair??null,module:args.module});
 if(args.set||args.verifyArtifacts||args.verifySources)throw new EvalError('gold_invalid','dual_source reads stored observations only');
 const v=deps.version();
 if(!/^[0-9a-f]{40}$/.test(v.sha))throw new EvalError('code_version_missing','evaluator code version must be a 40-hex commit');
 if(args.mode==='report'&&v.dirty)throw new EvalError('dirty_tree','report runs need a clean working tree');
 const path='src/lib/evals/kinds/pairs.ts';
 const set:GoldSet={schema_version:1,format:'f6',set_id:reg.pair_id,version:1,module:reg.module,artifact_class:'public',module_implementers:[],
  review_required:false,tolerance:reg.tolerance,thresholds:ZERO_FAIL_THRESHOLDS,optional_cases:[],history:[],cases:[],ready:true,path,sha256:sha256Hex(deps.readFile(path))};
 const run=await deps.buildDeps(args.mode,args.writeDb);
 try{
  if(!run.pairSource)throw new EvalError('gold_invalid','pair source unavailable');
  const startedAt=deps.now().toISOString();
  const result=await runDualSource(run.pairSource,reg.pair_id);
  const subset=args.caseIds.length>0||args.limit!==undefined;
  const unknown=args.caseIds.filter(id=>!result.cases.some(c=>c.case_id===id));
  if(unknown.length)throw new EvalError('gold_invalid','unknown case_id in --case',{case_ids:unknown});
  const selected=new Set(result.cases.filter(c=>!args.caseIds.length||args.caseIds.includes(c.case_id)).slice(0,args.limit));
  const cases:CaseReport[]=result.cases.map(c=>selected.has(c)?c:{case_id:c.case_id,required:true,outcome:{result:'skipped',reason:'subset'},
   left:null,right:null,abs_diff:null,rel_diff:null,tolerance:reg.tolerance.rel,provenance:null,detail:{}});
  const summary=summarize(cases,{...dualSourceSummaryContext(result),subset});
  const env={today:startedAt.slice(0,10),now:()=>deps.now(),evaluatorCodeVersion:v.sha,dirty:v.dirty};
  const report=buildReport({runId:randomUUID(),kind:'dual_source',mode:args.mode,privileged:args.writeDb,set,env,environment:run.environment,
   startedAt,finishedAt:deps.now().toISOString(),verified:{artifacts:false,sources:false},summary,cases});
  return {outcome:{report,exitCode:exitCodeOf(summary.gate)},run};
 }catch(e){await run.close().catch(()=>{});throw e;}
};
