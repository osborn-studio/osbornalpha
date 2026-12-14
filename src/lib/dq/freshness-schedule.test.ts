import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {DQ_DATASET_INVENTORY} from './datasets';

const {crons}=JSON.parse(readFileSync('vercel.json','utf8')) as {crons:{path:string}[]};
const paths=new Set(crons.map(c=>c.path));
it('matches each producer and its market, source, pair or job to Vercel crons',()=>{
 for(const {dataset,policy} of DQ_DATASET_INVENTORY){
  expect(policy.cronPath!==null&&paths.has(policy.cronPath),dataset).toBe(policy.scheduled);
 }
});

it('tracks quarantine and compensation through the scheduled settlement producer',()=>{
 for(const dataset of ['judgments','judgments.produce.macro_regime']){
  expect(DQ_DATASET_INVENTORY.find(e=>e.dataset===dataset)?.policy).toMatchObject({scheduled:true,cronPath:'/api/cron/judgments-settle'});
 }
});
