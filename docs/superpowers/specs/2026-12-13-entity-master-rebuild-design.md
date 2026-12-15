# 主体主数据重建（本体第二期）设计规格

日期：2026-12-13（第 1 稿）
状态：代答通过，待 owner 确认（设计、本规格和 §14 四项由指挥会话按 owner 的授权代答同意；owner 可随时修改）
上游：`docs/superpowers/specs/2026-11-04-data-foundation-design.md`（F1 实体主数据）、`docs/superpowers/specs/2026-11-04-data-foundation-3-identifiers-and-reconciliation-design.md`（标识符补全、A+H 关联、有效期窗口）、`docs/superpowers/specs/2026-07-15-security-master-data-search-design.md`（证券主数据与搜索）。这三份规格落地的表和函数在此视为既定事实，本规格只在其上增加结构，不改它们的行为。

---

## 1. 背景

公司有一份内部维护的金融本体（对象模型，与 FIBO 对齐）。它的公开核心部分是一组生成物：TypeScript 类型、JSON Schema、受控词表、对象类型文档，下称"本体快照"。本仓库只消费这份快照的拷贝，不依赖其来源仓库。

本体对主体主数据的要求有五条：

1. 法人（`LegalEntity`）、金融工具（`Instrument`）、上市（`Listing`）是三种对象。
2. 外部代码都是标识符（`Identifier`）的行：`(体系, 取值) → 对象, 有效期, 来源`，不是实体表上的列。
3. 每个对象的主键是不透明的 UUID，外部代码不作主键。
4. 归属关系和标识符带有效期 `[valid_from, valid_to)`。
5. 交易场所以 ISO 10383 的 MIC 为键，市场地区用 ISO 3166 两位码。

## 2. 现状（2026-12-10 核实）

数字来自对生产库的只读汇总查询和对 `674644fa` 的代码清点。

### 2.1 已经符合的部分

- `issuers` 是法人表，主键 `issuer_id` 为 UUID，6,461 行。
- 约 20 张表用 `issuer_id` 引用法人，包括全部大表：`financial_facts` 约 166 万行、`company_fact_evidence` 约 166 万行、`financial_metrics` 约 44 万行、`issuer_events` 约 20 万行、`filings` 约 4.5 万行。
- `issuer_securities` 把法人和 ticker 关联起来，带闭开区间有效期、起止日认定方法和排他约束，6,469 行。

### 2.2 不符合的部分

| # | 问题 | 事实 |
|---|---|---|
| G1 | 工具和上市没有分开 | `stocks_universe` 一行既是工具又是上市，主键是 ticker 文本。11,695 行：A 股 8,261（股票 5,591、交易所基金 2,302、可转债 367、待上市 1），港股 2,510，美股 924（含待上市 2） |
| G2 | 交易所不是 MIC | `exchange` 列取值为 `SSE`、`SZSE`、`BSE`、`HKEX`、`NASDAQ`、`NYSE`、`AMEX`；`market` 列是枚举 `A/HK/US/JP/KR/TW` |
| G3 | 标识符是列 | `issuers` 上有 `cik`、`lei`、`usci`、`cninfo_org_id`、`hkex_stock_code_primary`；`issuer_securities` 上有 `isin`、`figi` |
| G4 | 标识符覆盖很低 | CIK 880 条，巨潮机构号 5,581 条；LEI、统一社会信用代码、ISIN、FIGI 均为 0 |
| G5 | 5,226 行证券没有法人 | 港股 2,510 只全部没有；其余是基金、可转债和少量美股 |
| G6 | 没有历史 | 全部行 `list_status` 为 `listed`（另 3 行 `pending`）；`issuer_securities.valid_to` 全空；没有 A/H 关联 |
| G7 | 按 ticker 引用主体 | 9 张表有指向 `stocks_universe(ticker)` 的外键，另约 12 张表有不带外键的 ticker 列 |

