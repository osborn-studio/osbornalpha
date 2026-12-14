import {addDecimal} from '../dq/reconcile/decimal';

const BANKS=new Set(['6021','6022','6029','6035','6036']);
export function bankKind(sic?:string){
 return BANKS.has(sic??'')?'bank':sic==='6711'||sic==='6712'?'holding':null;
}
export function submissionsSic(provenance:unknown){
 const sic=(provenance as {sec_submissions?:{sic?:unknown}}|null)?.sec_submissions?.sic;
 return typeof sic==='string'?sic.trim():undefined;
}

export const INTEREST='us-gaap:InterestIncomeExpenseNet',NET='us-gaap:RevenuesNetOfInterestExpense',OTHER='us-gaap:NoninterestIncome';
export const BANK_TAGS=[INTEREST,NET,OTHER];

type Input={value:string;locator:string};
export function deriveBankRevenue(interest:Input,other:Input){
 const inputs=[interest.locator,other.locator];
 // Persist both indexed paths within source_concept's 256 characters. The filing and dates
 // are already on the fact. Hash the complete locators, including those coordinates.
 const sourceConcept='derived:'+inputs.map(s=>s.split('(accn=')[0]).join('+');
 return {value:addDecimal(interest.value,other.value),derived:true,inputs,locator:inputs.join('+'),sourceConcept};
}
