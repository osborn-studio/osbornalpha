import {createElement as h} from 'react';
import {it,expect,vi} from 'vitest';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {KeyIndicatorCards} from './KeyIndicatorCards';
import {ChangesCard} from './ChangesCard';
import {MacroKeyRows} from './MacroKeyRows';
import {changeLines,glanceRows,type OverviewEnvelopeJson} from './view-model';
import {CorrelationResult,type RunJson} from './CorrelationResult';
import {ChartReading} from './charts/MacroLineChart';
vi.mock('next-intl',()=>({useTranslations:()=> (k:string)=>k,useLocale:()=> 'en'}));
vi.mock('./IndicatorDetail',()=>({IndicatorDetail:()=>null}));
const t=(k:string)=>k;
const env={asOf:'2026-10-01',indicators:[{series_id:'US_DFF',observation_id:'a',value_text:'4',available_at:'2026-10-01T01:00:00Z',period_end:'2026-09-30',unit:'pct',name:{en:'Rate'},status:'A',sparkline:[],previous:{observation_id:'b',value_text:'3',period_end:'2026-08-31',available_at:'2026-09-01T00:00:00Z'},change:{kind:'pp',value_text:'1'}}],changes:{items:[{kind:'new_release',series_id:'US_DFF',period_end:'2026-09-30'}],counts:{}},collection:[]} as unknown as OverviewEnvelopeJson;
it('binds both snapshot observations on the card',()=>{
 const html=render(h(KeyIndicatorCards,{region:'US',env}));
 expect(html).toContain('data-prov="value"');expect(html).toContain('data-prov="derived"');
});
it('marks change inputs and UI counts',()=>{
 const html=render(h(ChangesCard,{t,lines:changeLines(env,'en',t),counts:env.changes.counts}));
 expect(html.match(/data-prov="value"/g)).toHaveLength(2);expect(html).toContain('data-prov="derived"');expect(html).toContain('data-prov-scope="ui"');
});
it('binds compact research summaries',()=>{
 expect(render(h(MacroKeyRows,{groups:glanceRows({regions:{US:env}},'en',t),t}))).toContain('data-prov="value"');
});
const series={series_id:'A',observations:[{period_end:'2026-01-01',value_text:'1',observation_id:'a'}]};
const run={status:'ok',created_at:env.indicators[0].available_at,inputs:{indicator:series,asset:series,cutoff:env.indicators[0].available_at},spec:{window:'5y'},results:{kind:'level',r:1,r2:1,n:2,code_version:'v',pairs:[],slope:1,intercept:0,explanation:{en:'test'}}} as unknown as RunJson;
it('marks coefficients as calculations',()=>expect(render(h(CorrelationResult,{run}))).toContain('data-prov="derived"'));
it('exposes saved observations and scopes parameters',()=>{
 const html=render(h(CorrelationResult,{run}));
 expect(html).toContain('data-prov="value"');expect(html).toContain('data-prov-scope="ui"');
});
it('marks an interactive chart readout',()=>expect(render(h(ChartReading,{time:'2026-09-30',value:'4%',onOpen:()=>{}}))).toContain('data-prov="value"'));