G7 涉及的表在生产库里几乎都是空表或很小的表（`watchlist_items` 142 行，`positions` 2 行，`trades` 4 行，`decisions` 6 行，`recommendations` 6 行）。有数据量的只有 `security_aliases`（约 6.8 万行）和 `security_universe_memberships`（约 1.2 万行）。所以数据搬迁成本低，工作量在代码读写路径：`stocks_universe` 约 27 处读取，`issuer_securities` 约 54 处，`issuers` 约 63 处。

### 2.3 写入路径

- `stocks_universe`、`security_aliases`、`security_universe_memberships`：证券同步管线（`src/lib/securities/sync/`）经 `commit_security_sync` 写入；按需补录经 `promote_verified_security`；指数成分经 `apply_index_membership`；另有迁移回填、种子和冒烟脚本直接写表。
- `issuers`、`issuer_securities`：`src/lib/entities/` 和 `src/lib/industry/load-a-share.ts` 下的加载器经表客户端直接写表，另有 `set_security_identifier`、`set_security_window`、`close_security_absent`、`set_issuer_identifier`、`set_merge`、`set_dissolved` 等函数。

写入点分散，有 SQL 函数，也有应用代码直接写表。

## 3. 目标与非目标

### 3.1 目标

1. 新建符合本体的工具、上市、交易所、标识符、指数与指数成分表，UUID 主键，标识符带有效期和来源。法人表沿用 `issuers`。
2. 现有主数据全部投影进新表，并在此后与旧表保持一致。
3. 标识符可按时点解析。
4. 用公开来源回填能证实的历史：上市日、A 股退市、美股曾用名、A/H 关联、港股法人。
5. 第一批引用方迁移：`issuer_securities`、代码类别名、指数成分投影进新结构；三个共享读取入口切到新表；用户侧小表增加指向新对象的外键列。
6. 本体快照以带哈希锁的拷贝进入本仓库，测试证明新表与快照一致。

### 3.2 非目标

- 不删除、不改名任何现有表、列、外键、函数。`stocks_universe.ticker` 本期仍是主键，旧表仍是事实来源。
- 不改任何页面和公开接口的行为。
- 不把大表（事实、证据、指标）的 `issuer_id` 改成别的键，它们已经符合。
- 不改 `market_t` 枚举和各表的 `market` CHECK 约束。市场词表统一只落在新表上（见 §5.7）。
- 不做账户、组合、真实与模拟成交的区分（见 §13）。
- 不做财务概念入库和出处统一，它们属于后续各期。
- 不引入供应商付费数据来补历史。

## 4. 已定的四项决定

| 决定 | 取值 |
|---|---|
| 范围 | 主数据加第一批引用方 |
| 迁移方式 | 新表并行，同一事务内双写 |
| 历史回填 | 公开来源能证实的都回填，查不到的不编日期 |
| 快照引入 | 拷贝、哈希锁、一致性测试 |

## 5. 数据模型

### 5.1 对象与表的对应

| 本体类 | 表 | 新建 |
|---|---|---|
| `LegalEntity` | `issuers` | 否 |
| `Exchange` | `exchanges` | 是 |
| `Instrument`（含 `EquityInstrument`、`FundUnit`、`DebtInstrument`） | `instruments` | 是 |
| `Listing` | `listings` | 是 |
| `IdentifierScheme` | `identifier_schemes` | 是 |
| `Identifier` | `identifiers` | 是 |
| `Index` | `indexes` | 是 |
| `IndexMembership` | `index_memberships` | 是 |

所有新表主键为 `uuid`，默认值 `gen_random_uuid()`。新表上没有 ticker 或任何外部代码列。

### 5.2 `exchanges`

列：`id`、`mic`（唯一，非空）、`operating_mic`、`name_zh`、`name_en`、`country`（ISO 3166 两位码）、`timezone`。

内容由迁移从本体快照的 MIC 词表灌入。旧取值到 MIC 的对应是封闭的：`SSE→XSHG`、`SZSE→XSHE`、`BSE→BJSE`、`HKEX→XHKG`、`NASDAQ→XNAS`、`NYSE→XNYS`、`AMEX→XASE`。`stocks_universe.exchange` 出现这张表以外的取值时，该行不投影，并出现在对账结果里（§6.3）。

### 5.3 `instruments`

