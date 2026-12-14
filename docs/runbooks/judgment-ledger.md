# 判断记录存证运行手册 / Judgment ledger runbook

依据：[判断记录规格](../superpowers/specs/2026-12-13-judgment-track-record-design.md) §7、§9、§11、§13、§15。生产库操作按 docs/SUPABASE_SETUP.md 与现有运行手册（docs/runbooks/judgments.md）的做法。以下只列命令形态，所有步骤均待批准。每步记录批准人、时间、版本与核对结果，不把凭据、未公开行或原始日志贴入公开仓库。

## 开关与调度 / Configuration

- 仅 `TRACK_RECORD_ENABLED=1` 启用。默认关闭，页面与三个公开接口返回 404，鉴权通过的每日任务及 CLI 返回 `disabled`，不读写账本。此开关不改变数据库授权。
- `CRON_SECRET` 由运行环境注入，任务请求使用 Bearer 鉴权，缺失或不匹配返回 401。仅接受单个 `preview=1` 或不带参数，非法参数返回 400。正式运行前核对部署版本 `VERCEL_GIT_COMMIT_SHA` 和服务端数据库配置。
- 每日 00:30 UTC 生成截至昨天的摘要，02:00 UTC 工作流从生产站读取并追加到 GitHub。公开接口可缓存 5 分钟。

**上线阻塞点。** 第 3、4 步与公开页面共用开关。关闭时无法拿到有效预览或补账，第 5 步也会因摘要接口 404 而跳过，核对脚本无法读取。按下列原顺序执行时，遇到此处须停下，交 owner 确定隔离运行方案或修订顺序并重新批准。不得为通过检查提前开放页面，法务确认仍是公开前提。

**Release blocker.** The same flag gates the job, CLI and public endpoints. With it off, steps 3–5 cannot complete. Stop for an owner-approved rollout change. Keep public access off until legal review and explicit approval.

## 上线步骤 / Rollout

### 1. 合并（开关关闭）。

需 owner 本人同意。按 PR-A、PR-B 顺序分别核对目标分支与审批，使用 `gh pr merge <PR>`，再用 `gh pr view <PR> --json state,mergeCommit` 核对合并结果。确认生产开关未设为 `1`，合并前确认后续部署不会越过单独审批。

### 2. 在生产库应用迁移并写入迁移历史。

需 owner 本人同意。用 `shasum -a 256 supabase/migrations/20261221090000_judgment_ledger.sql` 对照 `supabase/migrations.lock.json`，先查历史，已登记或对象与历史不一致时停下核查。通过管理接口一次提交，命令形态为 `POST <管理接口>/database/query`，请求中的 SQL 在同一事务内执行锁定迁移原文并登记 `supabase_migrations.schema_migrations` 的版本与名称，任一失败整体回滚。

复查以下查询，历史应恰有一条，两表均开启 RLS，匿名角色可读不可插入。另核对两表的只追加触发器和三个函数的授权与迁移一致，只有服务角色可通过写入 RPC 追加。

```sql
select version, name from supabase_migrations.schema_migrations
where version = '20261221090000';

select relname, relrowsecurity,
       has_table_privilege('anon', oid, 'select') as can_read,
       has_table_privilege('anon', oid, 'insert') as can_insert
from pg_class where relnamespace = 'public'::regnamespace
  and relname in ('judgment_ledger_digests', 'judgment_ledger_leaves');
```

### 3. 部署；预览方式运行每日任务一次，核对将写入的天数与条数。

需 owner 本人同意。部署已核对的提交（`vercel deploy --prod`），确认部署版本、定时配置和开关。以下 `$BASE` 为获批站点根地址。

```sh
curl -sS -H "Authorization: Bearer $CRON_SECRET" "$BASE/api/cron/judgments-ledger?preview=1"
```

检查 `status=preview`、`error=null`，预览前后摘要表行数应相同。用可读全部方法的只读权限核对 `days` 起止日和每日两项计数，包含非公开行与空日。首次从最早登记日开始，此后从最新摘要次日开始，每批最多 60 天。若返回 `disabled`，按上文阻塞点处理。

