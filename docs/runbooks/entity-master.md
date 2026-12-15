# 主体主数据对账

## 上线步骤与锁

选择低流量时段，暂停 `securities-sync` 定时任务并等当前同步结束。两个文件必须分事务执行，第一步提交后再开始第二步。

1. 执行 `20261228090000_entity_master.sql`（本地实测约 12 毫秒；生产库上若有长事务占着这些表，等锁的时间另计），创建表、函数和触发器。为 `stocks_universe` 添加 `listing_id` 时短暂持有 `ACCESS EXCLUSIVE`，会阻塞读写。在 `stocks_universe`、`issuers`、`issuer_securities`、`security_aliases`、`security_universe_memberships` 上安装触发器需要 `SHARE ROW EXCLUSIVE`，其中第一张表已持有更强的锁。提交即释放。
2. 执行 `20261228091000_entity_master_backfill.sql`（本地在生产规模数据上实测约 21 秒），调用 `public.entity_master_backfill()`。回填对旧表的写入冲突限于行级锁，普通查询不会被阻塞。常规读写仍会取得兼容普通查询的表锁，`ANALYZE` 也会在三张新表上取得 `SHARE UPDATE EXCLUSIVE`。[PostgreSQL 锁模式说明](https://www.postgresql.org/docs/17/explicit-locking.html)
3. 用 `service_role` 执行 `select * from public.entity_master_drift();`，预期返回零行。有差异时按下文排查，确认对账为空后恢复定时任务。

### 上线前核对权限

本地演练由 `scripts/s4/local-db.ts` 用 `initdb -U s4_admin` 初始化，实际执行迁移的是超级用户 `s4_admin`。本地另建的 `postgres` 是不可登录的超级用户。托管环境的 `postgres` 没有超级用户权限，部署前需核对以下条件。

- 早期的 `issuers` 迁移已安装 `btree_gist`，通常会跳过本次安装。若缺失，确认平台支持该扩展且执行角色有数据库 `CREATE` 权限。[该扩展受 PostgreSQL 信任](https://www.postgresql.org/docs/17/btree-gist.html)，无需超级用户。
- 用同一角色执行两步。确认它可在 `public` 建对象，能修改 `stocks_universe`、引用 `issuers` 并在五张旧表创建触发器。新表所有者可配置行级安全、授权并对新表执行 `ANALYZE`。
- 投影、校验和回填函数使用 `SECURITY DEFINER`，按函数所有者权限执行。确认所有者能读取完整旧表、锁定相关行并回写 `listing_id`。若表归属不同或强制行级安全，需核对授权和策略，避免回填失败或漏行。对账及解析函数按调用者权限执行。
- 两份迁移均不停用触发器。下文整库初始导入才由表所有者停用指定的用户触发器，不涉及系统约束触发器。满足上述条件时，两步均无需超级用户权限。

## 每日检查

证券同步任务 `/api/cron/securities-sync` 每次结束后对全库做一次对账。先看响应里的 `ok` 和各同步范围的 `results`，再看 `drift_ok`。

- `true` 表示除未知交易所外没有差异。仍需检查 `drift.byCategory.unknown_exchange`。
- `false` 表示存在其他差异。按下表排查，修复后重新对账。
- `null` 表示本次检查未完成，`drift` 也为 `null`。查任务日志中的 `Entity master drift`，核对数据库连接、函数部署和服务角色权限。上次记录不能代表本次结果。

用服务角色执行以下查询。先核对检查时间，再看差异总数和分类。任一类别有差异时，对账数据集都记为非新鲜。日常检查直接读表里的 `status`，通用新鲜度计算有宽限期。同步数据集单独记录。

```sql
select last_attempt_at, last_ok_at, status, consecutive_errors,
       detail->'total' as total, detail->'byCategory' as counts, detail->'keys' as samples
from public.dq_freshness
where dataset = 'entity_master.drift';

select category, key, detail
from public.entity_master_drift()
order by category, key;
```

第一条查询每类最多列出按键排序的前 20 项。第二条查询实时返回全部差异，按差异行计数，同一个键可能出现多次。法人标识符用法人 UUID 定位，证券相关差异通常用 ticker 定位。

## 排查与修复

旧表仍是事实来源。先核对源数据与同步批次，修复旧表或投影逻辑后再重放对应函数。不要直接修改新表来消除告警。

| 类别 | 含义 | 处理 |
| --- | --- | --- |
| `unprojected` | 应投影的证券没有上市关联，或代码格式不符合 OSA_TICKER | 查代码规范、上市和退市日期、法人有效期及代码冲突。修正后调用 `project_security(ticker)`。 |
| `unknown_exchange` | 市场与交易所组合无法映射到交易所词表 | 核对来源的市场和交易所字段。确认新交易所后再补映射并重放证券投影。 |
| `listing_mismatch` | 上市的交易所、币种、状态或起止日与旧表不符 | 按上市 ID 检查停复牌及退市记录，重放证券投影。 |
| `instrument_mismatch` | 工具类型、法人、股类、基金类型、名称或币种与旧表不符 | 查当前法人关联、资产分类和共用工具的柜台，核实后重放证券投影。 |
| `identifier_mismatch` | 标识符缺失、多出或代码有效期不一致 | 按体系和值查有效期重叠及格式。法人和关联代码调用 `project_issuer_identifiers(issuer_id)`，上市代码或别名分别调用 `project_security(ticker)`、`project_security_alias(ticker)`。 |
| `membership_mismatch` | 沪深 300、科创 50 或标普 500 的当前成分不同 | 核对对应快照日期和 `is_active`，再调用 `project_index_membership(ticker, universe)`。 |

待上市证券、指数本身及仅在新表保存的退市历史不参与当前证券对账。修复后再次执行明细查询，下一次定时任务会更新新鲜度记录。

## 回滚 SQL

回滚这两份迁移前，先将读取入口切回 `ENTITY_MASTER_READ=legacy`，暂停同步。以下脚本会删除新表及其中的历史数据，保留旧表数据和 `btree_gist` 扩展。第二份迁移只调用回填函数，无需另写回滚 SQL。回滚成功后，托管数据库还必须删除 `supabase_migrations.schema_migrations` 中 `version in ('20261228090000', '20261228091000')` 的两条迁移历史记录，以便按原顺序重新应用。

<!-- entity-master-rollback:start -->
```sql
begin;

drop trigger if exists project_stock on public.stocks_universe;
drop trigger if exists project_link on public.issuer_securities;
drop trigger if exists project_issuer on public.issuers;
drop trigger if exists identifiers_guard_delete on public.issuers;
drop trigger if exists project_alias on public.security_aliases;
drop trigger if exists project_membership on public.security_universe_memberships;

drop function if exists public.entity_master_backfill();
drop function if exists public.entity_master_drift_summary();
drop function if exists public.entity_master_drift();
drop function if exists public.resolve_identifier(text,text,date);
drop function if exists public.ticker_for_listing(uuid,date);
drop function if exists public.project_stock_change();
drop function if exists public.project_link_change();
drop function if exists public.project_issuer_change();
drop function if exists public.project_alias_change();
drop function if exists public.project_membership_change();
drop function if exists public.project_security(text);
drop function if exists public.project_issuer_identifiers(uuid);
drop function if exists public.project_link_codes(public.issuer_securities,uuid,uuid);
drop function if exists public.project_retire_listing(uuid,date,text);
drop function if exists public.project_security_alias(text);
drop function if exists public.project_index_membership(text,text);
drop function if exists public.project_code(text,text,text,uuid,text,date,date,text,text,boolean);

alter table public.stocks_universe drop column if exists listing_id;
drop table if exists public.index_memberships;
drop table if exists public.identifiers;
drop table if exists public.listings;
drop table if exists public.indexes;
drop table if exists public.instruments;
drop table if exists public.exchanges;
drop table if exists public.identifier_schemes;

-- 新表上的校验和删除保护触发器已随表删除。
drop function if exists public.identifiers_validate();
drop function if exists public.identifiers_guard_delete();

commit;
```
<!-- entity-master-rollback:end -->

## 性能与演练记录（2026-12-14，本地 PostgreSQL 17，生产规模的公开参考数据）

- 拆分前的单文件迁移含回填，共处理了 11,703 只证券、6,461 个法人、6,469 条关联、68,201 条别名、12,057 条成分，迁移执行 21.5 秒。结果为 11,700 个工具、11,700 个上市、52,393 条标识符、350 条指数成分。对账为空，未投影的 3 行均为待上市。
- 分段规模下，1,200 只耗时 1.6 秒，3,000 只耗时 3.7 秒。
- 对账函数在生产规模下耗时 0.13 秒。
- 日常同步中，1,200 行无实质变化的更新耗时 17 毫秒，仅价格变化的更新耗时 22 毫秒。
- 已知限制是在同一事务里未收集统计信息时，带触发器从空库一次性大批量插入旧表，耗时随行数近似平方增长。300 只耗时 3.9 秒，1,200 只耗时 12 秒。
- 有 78 只证券的 `list_status` 仍为 `listed`，但 `delist_date` 已过。投影按 `delist_date` 关闭了它们的代码有效期。旧表数据的这处不一致需由证券同步侧修正。

### 新环境整库初始导入

在已应用迁移的空库中，用表所有者在同一事务内执行以下步骤。只停用五个投影触发器，保留其他校验。将注释替换为导入命令。回填函数只向 `service_role` 授予执行权，第二份迁移由函数所有者调用该函数。

```sql
begin;
alter table public.stocks_universe disable trigger project_stock;
alter table public.issuers disable trigger project_issuer;
alter table public.issuer_securities disable trigger project_link;
alter table public.security_aliases disable trigger project_alias;
alter table public.security_universe_memberships disable trigger project_membership;

-- 在此导入五张旧表的数据。
analyze public.stocks_universe, public.issuers, public.issuer_securities,
        public.security_aliases, public.security_universe_memberships;
select public.entity_master_backfill();

alter table public.stocks_universe enable trigger project_stock;
alter table public.issuers enable trigger project_issuer;
alter table public.issuer_securities enable trigger project_link;
alter table public.security_aliases enable trigger project_alias;
alter table public.security_universe_memberships enable trigger project_membership;
commit;

select * from public.entity_master_drift();
```