列：`id`、`instrument_type`、`issuer_id`（可空，外键指向 `issuers`）、`name_zh`、`name_en`、`currency`、`share_class`、`cfi_code`、`status`、`fund_kind`（仅基金份额）。

`instrument_type`、`status`、`fund_kind` 的允许取值来自本体快照的枚举，用 CHECK 约束，一致性测试保证与快照相符（§8.2）。

### 5.4 `listings`

列：`id`、`instrument_id`（非空）、`exchange_id`（非空）、`board`、`trading_currency`、`lot_size`、`status`、`valid_from`、`valid_to`。

约束：`valid_to is null or valid_to > valid_from`。

### 5.5 `identifier_schemes` 与 `identifiers`

`identifier_schemes`：`code`（主键）、`name`、`issuing_body`、`pattern`、`is_public`、`applies_to`（文本数组）。内容由迁移从本体快照的标识符体系词表灌入。新增一个体系是插入一行，不改表结构。

（代答，待 owner 确认）本地列 `served_publicly boolean not null default false` 决定本产品是否向普通读者提供该体系的标识符记录。快照的 `is_public` 只说明体系是否为公开标准。一致性测试按快照核对 `is_public`，另行核对开放清单。

`identifiers`：

| 列 | 说明 |
|---|---|
| `id` | UUID 主键 |
| `scheme` | 外键指向 `identifier_schemes(code)` |
| `value` | 取值，非空 |
| `target_type` | `LegalEntity`、`Instrument`、`Listing`、`Index` 之一 |
| `target_id` | 对象的 UUID |
| `valid_from`、`valid_to` | 闭开区间，`valid_from` 可空表示起点未知 |
| `is_primary` | 同一对象同一体系下的主标识 |
| `source` | 来源代码 |
| `valid_from_method`、`valid_to_method` | `Identifier` 的本地扩展，记录起止日的认定方法，沿用 `issuer_securities` 的取值。指数成分的同名起日列映射到 `IndexMembership.evidence`（§5.6） |
| `provenance` | 本地扩展：jsonb 对象 |
| `created_at`、`updated_at` | 本地扩展 |

约束：

- 同一 `(scheme, value)` 在任一时点至多指向一个对象：对 `(scheme, value, daterange(valid_from, valid_to))` 的排他约束。起点未知按负无穷处理。
- `target_type` 必须在该体系的 `applies_to` 之内，`target_id` 必须在对应表里存在。两条由触发器检查，因为引用是多态的。
- 体系有 `pattern` 时取值必须匹配。
- （代答，待 owner 确认）为避免阻断旧表写入，投影会静默跳过不符合体系 `pattern` 的值，缺失的投影由对账检查报告。

本期用到的体系：`OSA_TICKER`（本产品的 ticker，指向上市）、`EXCH_LOCAL`（交易所本地代码，指向上市）、`HKEX_CODE`、`CIK`、`CNINFO_ORG`、`LEI`、`USCI`、`ISIN`、`FIGI`、`TUSHARE`。`OSA_TICKER` 是本产品自己的体系，本体的核心分发包按设计不含任何产品专属体系，所以它不在快照词表里。它作为**本地体系**由迁移单独插入 `identifier_schemes`，并登记在对应文件的本地体系清单里（§8.2）。它的取值格式为三种写法：A 股 `六位数字.SH/.SZ/.BJ`，港股 `五位数字.HK`，美股为大写字母开头、不带交易所后缀的代码；格式写在该行的 `pattern` 里，由本节的通用触发器检查。2026-12-14 生产库 11,703 个 ticker 全部符合。投影遇到不符合格式的 ticker 时不抛错、不投影，由对账函数以 `unprojected` 报告（§11 的规则）。

### 5.6 `indexes` 与 `index_memberships`

`indexes`：`id`、`name_zh`、`name_en`、`index_kind`、`currency`、`provider`。本期只有三行：沪深 300、科创 50、标普 500。

`index_memberships` 包含 `id`、`index_id`、`instrument_id`、`valid_from`、`valid_to`、`weight`、`source`、`available_at` 和 `valid_from_method`。按 12 月 13 日与 fin-ontology 的约定，`valid_from_method` 映射到 `IndexMembership.evidence`，记录成分起日的认定依据（如 `first_observed`）。同一指数同一工具的有效期不重叠。

