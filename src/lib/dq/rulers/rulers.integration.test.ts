import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {pgTableClient} from '../../db/pg-table-client';
import {writeSnapshots} from './snapshot';
import {unmeasured,RULERS} from './types';

describe.skipIf(!process.env.S4_TEST_STATE)('daily ruler snapshots',()=>{
 let pool:Pool;
 beforeAll(()=>{
  const state=JSON.parse(readFileSync(process.env.S4_TEST_STATE!,'utf8'));
  pool=new Pool({connectionString:state.adminUrl});
 });
 afterAll(async()=>{await pool.end();});
 it('overwrites all six rows on retry',async()=>{
  const client=pgTableClient(pool),date='2042-01-02';
  const readings=RULERS.map(id=>unmeasured(id));
  await writeSnapshots(readings,date,'first',client);
  await writeSnapshots(readings,date,'second',client);
  const rows=await client.select('dq_ruler_snapshots',{snapshot_date:date});
  expect(rows).toHaveLength(6);
  expect(rows.every(r=>r.code_version==='second')).toBe(true);
 });
 it.each(['anon','authenticated'])('denies select to %s',async role=>{
  const c=await pool.connect();
  try{
   await c.query('begin');
   await c.query('set local role '+role);
   await expect(c.query('select * from public.dq_ruler_snapshots')).rejects.toMatchObject({code:'42501'});
  }finally{await c.query('rollback');c.release();}
 });
});
