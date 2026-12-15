# 主体主数据重建（本体第二期）实施计划

日期：2026-12-13（第 1 稿）
状态：代答通过，待 owner 确认
规格：`docs/superpowers/specs/2026-12-13-entity-master-rebuild-design.md`（下称"规格"）

**目标**：在不改变任何页面和接口行为的前提下，建立符合本体的工具、上市、交易所、标识符、指数表，现有主数据投影进去并保持一致，标识符可按时点解析，第一批引用方接上新结构。

**做法**：旧表始终是事实来源。旧表上的触发器在同一事务内把变更投影到新表，回填与触发器共用同一组 SQL 投影函数，对账函数证明两边一致。读取入口在开关后面并行两条路径。

**技术栈**：PostgreSQL 17（Supabase 迁移），TypeScript，vitest，现有本地库测试装置 `scripts/s4/local-db.ts`。

---

## 0. 执行约定

本计划的执行方式由 owner 的工作规则决定，与通用的计划模板不同：

- **代码由 Codex 写并自己跑验证**，指挥会话不手写代码。每个任务一次 Codex 运行：

  ```bash
  ~/.local/bin/ssd-run codex exec -s workspace-write -c 'model="gpt-6.3-astra"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <输出文件> - < <提示文件>
  ```

  模型被拒时退回 `gpt-6.2-sol`。提示文件写明：本任务一节的全文、规格路径和相关章节号、只许改动的文件、必须通过的命令。
- 因此本计划的每个任务给出**文件、接口、约束、测试用例、验收命令**，不给出实现代码。测试先写：每个任务的第一步是让新测试失败，第二步才是实现。
- Codex 的沙箱不能提交，也连不上数据库。**提交、需要数据库的验证、推送和开 PR 由指挥会话执行**。数据库测试环境：`LC_ALL=C`，检出目录里不能有 `.env.local`，依赖用 `npm ci` 安装。
- 重任务一次只跑一个，都用 `~/.local/bin/ssd-run`。外置盘未挂载就停。
- `git commit` 单独一条命令执行。
- 每个任务结束时的固定验收：`npm run lint`、`npm run typecheck`、`npx vitest run <本任务的测试文件>`；涉及数据库的任务另加 `LC_ALL=C npm run test:db`；涉及迁移的任务另加 `LC_ALL=C npm run test:migrations`。
- 迁移受哈希锁保护（`supabase/migrations.lock.json`，由 `scripts/ci/research-checks.ts` 校验）。每次改动迁移文件后按该脚本的约定更新锁。
- 迁移文件名里的时间戳取开 PR 当时 `supabase/migrations/` 里最大值之后的下一个整点。下文用 `<T2>`、`<T5>` 代指 PR 2 和 PR 5 的时间戳。
- **保密**：本仓库是公开的。任何文件、提交信息、PR 描述里不得出现其他产品的名称、表名、列名或客户信息；本体的来源仓库只称"本体来源仓库"。每个 PR 开之前对 diff 做一次关键词扫描。
- **需要 owner 本人同意的步骤**（代答不覆盖）：合并进 `main`；PR 2 和 PR 5 的迁移在生产库执行；B3–B7 在生产库运行；开关切到 `ontology`；本体来源仓库的合并。

## 1. 文件总览