`security_universe_memberships` 里的其余取值（`a_stock`、`a_exchange_fund`、`a_cb`、`hk_main`、`nasdaq_top500`、`us_china`）是产品自己的选股范围，不是指数，留在原表，不投影。

### 5.7 市场词表

新表只用 ISO 3166 两位码。投影时 `A` 写成 `CN`，其余照写。旧表的 `market` 列和 `market_t` 枚举本期不动。

### 5.8 对照列

`stocks_universe` 增加 `listing_id uuid`，唯一，外键指向 `listings`，可空。它是 ticker 与新对象之间的对照。待上市的行此列为空。

### 5.9 权限

新表开启行级安全。写入只授予服务角色。

（代答，待 owner 确认）`anon` 和 `authenticated` 只能读取 `served_publicly = true` 的体系对应的 `identifiers` 行，当前为 `OSA_TICKER`、`EXCH_LOCAL`、`HKEX_CODE`、`CIK`、`LEI`、`USCI`、`CNINFO_ORG`。正反向解析均沿用调用者权限。`identifier_schemes` 和其他新表仍公开只读。`service_role` 可读取全部标识符。

## 6. 投影

### 6.1 拆分规则

一行 `stocks_universe` 默认产生一个工具和一个上市。

| 情况 | 规则 |
|---|---|
| `list_status = 'pending'` | 不投影。上市后由下一次同步投影 |
| `asset_type = 'index'` | 不投影成工具或上市 |
| A 股与 H 股 | 同一法人的两个工具，`share_class` 分别为 `A` 和 `H` |
| 港股双柜台 | 人民币柜台与港币柜台是同一工具的两个上市。只在港交所公布的双柜台名单上有对应时合并，否则各自一个工具 |
| 美股 ADR（`instrument_form = 'adr'`） | 独立工具，`instrument_type = 'depositary_receipt'` |
| 可转债 | `instrument_type = 'debt'` |
| 交易所基金 | `instrument_type = 'fund_unit'`，`fund_kind` 按 `fund_subtype` 对应，对应不上的留空 |
| 其他股票 | `instrument_type = 'equity'` |

工具的 `issuer_id` 取 `issuer_securities` 中该 ticker 当前有效的那一行，没有则为空。基金和可转债本期没有法人，为空。

上市的 `valid_from` 取 `list_date`，`valid_to` 取 `delist_date`，`trading_currency` 取 `currency`，`status` 按 `listed→listed`、`paused→suspended`、`delisted→delisted` 对应。

### 6.2 投影函数与触发器

- 一个 SQL 函数 `project_security(p_ticker text)`，对一行 `stocks_universe` 及其在 `issuer_securities` 中的关联做幂等投影：建或更新工具、上市、`OSA_TICKER` 和 `EXCH_LOCAL` 标识符，并回写 `stocks_universe.listing_id`。
- 一个 SQL 函数 `project_issuer_identifiers(p_issuer_id uuid)`，把 `issuers` 上的五个标识符列和 `issuer_securities` 上的 `isin`、`figi` 投影成 `identifiers` 的行。列被清空时关闭对应的行，不删除。
- 一个 SQL 函数 `project_index_membership(p_ticker text, p_universe text)`，对属于三个指数的成分行做投影。`is_active` 由真变假时关闭有效期。
- `stocks_universe`、`issuer_securities`、`issuers`、`security_aliases`、`security_universe_memberships` 上各挂一个行级触发器，在插入、更新、删除后调用对应的投影函数。触发器与写入在同一事务内。
- 回填脚本调用同样的函数，没有第二套逻辑。

用触发器而不是改每个写入点，理由是写入点分散（§2.3），触发器一处覆盖全部，包括种子和冒烟脚本。

`issuer_securities` 的有效期映射：一行 `(issuer_id, ticker, valid_from, valid_to)` 对应该 ticker 的 `OSA_TICKER` 标识符有效期和认定方法；同一 ticker 先后属于不同法人时，产生先后两个上市和两个工具，各有自己的 `OSA_TICKER` 行，有效期不重叠。`stocks_universe.listing_id` 指向当前有效的那个上市。

