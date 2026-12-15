import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const inserts = {
  ai_run_steps: `insert into public.ai_run_steps(run_id,user_id,seq,kind,payload,payload_sha256)
    values ($1,$2,0,'model_turn','{}',repeat('a',64))`,
  ai_run_citations: `insert into public.ai_run_citations(run_id,user_id,ordinal,number_text,class,check_result)
    values ($1,$2,0,'12','unsourced','unmarked')`,
};
const tables = Object.keys(inserts) as Array<keyof typeof inserts>;

describe.skipIf(!process.env.S4_TEST_STATE)('run trace schema', () => {
  let pool: Pool;
  let client: PoolClient;
  const owner = randomUUID();
  const other = randomUUID();
  const run = randomUUID();

  beforeAll(() => {
    pool = new Pool({ connectionString: JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl });
  });
  afterAll(async () => { await pool.end(); });
  beforeEach(async () => {
    client = await pool.connect();
    await client.query('begin');
    await client.query('insert into auth.users(id,email) values ($1,$2),($3,$4)',
      [owner, `${owner}@example.test`, other, `${other}@example.test`]);
    await client.query("insert into public.ai_runs(id,user_id,method_id) values ($1,$2,'test')", [run, owner]);
    // The local harness omits Supabase's auth schema grants.
    await client.query('grant usage on schema auth to authenticated');
  });
  afterEach(async () => {
    try { await client.query('rollback'); } finally { client.release(); }
  });

  async function authenticate(id: string) {
    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
    await client.query('set local role authenticated');
  }
  async function seed() {
    await client.query('set local role service_role');
    for (const table of tables) await client.query(inserts[table], [run, owner]);
    await client.query('reset role');
  }
  const read = (table: keyof typeof inserts) => client.query(`select * from public.${table} where run_id=$1`, [run]);

  it('exposes service writes only to the owner', async () => {
    await seed();
    await authenticate(owner);
    for (const table of tables) expect((await read(table)).rowCount).toBe(1);
    await authenticate(other);
    for (const table of tables) expect((await read(table)).rowCount).toBe(0);
  });

  it.each(tables)('denies authenticated inserts into %s even for the owner', async (table) => {
    await authenticate(owner);
    await expect(client.query(inserts[table], [run, owner])).rejects.toMatchObject({ code: '42501' });
  });

  it.each(tables)('denies anonymous reads of %s', async (table) => {
    await client.query('set local role anon');
    await expect(read(table)).rejects.toMatchObject({ code: '42501' });
  });

  it.each(tables)('rejects duplicate positions in %s', async (table) => {
    await seed();
    await expect(client.query(inserts[table], [run, owner])).rejects.toMatchObject({ code: '23505' });
  });

  it('cascades run deletion to both tables', async () => {
    await seed();
    await client.query('delete from public.ai_runs where id=$1', [run]);
    for (const table of tables) expect((await read(table)).rowCount).toBe(0);
  });

  const create = (origin: string, set: string | null) => client.query(
    "insert into public.ai_runs(user_id,method_id,origin,eval_set) values ($1,'test',$2,$3)", [owner, origin, set]);
  it.each([['eval', null], ['user', 'x']] as const)('rejects origin %s with eval_set %s', async (origin, set) => {
    await expect(create(origin, set)).rejects.toMatchObject({ code: '23514' });
  });
  it('accepts an evaluation with a set', async () => {
    expect((await create('eval', 'x')).rowCount).toBe(1);
  });
  it('expires only user runs at 90 days, including steps and citations',async()=>{
    await client.query("update public.ai_runs set status='completed' where id=$1",[run]);
    const old = randomUUID();
    await client.query(`insert into public.ai_runs(id,user_id,method_id,origin,eval_set,created_at)
      values ($1,$2,'test','user',null,now()-interval '90 days'),
      (gen_random_uuid(),$2,'test','eval','synthetic',now()-interval '180 days')`,[old,owner]);
    for (const table of tables) await client.query(inserts[table],[old,owner]);
    await client.query('set local role service_role');
    expect((await client.query('select public.expire_assistant_runs() n')).rows[0].n).toBe('1');
    await client.query('reset role');
    for (const table of tables) expect((await client.query('select * from public.'+table+' where run_id=$1',[old])).rowCount).toBe(0);
    expect((await client.query('select id from public.ai_runs where user_id=$1',[owner])).rowCount).toBe(2);
  });
  it('restricts single and bulk deletes to own user runs',async()=>{
    await seed();
    await create('eval','fixture');
    await authenticate(other);
    expect((await client.query('delete from public.ai_runs where id=$1',[run])).rowCount).toBe(0);
    await authenticate(owner);
    expect((await client.query('delete from public.ai_runs where user_id=$1',[owner])).rowCount).toBe(1);
    for (const table of tables) expect((await read(table)).rowCount).toBe(0);
    await expect(client.query('select public.expire_assistant_runs()')).rejects.toMatchObject({code:'42501'});
  });
});