```sql
with bounds as (
  select coalesce((select max(day) + 1 from public.judgment_ledger_digests),
                  (select min(registered_at at time zone 'UTC')::date from public.judgments)) as first_day
), days as (
  select first_day + i as day from bounds cross join generate_series(0, 59) as g(i)
  where first_day + i < (now() at time zone 'UTC')::date
)
select day,
  (select count(*) from public.judgments j
   where (j.registered_at at time zone 'UTC')::date = days.day) as n_judgments,
  (select count(*) from public.judgment_settlements s
   where (s.settled_at at time zone 'UTC')::date = days.day) as n_settlements
from days order by day;
```

### 4. 正式运行每日任务，补齐自 2026-11-07 起的摘要。

需 owner 本人同意。确认预览首日为 2026-11-07，若有出入先查明原因。去掉预览参数，每批串行执行，按批准范围逐批预览再补账。

```sh
curl -sS -H "Authorization: Bearer $CRON_SECRET" "$BASE/api/cron/judgments-ledger"
```

核对 `success` 收据的日期、条数与 digest 和预览一致。查下列结果，首日正确、末日为 UTC 昨日、行数等于首末日差加一，序号从 1 连续到总行数。再次预览应为 `idle`。若有错误，保留已成功的日期，按下文处理。

```sql
select min(day), max(day), count(*), min(seq), max(seq)
from public.judgment_ledger_digests;
```

### 5. 手动触发 GitHub 工作流，建立 `ledger-digests` 分支的首次提交；运行核对脚本。

需 owner 本人同意。先确认生产摘要接口可读，且工作流读取同一站点。检查运行日志与分支首个提交，确认有 README 和非空的 `digests.jsonl` 后，用该提交对应的原始文件地址核对。

```sh
gh workflow run ledger-anchor.yml
gh run list --workflow ledger-anchor.yml --limit 5
gh run view <运行编号> --log
npx tsx scripts/judgments/verify-ledger.ts --base "$BASE" --anchor "$ANCHOR_RAW_URL"
```

核对首末日、行数和最新摘要与第 4 步一致。`skipped` 或空文件不能验收。退出码 0 表示所执行检查通过，1 表示不一致，2 表示无法读取。检查 `ok=true`、`problems=[]` 和 `public_rows_checked`。逐行重算公开内容需配置 `NEXT_PUBLIC_SUPABASE_URL` 与 `NEXT_PUBLIC_SUPABASE_ANON_KEY`，缺失时报告会注明跳过，不能据此声称已核对公开行。非公开行只计数。

### 6. 法务或合规顾问看过页面文案，owner 确认。

需 owner 本人同意。用 `npx vitest run src/components/track-record/wording.test.ts src/components/track-record/marketing-no-figures.test.ts` 检查文案。由 owner 安排审阅中英文页面、四句固定声明、样本门槛与比例展示，记录审阅版本和确认结论。测试通过不能代替人工确认，未确认不得进入第 7 步。

### 7. 打开 `TRACK_RECORD_ENABLED`；以只读查询对照页面上的单元数与状态。

需 owner 本人同意。确认前六步完成，在生产环境设置 `TRACK_RECORD_ENABLED=1` 并重新部署获批版本。用 `curl -i "$BASE/track-record"` 和 `curl -i "$BASE/api/track-record"` 检查匿名访问均为 200。去掉筛选，按接口的 `generated_at` 替换下方时间占位符，对照页面总数及七种状态，缺项按零计。若有差异，先排除缓存、跨时点结算和公开范围变化，再交 owner 处理。