`security_aliases` 的映射：`alias_type` 为 `symbol`、`vendor`、`former_symbol` 的行是代码，投影为标识符：`symbol` 进 `EXCH_LOCAL`，`vendor` 且来源为 tushare 的进 `TUSHARE`。`former_symbol` 没有起止日期，无法给出不与现任持有者重叠的有效期，所以不投影，留在原表；它只有在一条已审核的声明给出日期后才成为 `OSA_TICKER` 的历史行。`name` 和 `pinyin` 是搜索辅助，不是标识符，留在原表不投影。

### 6.3 对账

一个 SQL 函数 `entity_master_drift()` 返回新旧两边不一致的行，每行有类别和键：

- `unprojected`：应投影而 `listing_id` 为空。
- `unknown_exchange`：交易所取值不在对应表里。
- `listing_mismatch`、`instrument_mismatch`：投影出的字段与旧表当前值不同。
- `identifier_mismatch`：旧列有值而没有对应的有效标识符行，或反过来。
- `membership_mismatch`：三个指数的当前成分两边不同。

`unknown_exchange` 是数据问题，其余类别在正常情况下必须为空。测试和上线后的检查都调用这个函数。每次证券同步结束后调用一次，结果写入 `dq_freshness`（数据集 `entity_master.drift`）并放进同步任务的返回；同步是否成功与两边是否一致分开记：同步任务返回里的 `ok` 只反映同步本身，另有 `drift_ok` 字段反映对账（除 `unknown_exchange` 外无不一致时为真）；新鲜度表里对账用自己的数据集名，不改写证券同步数据集的状态。

### 6.4 共享工具的主上市

工具字段的投影和对账都以 `instrument_lead_listing` 选出的主上市为准。在 `stocks_universe.listing_id` 引用的上市中，先取未退市且 ticker 按 `C` 排序最小的一条。若全部退市，取全部引用中 ticker 最小的一条。没有引用时返回空。上市和代码仍按各自的有效期对账。

这是港股双柜台的约定，依赖港币柜台代码排在人民币柜台之前。`listings` 不加列。以后出现其他多上市情形，只改 `instrument_lead_listing` 的选择规则。PR 3 增加一份只改函数的迁移，合并数据仍由回填脚本执行。

## 7. 时点解析

SQL 函数 `resolve_identifier(p_scheme text, p_value text, p_as_of date default current_date)` 返回 `(target_type, target_id)`，至多一行。

规则：取 `scheme`、`value` 相同且 `p_as_of` 落在 `[valid_from, valid_to)` 内的行；起点为空视为负无穷，终点为空视为正无穷。排他约束保证至多一行。

TypeScript 入口 `src/lib/ontology/resolve.ts` 提供：

- `resolveIdentifier(scheme, value, asOf?)`
- `listingForTicker(ticker, asOf?)`：先按现有 `normalizeSecurityTicker` 规范化，再按 `OSA_TICKER` 解析。
- `tickerForListing(listingId, asOf?)`：反向取当时有效的 `OSA_TICKER`。

法人被合并时沿用现有的"跟随一次 `merged_into`"规则，由调用方现有代码处理，解析函数不隐式跟随。

## 8. 本体快照

### 8.1 引入方式

- 快照原样拷入 `src/lib/ontology/core/`：`fin.d.ts`、`fin.schema.json`、`vocab/*.json`、`docs/*.md`、`VERSION.json`。
- `src/lib/ontology/core.lock.json` 记录格式版本、模型版本、来源提交号、每个文件的 sha256。
- `src/lib/ontology/SOURCE.md` 写明更新步骤：拷贝新快照，运行更新锁的脚本，运行一致性测试，检查差异。
- 脚本 `scripts/ontology/verify-lock.ts` 校验文件与锁一致，加入 CI。做法与 `src/lib/evals/fixtures/gold/lock.json` 相同。
- 拷入前人工确认快照不含任何其他产品的表名、列名或客户信息。快照的来源仓库对此有自动检查，这里是第二道。

