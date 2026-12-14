import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {GET,POST} from './route';

const deps=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/judgments/track-record/ledger-db',()=>({ledgerDb:deps}));
const req=(query='',authorization='Bearer secret')=>new Request('https://alpha.example/api/cron/judgments-ledger'+query,{headers:{authorization}});

describe('ledger cron',()=>{
 beforeEach(()=>{
  vi.stubEnv('CRON_SECRET','secret');vi.stubEnv('TRACK_RECORD_ENABLED','1');vi.stubEnv('VERCEL_GIT_COMMIT_SHA',undefined);
  vi.stubEnv('TRACK_RECORD_LEDGER_ENABLED',undefined);
  deps.mockReset();
 });
 afterEach(()=>{vi.unstubAllEnvs();});
 it('requires a configured secret and matching bearer',async()=>{
  for(const auth of ['','Bearer wrong'])expect((await GET(req('',auth))).status).toBe(401);
  vi.stubEnv('CRON_SECRET',undefined);
  expect((await GET(req())).status).toBe(401);
  expect(deps).not.toHaveBeenCalled();
 });
 it('validates preview and requires a SHA to apply',async()=>{
  for(const query of ['?preview=0','?preview=1&preview=1'])expect((await GET(req(query))).status).toBe(400);
  expect((await POST(req())).status).toBe(503);
  expect(deps).not.toHaveBeenCalled();
 });
 it('stays disabled without opening a client unless explicitly enabled',async()=>{
  vi.stubEnv('TRACK_RECORD_ENABLED','true');
  const res=await GET(req());
  expect(res.status).toBe(200);expect((await res.json()).status).toBe('disabled');
  expect(deps).not.toHaveBeenCalled();
 });
 it('writes a digest with only the ledger enabled',async()=>{
  vi.stubEnv('TRACK_RECORD_ENABLED',undefined);
  vi.stubEnv('TRACK_RECORD_LEDGER_ENABLED','1');
  vi.stubEnv('VERCEL_GIT_COMMIT_SHA','a'.repeat(40));
  const append=vi.fn();
  deps.mockReturnValue({now:()=>new Date('2026-01-02'),lastDigest:async()=>null,firstJudgmentDay:async()=>'2026-01-01',rowsForDay:async()=>[],append});
  const res=await GET(req());
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({status:'success',days:[{day:'2026-01-01'}]});
  expect(append).toHaveBeenCalledOnce();
 });
 it('previews without a SHA and returns only safe receipt fields',async()=>{
  const append=vi.fn();
  deps.mockReturnValue({now:()=>new Date('2026-01-02'),lastDigest:async()=>null,firstJudgmentDay:async()=>'2026-01-01',rowsForDay:async()=>[],append});
  const res=await GET(req('?preview=1'));
  expect(await res.json()).toEqual({status:'preview',days:[{day:'2026-01-01',n_judgments:0,n_settlements:0,digest:expect.any(String)}],error:null});
  expect(append).not.toHaveBeenCalled();
  vi.stubEnv('VERCEL_GIT_COMMIT_SHA','a'.repeat(40));
  append.mockRejectedValue({code:'unanchored_rows',message:'private'});
  expect(await (await POST(req())).json()).toEqual({status:'error',days:[],error:{code:'unanchored_rows',day:'2026-01-01'}});
 });
});