```sql
with eligible as (
  select j.judgment_id, j.methodology_id, j.subject_type, j.subject_key,
         j.abstained, j.registered_at, j.settle_by,
         case when j.abstained then to_char(j.as_of, 'YYYY-MM')
              else nullif(j.condition #>> '{params,reference_period}', '') end as period
  from public.judgments j join public.judgment_methodologies m
    on (m.methodology_id, m.version) = (j.methodology_id, j.methodology_version)
  where m.publishable and not j.retrospective
), scoring as (
  select distinct on (methodology_id, subject_type, subject_key, period) *
  from eligible where period is not null
  order by methodology_id, subject_type, subject_key, period,
           abstained, registered_at, judgment_id
), units as (
  select case
    when j.abstained then 'abstained'
    when s.kind = 'settled' then case when s.outcome = 'hit' then 'held' else 'not_held' end
    when s.kind in ('void', 'withdrawn') then s.kind
    when j.settle_by < '<generated_at>'::timestamptz then 'overdue'
    else 'pending' end as status
  from scoring j left join lateral (
    select kind, outcome from public.judgment_settlements
    where judgment_id = j.judgment_id order by seq desc limit 1
  ) s on true
)
select coalesce(status, 'total') as status, count(*) as units
from units group by rollup(status);
```

## 人工处置 / Incident response

### `unanchored_rows`

先只读查出未入账的行及其 UTC 归属日期。将占位符替换为收据的 `error.day`，这是尝试追加的日期，问题行在它之前。用能读取全部方法的权限执行，避免遗漏已停止公开的行。

```sql
with source_rows as (
  select 'j' as kind, judgment_id as row_id, (registered_at at time zone 'UTC')::date as day
  from public.judgments
  union all
  select 's', settlement_id, (settled_at at time zone 'UTC')::date
  from public.judgment_settlements
)
select r.day, r.kind, r.row_id
from source_rows r
where r.day < date '<error.day>' and not exists (
  select 1 from public.judgment_ledger_leaves l
  where l.kind = r.kind and l.row_id = r.row_id
)
order by r.day, r.kind, r.row_id;
```

保留失败收据、对应日的摘要、叶子和分支提交。用当日入账时的可信快照或审计记录判断该行当时是否存在。已存在却未收录属漏账，之后才写入过去日期属补插。证据不足时标为待查，不凭归属日期推断。停止重试，不自动修复，将证据、影响日期与处置方案交 owner 决定。

### 工作流因不一致失败 / Anchor mismatch

保留失败运行编号、首个差异日与原分支提交。取 `/api/track-record/digests/<day>` 的摘要和叶子，与原分支同日记录、库内只读结果对照。按第 5 步指定原提交重跑核对脚本，可加 `--from <日期> --to <日期>` 缩小叶子核对范围。区分接口缓存、链条断裂与内容变化，保留差异交 owner。不得覆盖冲突行。

### 任务长时间落后 / Ledger lag

用第 4 步查询比较最新日与 UTC 昨日，再看分支末日。若库已追平，检查 02:00 工作流是否跳过、接口是否可用及缓存是否更新，获批后按第 5 步重跑。若库落后，检查 00:30 调度、开关、鉴权、代码版本及超时日志。核实上批最后成功日，排除未入账或摘要冲突后，获批再按第 3、4 步从次日分批续跑，每次最多 60 天。无进展或反复失败时停止，交 owner 排查。

## 存证边界与禁令 / Evidence and safeguards

首次补账可以覆盖历史日期。起始日之前的记录只能证明自起始日起未改动。核对外部见证时以首次实际公开提交时间为准，不能把补账的首个归属日当成当时已有外部见证的证据。

- 不要停用触发器。
- 不要手工写两张存证表 `judgment_ledger_digests`、`judgment_ledger_leaves`。每日任务经 `append_ledger_digest` 追加。
- 不要改写 `ledger-digests` 分支历史。

Backfilled records can only be checked for changes since the first public anchor. Never disable triggers, edit either ledger table directly or rewrite branch history.

## 本期页面不属于订阅承诺，不打实验标记

本期页面免登录，对所有访问者展示相同口径。无需订阅，不添加实验标记。营销页不引用判断记录数字。

This public page carries no subscription commitment or experiment label. All visitors see the same methodology. Keep record figures off marketing pages.