### 8.2 一致性测试

`src/lib/ontology/table-map.json` 是公开的对应文件：每个本体类对应哪张表，每个属性对应哪一列，哪些属性本期未实现及原因，哪些列是本地扩展。

数据库集成测试读对应文件、快照的 JSON Schema 和数据库系统目录，断言：

1. 对应文件里的每个类在快照里存在，每张表在库里存在。
2. 类的每个属性要么对应到一个存在的列，要么在"未实现"清单里并附原因。
3. 快照里必填的属性对应的列为非空。
4. 属性是枚举时，列上 CHECK 约束的允许取值与快照枚举完全相同。
5. 表上不属于对应关系的列必须出现在"本地扩展"清单里。
6. 快照的标识符体系词表和 MIC 词表的每一项都在 `identifier_schemes`、`exchanges` 里，且各字段相同。
7. `identifier_schemes` 里不在快照词表中的行，必须都登记在对应文件的 `local_schemes` 清单里；清单里的每一项也必须在库里。本期清单只有 `OSA_TICKER`。

`issuers` 也在对应文件里。它的五个标识符列登记为"过渡期保留的旧列"，是一个单独的类别，本期不算违反，后续期删除。

## 9. 历史回填

回填由脚本执行，可重复运行，每一步先在本地库演练。原始响应按现有约定入桶并记哈希。

| # | 内容 | 来源 | 规则 |
|---|---|---|---|
| B1 | 现有行投影 | 本库 | 对每个 ticker 调用投影函数 |
| B2 | 上市日 | `stocks_universe.list_date` | 有则作为 `valid_from`，方法 `listing_date`；没有则保留方法 `first_observed`，不推断 |
| B3 | A 股退市 | `industry_security_delistings`（344 行）和 Tushare 退市列表 | 为已退市证券建工具和已关闭的上市及标识符。它们不进 `stocks_universe`，只在新表里 |
| B4 | 美股曾用名 | SEC submissions 的 `formerNames` | 沿用现有做法写名称别名。曾用 ticker 的变更日期只来自已审核的声明，不自动生成 |
| B5 | A/H 关联 | 现有 `link-ah` 流程（GLEIF、OpenFIGI、港交所名单） | 只在 ISIN 硬匹配时自动把 H 股工具挂到已有法人；名称匹配进现有待审队列 |
| B6 | 港股法人 | Tushare 港股基础信息和港交所名单 | B5、B7 之后，人民币柜台跟随主上市的法人。其余仍无法人的港股按简称、全称和英文名归一化匹配。命中一个法人进待审队列，命中多个留待核查，未命中才新建法人并投影 `HKEX_CODE` |
| B7 | 双柜台 | 港交所双柜台名单 | 名单上的人民币柜台并入港币柜台的工具 |

港股法人只有在 B6 回填时才允许在没有硬标识符的情况下新建，统一标记 `provenance.backfill='B6'`。以后拿到硬标识符，走现有标识符补录流程，把标识符填到这个法人上。如果标识符已属于另一个法人，走现有法人合并流程。

B3 有两处留空。`industry_security_delistings` 没有上市日，上市和标识符的 `valid_from` 留空。标识符的 `valid_from_method` 列约束没有 `unrecorded` 这一项，也留空。退市只能确定上市已结束，无法据此判断股份是否已注销，所以工具的 `status` 留空。

B3 使新表里出现旧表没有的行。对账函数对"只在新表、状态为已退市"的行不报不一致。

查不到的保持缺失：不推导 A 股 ISIN，不为没有证据的换代码生成日期，不按名称相似自动合并法人。

## 10. 第一批引用方

### 10.1 三个读取入口

| 入口 | 现在读 | 切换后读 |
|---|---|---|
| `src/lib/entities/resolve.ts`（代码到法人） | `issuers` 的列和 `issuer_securities` | `identifiers`、`listings`、`instruments` |
| `src/lib/securities/search.ts`（`search_securities`） | `stocks_universe` 和 `security_aliases` | 代码匹配走 `identifiers`；名称和拼音仍走 `security_aliases`；返回的字段形状不变 |
| `src/lib/company/directory.ts`（公司目录） | `issuers` 和 `issuer_securities` | 加上 `instruments` 和 `listings` |

