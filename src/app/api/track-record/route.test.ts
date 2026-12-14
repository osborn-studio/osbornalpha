import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {GET} from './route';

const reads=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/judgments/track-record/reads',()=>({trackRecordReads:reads}));
const req=(q='')=>new Request('https://alpha.example/api/track-record'+q);

describe('track record GET',()=>{
 beforeEach(()=>{vi.stubEnv('TRACK_RECORD_ENABLED','1');reads.mockReset();});
 afterEach(()=>{vi.unstubAllEnvs();});
 it.each(['0','1'])('returns 404 before reading when page is off and ledger=%s',async ledger=>{
  vi.stubEnv('TRACK_RECORD_LEDGER_ENABLED',ledger);
  vi.stubEnv('TRACK_RECORD_ENABLED',undefined);
  expect((await GET(req())).status).toBe(404);expect(reads).not.toHaveBeenCalled();
 });
 it('rejects invalid or repeated filters',async()=>{
  for(const q of ['?subject=bad','?year=2','?year=2026&year=2025'])expect((await GET(req(q))).status).toBe(400);
  expect(reads).not.toHaveBeenCalled();
 });
 it('serves an anonymous five-minute response',async()=>{
  reads.mockReturnValue({judgments:async()=>[],settlements:async()=>[],hiddenMethods:async()=>[],calibration:async()=>null,
   digests:async()=>[{day:'2026-01-01',digest:'a'},{day:'2026-01-02',digest:'b'}]});
  const res=await GET(req('?subject=CN&year=2026'));
  expect(res.status).toBe(200);expect(res.headers.get('cache-control')).toBe('public, s-maxage=300');
  expect(await res.json()).toMatchObject({units:[],ledger:{first_day:'2026-01-01',latest:{day:'2026-01-02',digest:'b'}}});
 });
 it('never serves stale results on failure',async()=>{
  reads.mockImplementation(()=>{throw new Error('private');});
  const res=await GET(req());
  expect(res.status).toBe(503);expect(await res.json()).toEqual({error:{code:'track_record_unavailable'}});
 });
});
