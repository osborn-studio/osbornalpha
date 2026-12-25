import {cohortRows,CalibrationSummary} from '../../judgments/CalibrationEvidence';
import type {EvaluatedEntry} from '@/lib/judgments/calibration';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {it,vi,expect} from 'vitest';
import {ReliabilityTable} from '../../judgments/ReliabilityTable';
import {FrozenInput} from '../../judgments/InputsDrawer';
import {FormulaDrawer} from '../../company/FormulaDrawer';
import {DcfInput} from '../../DcfStudio';
import {LiveRegion,LivePrice} from './LiveRegion';
import type {CalibrationRow,Input} from '@/lib/judgments/types';
vi.mock('next-intl',()=>({useLocale:()=> 'en',useTranslations:()=>Object.assign((key:string)=>key,{has:()=>false})}));
vi.mock('../../company/useCompanyFetch',()=>({useCompanyFetch:()=>({state:{status:'ok',data:{facts:[{factId:'a',value:'1',unit:'USD',availableDate:'2026-01-01'}]}}})}));
vi.mock('../../company/DrawerShell',()=>({DrawerShell:({children}:{children:unknown})=>children}));
it('opens counts and derived rates against calibration evidence',()=>{
 const html=render(h(ReliabilityTable,{bins:[{bin_low:0,bin_high:1,n:4,mean_p:0.4,hit_rate:0.5,wilson_low:null,wilson_high:null}],calibration:{calibration_id:'bin',cohort_path:'example',cohort_sha256:'hash'} as CalibrationRow}));
 expect(html).toContain('data-prov="value"');expect(html).toContain('data-prov="derived"');
});
it('distinguishes DCF inputs by origin',()=>{
 expect(render(h(DcfInput,{label:'A',value:'1',source:'fact',ids:['a']}))).toContain('data-prov="value"');
 expect(render(h(DcfInput,{label:'A',value:'1',source:'user'}))).toContain('data-prov-scope="user"');
 expect(render(h(DcfInput,{label:'A',value:'1',source:'default'}))).toContain('data-prov="none"');
});
it('marks gated formula inputs separately from the result',()=>{
 const cell={unit:'pure',value:'0.1',formulaVersion:'test',inputs:[{factId:'a',filingId:'a',availableDate:'2026-01-01'}]};
 const html=render(h(FormulaDrawer,{ticker:'FIXT',asOf:null,target:{cell,metric:'test',scaleExp:0} as never,onClose:vi.fn(),onOpenInput:vi.fn()}));
 expect(html).toContain('data-prov="derived"');expect(html).toContain('data-prov="value"');expect(html).toContain('data-prov-scope="ui"');
});
it('marks frozen judgment facts',()=>{
 const input={kind:'financial_fact',ref:{fact_id:'a'},snapshot:{value_text:'2',unit:'USD',concept:'test'},available_at:'2026-01-01T00:00:00Z'} as Input;
 expect(render(h(FrozenInput,{input}))).toContain('data-prov="value"');
});
it('marks permitted live regions and hides blocked values and metadata',()=>{
 const props={source:'Fixture',fetchedAt:'2026-01-01T00:00:00Z',children:'sample'};
 expect(render(h(LiveRegion,props))).toContain('data-prov-scope="live"');
 expect(render(h(LiveRegion,{...props,blocked:true}))).not.toMatch(/Fixture|sample|data-prov-scope="live"/);
});
it('marks mixed header numbers individually',()=>{
 const html=render(h(LivePrice,{quote:{price:3,market_cap:87,currency:'USD',source:'Fixture',updated_at:'2026-01-01T00:00:00Z'} as never}));
 expect(html.match(/data-prov="live"/g)).toHaveLength(2);
});

it('selects independent cohort members with the same upper boundary as the calibration',()=>{
 const rows=[0.4,0.5,1].map(p=>({selected_for_independent:true,forecast:{kind:'probability',p}} as EvaluatedEntry));
 expect(cohortRows([...rows,{...rows[1],selected_for_independent:false}],{bin_low:0.5,bin_high:1} as never)).toEqual(rows.slice(1));
 expect(cohortRows(rows,{bin_low:0,bin_high:0.5} as never)).toEqual(rows.slice(0,1));
});
it('keeps rates hidden for insufficient or expired cohorts',()=>{
 const cal={calibration_id:'a',kind:'categorical',metrics:{accuracy:0.625},n_independent:24,threshold_n:20,state:'calibrated'} as unknown as CalibrationRow;
 expect(render(h(CalibrationSummary,{cal,valid:true}))).toContain('62.5%');
 expect(render(h(CalibrationSummary,{cal,valid:false}))).not.toContain('62.5%');
 expect(render(h(CalibrationSummary,{cal:{...cal,state:'insufficient'},valid:true}))).not.toContain('62.5%');
});