切换由环境变量 `ENTITY_MASTER_READ` 控制，取值 `legacy`（默认）或 `ontology`。两条路径并存到下一期。

每个入口有一组一致性测试：同一批输入，两条路径返回相同结果。输入覆盖 A 股、港股、美股、ADR、基金、可转债、带后缀和不带后缀的写法、不存在的代码。

其余调用点（约 130 处）本期不动。

### 10.2 用户侧表

下列表各增加一个可空外键列，由触发器在插入和更新 ticker 时按 `OSA_TICKER` 解析填写；解析不到时留空，不报错，原有写入行为不变。

| 列 | 表 |
|---|---|
| `instrument_id` | `positions`、`trades` |
| `listing_id` | `watchlist_items`、`decisions`、`recommendations`、`perspectives`、`news_items`、`stock_signals`、`research_entities`、`research_entity_securities`、`broker_report_targets`、`broker_report_target_overrides`、`financial_history`、`security_marks`、`watchlist_alert_events` |

持仓和成交挂在工具上，其余挂在上市上，这是本体的规定。

这些表的主键、唯一约束、现有外键、读取代码本期都不变。成交和持仓的币种口径：以对应上市的交易货币为准（人民币、港币、美元）。本期只在此写明口径，不改成交录入代码。

`ai_runs`、`artifacts`、`broker_reports`、`usage_events`、`watchlist_research_refresh_state`、`security_discovery_candidates` 是运行记录或候选数据，不加列。

## 11. 回滚

本期旧表始终是事实来源，新表是投影。

| 层 | 回滚做法 |
|---|---|
| 读取入口 | `ENTITY_MASTER_READ=legacy` |
| 用户侧新列 | 删触发器和列；没有读取方依赖它们 |
| 投影 | 删触发器；新表停止更新，旧路径不受影响 |
| 新表 | 删表和 `stocks_universe.listing_id` |

每个迁移文件附一份对应的回退 SQL，放在 `docs/runbooks/` 下，回退脚本在迁移演练里执行以证明可用。（代答，待 owner 确认）PR 2 的两份迁移共用一份回退 SQL，第二份只调用回填函数，无需单独回退。

触发器失败会让原写入事务失败。为了不让投影的缺陷挡住证券同步，投影函数对"数据不符合预期"的情况（未知交易所、解析不到法人）不抛错，只是不投影并留给对账函数报告；只有违反新表约束的程序性错误才抛错。迁移演练和集成测试用生产规模的数据形态覆盖这条。

## 12. 测试与验收

| 项 | 方法 |
|---|---|
| 快照未被改动 | `verify-lock` 在 CI 通过 |
| 新表与快照一致 | §8.2 的七条断言通过 |
| 投影正确 | 集成测试：A 股、港股、美股、ADR、基金、可转债、待上市、未知交易所各一例，断言新表内容 |
| 双写一致 | 集成测试：经 `commit_security_sync`、`promote_verified_security`、`apply_index_membership`、表客户端直接写各走一遍后，`entity_master_drift()` 为空 |
| 时点解析 | 集成测试：同一 ticker 先后属于两个法人，按三个日期解析得到三种结果（前者、后者、无）；退市后解析为空；起点未知的行在任意早期日期可解析 |
| 排他约束 | 集成测试：同一 `(scheme, value)` 有效期重叠的第二行被拒绝 |
| 读取入口一致 | §10.1 的一致性测试 |
| 用户侧写入不变 | 集成测试：对每张表按现有路径写入，原有列的结果与加列前相同，新列按预期填写或为空 |
| 迁移可演练 | `npm run test:migrations` 通过，回退 SQL 执行成功 |
| 现有测试 | `npm run test:db` 和单元测试全部通过 |

上线后的验收（每一步须 owner 同意后执行）：迁移应用后 `entity_master_drift()` 只剩 `unknown_exchange` 类别或为空；新表行数与 §2.2 的数字相符（上市数等于 `stocks_universe` 行数减去待上市和指数行，加 B3 的已退市行）。