| 路径 | 职责 | PR |
|---|---|---|
| `src/lib/ontology/core/**` | 本体快照的原样拷贝 | 1 |
| `src/lib/ontology/core.lock.json` | 快照文件的哈希锁 | 1 |
| `src/lib/ontology/SOURCE.md` | 来源、版本、更新步骤 | 1 |
| `src/lib/ontology/lock.ts`、`lock.test.ts` | 计算和校验锁 | 1 |
| `scripts/ontology/verify-lock.ts`、`update-lock.ts` | 命令行入口 | 1 |
| `.github/workflows/ci.yml` | 增加校验锁的步骤 | 1 |
| `supabase/migrations/<T2>_entity_master.sql` | 新表、词表行、约束、权限、投影函数、触发器、对账函数、解析函数、现有行回填 | 2 |
| `docs/runbooks/entity-master.md` | 运行手册：回退 SQL、对账、回填步骤 | 2 起 |
| `src/lib/ontology/table-map.json` | 类与表、属性与列的对应 | 2 |
| `src/lib/ontology/conformance.integration.test.ts` | 新表与快照一致 | 2 |
| `src/lib/ontology/projection.integration.test.ts` | 投影、双写、对账 | 2 |
| `src/lib/ontology/resolve.ts`、`resolve.integration.test.ts` | 时点解析 | 2 |
| `src/lib/ontology/drift.ts`、`drift.test.ts` | 读对账函数并写入新鲜度表 | 2 |
| `scripts/ontology/backfill/*.ts`、`src/lib/ontology/backfill/*.ts` | 历史回填 B3–B7 | 3 |
| `src/lib/entities/resolve.ts`、`src/lib/securities/search.ts`、`src/lib/company/directory.ts` | 增加新读取路径 | 4 |
| `src/lib/ontology/read-mode.ts` | 读开关 | 4 |
| `src/lib/ontology/parity.integration.test.ts` | 新旧路径结果一致 | 4 |
| `supabase/migrations/<T5>_entity_master_user_refs.sql` | 用户侧表的新外键列和触发器 | 5 |
| `src/lib/ontology/user-refs.integration.test.ts` | 用户侧写入不变、新列正确 | 5 |
| `scripts/ci/research-checks.ts` | 把新的集成测试加入不得跳过的清单 | 2、4、5 |

---

## 前置任务 P：已取消（2026-12-14）

初稿要在本体来源仓库的词表里增加 `OSA_TICKER`。核对后发现本体的核心分发包有意不含产品专属的标识符体系，所以不改本体，改用下面的做法（代答，待 owner 确认）：

- 任务 2 的迁移在快照词表行之外单独插入 `OSA_TICKER`：指向 `Listing`，非公开，`pattern` 为 `^(?:[0-9]{6}\.(?:SH|SZ|BJ)|[0-9]{5}\.HK|[A-Z][A-Z0-9.]{0,7})$`。
- `table-map.json` 增加顶层清单 `local_schemes: ["OSA_TICKER"]`。
- 一致性测试按规格 §8.2 第 6、7 条：快照词表的每一项都在库里；库里多出的体系必须都在 `local_schemes` 里，反之亦然。
- 投影遇到不符合格式的 ticker 不抛错、不投影，对账以 `unprojected` 报告。

---

## PR 1：本体快照与哈希锁

### 任务 1：拷入快照并建立锁

**文件**：新建 `src/lib/ontology/core/**`、`core.lock.json`、`SOURCE.md`、`lock.ts`、`lock.test.ts`、`scripts/ontology/verify-lock.ts`、`scripts/ontology/update-lock.ts`；修改 `.github/workflows/ci.yml`、`package.json`。

**先由指挥会话做**：把快照目录原样拷到 `src/lib/ontology/core/`（文件：`VERSION.json`、`fin.d.ts`、`fin.schema.json`、`vocab/*.json`、`docs/*.md`）。拷贝后对整个目录做保密扫描，命中则停止并报告 owner。

**接口**：

- `lock.ts` 导出 `computeLock(root: string): OntologyLock` 和 `verifyLock(root: string, lock: OntologyLock): string[]`（返回问题列表，空表示一致）。
- `OntologyLock`：`{ format: 1, model_version: string, source_commit: string, fibo_release: string, files: { path: string, sha256: string }[] }`。`files` 按路径排序；`model_version`、`source_commit`、`fibo_release` 取自 `VERSION.json`。
- `verify-lock.ts`：问题列表非空时逐行打印并以非零退出。`update-lock.ts`：重写 `core.lock.json`。
- `package.json` 增加脚本 `ontology:verify`、`ontology:update-lock`。
- CI 在 `typecheck` 之后增加一步 `npm run ontology:verify`。
- `SOURCE.md`：写明快照来自公司内部的本体来源仓库（不写仓库名和地址）、模型版本、来源提交号、拷贝日期、更新步骤（拷贝、保密扫描、`ontology:update-lock`、跑一致性测试、检查差异）。

**测试用例**（`lock.test.ts`，用临时目录）：

1. 未改动的目录校验通过。
2. 改动一个文件的一个字节，报告该文件哈希不符。
3. 多出一个未登记的文件，报告。
4. 少一个已登记的文件，报告。
5. 仓库里真实的 `core/` 与 `core.lock.json` 一致。

