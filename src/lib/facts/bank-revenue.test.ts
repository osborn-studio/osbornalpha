import {describe,expect,it} from 'vitest';
import {parseCompanyFacts} from './providers/edgar-companyfacts';
import {rawHashOf,snapshotOf} from './providers/shared';

const net='RevenuesNetOfInterestExpense',interest='InterestIncomeExpenseNet',other='NoninterestIncome',fees='RevenueFromContractWithCustomerExcludingAssessedTax';
const entry=(val:number,accn='zz-1')=>({val,accn,start:'2024-01-01',end:'2024-12-31',filed:'2025-02-01',form:'10-K'});
function parse(sic:string,values:Record<string,number|ReturnType<typeof entry>[]>){
 const tags=Object.fromEntries(Object.entries(values).map(([tag,v])=>[tag,{units:{USD:Array.isArray(v)?v:[entry(v)]}}]));
 const snapshot=snapshotOf(new TextEncoder().encode(JSON.stringify({cik:9990881,entityName:'ZZ River Mint',facts:{'us-gaap':tags}})),{source:'edgar'});
 return {...parseCompanyFacts(snapshot,{sic,sinceYear:2020}),snapshot};
}
describe('EDGAR bank revenue',()=>{
 it.each(['6021','6022','6029','6035','6036','6711','6712'])('%s prefers reported net revenue',sic=>{
  expect(parse(sic,{[net]:1000,[fees]:300,[interest]:700,[other]:301}).candidates).toMatchObject([{concept:'revenue',value:'1000',sourceConcept:'us-gaap:'+net}]);
 });
 it('derives the sum with both source row locators',()=>{
  const {candidates,snapshot}=parse('6021',{[interest]:700,[other]:300});
  const inputs=[interest,other].map(t=>`facts.us-gaap.${t}.units.USD[0](accn=zz-1,start=2024-01-01,end=2024-12-31)`);
  const locator=inputs.join('+');
  expect(candidates).toMatchObject([{concept:'revenue',value:'1000',derived:true,inputs,locator,sourceConcept:'derived:'+inputs.map(s=>s.split('(')[0]).join('+'),rawHash:rawHashOf(snapshot.sha256,locator)}]);
 });
 it('never substitutes fees or ordinary sales for bank revenue',()=>{
  expect(parse('6029',{[fees]:300}).candidates).toEqual([]);
  expect(parse('6035',{Revenues:311,SalesRevenueNet:300}).candidates).toEqual([]);
 });
 it('retains normal priority for other industries',()=>{
  expect(parse('3571',{Revenues:411,[net]:1000,[fees]:300,[interest]:700}).candidates).toMatchObject([{value:'411',sourceConcept:'us-gaap:Revenues'}]);
 });
 it('6712 without net interest uses ordinary revenue even with a net revenue tag',()=>{
  expect(parse('6712',{[net]:1000,[fees]:300}).candidates).toMatchObject([{value:'300'}]);
 });
 it('does not cross accessions or periods for holding companies',()=>{
  const rows=parse('6711',{[interest]:700,[other]:[entry(300,'zz-2')],[fees]:[entry(301),entry(302,'zz-2'),{...entry(303),start:'2024-10-01'}]}).candidates;
  expect(rows.map(r=>r.value)).toEqual(['302','303']);
 });
 it('classifies the whole filing period but never adds across currencies',()=>{
  const tags={ [interest]:{units:{USD:[entry(700)]}},[other]:{units:{EUR:[entry(300)]}},[fees]:{units:{EUR:[entry(311)]}} };
  const snapshot=snapshotOf(new TextEncoder().encode(JSON.stringify({cik:9990881,facts:{'us-gaap':tags}})),{source:'edgar'});
  expect(parseCompanyFacts(snapshot,{sic:'6712',sinceYear:2020}).candidates).toEqual([]);
 });
 it('adds signed decimal values exactly and requires dated inputs',()=>{
  expect(parse('6021',{[interest]:0.3,[other]:-0.1}).candidates).toMatchObject([{value:'0.2'}]);
  expect(parse('6021',{[interest]:[{...entry(700),filed:''}],[other]:300}).candidates).toEqual([]);
 });
 it('does not select an arbitrary input or fall back on an ambiguous reported total',()=>{
  expect(parse('6022',{[interest]:[entry(1),entry(2)],[other]:300}).candidates).toEqual([]);
  const p=parse('6022',{[net]:[entry(1),entry(2)],[interest]:700,[other]:300});
  expect(p.candidates).toEqual([]);expect(p.ambiguous).toHaveLength(1);
 });
});
