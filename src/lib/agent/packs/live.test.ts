import {expect,it} from 'vitest';
import {livePack} from './live';

it.each([
 ['quote',{source:'fixture',price:0,change_pct:-1,market_cap:20,volume:30},['0','-1','20','30']],
 ['kline',{bars:[{close:88},{open:1,high:3,low:0,close:2}]},['1','3','0','2']],
 ['search',{results:[{t:'TEST',n:'Sample'}]},['TEST']],
 ['flows',{northbound:{latest_amount_yi:2},limits:{current_streak:0}},['2','0']],
 ['holders',{top10_holders:[{holder_name:'Sample',hold_ratio:3}]},['3']],
 ['calendar',{events:[{title:'Sample',date:'20270101',days_until:4}]},['4']],
] as const)('projects %s into timestamped live rows only',(tool,data,values)=>{
 const {rows}=livePack(tool,data);
 expect(rows.map(r=>r.value_text)).toEqual(values);
 expect(rows[0]).toMatchObject({handle:'L1',ref:null,grade:null,live:{source:tool==='quote'?'fixture':tool,fetched_at:expect.any(String)}});
 expect(livePack(tool,{available:false,...data})).toMatchObject({rows:[],note:expect.any(String)});
});