**验收**：固定验收命令；`npm run ontology:verify` 退出码为 0。

- [ ] 1.1 指挥会话拷贝快照并做保密扫描
- [ ] 1.2 Codex：先写测试并确认失败，再实现，跑固定验收
- [ ] 1.3 指挥会话复跑验收，提交，推送，开 PR 1

---

## PR 2：新表、投影、对账、解析

PR 2 是一个迁移文件加测试。分五个任务写，每个任务往同一个迁移文件追加一节，各自提交。

### 任务 2：新表、词表行、约束、权限

**文件**：新建 `supabase/migrations/<T2>_entity_master.sql`、`src/lib/ontology/table-map.json`、`src/lib/ontology/conformance.integration.test.ts`；修改 `scripts/ci/research-checks.ts`。

**表**（列和约束按规格 §5.2–§5.6、§5.8、§5.9）：

- `exchanges`、`instruments`、`listings`、`identifier_schemes`、`identifiers`、`indexes`、`index_memberships`。
- `stocks_universe` 增加 `listing_id`。
- 枚举型列用 CHECK 约束，取值与快照枚举相同：`InstrumentType`、`InstrumentStatus`、`FundKind`、`ListingStatus`、`IndexKind`。
- `identifiers` 的排他约束：`exclude using gist (scheme with =, value with =, daterange(valid_from, valid_to, '[)') with &&)`。需要 `btree_gist` 扩展，现有迁移 `20261105091000_issuers.sql` 已启用，沿用其写法。
- `identifiers` 的多态检查触发器：`target_type` 在体系的 `applies_to` 内；`target_id` 在对应表存在（`LegalEntity→issuers`，`Instrument→instruments`，`Listing→listings`，`Index→indexes`）；体系有 `pattern` 时取值匹配。被引用对象删除时若仍有标识符指向它则拒绝（在四张表上各挂一个删除前触发器）。
- `index_memberships` 的排他约束：同一 `(index_id, instrument_id)` 有效期不重叠。
- 词表行：`identifier_schemes` 和 `exchanges` 的 insert 语句由快照词表生成，直接写在迁移里。生成这些语句的脚本放 `scripts/ontology/gen-vocab-sql.ts`，一致性测试保证迁移内容与快照相符。
- 权限：沿用 `stocks_universe` 和 `issuers` 的策略写法（公开只读，写入只给服务角色）。
- 索引：`identifiers (target_type, target_id)`、`listings (instrument_id)`、`instruments (issuer_id)`、`index_memberships (instrument_id)`。

**`table-map.json` 的结构**：

```json
{
  "format": 1,
  "classes": {
    "Listing": {
      "table": "listings",
      "slots": { "id": "id", "instrument": "instrument_id", "exchange": "exchange_id" },
      "not_implemented": { "某属性": "原因" },
      "local_columns": ["created_at", "updated_at"],
      "legacy_columns": []
    }
  }
}
```

`legacy_columns` 只用于 `issuers`（五个旧标识符列及其他本体没有的现有列）。

**测试用例**（`conformance.integration.test.ts`）：规格 §8.2 的七条断言各一组，另加两个反例证明测试本身有效——在测试内的事务里给一张新表加一列未登记的列，断言第 5 条失败；把一个 CHECK 的取值删掉一个，断言第 4 条失败。

**验收**：固定验收命令加 `test:db`、`test:migrations`。

- [ ] 2.1 Codex：写一致性测试和对应文件，确认因表不存在而失败
- [ ] 2.2 Codex：写迁移的表结构一节，跑不需要数据库的验收
- [ ] 2.3 指挥会话跑 `test:db`、`test:migrations`，失败则把输出交回 Codex 修
- [ ] 2.4 提交

### 任务 3：投影函数与触发器

**文件**：修改迁移文件；新建 `src/lib/ontology/projection.integration.test.ts`。

**函数**（均为 `security definer`、`set search_path = ''`，只授予服务角色；写法沿用 `20261107090000_identifiers_and_dq.sql` 里的函数）：