## 13. 交付分批

| PR | 内容 | 含迁移 |
|---|---|---|
| 1 | 本体快照、哈希锁、校验脚本、CI 步骤 | 否 |
| 2 | 新表、投影函数和触发器、对账函数、解析函数、一致性测试、现有行回填（B1、B2） | 是（代答，待 owner 确认）两份迁移文件，先执行 `20261228090000_entity_master.sql`，提交后执行 `20261228091000_entity_master_backfill.sql` |
| 3 | 历史回填脚本（B3–B7） | 是，仅函数 |
| 4 | 三个读取入口的新路径和一致性测试（开关默认 `legacy`） | 是（只新增一个搜索函数，不改旧函数） |
| 5 | 用户侧表的新外键列和触发器 | 是 |

每个 PR 可以单独合并和回滚。PR 2、PR 3 和 PR 5 的迁移在生产库执行、B3–B7 在生产库运行、开关切到 `ontology`，各自单独征得 owner 同意。

### 后续各期

| 期 | 内容 |
|---|---|
| 引用方第二批 | 其余读取点切到新表；用户侧表的读取改用新外键；随后把新表改为事实来源，`stocks_universe` 改成兼容视图；删除 `issuers` 上的旧标识符列 |
| 账户与组合 | 对齐本体的 `Account`、`Portfolio`（归属区分用户与基金）；成交、持仓、决策增加组合维度和"真实/模拟"标记；持仓主键从（用户，ticker）改为（组合，工具）；修正导入决策的来源取值。现状是模拟成交与手工成交同表、无标记，持仓按该用户该 ticker 的全部成交重算。这一期改变持仓页和交易页的行为，先上设计画布。它依赖本期 PR 5 的 `instrument_id` |
| 出处与数据源目录 | 统一各域的出处表，补 `available_at` |
| 概念入库 | 财务概念目录进库，统一各处重复定义 |

## 14. 待 owner 决定

| # | 事项 | 建议 |
|---|---|---|
| 1 | `OSA_TICKER` 作为本地体系处理，不改本体。2026-12-14 更正：本体的核心分发包有意不含产品专属体系，初稿要在本体里加一项的前提不成立。代答，待 owner 确认 | 同意。指数成分沿用 §5.6 的约定，将 `index_memberships.valid_from_method` 映射到 `IndexMembership.evidence` |
| 2 | B6 为约 2,500 只港股新建法人。未被硬匹配发现的 A+H 公司会暂时出现两个法人，直到待审队列处理 | 接受，用现有合并机制收尾 |
| 3 | 触发器遇到数据不符合预期时不抛错、交给对账（§11） | 同意。条件：对账结果进日常检查，每次证券同步后写入新鲜度表并出现在同步任务的返回里，不为空时可见 |
| 4 | 已退市 A 股只进新表，不进 `stocks_universe`（§9 B3） | 同意。进旧表会让搜索和选股范围出现已退市证券 |

## 15. 已核实与未核实

**已核实**

- §2 的行数和覆盖率（2026-12-10 生产库只读查询）。
- §2.3 的写入路径和 §10.1 三个入口的位置（代码清点，`674644fa`）。
- 本体快照中 `LegalEntity`、`Instrument`、`Listing`、`Exchange`、`Identifier`、`IdentifierScheme`、`Index`、`IndexMembership` 的属性和枚举取值；MIC 词表包含 §5.2 用到的七个代码。

**未核实**

- 港交所双柜台名单和退市列表的取数方式与格式。PR 3 的第一个任务核实，取不到则 B7 推后，不影响其他项。
- Tushare 退市列表是否覆盖 `industry_security_delistings` 以外的更早年份。PR 3 核实。
- 触发器对证券同步耗时的影响。一次同步写入约一万行，PR 2 在本地库用同等规模测量并记录。
- `search_securities` 切换后的查询耗时。PR 4 测量，明显变慢则加索引或保留旧路径。
- 生产库有 198 张表，而结构快照来自迁移后的本地库为 203 张，说明有迁移尚未在生产应用。PR 2 上线前核对差异。
