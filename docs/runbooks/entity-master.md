# 主体主数据对账

## 上线步骤与锁

选择低流量时段，暂停 `securities-sync` 定时任务并等当前同步结束。三个文件按顺序分事务执行，第一步提交后再开始第二步。

1. 执行 `20261228090000_entity_master.sql`（本地实测约 12 毫秒；生产库上若有长事务占着这些表，等锁的时间另计），创建表、函数和触发器。为 `stocks_universe` 添加 `listing_id` 时短暂持有 `ACCESS EXCLUSIVE`，会阻塞读写。在 `stocks_universe`、`issuers`、`issuer_securities`、`security_aliases`、`security_universe_memberships` 上安装触发器需要 `SHARE ROW EXCLUSIVE`，其中第一张表已持有更强的锁。提交即释放。
2. 执行 `20261228091000_entity_master_backfill.sql`（本地在生产规模数据上实测约 21 秒），调用 `public.entity_master_backfill()`。回填对旧表的写入冲突限于行级锁，普通查询不会被阻塞。常规读写仍会取得兼容普通查询的表锁，`ANALYZE` 也会在三张新表上取得 `SHARE UPDATE EXCLUSIVE`。[PostgreSQL 锁模式说明](https://www.postgresql.org/docs/17/explicit-locking.html)
3. 执行 `20261229103000_entity_master_shared_instrument.sql`，只更新函数及其权限，不改数据。
4. 用 `service_role` 执行 `select * from public.entity_master_drift();`，预期返回零行。有差异时按下文排查，确认对账为空后恢复定时任务。

### 上线前核对权限

本地演练由 `scripts/s4/local-db.ts` 用 `initdb -U s4_admin` 初始化，实际执行迁移的是超级用户 `s4_admin`。本地另建的 `postgres` 是不可登录的超级用户。托管环境的 `postgres` 没有超级用户权限，部署前需核对以下条件。

- 早期的 `issuers` 迁移已安装 `btree_gist`，通常会跳过本次安装。若缺失，确认平台支持该扩展且执行角色有数据库 `CREATE` 权限。[该扩展受 PostgreSQL 信任](https://www.postgresql.org/docs/17/btree-gist.html)，无需超级用户。
- 用同一角色执行三步。确认它可在 `public` 建对象，能修改 `stocks_universe`、引用 `issuers` 并在五张旧表创建触发器。新表所有者可配置行级安全、授权并对新表执行 `ANALYZE`。
- 投影、校验和回填函数使用 `SECURITY DEFINER`，按函数所有者权限执行。确认所有者能读取完整旧表、锁定相关行并回写 `listing_id`。若表归属不同或强制行级安全，需核对授权和策略，避免回填失败或漏行。对账及解析函数按调用者权限执行。
- 三份迁移均不停用触发器。下文整库初始导入才由表所有者停用指定的用户触发器，不涉及系统约束触发器。满足上述条件时，三步均无需超级用户权限。

## 读取开关

前三份迁移完成后执行 `20261229110000_search_securities_v2.sql`。新增视图与搜索函数均沿用调用者权限。保持服务端环境变量 `ENTITY_MASTER_READ` 未设置或为 `legacy`，其他未知值也走旧路径。

确认对账为空，按相同权限只读比对两条路径的主体解析、搜索排序和公司目录结果。报告差异并取得 owner 单独批准后，方可将变量改为 `ontology` 并重新发布服务。切换后复查三个入口及响应时间。遇到异常将变量改回 `legacy` 并重新发布，等待原有缓存到期。读取回退无需撤销迁移或停止投影。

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

若只回滚第三份迁移，在同一事务中重新执行第一份迁移里的 `project_security`、`project_retire_listing`、`project_link_codes`、`project_index_membership` 和 `entity_master_drift` 五个函数定义，再执行 `drop function public.merge_dual_counter(text,text,uuid,uuid,uuid,uuid);` 和 `drop function public.instrument_lead_listing(uuid);`。只清除第三份迁移的历史记录。此操作不会拆开已合并的柜台，旧版对账会再次报告共享工具的差异。

回滚全部四份迁移前，先将读取入口切回 `ENTITY_MASTER_READ=legacy`，暂停同步。以下脚本会删除新表及其中的历史数据，保留旧表数据和 `btree_gist` 扩展。第二份迁移只调用回填函数，无需另写回滚 SQL。回滚成功后，托管数据库还必须删除 `supabase_migrations.schema_migrations` 中 `version in ('20261228090000', '20261228091000', '20261229103000', '20261229110000')` 的四条迁移历史记录，以便按原顺序重新应用。

<!-- entity-master-rollback:start -->
```sql
begin;

drop function if exists public.search_securities_v2(text,integer);
drop view if exists public.entity_master_securities;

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
drop function if exists public.merge_dual_counter(text,text,uuid,uuid,uuid,uuid);
drop function if exists public.project_security(text);
drop function if exists public.instrument_lead_listing(uuid);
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

## 历史回填（B3–B7）

三个回填都是命令行脚本，**默认演练，不写库**；加 `--apply` 才写。全部可重复执行，重跑不产生新写入。在生产库运行任何一个之前，先把演练报告交给 owner，由 owner 本人同意后再加 `--apply`。每一步完成后执行 `select * from public.entity_master_drift();`，预期为空。

前提：三份迁移都已应用。B7 依赖第三份迁移（共享工具的主上市规则）；没有它就合并，日常对账会长期不为空。

建议顺序：B3 → B5 → B7 → B6。**B7 必须先于 B6**。两个柜台交易的是同一工具，人民币柜台不能另建法人。如果先跑了 B6，港币柜台照常处理，未合并的人民币柜台报 `unmerged_second_counter`，跳过该柜台，不建法人、不写关联、也不提交声明。跑完 B7 再跑 B6，港币柜台已有法人时，人民币柜台按 `attach_sibling` 补上关联。

| 步骤 | 命令 | 输入 | 写入 |
|---|---|---|---|
| B3 A 股退市 | `npm run ontology:backfill:delistings -- [--apply] [--limit n] [--as-of 日期]` | 库里的 `industry_security_delistings` | 每只不在 `stocks_universe` 的已退市证券：一个工具、一条已退市上市、两条已关闭代码 |
| B5 A/H 关联 | 现有的 `scripts/entity-keys/link-ah.ts`（规则不变） | 见该脚本头部说明 | `issuer_securities`，由触发器投影 |
| B7 双柜台 | `npm run ontology:backfill:dual-counter -- --hkex-list <证券总表.xlsx> [--apply] [--limit n]` | 交易所公开的证券总表（"RMB Counter" 一列），脚本不下载，只读本地文件 | 人民币柜台上市改指港币柜台的工具，原工具没有其他上市引用时删除 |
| B6 港股法人 | `npm run ontology:backfill:hk-issuers -- [--apply] [--limit n]` | 库里的 `stocks_universe`（港股、股票、无在用法人关联） | 新建法人并关联；名称与已有法人相同的只提交待审声明 |

`--limit n` 限制本次处理的数量，已完成的不计入，用来分批。`--apply` 时每处理 200 个在标准错误输出一行进度。

### 报告怎么读

- B3 `listed_past_delist_date`：`stocks_universe` 里状态仍为 `listed`、但退市日已过的行。**只列出，脚本不改状态**；是否修正由证券同步那一侧决定。`delist_date_conflict`：两张表的退市日不一致。`code_reused_overlap`：代码被在市证券复用且有效期重叠，整只跳过。`local_code_conflict`：只有交易所本地代码冲突，其余已写入。
- B3 的覆盖范围只到 `industry_security_delistings` 已有的行；该表没有上市日和名称，所以这些上市的开始日期为空、工具名称为空、`status` 为空（不知道股份是否已注销）。更早年份的退市要先补这张表。
- B7 报告逐对列出结果：`would_merge`/`merged`、`already_merged`、`one_side_missing`、`needs_review`（原工具上有工具级标识符或指数成分，两边法人不同，或只有人民币柜台有法人）、`out_of_scope`（非股票类别，本期不合并）、`other_currency_refs`（美元等其他柜台，仅计数）、`issues`（名单本身的问题）。`trading_currency_mismatch`：人民币柜台在 `stocks_universe` 里的币种不是 `CNY`，只报告不修改。
- B6：`create_issuer`、`claim_name_match`（待审声明，不建法人）、`ambiguous_name`（名称命中多个法人，不处理）、`attach_sibling`（跟随同一工具的主上市）、`waiting_for_lead`（主上市还没有法人，通常是它的声明待审）、`reuse_orphan`（上次中断留下的法人）。B6 新建的法人没有 LEI 等硬标识符，只带港交所代码，来源记在 `provenance`。

B6 把 `name`（简称）、`full_name`（全称）、`name_en`（英文名）分别归一化，与法人的中英文规范名比对，包括本轮计划新建的法人。三个字段都为空才报 `no_name`。同一法人命中多次，按上述顺序记第一个命中字段。`claim_name_match` 样本的 `matched_on` 和声明的 `detail.evidence.matched_on` 记录该字段。`ambiguous_name` 样本在 `matches` 里逐个列出法人和 `matched_on`。

查 B6 新建的法人用下面这条 SQL。中文规范名优先取全称，缺全称才取简称。`provenance.short_name` 保留有值的简称，`created_without_hard_identifier` 记录新建时没有硬标识符。

```sql
select issuer_id, canonical_name_zh, canonical_name_en, hkex_stock_code_primary
from issuers
where provenance->>'backfill'='B6';
```

### B7 合并返回码

实际调用 `merge_dual_counter` 后，报告的 `pairs[].reason` 原样保留返回码。前两项归入 `merged`，接下来两项归入 `already_merged`，其余归入 `needs_review`。原工具指人民币柜台合并前的工具。

| 返回码 | 含义 |
|---|---|
| `merged` | 人民币柜台已改指港币柜台的工具，原工具已删除 |
| `retained_former` | 已改指，原工具还有其他上市引用，保留 |
| `cleaned_former` | 重放时已改指，这次只删除了原工具 |
| `replay_noop` | 重放时已改指，没有可清理的原工具，未写入 |
| `invalid_arguments` | 参数缺失，或两个柜台的代码、上市或工具重复 |
| `stale_listing` | 证券代码已不再指向预期的上市 |
| `stale_instrument` | 上市已不再指向预期的工具 |
| `issuer_conflict` | 两个工具都有法人，且法人不同 |
| `second_counter_issuer_only` | 只有人民币柜台有法人。共享工具的法人由主上市投影，先核实并关联港币柜台，再重跑 B7 |
| `former_has_identifiers` | 原工具上有工具级标识符，含历史记录 |
| `former_has_index_memberships` | 原工具上有指数成分记录，含历史记录 |
| `repoint_lost` | 按原工具限定的改指更新未命中行 |

### 回退

- B3：`delete from identifiers where source='backfill_delisting'`，再删除对应的上市和工具（标识符的 `target_id` 即上市）。
- B6：关联和法人是普通的 `issuer_securities`、`issuers` 行（`source='ontology_backfill_hk'`、`provenance.backfill='B6'`），按现有的关联关闭和法人合并流程处理；待审声明直接驳回。
- B7：没有自动回退。要拆开一对，新建一个工具并把人民币柜台上市改指过去；之后该工具由人民币柜台自己的同步维护。**B7 执行后不要单独回滚第三份迁移**，否则合并过的工具会重新报不一致。

### 演练记录（2026-12-14，本地 PostgreSQL 17，生产规模的公开参考数据）

当时机器负载很高（平均负载约 27），下列耗时是偏慢的上限；同一时间 PR 2 的整库回填也从约 21 秒变为超过 30 秒。

| 步骤 | 规模 | 结果 | 耗时 |
|---|---|---|---|
| B3 | 344 行（合成的退市代码） | 分两批写入 100 + 244；重跑 0 写入 | 每批约 1 秒 |
| B7 | 证券总表当日版本：股票 24 对，全部两边都在 | 分两批合并 5 + 19；重跑 0 写入；工具数减少 24 | 每次约 1.5 秒（主要是读工作簿） |
| B6 | 2,510 只港股无法人 | 新建 2,242 个法人，16 只人民币柜台跟随，243 条待审声明（其中 149 条靠全称匹配上已有法人），1 只同名多个法人，8 只等待主上市；重跑 0 写入 | 首次演练（只比简称和英文名时）分批 200 / 400 / 800 / 1,117：1.6 / 3.7 / 9.1 / 15.7 秒，合计约 30 秒 |

每一步之后 `entity_master_drift()` 都为空。对账函数在机器空闲时的耗时：第三份迁移之前约 0.12 秒，之后约 0.20 秒（每个已投影行多查一次主上市）；证券同步的三项探针（1,200 行无变化更新、价格更新、逐只重投影）前后没有差别。B6 每只证券两次写入、各自独立提交，单只耗时从约 8 毫秒随表增大升到约 14 毫秒，没有出现整库单事务导入那样的平方级增长；按 `--limit 500` 分批即可，中断后重跑会接着做。

整库单事务回填（`entity_master_backfill()`）的耗时对执行条件很敏感：紧接建表迁移执行约 21 秒；在新表为空时先收集了统计信息再执行，或机器负载高时，实测 3–8 分钟。上线时第一、二份迁移要连续执行，中间不要对新表跑 `ANALYZE`；通过有语句超时的通道执行时先确认超时上限。