- `project_security(p_ticker text) returns uuid`：返回上市的 id，不投影时返回空。规则见规格 §6.1、§6.2。幂等：重复调用不产生新行。
- `project_issuer_identifiers(p_issuer_id uuid) returns void`：规格 §6.2。列与体系的对应：`cik→CIK`、`lei→LEI`、`usci→USCI`、`cninfo_org_id→CNINFO_ORG`、`hkex_stock_code_primary→HKEX_CODE`（指向该法人主要港股上市；没有上市时不投影）、`issuer_securities.isin→ISIN`（指向工具）、`issuer_securities.figi→FIGI`（指向上市）。
- `project_security_alias(p_ticker text) returns void`：`symbol→EXCH_LOCAL`，来源为 tushare 的 `vendor→TUSHARE`，其余不投影。
- `project_index_membership(p_ticker text, p_universe text) returns void`：`csi300`、`star50`、`sp500` 三个取值各对应 `indexes` 里一行（迁移里插入，固定 UUID 写在迁移中）；`is_active` 为真时保证有一条未关闭的成分行，`valid_from` 取 `as_of_date`、方法 `first_observed`；由真变假时把 `valid_to` 设为 `as_of_date`。

**触发器**：五张旧表上各一个 `after insert or update or delete ... for each row`，调用上面的函数。`stocks_universe` 上的触发器要避免因回写 `listing_id` 而递归（只在 `listing_id` 以外的列变化时投影）。

**不抛错规则**（规格 §11）：未知交易所、待上市、指数行、找不到法人时函数正常返回而不投影。

**测试用例**：

1. A 股股票一行：得到一个 `equity` 工具（`share_class` 为空，无法人关联时 `issuer_id` 为空）、一个 `XSHG` 上市、`OSA_TICKER` 和 `EXCH_LOCAL` 两条标识符，`listing_id` 被回写。
2. 加上 `issuer_securities` 一行后，工具的 `issuer_id` 被填上，`share_class` 为 `A`，`OSA_TICKER` 的有效期和方法与该行相同。
3. 港股、美股普通股、美股 ADR（`depositary_receipt`）、交易所基金（`fund_unit` 加 `fund_kind`）、可转债（`debt`）各一例。
4. `pending` 行和 `asset_type='index'` 行不投影，`listing_id` 为空，不报错。
5. 交易所取值为未知文本的行不投影，不报错。
6. 更新 `list_status` 为 `delisted` 并填 `delist_date`：上市的 `status` 和 `valid_to` 跟着变。
7. 同一 ticker 先后属于两个法人（第一行关闭，第二行开启）：产生两个工具、两个上市、两条有效期不重叠的 `OSA_TICKER`；`stocks_universe.listing_id` 指向后者。
8. `issuers.cik` 从空到有值：出现 `CIK` 标识符；改成另一个值：旧行关闭、新行开启；清空：行关闭而不删除。
9. 别名：`symbol`、tushare 的 `vendor` 被投影，`name`、`pinyin`、`former_symbol` 不被投影。
10. 指数成分：`csi300` 的行产生成分；`is_active` 变假后成分关闭；`a_stock` 的行不产生任何东西。
11. 幂等：对同一 ticker 连续调用 `project_security` 三次，各新表行数不变。
12. 经 `commit_security_sync`、`promote_verified_security`、`apply_index_membership` 各写一次后，新表内容符合上述规则（证明触发器覆盖 SQL 函数写入路径）。

- [ ] 3.1 Codex：写测试并确认失败
- [ ] 3.2 Codex：写函数和触发器
- [ ] 3.3 指挥会话跑 `test:db`、`test:migrations`，往返修到通过
- [ ] 3.4 提交

### 任务 4：对账函数、现有行回填、可见性

**文件**：修改迁移文件；新建 `src/lib/ontology/drift.ts`、`drift.test.ts`；修改 `src/lib/securities/sync/service.ts` 或其调用方（见下）；测试追加到 `projection.integration.test.ts`。

**函数**：`entity_master_drift() returns table(category text, key text, detail jsonb)`，类别见规格 §6.3。只在新表、状态为已退市的行不算不一致。

**回填**（迁移末尾，对应 B1、B2）：对 `stocks_universe` 的每个 ticker 调用 `project_security`，对每个法人调用 `project_issuer_identifiers`，对别名和三个指数的成分调用对应函数。按 ticker 排序分批执行，单条语句完成。

**可见性**（代答对规格 §14 第 3 项的要求：对账结果必须进日常检查，不为空时看得见）：

