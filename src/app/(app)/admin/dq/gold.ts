import set from '@/lib/evals/fixtures/gold/facts/us-annual-v1.json';
import {spotSample} from '@/lib/evals/gold/two-readings';

// Use the same ordered input and seed as gold-us-merge. Send only the public checklist fields.
export function goldOverview(){
 const cases=set.cases.map(c=>({...c,check:c.spot_check as {result:string}|null}));
 const sample=spotSample(cases).map(c=>({id:c.case_id,url:c.source.url+'#'+encodeURIComponent(c.source.locator.element),
  value:c.printed.text+' '+c.printed.unit_label,table:c.source.locator.table,element:c.source.locator.element,
  row:c.readings.b.locator.row,result:c.check?.result}));
 return {id:set.set_id,total:cases.length,agreed:cases.filter(c=>c.readings?.a&&c.readings?.b).length,
  mismatches:cases.filter(c=>c.check?.result==='mismatch').length,pending:sample.filter(c=>!c.result).length,sample};
}
export type GoldOverview=ReturnType<typeof goldOverview>;
