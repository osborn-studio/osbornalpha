import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from '@playwright/test';
import {Pool} from 'pg';

// Isolated local Supabase with migrations applied, two confirmed accounts and one admin profile.
const env=process.env;
const local=(url:string)=>['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname);
test.skip(env.DQ_E2E_FIXTURES!=='1'||!local(env.E2E_BASE_URL??'http://localhost:3000')||
 !env.DQ_E2E_DATABASE_URL||!local(env.DQ_E2E_DATABASE_URL)||!env.NEXT_PUBLIC_SUPABASE_URL||!local(env.NEXT_PUBLIC_SUPABASE_URL),'local DQ fixture only');
test.use({locale:'zh-CN'});
async function open(page:Page,admin=true){
 await page.goto('/login');
 await page.locator('input[type=email]').fill(admin?env.E2E_ADMIN_EMAIL!:env.E2E_EMAIL!);
 await page.locator('input[type=password]').fill(admin?env.E2E_ADMIN_PASSWORD!:env.E2E_PASSWORD!);
 await page.getByRole('button',{name:/登录/}).click();
 await page.waitForURL('**/macro');
 await page.goto('/admin/dq');
}
test('admin sees five rulers and a read-only mobile disposition panel',async({page})=>{
 await open(page);
 await expect(page.locator('[data-ruler]')).toHaveCount(5,{timeout:15000});
 await expect(page.locator('#freshness tbody')).toBeVisible({timeout:15000});
 await page.setViewportSize({width:390,height:844});
 await expect(page.getByText(/批准要在桌面上做/)).toBeVisible();
 await expect(page.getByRole('button',{name:/批准并执行|撤销/,includeHidden:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
});
test('non-admin sees only denial',async({page})=>{
 await open(page,false);
 await expect(page.getByText('此页仅管理员可见')).toBeVisible();
 await expect(page.locator('[data-ruler]')).toHaveCount(0);
 for(const url of ['dq','dq/rulers','dq/dispositions','evals'])expect((await page.request.get('/api/admin/'+url)).status()).toBe(403);
});
test('preview, approve, log and revoke a unique local batch',async({page})=>{
 const db=new Pool({connectionString:env.DQ_E2E_DATABASE_URL});
 const batch_id=randomUUID(),dataset='fixture.'+batch_id,id=randomUUID();
 try{
  await db.query("insert into ingest_batches(batch_id,dataset,producer) values($1,$2,'fixture')",[batch_id,dataset]);
  await db.query("insert into dq_quarantine(id,batch_id,dataset,table_name,natural_key,reason_code) values($1,$2,$3,'fixture','Fernvale','fixture')",[id,batch_id,dataset]);
  await open(page);
  const row=page.locator('#reasons tr').filter({hasText:dataset});
  await row.getByRole('button',{name:'打开'}).click();
  await page.locator('#rule').getByRole('combobox').selectOption('reject');
  await page.getByLabel(/理由（必填/).fill(dataset);
  await page.getByRole('button',{name:'保存草稿并预览'}).click();
  await expect(page.getByText(/本规则现在选中 1 条/)).toBeVisible();
  const approve=page.getByRole('button',{name:'批准并执行',includeHidden:true});
  await expect(approve).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await expect(approve).toHaveCount(0);
  await page.setViewportSize({width:1280,height:800});
  await approve.click();
  const log=page.locator('#log tr').filter({hasText:dataset});
  await expect(log).toContainText('已批准');
  await expect(row).toHaveCount(0);
  expect((await db.query('select status from dq_quarantine where id=$1',[id])).rows[0].status).toBe('resolved_reject');
  await page.setViewportSize({width:390,height:844});
  await expect(log.locator('button')).toHaveCount(0);
  await page.setViewportSize({width:1280,height:800});
  await log.getByRole('button',{name:'撤销'}).click();
  await expect(log).toContainText('已撤销');
  await expect(row).toBeVisible();
  expect((await db.query('select status from dq_quarantine where id=$1',[id])).rows[0].status).toBe('open');
 }finally{
  try{
   await db.query('delete from dq_quarantine where id=$1',[id]);
   await db.query('delete from dq_disposition_changes where item_id=$1',[id]);
   await db.query('delete from dq_disposition_rules where dataset=$1',[dataset]);
   await db.query('delete from ingest_batches where batch_id=$1',[batch_id]);
  }finally{await db.end();}
 }
});