- `drift.ts` 导出 `recordEntityMasterDrift(deps): Promise<{ total: number, byCategory: Record<string, number> }>`：调用对账函数，把结果写入 `dq_freshness`，数据集名 `entity_master.drift`，写法与 `src/lib/dq/` 里日历同步写新鲜度的做法相同；有不一致时状态为非新鲜，`detail` 里放各类别的数量和每类前 20 个键。
- 证券同步的定时任务（`src/app/api/cron/securities-sync/route.ts`）在同步结束后调用它，把 `drift` 和 `drift_ok` 放进返回的 JSON。返回里的 `ok` 仍只反映同步本身，不受对账影响；`unknown_exchange` 以外的类别数量大于零时 `drift_ok` 为假。两种状态分开记，对账只写自己的数据集 `entity_master.drift`，不改写证券同步的新鲜度状态。对账调用本身失败不影响同步结果，只在返回里标 `drift: null` 并记日志。
- `docs/runbooks/entity-master.md` 写明：去哪里看、各类别的含义和处理办法。

**测试用例**：

1. 任务 3 的全部用例执行后，对账函数返回空。
2. 人为把一个上市的 `status` 改掉：返回一条 `listing_mismatch`。
3. 人为删掉一条 `CIK` 标识符：返回一条 `identifier_mismatch`。
4. 未知交易所的行：返回 `unknown_exchange`。
5. 只在新表的已退市上市：不返回。
6. 回填：先禁用触发器插入一批旧表行，再执行回填语句，对账为空。
7. `drift.test.ts`（内存表客户端）：有不一致时写入的新鲜度行状态和 `detail` 正确；对账调用抛错时函数不抛。

**§15 的核实项"触发器对同步耗时的影响"在本任务核实**：指挥会话在本地库造一万行规模的同步（用测试装置和 `commit_security_sync`），分别在有、无触发器时计时三次，结果写入运行手册。有触发器的耗时超过无触发器的 3 倍或绝对值超过 60 秒时，把行级触发器改为语句级（用过渡表批量投影）后重测；仍不达标则停下报告 owner。

- [ ] 4.1 Codex：写测试并确认失败
- [ ] 4.2 Codex：实现
- [ ] 4.3 指挥会话跑数据库验收和耗时测量
- [ ] 4.4 提交

### 任务 5：时点解析

**文件**：修改迁移文件；新建 `src/lib/ontology/resolve.ts`、`resolve.integration.test.ts`。

**接口**：

- SQL：`resolve_identifier(p_scheme text, p_value text, p_as_of date default current_date) returns table(target_type text, target_id uuid)`，`stable`，授予匿名和已登录角色执行（只读公开数据）。
- TS：`resolveIdentifier(db, scheme, value, asOf?)`、`listingForTicker(db, ticker, asOf?)`、`tickerForListing(db, listingId, asOf?)`。`listingForTicker` 先用现有的 `normalizeSecurityTicker`（`src/lib/securities/ticker.ts`）规范化。数据库访问沿用 `src/lib/db/table-client.ts` 的抽象。

**测试用例**：

1. 任务 3 用例 7 的数据：早于第一段起点的日期解析为空；第一段内解析到前一个上市；第二段内解析到后一个上市。
2. 退市证券：退市日当天及之后解析为空，前一天能解析。
3. `valid_from` 为空的标识符：任意早的日期都能解析。
4. 排他约束：插入与现有行 `(scheme, value)` 相同且有效期重叠的第二行被拒绝；有效期首尾相接的被接受。
5. `listingForTicker('SH600519')`、`('600519.SS')`、`('600519')` 与 `('600519.SH')` 结果相同。
6. `tickerForListing` 返回当时有效的 ticker；换过代码的上市按日期返回不同值。
7. 不存在的体系或取值返回空，不抛错。

- [ ] 5.1 Codex：写测试并确认失败
- [ ] 5.2 Codex：实现
- [ ] 5.3 指挥会话跑数据库验收
- [ ] 5.4 提交

### 任务 6：回退脚本、演练、开 PR 2

**文件**：新建 `docs/runbooks/entity-master.md`；修改 `scripts/ci/migration-rehearsal.ts`、`scripts/ci/research-checks.ts`。

- 运行手册含 PR 2 迁移的回退 SQL（删触发器、函数、新表、`listing_id` 列，顺序正确）。
- 迁移演练里增加一步：应用到最新，执行回退 SQL，断言新表不存在且旧表行数不变，再重新应用迁移成功。
- 把 `conformance`、`projection`、`resolve` 三个集成测试加入不得跳过的清单。

