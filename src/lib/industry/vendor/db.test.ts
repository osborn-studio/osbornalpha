import {expect,it,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {supabaseVendorIndustryDb} from './db';
it('pages the filtered grid in full identity order',async()=>{
 const rows=Array.from({length:504},(_,i)=>({code:String(i)}));
 const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),
  order:vi.fn().mockReturnThis(),range:vi.fn(async(start:number,end:number)=>({data:rows.slice(start,end+1)}))};
 const from=vi.fn(()=>query),db=supabaseVendorIndustryDb({from} as unknown as SupabaseClient);
 const q={metrics:['revenue_cum'],periodEnds:['2024-12-31']};
 expect(await db.observationsGrid('run',q)).toEqual(rows);
 expect(query.range.mock.calls.slice(0,2)).toEqual([[0,499],[500,999]]);
 expect(query.order.mock.calls.slice(0,4).flat()).toEqual(['code','period_end','metric','duration']);
 const columns=query.select.mock.calls[0][0].split(',');
 expect(columns).toContain('value_text');expect(columns).not.toContain('*');expect(columns).not.toContain('value');
 expect(query.eq).toHaveBeenCalledWith('run_id','run');
 expect(query.in).toHaveBeenCalledWith('metric',q.metrics);expect(query.in).toHaveBeenCalledWith('period_end',q.periodEnds);
});

it('reads the full resume window with stable ordering and no outcome filter',async()=>{
 const rows=Array.from({length:1201},(_,i)=>({retrieval_id:String(i)}));
 const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gte:vi.fn().mockReturnThis(),
  order:vi.fn().mockReturnThis(),range:vi.fn(async(start:number,end:number)=>({data:rows.slice(start,end+1)}))};
 const db=supabaseVendorIndustryDb({from:()=>query} as unknown as SupabaseClient),since='2026-11-20T12:00:00Z';
 expect(await db.retrievalsForTemplate({templateId:'sw_l2_financials',templateVersion:1,since})).toEqual(rows);
 expect(query.eq.mock.calls).toEqual([0,1,2].flatMap(()=>[['query_template_id','sw_l2_financials'],['query_template_version',1]]));
 expect(query.gte).toHaveBeenCalledWith('fetched_at',since);
 expect(query.order.mock.calls.slice(0,2)).toEqual([['fetched_at',{ascending:false}],['retrieval_id']]);
 expect(query.range.mock.calls.slice(0,3)).toEqual([[0,499],[500,999],[1000,1499]]);
});
