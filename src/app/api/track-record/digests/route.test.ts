import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {GET} from './route';
import {GET as detail} from './[day]/route';

const db=vi.hoisted(()=>({digests:vi.fn(),digestWithLeaves:vi.fn()}));
vi.mock('@/lib/judgments/track-record/reads',()=>({trackRecordReads:()=>db}));
const req=(q='')=>new Request('https://alpha.example/api/track-record/digests'+q);
const day='2026-01-01',one=()=>detail(req('/'+day),{params:Promise.resolve({day})});

describe('public digests',()=>{
 beforeEach(()=>{vi.stubEnv('TRACK_RECORD_ENABLED','1');vi.stubEnv('TRACK_RECORD_LEDGER_ENABLED',undefined);vi.clearAllMocks();});
 afterEach(()=>{vi.unstubAllEnvs();});
 it('hides both routes while disabled',async()=>{
  vi.stubEnv('TRACK_RECORD_ENABLED','0');
  expect((await GET(req())).status).toBe(404);expect((await one()).status).toBe(404);
  expect(db.digests).not.toHaveBeenCalled();expect(db.digestWithLeaves).not.toHaveBeenCalled();
 });
 it('serves both routes with only the ledger enabled',async()=>{
  vi.stubEnv('TRACK_RECORD_ENABLED','0');
  vi.stubEnv('TRACK_RECORD_LEDGER_ENABLED','1');
  db.digests.mockResolvedValue([{day}]);
  db.digestWithLeaves.mockResolvedValue({digest:{day},leaves:[]});
  expect((await GET(req())).status).toBe(200);
  expect((await one()).status).toBe(200);
 });
 it('checks actual calendar dates and limits',async()=>{
  for(const q of ['?after=x','?after=2026-02-29','?limit=0','?limit=401','?limit=2.5'])expect((await GET(req(q))).status).toBe(400);
 });
 it('returns ascending days after the cursor',async()=>{
  db.digests.mockResolvedValue([{day:'2026-01-03'},{day:'2026-01-02'}]);
  const res=await GET(req('?after='+day+'&limit=400'));
  expect(db.digests).toHaveBeenCalledWith(day,400);
  expect(await res.json()).toEqual({digests:[{day:'2026-01-02'},{day:'2026-01-03'}]});
 });
 it('returns 404 for a missing day and orders leaves by kind and id',async()=>{
  db.digestWithLeaves.mockResolvedValueOnce(null);
  expect((await one()).status).toBe(404);
  const leaves=[{kind:'j',row_id:'a'},{kind:'j',row_id:'b'},{kind:'s',row_id:'a'}];
  db.digestWithLeaves.mockResolvedValue({digest:{day},leaves:[...leaves].reverse()});
  expect(await (await one()).json()).toEqual({digest:{day},leaves});
 });
});