**§15 的核实项"生产库 198 张表、本地 203 张"在本任务核实**：指挥会话用只读查询取生产库的表清单和已应用的迁移版本，与本地迁移后的清单对比，把差异清单（缺哪些表、对应哪些未应用的迁移）写成一段说明交给 owner。如果未应用的迁移里有 PR 2 依赖的对象，PR 2 的上线步骤里把它们排在前面，并一并征得同意。

- [ ] 6.1 Codex：回退 SQL、演练步骤、清单
- [ ] 6.2 指挥会话跑全部验收，做差异核对
- [ ] 6.3 提交，推送，开 PR 2，把差异清单和耗时测量写进 PR 描述并报 owner
- [ ] 6.4 **owner 同意后**：合并；再单独征得同意后在生产库应用迁移；应用后运行对账并报告各类别数量和新表行数

---

## PR 3：历史回填脚本

每个回填是 `src/lib/ontology/backfill/<名字>.ts`（纯逻辑，可用内存表客户端测试）加 `scripts/ontology/backfill/<名字>.ts`（命令行入口，带 `--dry-run`，默认演练）。原始响应入桶记哈希，沿用 `src/lib/entities/` 现有加载器的做法。全部可重复执行。

### 任务 7：A 股退市（B3）

**先核实**（§15："退市列表是否覆盖更早年份"）：Codex 读 `src/lib/securities/sources/tushare-a.ts` 和行业模块里写 `industry_security_delistings` 的代码，确认退市列表的取数接口和字段；指挥会话用现有凭据试取一次，记录覆盖的最早退市年份。取不到或接口不在现有许可内：B3 只用库里已有的 344 行，运行手册注明覆盖范围。

**逻辑**：每只已退市证券建一个工具、一个 `status='delisted'` 且两端日期齐全的上市、一条已关闭的 `OSA_TICKER` 和 `EXCH_LOCAL`。上市日缺失时 `valid_from` 为空、方法 `unrecorded`。法人：能按巨潮机构号对上已有法人的挂上，对不上的留空。这些证券不写入 `stocks_universe`。

**测试用例**：新建；重复执行不重复建；与在市证券代码相同的已退市证券（代码被复用）有效期不重叠，否则跳过并进报告；演练模式不写库。

### 任务 8：A/H 关联与港股法人（B5、B6）

**逻辑**：

1. 运行现有 `link-ah` 流程（不改它的匹配规则）。硬匹配成功的，H 股工具的 `issuer_id` 通过现有 `attachSecurity` 写入 `issuer_securities`，触发器负责投影。
2. 其后仍无法人的港股：按 Tushare 港股基础信息的中英文名各新建一个法人（经现有 `upsertIssuerByIdentifiers`），带 `hkex_stock_code_primary`，并 `attachSecurity`。`share_class` 为 `H` 仅当该法人同时有 A 股，否则 `common`。
3. 新建前做名称比对：与已有法人规范化后的名称相同的，不新建，改为往 `issuer_identifier_claims` 写一条待审声明。

**测试用例**：硬匹配挂到已有法人；名称相同进待审而不新建；其余新建且港股工具有了法人；重复执行不重复建；演练模式不写库。

### 任务 9：双柜台（B7）与美股曾用名（B4）

**先核实**（§15："港交所双柜台名单的取数方式与格式"）：Codex 查港交所公开页面上双柜台证券名单的地址和格式，写一个只取数和解析的适配器及其夹具测试。取不到稳定的公开来源：B7 不做，运行手册记为未完成项，人民币柜台保持各自独立的工具；其余任务不受影响。

**B7 逻辑**：名单上每一对，把人民币柜台上市的 `instrument_id` 改指港币柜台的工具，原工具在没有其他上市和标识符时删除。`project_security` 需要认得这种已合并的上市，不再把它拆回去：在 `listings` 上不加列，而是规定"上市已存在时不改它的 `instrument_id`"。这条规则在任务 3 的函数里就按此实现，本任务补一个测试证明合并后再同步不会被拆开。

**B4 逻辑**：不新增。确认现有 `submissions-evidence.ts` 写入的 `formerNames` 别名在回填后仍在原表，写一个测试断言它们不被投影成标识符。

- [ ] 7–9 每个任务：Codex 核实并写测试、实现；指挥会话跑验收和本地库演练；提交
- [ ] 开 PR 3。**owner 同意后**合并；在生产库运行每一个回填前单独征得同意，先演练模式出报告给 owner 看，再正式运行

---

## PR 4：三个读取入口

### 任务 10：读开关与主体解析

**文件**：新建 `src/lib/ontology/read-mode.ts`；修改 `src/lib/entities/resolve.ts`；新建 `src/lib/ontology/parity.integration.test.ts`。

- `read-mode.ts` 导出 `entityMasterReadMode(): 'legacy' | 'ontology'`，读环境变量 `ENTITY_MASTER_READ`，其他取值和未设置都算 `legacy`。
- `resolve.ts`：现有导出函数的签名和返回类型不变。内部按开关分到现有实现或新实现。新实现经 `identifiers`、`listings`、`instruments` 得到法人，"当前有效"和"跟随一次合并"的语义与现有实现相同。
- 一致性测试：同一批种子数据，两种模式下对每个输入断言返回值深度相等。输入：A 股、港股、美股 ticker；CIK、ISIN、LEI；ADR；基金和可转债（无法人）；带各种后缀写法；已关闭的关联；被合并的法人；不存在的代码。

### 任务 11：证券搜索

**文件**：修改 `src/lib/securities/search.ts`；新迁移不需要——新路径用一个新的 SQL 函数 `search_securities_v2`，放进 PR 4 自己的迁移 `<T4>_search_securities_v2.sql`（只新增函数，不改旧函数）。

- `search_securities_v2` 的参数和返回列与 `search_securities` 完全相同。代码匹配走 `identifiers`（`OSA_TICKER`、`EXCH_LOCAL`、`TUSHARE`、`HKEX_CODE`）再经 `stocks_universe.listing_id` 回到旧行取展示字段；名称和拼音匹配仍走 `security_aliases`。排序规则与旧函数相同。
- 一致性测试：一组查询词（完整代码、代码前缀、不带后缀的数字、中文名、拼音、英文名、不存在的词），两种模式结果的行和顺序相同。

**§15 的核实项"搜索切换后的查询耗时"在本任务核实**：指挥会话在本地库造生产规模的数据（约 1.2 万证券、7 万别名），对 20 个查询词各跑 5 次取中位数。新路径中位数超过旧路径 2 倍且绝对值超过 50 毫秒时，先加索引重测；仍不达标则 PR 4 不含搜索入口，搜索留在旧路径，并在 PR 描述里说明。

### 任务 12：公司目录

**文件**：修改 `src/lib/company/directory.ts`。

- 现有导出签名和返回类型不变。新实现从 `instruments`、`listings` 取证券信息，从 `identifiers` 取 ticker。
- 一致性测试：目录列表、按市场筛选、单个公司的证券列表，两种模式结果相同。

- [ ] 10–12 每个任务：Codex 写一致性测试并确认新模式下失败，再实现；指挥会话跑数据库验收；提交
- [ ] 把 `parity` 加入不得跳过的清单；运行手册补"开关怎么切、怎么回退"
- [ ] 开 PR 4。**owner 同意后**合并。开关默认 `legacy`，合并不改变线上行为。切到 `ontology` 另行征得同意，切换前在生产库用只读查询把两条路径对一批真实代码的结果做一次比对并报告

---

## PR 5：用户侧表的新外键列

### 任务 13：新列与触发器

**文件**：新建 `supabase/migrations/<T5>_entity_master_user_refs.sql`、`src/lib/ontology/user-refs.integration.test.ts`；修改 `docs/runbooks/entity-master.md`、`scripts/ci/migration-rehearsal.ts`、`scripts/ci/research-checks.ts`。

**列**（规格 §10.2）：

- `instrument_id uuid references instruments(id)`：`positions`、`trades`。
- `listing_id uuid references listings(id)`：`watchlist_items`、`decisions`、`recommendations`、`perspectives`、`news_items`、`stock_signals`、`research_entities`、`research_entity_securities`、`broker_report_targets`、`broker_report_target_overrides`、`financial_history`、`security_marks`、`watchlist_alert_events`。
- ticker 所在列：多数表是 `ticker`；`broker_report_targets` 和 `broker_report_target_overrides` 是 `security_ticker`。
- 全部可空，外键 `on delete set null`，各建一个索引。

**触发器**：每张表一个 `before insert or update of <ticker 列>`，共用一个函数：按 `OSA_TICKER` 和"今天"解析上市；`positions`、`trades` 再取该上市的工具。解析不到则置空。函数内部任何异常都被捕获并置空，不得使原写入失败。

**追加型表**：`recommendations` 等表有禁止更新的规则（见 `src/lib/analyst/recommendations-append-only.integration.test.ts`）。对这类表只在插入时填写，回填现有行时按该表现有的受控更新途径处理；Codex 实现前先读这些表的触发器和策略，逐表在迁移注释里写明采用的途径。无法在不绕过规则的情况下回填的表，现有行保持为空并在运行手册登记。

**回填**：迁移末尾对各表现有行填一次。

**回退 SQL**：删触发器、函数、列。加入迁移演练。

**测试用例**：

1. 对每张表按现有写入途径插入一行已知 ticker：新列被正确填写。
2. 插入一行未知 ticker（对不带外键的表）：新列为空，插入成功。
3. 更新 ticker：新列跟着变（仅对允许更新的表）。
4. 不变性：对每张表，插入同样的输入，除新列外其余各列的值与迁移前的预期相同（预期值写在测试里）。
5. 触发器内部出错不影响写入：用一个会让解析函数抛错的输入（测试里临时替换解析函数），断言行仍然写入且新列为空。
6. 现有的飞书模拟导入函数 `ingest_feishu_simulation` 跑一次：成交和持仓的 `instrument_id`、决策和建议的 `listing_id` 被填写，其余结果不变。
7. 币种口径：对 A 股、港股、美股各一笔成交，断言 `instrument_id` 对应上市的 `trading_currency` 分别是 `CNY`、`HKD`、`USD`。本测试只记录口径，不改成交录入代码。

- [ ] 13.1 Codex：读各表的规则并写测试，确认失败
- [ ] 13.2 Codex：迁移、回退 SQL、演练步骤
- [ ] 13.3 指挥会话跑全部验收
- [ ] 13.4 提交，推送，开 PR 5。**owner 同意后**合并；生产库迁移单独征得同意

---

## 2. 规格 §15 未核实项的去向

| 未核实项 | 在哪核实 | 核实不过怎么办 |
|---|---|---|
| 港交所双柜台名单的取数方式 | 任务 9 第一步 | B7 不做，人民币柜台保持独立工具，运行手册登记 |
| Tushare 退市列表覆盖的年份 | 任务 7 第一步 | 只用库里已有的 344 行，运行手册注明范围 |
| 触发器对同步耗时的影响 | 任务 4 | 改语句级触发器重测；仍不达标停下报 owner |
| 搜索切换后的查询耗时 | 任务 11 | 加索引重测；仍不达标搜索入口留在旧路径 |
| 生产库 198 张表与本地 203 张的差异 | 任务 6，PR 2 上线前 | 差异清单交 owner；PR 2 依赖的未应用迁移排在前面一并征得同意 |

## 3. 规格条目与任务的对应

| 规格 | 任务 |
|---|---|
| §5 数据模型 | 2 |
| §6.1–§6.2 投影 | 3 |
| §6.3 对账及其可见性 | 4 |
| §7 时点解析 | 5 |
| §8.1 快照与锁 | 1 |
| §8.2 一致性测试 | 2 |
| §9 B1、B2 | 4 |
| §9 B3 | 7 |
| §9 B4、B7 | 9 |
| §9 B5、B6 | 8 |
| §10.1 读取入口 | 10、11、12 |
| §10.2 用户侧表 | 13 |
| §11 回滚 | 6、13、运行手册 |
| §12 测试与验收 | 各任务的测试用例；上线后验收在 6.4 |
| §14 第 1 项（本地体系） | 2 |

## 4. 顺序与依赖

1（已合并）→ 2 → 3 → 4 → 5 → 6（PR 2）。PR 3、PR 4、PR 5 都依赖 PR 2 合并，彼此独立，按 3、4、5 的顺序一次做一个（机器一次只跑一个重任务）。PR 4 的一致性测试不依赖 PR 3 的回填数据，用自己的种子。
