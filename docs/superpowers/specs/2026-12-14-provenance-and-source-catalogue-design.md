# 统一出处与数据源目录（本体第四期）设计规格

日期：2026-12-14　　代码基线：`origin/main` @ `e3b4f497`　　状态：设计问题由本体指挥会话代答通过，文档 PR 经其复核后修订（第 2 稿），待 owner 确认

实施计划：`docs/superpowers/plans/2026-12-14-provenance-and-source-catalogue.md`

承接：

- 主体主数据重建规格 §13"后续各期"里的"出处与数据源目录：统一各域的出处表，补 `available_at`"（`docs/superpowers/specs/2026-12-13-entity-master-rebuild-design.md`）。
- "出处即产品"规格 §8 把"出处表合并成统一的来源与证据模型、补可得时间、数据源目录"划给本体路线（`docs/superpowers/specs/2026-12-10-provenance-as-product-design.md`）。
- 数据权利规格 §3.1 的代码目录与受众判定（`docs/superpowers/specs/2026-12-13-data-rights-enforcement-design.md`）。

本规格只写工程设计。本期不写界面；需要界面的地方在 §12 标出，实施前先上统一设计画布。

## 1. 背景

公司有一份内部维护的金融本体（对象模型，与 FIBO 对齐）。本仓库只消费它的公开核心快照 `src/lib/ontology/core/`。快照里与本期有关的定义：

| 快照里的定义 | 含义 |
|---|---|
| `Source` | 数据来源：`code`、`name`、`kind`（一手、供应商、衍生）、`operator`、`upstream`、`homepage` |
| `Evidence` | 取回的原件及其来源、位置、完整性信息：`source`、`content_hash`、`retrieved_at`、`locator`、`media_type`、`storage_ref`、`adapter_version` |
| `HasProvenance` | 任何记录可带的三项：`source`、`evidence`、`available_at`（这一版记录最早可被使用者知道的时刻） |
| `HasValidity` | 闭开有效期 `[valid_from, valid_to)` |
| `Licence`、`Publisher` | 许可与发布机构角色。本期不实现，见 §3.2 |

本体对本仓库的检查指出四类不符合，本期处理其中与出处有关的部分：

1. 各数据域各自记录来源和证据，共 14 张表，形状互不相同。
2. 12 张表的记录没有可得时间。
3. 9 张表没有有效期。
4. 来源、发布者、许可持有人以自由文本存放，共 4 列。

owner 对研究重建的要求是三条：只用一手来源，数字可回放，事实与判断分开。本期对应的是"数字可回放"：任取一个数，能沿"值 → 证据 → 取数 → 数据源"走通，并且知道这个数最早何时可用。

## 2. 现状（2026-12-14 对 `e3b4f497` 的代码清点，未连生产库）

### 2.1 数据源在哪里定义

| 位置 | 内容 | 归属 |
|---|---|---|
| `src/lib/sources/catalog.ts` | 代码目录，26 个采集来源：名称、别名、主机、凭据变量名、限速、许可位置、能力、受众 | 数据权利线。它是事实来源 |
| 表 `source_audience`（迁移 `20261222090000`） | 目录的受众投影。主键是各表里出现过的原始来源字符串，含别名，共 45 行。只有服务角色可读。行级策略经 `allowed_sources()`、`may_serve_source()` 依赖它 | 数据权利线。该迁移尚未在生产执行 |
| `src/lib/sources/audience.ts` | 判定函数 `mayServe()`、`viewerLevel()` | 数据权利线 |
| 各表的来源列 | `filings.source`、`macro_series.source->>'adapter'`、`macro_evidence_objects.adapter`、`company_fact_evidence.source`、`vendor_evidence_objects.vendor`、`identifiers.source`（第二期）等，都是文本，取值分别由各自的 CHECK 约束或写入代码约束 | 各域 |

没有任何一张表以"一行一个数据源"的形式存在，各域的来源文本之间没有外键。

### 2.2 证据在哪里记录

差距清单里的 14 张表，按实际作用分三类（归类理由见 §6.1）：

| 类 | 表 | 形状 |
|---|---|---|
| 原件与取数 | `macro_evidence_objects`、`macro_retrievals` | 按 sha256 去重的原件，加每次取数一行 |
| 原件与取数 | `vendor_evidence_objects`、`vendor_retrievals` | 同上，行业厂商数据 |
| 原件与取数 | `company_fact_evidence` | 每个财务事实一行：接口、参数、JSON 指针、原始哈希、快照哈希与路径、取数时间 |
| 原件与取数 | `broker_report_documents` | 上传的研报文件：sha256、存放路径、许可、上传时间 |
| 原件内定位 | `document_citations` | 披露文档里的页码、字符区间、方框 |
| 原件内定位 | `broker_report_snippets` | 研报里的页码、字符区间 |
| 对其他证据的引用 | `topic_version_evidence` | 专题版本引用的证据，存 `evidence-ref/1` 引用及其哈希 |
| 不是证据 | `broker_report_fields` | 从研报抽取的字段值 |
| 不是证据 | `industry_fetch_events` | 采集任务事件 |
| 不是证据 | `research_s6_markets`、`research_source_documents`、`research_source_versions` | 用户私有的研究资料 |

读取层已经统一：`src/lib/evidence` 提供 `evidence-ref/1` 引用、六类解析器、共用抽屉数据 `SourceDrawerPayload`、等级判定 `gradeOf`、接口 `GET /api/evidence/resolve`（"出处即产品"第 1 期，已合并）。存储层没有统一。

### 2.3 可得时间在哪里

| 表 | 现状 |
|---|---|
| `macro_observations` | 有 `available_at`（时刻）和 `availability_basis`（目前只允许 `first_seen`） |
| `financial_facts`、`filings` | 有 `available_date`（日期）。美股申报另有 `accepted_at`（时刻）。没有依据列 |
| `index_memberships`（第二期新表，PR #399 未合并） | 有 `available_at` |
| `industry_vendor_observations` | 没有；经 `retrieval_id` 可到 `vendor_retrievals.fetched_at` |
| `broker_report_targets` | 没有；所属研报有 `published_date` |
| `financial_history` | 只有 `updated_at` |
| `security_universe_memberships`、`stocks_universe` | 只有 `as_of_date` 或 `updated_at`；由第二期新表承接 |
| 用户自己产生的 7 张表 | `decisions`、`positions`、`trades`、`watchlist_items`、`recommendations`、`research_judgments`、`research_memos`，各有创建时间 |

`available_date` 的来历（读代码所得，未逐行核对数据）：美股取 SEC 申报日；A 股取数据商转述的公告日（`src/lib/facts/providers/tushare-statements.ts`，取不到公告日的行被搁置而不是用取数日顶替）；港股取披露易。见 §7.3 和 §15。

### 2.4 自由文本的来源与发布者

| 列 | 内容 |
|---|---|
| `topic_source_licences.publisher` | 专题资料的出版方名称 |
| `broker_report_licences.source_label` | 研报来源的标签 |
| `broker_report_licences.holder` | 许可持有人 |
| `news_items.source` | 新闻来源。该表休眠，见 §9 |

研报域已有机构表 `research_institutions`（名称、别名、类别）。法人表 `issuers` 目前只有发行人。

### 2.5 加列是否安全（2026-12-14 核对）

本期的一个设计前提：给现有数据表加列并不总是安全的。核对结果：

| 发现 | 位置 | 后果 |
|---|---|---|
| 宏观的证据表、取数表、观测表用 `select('*')` 读取 | `src/lib/macro/db.ts`（第 232、257–265、363、407–432 行），该文件在 `macro_regime@v2` 公式哈希闭包里 | 新列会流进闭包内的行映射函数。映射函数按字段取值，多出的列预计被忽略，但没有测试保证，且出问题时不能改这个文件 |
| 财务事实用 `to_jsonb(f)` 整行输出 | 迁移 `20261107091000` 第 181 行、`20261227093000` 第 205、221 行 | 新列会出现在函数返回里，进而可能进入公开接口响应和已录制的冻结回放结果 |
| 研报、专题用 `to_jsonb(r)` 整行输出 | 迁移 `20261202091000` 第 602、624 行、`20261210092000` 第 14、27、77 行 | 同上，作用在研报主表、覆盖项和专题版本上；两张许可表是否受影响要在实施时逐个确认 |
| 生成的类型文件在闭包里 | `src/lib/supabase/database.types.ts` | 新表、新列不得重新生成该文件；用手写类型（数据权利线已这样做，见 `src/lib/sources/audience-db.ts`） |

因此本期的原则是：**不给任何现有数据表加列，唯一例外是两张许可表**（§9），且这个例外以实施时的逐表核对通过为条件。其余一律用新表和只读视图表达。

## 3. 目标与非目标

### 3.1 目标

1. 库里有一张数据源表 `sources`，一行一个规范来源，对应快照的 `Source`；有一张别名表把各表里出现的来源文本解析到规范来源。两者由代码清单生成。
2. 现有证据表不搬数据，登记进公开的对应文件，并经一个只读统一视图以快照 `Evidence` 的形状读出。
3. 立一个可得时间约定（时间、精度、依据），把已有真实时间戳的表接上；不知道的如实标出，不编造。
4. 来源、发布者、许可持有人的自由文本解析成对象引用；解析不了的留空并进待审清单。
5. 术语上对齐 W3C PROV，提供一个本地导出脚本证明"值 → 证据 → 取数 → 数据源"能走通。
6. 一致性测试对着快照、对应文件和数据库系统目录核对，纳入 CI。
7. 不改变任何线上行为。

### 3.2 非目标

- 不建统一的证据表，不迁移任何证据行。重新考虑的条件：出现一个全新的数据域要接入、且它没有自己的证据表时。
- 不改 `source_audience` 的任何一行，不改它的策略，不改 `src/lib/sources/catalog.ts` 的类型，不改 `src/lib/sources/audience.ts`。
- 不合并许可存储（行业数据集许可表、方法许可文件、宏观目录权利字段、研报与专题许可表）。快照的 `Licence` 本期登记为未实现。
- 不把出版方、券商、统计机构解析为法人，不往 `issuers` 里新增非发行人。快照的 `Publisher` 本期登记为未实现；`research_institutions` 是否并入法人表是未决项。
- 不给用户自己产生的 7 张表加列（它们在"账户与组合"一期重做）。
- 不动 `issuers`、`security_aliases`、`security_universe_memberships`、`stocks_universe`（归第二期及其后续）。
- 不做字段级血缘，不记录每次读取，不为界面交互留 PROV 痕迹，不建 PROV 三元组存储。
- 不删除任何表。两张休眠表只登记，删除由 owner 决定。
- 不改哈希闸门保护的文件（§10.3）。
- 不做界面。
- 不执行生产迁移、不合并、不部署、不打开开关。这些都要 owner 本人在执行会话里同意。

## 4. 已定的决定

五个设计问题于 2026-12-14 由本体指挥会话代 owner 作答，产品指挥会话对涉及它的部分无异议并补了三条约束。全部待 owner 确认。

| # | 问题 | 决定 |
|---|---|---|
| 1 | 数据源目录是一张新表还是在 `source_audience` 上扩展 | 新建 `sources` 和 `source_aliases`，由代码清单生成；代码目录仍是事实来源；`source_audience` 一行不改 |
| 2 | 出处记录合成一张表，还是各域保留并遵守同一契约 | 各域保留，不搬数据；对应文件加只读统一视图；不建统一表 |
| 3 | 可得时间和有效期怎么补 | 立约定：时间、精度、五种依据；只接已有真实时间戳的表；会被覆盖的时间戳一律不算；回放排除未知行时必须报数 |
| 4 | 自由文本怎么解析 | 确定性解析到数据源目录一层；原文列保留；命中不了留空进待审清单；不模糊匹配、不由模型猜；资料来源放单独的代码清单 |
| 5 | 是否对齐 W3C PROV | 术语层对齐，三层粒度、四种关系；导出脚本放进本期；正式映射归本体来源仓库 |

本规格对最初的答复有两处调整，理由都是 §2.5 的核对结果。本体指挥会话复核文档 PR 时核对了依据并确认了这两处调整（§14 的 Q1、Q2）：

- 问题 2 的答复里各证据表要加 `source_id` 列并由触发器维护。本规格改为证据表不加列，在统一视图里经别名表解析来源。这样没有存下来的副本，也就不存在副本与来源文本不一致的问题；来源文本解析不到时由对账检查报出（§5.5）。
- 问题 3 的答复里要给补可得时间的表加两列。本规格改为现有表不加列，可得时间经一张规则表和一个只读视图给出（§7）；"两列"的约定适用于今后新建的表。

## 5. 数据源目录

### 5.1 两份代码清单

| 清单 | 文件 | 内容 | 归属 |
|---|---|---|---|
| 采集来源 | `src/lib/sources/catalog.ts`（不改） | 26 个来源的 id、名称、别名等 | 数据权利线 |
| 采集来源的补充属性 | `src/lib/provenance/source-facts.ts`（新） | 每个目录 id 的 `kind`、`operator`、`homepage`、`upstream`。测试保证目录里每个 id 恰好有一条 | 本期 |
| 资料来源 | `src/lib/provenance/reference-sources.ts`（新） | 专题出版方、研报机构等：`code`、中英文名称、`operator`、`homepage`、别名。不声明受众和能力，也不声明 `kind`（见下） | 本期 |

资料来源清单是公开仓库里的文件，只放出版方和机构的公开名称，不放合同、许可条款、价格。

规则，都由单元测试保证：

- 两份清单的 `code` 不重复。
- 采集来源只来自目录，资料来源只来自新清单；库里用本地列 `ingested` 区分。
- 别名归一化后全局唯一，一个别名只指向一个来源。归一化规则：去首尾空白，Unicode NFKC，转小写，连续空白压成一个空格。
- `source_audience` 里的每个来源字符串都能经别名解析到一个采集来源，且该来源在目录里的受众与 `source_audience` 那一行相同。测试只读 `source_audience`。
- 别名在生成阶段解析不到规范来源时测试直接失败。
- 归一化有两个实现：清单生成用 TypeScript，视图和对账函数用 SQL。两者必须对同一批样本（含全角、大小写、多个空白、制表符、中文）逐一比对结果相同，否则会出现"生成阶段能解析、视图里解析不到"。这是一条集成测试。

资料来源的类别：owner 的"只用一手来源"里，券商研报不是一手来源，所以资料来源不能借用快照的 `primary`。快照的 `SourceKind` 目前只有三个取值，是否够用要等本体来源仓库的结论（§13.4 的 S3）。结论出来之前，资料来源的 `kind` 一律取本地过渡值 `unclassified`，按第二期本地标识符体系的先例登记为本地词表取值；采集来源只能用快照里的三个取值。S3 有结论后，用一个小 PR 把资料来源逐条改成正式取值并删除过渡值。

### 5.2 表

**`source_kinds`**：来源类别词表，`code` 主键，另有本地列 `is_local`。行由生成脚本从快照 `SourceKind` 的取值生成（`primary`、`vendor`、`derived`），外加一个本地过渡值 `unclassified`（`is_local` 为真）。不在列上写 CHECK，用外键引用这张表；一致性测试断言 `is_local` 为假的行与快照的取值完全相同，`is_local` 为真的行恰为登记过的本地取值，且只有资料来源使用本地取值。

**`sources`**

| 列 | 对应快照 | 说明 |
|---|---|---|
| `id` uuid 主键 | 本地扩展 | 快照的标识是 `code`；内部引用用 uuid |
| `code` text 非空唯一 | `Source.code` | 采集来源取目录 id |
| `name_en` text 非空 | `Source.name` | |
| `name_zh` text | 本地扩展 | |
| `kind` text 非空，外键到 `source_kinds` | `Source.kind` | |
| `operator` text | `Source.operator` | 本期存运营方的公开名称文本。快照里它指向法人；解析为法人对象是后续工作，登记为"过渡期以文本存放" |
| `upstream_source_id` uuid，自引用外键 | `Source.upstream` | 例如聚合库的上游是原始发布机构 |
| `homepage` text | `Source.homepage` | |
| `ingested` boolean 非空 | 本地扩展 | 真：来自采集目录；假：来自资料来源清单 |

**`source_aliases`**：`alias` text 主键（已归一化）、`source_id` 非空外键。包含每个来源的 `code` 本身和它的全部别名。

三张表的行都由脚本 `scripts/provenance/gen-sources-sql.ts` 从两份清单生成 SQL，放进迁移；做法同第二期的 `scripts/ontology/gen-vocab-sql.ts`。清单变化时生成新的迁移（幂等的插入或更新），不手改库。集成测试断言库里的行与清单生成的结果完全相同。

### 5.3 权限

| 对象 | 匿名 | 登录用户 | 服务角色 |
|---|---|---|---|
| `sources`（基表） | 无 | 无 | 读 |
| `source_aliases` | 无 | 无 | 读 |
| `source_kinds` | 读 | 读 | 读 |
| 视图 `sources_public_v` | 读 | 读 | 读 |

`sources_public_v` 只含 `ingested = true` 的行，只有六列：`code`、`name_en`、`name_zh`、`kind`、`operator`、`homepage`。

与本体指挥会话的倾向（五个字段对所有来源公开）相比，这里更严两处，理由如下：

- 资料来源的行不对匿名和登录用户公开。研报许可表按许可逐项决定机构名称等元数据能否公开（`allows_public_metadata`），如果资料来源的名称经新视图一律可读，就绕开了那个决定。这些名称继续只经现有的、受许可约束的读取路径展示。
- `upstream_source_id` 不进公开视图。它暴露"我们经哪个聚合库取某机构的数据"，是否展示归产品线的出处展示决定。列为未决项（§14 的 Q4）。

别名表只给服务角色：别名字符串里有仅限管理员的供应商接口名。

受众、许可位置、凭据、限速、合同信息都不进这三张表。

### 5.4 不得成为第二条放行路径

能否对外展示某来源的数据，仍然只由 `src/lib/sources/audience.ts` 的 `mayServe()` 和现有两张许可表决定。任何读取路径不得用本期新表的字段判断能否展示。写成三条可执行的测试：

1. 静态：`src/lib/sources/audience.ts`、`src/lib/sources/route.ts` 不导入 `@/lib/provenance` 下的任何模块。
2. 静态：`src` 下除 `src/lib/provenance/**` 以外的文件不出现本期新表、新视图的名称（名单在测试里列明）。产品线以后要用，必须先改这条测试的名单，改动本身就是评审点。
3. 数据库：系统目录里没有任何行级策略的表达式、也没有本期以外的任何函数引用本期的新表和新视图。

### 5.5 对账

函数 `provenance_source_drift()`，只给服务角色，返回三类不一致：

| 类 | 含义 |
|---|---|
| `unresolved_text` | 某张数据表里出现的来源文本经别名表解析不到来源。给出表、列、文本、行数 |
| `audience_mismatch` | `source_audience` 的某一行解析不到来源，或它解析到的来源在代码目录里的受众与该行不同。前一半在库里查；后一半要对着代码目录比，由服务端的对账入口在应用层补上 |
| `catalogue_mismatch` | 库里的 `sources`、`source_aliases` 与随部署发布的清单摘要不同 |

运行时不静默丢弃：统一视图里解析不到来源的行照常返回，`source_id` 为空，`source_text` 保留原文（§6.3）。

对账结果的日常可见性：与第二期的对账一样写进新鲜度表并出现在同步任务的返回里。这一步改变现有定时任务的行为，放在开关 `PROVENANCE_DRIFT_CHECK` 之后，只有等于 `1` 才运行，默认关闭。本期交付对账函数、服务端入口和开关；把入口接进哪个定时任务要改其他线维护的文件，接入点由本体指挥会话与产品指挥会话商定后用一个单独的小 PR 完成，排在打开开关之前。

## 6. 证据契约与统一视图

### 6.1 十四张表的归类

| 表 | 归类 | 理由 |
|---|---|---|
| `macro_evidence_objects` | 证据：原件 | 按内容哈希保存的发布机构原始文件 |
| `macro_retrievals` | 证据：取数 | 每次取回原件的记录，一个原件可多次取回 |
| `vendor_evidence_objects` | 证据：原件 | 行业厂商接口的原始返回 |
| `vendor_retrievals` | 证据：取数 | 同宏观，另带请求模板版本 |
| `company_fact_evidence` | 证据：原件加定位 | 每个事实指向数据商接口存档里的一个位置 |
| `broker_report_documents` | 证据：原件 | 上传的研报文件 |
| `document_citations` | 证据：定位 | 指向披露文档里的一段，原件是所属文档 |
| `broker_report_snippets` | 证据：定位 | 指向研报里的一段，原件是所属研报文件 |
| `topic_version_evidence` | 引用 | 它不保存原件，保存的是对其他证据的引用；来源要经应用层解析引用才知道 |
| `broker_report_fields` | 抽取值 | 是从证据里读出的值，属于带出处的记录，不是证据本身 |
| `industry_fetch_events` | 任务事件 | 只记任务何时以何参数启动，不含原件或哈希；在 PROV 术语里是活动的一部分 |
| `research_s6_markets` | 用户私有资料 | 每个用户一行的快照，按用户隔离 |
| `research_source_documents` | 用户私有资料 | 用户自己收集的资料正文 |
| `research_source_versions` | 用户私有资料 | 上一张表的版本记录 |

前 8 张进统一视图。`topic_version_evidence` 进对应文件但不进视图，因为它的来源不能在 SQL 里得出。后 5 张只在对应文件里登记"是什么、为什么不算证据"。用户私有的表不进视图。

### 6.2 对应文件

两份文件，都是公开的：

- `Source` 是"一个类对一张表"，登记进第二期的 `src/lib/ontology/table-map.json`（PR #399 引入），格式不变。
- `Evidence` 落在八张形状不同的表上，可得时间和有效期也是跨表登记，第二期文件的格式（一个类一张表、列清单必须与表完全相同）装不下。它们登记进本期自己的 `src/lib/provenance/provenance-map.json`。这样也避免与第二期后续 PR 和概念入库一期同时改同一个文件。

`provenance-map.json` 里每个属性的对应是下面四种之一：

| 对应方式 | 含义 |
|---|---|
| `column` | 直接对应到本表的一列 |
| `via` | 经外键到另一张表的一列，写明路径 |
| `unimplemented`，原因类别 `absent_in_data` | 数据里本来就没有。不编造，不回填默认值 |
| `unimplemented`，原因类别 `not_mapped` | 数据里有，但本期没有接上。附一句说明 |

证据表上与 `Evidence` 无关的列不逐一登记：这些表各有自己的业务列，本文件只声明 `Evidence` 的属性从哪里来，不声明表的全部列。

各证据表的对应（实施时逐列核对，以对应文件为准）：

| 表 | `source` | `content_hash` | `retrieved_at` | `locator` | `media_type` | `storage_ref` | `adapter_version` |
|---|---|---|---|---|---|---|---|
| `macro_evidence_objects` | `adapter` 经别名 | `sha256` | 经 `macro_retrievals.fetched_at`，取最早一次 | 无（定位在观测行上） | `content_type` | `object_path` | 经取数行 |
| `macro_retrievals` | 经原件 | `sha256` | `fetched_at` | 无 | 经原件 | 经原件 | `tool_versions` |
| `vendor_evidence_objects` | `vendor` 经别名 | `sha256` | 经 `vendor_retrievals.fetched_at`，取最早一次 | 无 | 数据里没有 | `object_path` | 经取数行 |
| `vendor_retrievals` | 经原件 | `sha256` | `fetched_at` | 无 | 数据里没有 | 经原件 | `query_template_version` |
| `company_fact_evidence` | `source` 经别名 | `raw_hash` | `captured_at` | `json_pointer` | 数据里没有 | `snapshot_path` | 经事实的运行批次到 `ingest_batches.code_version` |
| `broker_report_documents` | 经许可行的来源 | `sha256` | `uploaded_at`（是上传时间，不是从发布方取回的时间，对应文件里写明） | 无 | 数据里没有 | `storage_path` | 数据里没有 |
| `document_citations` | 经所属文档 | 经所属文档 | 经所属文档 | `page_no`、字符区间、方框 | 经所属文档 | 经所属文档 | 数据里没有 |
| `broker_report_snippets` | 经所属研报文件 | 经所属研报文件 | 经所属研报文件 | `page`、字符区间 | 数据里没有 | 经所属研报文件 | 数据里没有 |

`document_citations` 所属文档表的列名在实施时核对（本规格未逐列查过，见 §15）。

### 6.3 统一视图 `evidence_unified_v`

八张表的并集，每张表一个分支，列名用快照属性名：

| 列 | 说明 |
|---|---|
| `evidence_table`、`evidence_key` | 来自哪张表、该表的主键（转成文本） |
| `grain` | `artifact`（原件）、`retrieval`（取数）、`locator`（定位） |
| `source_id`、`source_code` | 解析到的来源；解析不到为空 |
| `source_text` | 该表里的来源原文 |
| `content_hash`、`retrieved_at`、`locator`、`media_type`、`storage_ref`、`adapter_version` | 快照 `Evidence` 的属性；数据里没有的为空 |
| `activity_table`、`activity_key` | 取回它的那次取数或入库批次（§11） |
| `parent_table`、`parent_key` | 定位行所属的原件 |

权限与性质：

- `security_invoker = true`，只授权服务角色。它不绕过各表已有的行级策略：以服务角色读时本来就能读全部行；不授权给匿名和登录角色，所以不构成新的读取面。
- 视图里包含仅限管理员的来源的行。使用它的代码只能在服务端，且不得把结果直接返回给用户（§5.4 的测试 2 覆盖）。

预期用法只有三种，都必须带条件：

| 用法 | 条件 | 预期走的索引 |
|---|---|---|
| 按哈希找原件及其取数 | `content_hash = $1`，可再限定 `evidence_table` | 各表在哈希列上已有的主键或索引 |
| 按主键找一行 | `evidence_table = $1 and evidence_key = $2` | 各表主键 |
| 按来源和时间窗统计 | `source_code = $1 and retrieved_at >= $2 and retrieved_at < $3`，且限定 `evidence_table` | 各表在取数时间上的索引，实施时逐表确认，缺的在计划里单列 |

不带 `evidence_table` 或哈希条件的全视图扫描不是支持的用法。服务端读取模块只暴露这三个函数，不暴露任意查询；集成测试对前两种用法断言执行计划不含顺序扫描。本期预计不需要新建索引；如果第三种用法在某张表上缺时间索引，就把该表从第三种用法里排除并写明，而不是在大表上加索引。

## 7. 可得时间

### 7.1 约定

每条带出处的记录有三项信息：

| 项 | 取值 |
|---|---|
| 可得时间 | 一个时刻，或一个日期，或空 |
| 精度 | `instant`（时刻）或 `date`（只有日期） |
| 依据 | 见下表 |

| 依据 | 含义 |
|---|---|
| `published` | 发布方自己给出的发布时间 |
| `accepted` | 监管机构的受理时间 |
| `first_seen` | 我们第一次取到的时间。它是真实可得时间的上界 |
| `recorded` | 用户或系统自己写下这条记录的时间 |
| `unknown` | 不知道。此时可得时间必须为空 |

规则：

- 只有日期的不编造时刻，精度记为 `date`。
- 历史行只有在库里有真实的首次取数时间戳时才标 `first_seen`。只有 `updated_at` 这类会被覆盖的时间戳的，一律 `unknown`。
- 已有可得日期、但还没认定依据的行，状态是"未认定"：依据为空，日期原样保留。它不是 `unknown`，不清空日期。
- 今后新建的、带出处的表，直接带 `available_at`、`available_at_precision`、`available_at_basis` 三列。

依据的取值集合本应是快照里的词表。快照目前没有，所以本期用本地词表表 `availability_bases` 承载，按第二期本地标识符体系的先例登记为本地词表。来源仓库的词表到位后的切换步骤：引入新快照，生成脚本改为从快照读，一致性测试改为断言表里的行与快照词表相同，删除本地清单；整个过程表名和取值不变。见 §13.4。

### 7.2 表与视图

**`availability_bases`**：`code` 主键，五行。

**`availability_rules`**：把"哪张表、哪种来历的行"对应到依据和精度。行由对应文件生成。

| 列 | 说明 |
|---|---|
| `record_table` | 记录所在的表 |
| `discriminator` | 区分来历的取值，例如申报的来源代码；不需要区分时为 `*` |
| `basis` | 外键到 `availability_bases` |
| `precision` | `instant` 或 `date`，外键到一张两行的小词表 `availability_precisions`，不用 CHECK |
| `relayed_by_source_id` | 这个时间是经哪个来源转述的，外键到 `sources`；直接取自发布方时为空 |
| `time_path` | 说明性文字：时间取自哪一列或哪条路径 |

**视图 `availability_unified_v`**：只读，`security_invoker = true`，只给服务角色。列：`record_table`、`record_key`、`available_at`、`available_date`、`precision`、`basis`、`assessed`（是否已认定）、`relayed_by_source_code`（转述来源，没有为空）、`market`。

依据说的是"这个时间是什么性质"，转述渠道是另一个维度。数据商转述的公告日，依据是 `published`，同时记下转述来源。这样可以单独筛出"发布时间是转述的"行，也能在换成一手来源后对比差异。

### 7.3 本期接上的表

| 表 | 时间取自 | 精度 | 依据 |
|---|---|---|---|
| `macro_observations` | 本表 `available_at` | 时刻 | 本表 `availability_basis` 的取值原样对应（现在只有 `first_seen`）。该列不改名、不改取值 |
| `filings` | `accepted_at` 非空时取它；否则取 `available_date` | 时刻或日期 | 有 `accepted_at` 的为 `accepted`；其余按来源逐个认定 |
| `financial_facts` | 所属申报 | 同申报 | 同申报 |
| `industry_vendor_observations` | 经 `retrieval_id` 到 `vendor_retrievals.fetched_at` | 时刻 | `first_seen` |
| `broker_report_targets` | 所属研报的 `published_date` | 日期 | `published` |
| `index_memberships` | 本表 `available_at` | 时刻 | 实施时按第二期回填的认定方法确定；PR #399 合并后才加这条 |

`filings` 里没有 `accepted_at` 的行，依据必须按来源逐个认定，不由实施者自行决定。实施时产出一份清单：每个 `(source, origin)` 组合的行数，以及代码里 `available_date` 的赋值位置，交本体指挥会话定。认定之前这些行在视图里是"未认定"。预期的结论（读代码所得，待逐组确认）：美股为申报日，属 `published`；A 股为数据商转述的公告日，属 `published` 并记转述来源；港股为披露易的发布日。转述的记法已定（§14 的 Q3），各组的认定仍要等清单。

### 7.4 只登记、不接的表

| 表 | 处理 |
|---|---|
| 用户自己产生的 7 张表 | 对应文件里把 `available_at` 对应到各自的创建时间列，依据 `recorded`。不加列，不进视图 |
| `security_universe_memberships`、`stocks_universe` | 由第二期新表承接，本期不动 |
| `financial_history` | 休眠表，见 §9 |

### 7.5 回放时怎么解释

函数 `availability_usable(p_available_at, p_available_date, p_precision, p_basis, p_market, p_as_of)`：

- 精度为时刻：`p_available_at <= p_as_of` 时可用。
- 精度为日期：从该日期的次日零点（按市场所在时区）起可用。这比"当日收盘后可用"更保守，并且不需要一张收盘时刻表。
- 市场到时区的对应：本期用一张本地小表 `availability_market_timezones`（市场代码、IANA 时区名），行由本期的代码清单生成。第二期的 `exchanges` 表有 `timezone` 列（PR #399 分支 2026-12-14 的内容），但它可空、词表生成时没有填，而且记录上的市场代码到交易所是一对多，所以本期不依赖它。`exchanges.timezone` 填好之后是否改从那里取，登记为后续事项。市场为空或不在表里时，用全球最晚进入次日的固定偏移 `UTC-12`，保证不早于任何市场的次日零点。
- 依据为 `unknown` 或未认定：不可用。

任何基于这个函数的回放读取必须同时返回两个计数：因可得时间未知而排除的行数、因未认定而排除的行数。不允许静默排除；集成测试断言这两个计数存在且正确。

本期不改任何现有的回放路径（§14 的 Q5 已定）。现有的事实回放按"可得日期当日即可用"处理，与上面的规则不同。后果：

- 在把现有回放切到新规则之前，两套解释并存。
- 任何用 `availability_usable` 得到的新回放结果，不得与现有事实回放的结果直接比较或混用。同一个"截至某日"的问题，两套规则给出的可用事实集合可以不同，差别在可得日期当天。
- 用新规则的读取结果必须带一个规则标识 `availability-usable/1`，现有回放的结果没有这个标识。集成测试断言新读取函数的返回里有它。
- 把现有回放切到新规则会改变已登记的回放结果，是单独的一期，不在本期。

## 8. 有效期

| 表 | 处理 |
|---|---|
| `issuers`、`security_aliases`、`security_universe_memberships` | 第二期及其后续 |
| `watchlist_items`、`research_entities`、`research_entity_keys` | 用户侧，随"账户与组合"一期 |
| `industry_vendor_classifications`、`industry_vendor_memberships` | 数据是按运行整批快照存的。对应文件里把有效期登记为"由运行批次推出"。提供只读视图 `industry_vendor_observed_intervals_v`，把相邻批次里连续出现的同一条折成闭开区间。只给服务角色 |
| `industry_security_delistings` | 有 `delist_date` 和 `observed_at`，对应文件里登记：终点是退市日，起点未知 |

折叠视图给出的区间是**我们观察到的区间**，不是事实生效的区间：起点是我们第一次在批次里看到它的时间，终点是它第一次不再出现的批次时间。对应文件和视图的注释里写明这一点。起点不知道的沿用第二期做法：留空并记认定方法，不推断。

## 9. 自由文本的解析

### 9.1 加列（本期唯一给现有表加列的地方）

| 表 | 新列 | 指向 |
|---|---|---|
| `topic_source_licences` | `source_id` uuid 可空 | `sources` |
| `broker_report_licences` | `source_id` uuid 可空 | `sources` |
| `broker_report_licences` | `holder_institution_id` uuid 可空 | `research_institutions` |

原文列 `publisher`、`source_label`、`holder` 保留不动，它们是"原文如此"的记录。

加列的前提是实施时逐表核对：没有函数用整行输出这两张表，没有冻结夹具或哈希依赖它们的列集合。任一张核对不通过，该表改用旁表 `source_text_links(record_table, record_key, source_id, holder_institution_id)` 承载，原表不动。

### 9.2 解析规则

- 确定性：原文按 §5.1 的规则归一化后，精确命中 `source_aliases` 才写入 `source_id`；`holder` 归一化后精确命中 `research_institutions` 的名称或别名才写入 `holder_institution_id`。
- 不做模糊匹配，不由模型猜。
- 新行和改动行由触发器按同一规则填写；触发器只在这两张许可表上。一次性回填用同一个函数。
- 权限照第二期 PR #399 的做法：触发器函数用 `security definer`、`set search_path = ''`，并收回 `public`、`anon`、`authenticated`、`service_role` 的执行权限（触发器函数不需要任何角色能直接调用）；两个解析函数和回填函数同样是 `security definer`、空搜索路径，对匿名和登录角色不可执行，只给 `service_role`。集成测试对系统目录断言这些函数的执行权限，写法与第二期对函数权限的断言相同。用 `security definer` 的原因：写许可表的角色读不了只给服务角色的别名表。
- 命中不了的留空，并进待审清单。

### 9.3 待审清单

表 `source_resolution_queue`：`record_table`、`column_name`、`raw_text`、`normalized`、`row_count`、`first_seen_at`、`status`（`pending`、`resolved`、`rejected`）、`decided_note`。只给服务角色读写。

流程：

1. owner 或他指定的人看清单（本期没有界面，用运行手册里的只读查询）。
2. 确认某个文本对应某个来源后，在 `src/lib/provenance/reference-sources.ts` 里给该来源加一条别名，或新增一个资料来源。这是一个普通的 PR。
3. 合并后生成脚本产生新的迁移；迁移在库里执行后，回填函数重跑，清单里对应的行变为 `resolved`。
4. 确认某个文本不该解析（例如是自由说明而不是机构名）的，在清单里标 `rejected` 并写原因。

别名只经代码清单进库，不直接在库里写。这样每次解析都有评审记录。

### 9.4 休眠表

`financial_history` 和 `news_items` 登记为"待退役，不补列、不解析"。删除是 owner 的决定，本规格不安排删除步骤。

核实方法（2026-12-14，基线 `e3b4f497`）：

```
git grep -n -w financial_history -- . ':!src/lib/supabase/database.types.ts' ':!docs'
git grep -n -w news_items        -- . ':!src/lib/supabase/database.types.ts' ':!docs'
git grep -n watchlist_research_summaries -- src scripts
```

范围是仓库里全部受版本控制的文件（含 `src`、`scripts`、`supabase` 下的迁移与种子、工作流定义），排除生成的类型文件和文档。没有查的：生产库里实际存在的函数、视图、定时任务；仓库以外的脚本；生产库里这两张表有没有数据。

结果：

| 表 | 引用 |
|---|---|
| `financial_history` | 建表迁移 `20260515000000`；`supabase/seed.sql` 第 43 行的种子数据；`README.md` 第 120 行。`src`、`scripts` 里没有读写 |
| `news_items` | 建表迁移；迁移 `20260904090000` 给它加了 `source_key` 列和唯一索引，并在函数 `public.watchlist_research_summaries(text[])`（该迁移第 534 行起，第 562 行读本表）里读取它；该函数在 `src`、`scripts` 里没有调用方；`scripts/ci/migration-rehearsal.ts` 第 30、46 行插入并回读合成数据；`README.md` 第 123 行 |

待核实，不作为结论：迁移 `20260904090000` 的版本号在生产对应的是另一份迁移，仓库里这一份可能从未在生产执行，所以那个函数在生产可能不存在。`news_items` 是按用户隔离的表，如果生产里有用户自己的行，删除就是删用户数据，须 owner 本人同意。

## 10. 一致性检查与哈希闸门

### 10.1 与核心快照的一致性

`Source` 加进第二期的对应文件后，第二期已有的集成测试自动覆盖下面第 1、2、4 条。其余各条在本期新增的集成测试 `src/lib/provenance/conformance.integration.test.ts` 里，读两份对应文件、快照的 JSON Schema 和数据库系统目录。合起来断言：

1. `Source` 的每个属性对应到 `sources` 的一列，或在未实现清单里并附原因（第二期文件的既有格式）。
2. 快照里必填的属性（`Source.code`）对应的列非空。
3. `source_kinds` 里非本地的行与快照 `SourceKind` 的取值完全相同；本地的行恰为登记过的过渡值，且只被资料来源使用。
4. `sources` 上不属于对应关系的列都在本地扩展清单里（`id`、`name_zh`、`ingested`）。
5. `Evidence` 在八张证据表上的每个属性，对应方式是 §6.2 四种之一；`column` 和 `via` 指向的列在库里存在。
6. 统一视图的列名与快照 `Evidence` 的属性名一致（加上登记过的本地列）。
7. `availability_bases` 的行与本地清单相同；切换后与快照词表相同。
8. 未实现清单里每一条都有原因类别，且 `absent_in_data` 的条目没有对应的回填代码（静态检查：迁移里不出现对这些列的默认值更新）。

### 10.2 PROV 术语的一致性

对应文件里的 PROV 术语只是说明列。来源仓库日后在快照里声明正式映射后，以快照为准；届时加一条测试，对比对应文件里的说明列与快照的声明，不一致即失败。快照没有声明之前，这条测试登记为待启用。

### 10.3 哈希闸门

两类文件受字节哈希保护，本期新代码一律放在它们之外：

- `macro_regime@v2` 的公式闭包（文件清单见 `src/lib/judgments/methodologies/macro-regime.v2.test.ts`），其中包括 `src/lib/macro/db.ts`、`src/lib/facts/types.ts`、`src/lib/industry/types.ts`、`src/lib/judgments/origins.ts`、`src/lib/dq/raw-store.ts`、`src/lib/supabase/database.types.ts`。
- F6 冻结回放的配置哈希（`src/lib/facts/concepts.ts`、`units.ts`、`rules.ts`）。

本期的做法：

- 新代码全部在新目录 `src/lib/provenance/` 和 `scripts/provenance/`，闭包里的文件不导入它们。
- 新表、新视图用手写类型，不重新生成 `database.types.ts`。
- 不给宏观表、事实表、申报表加列（§2.5）。
- 每个 PR 都跑三个闸门测试：`macro-regime.v2.test.ts`、`macro/display-registry.hash.test.ts`、`judgments/formula-hash.test.ts`，以及 F6 冻结回放的集成测试。单跑 `formula-hash.test.ts` 发现不了闭包被动到。

## 11. 与 W3C PROV 的对齐

只在术语层对齐，不建存储。

| PROV 术语 | 本仓库里是什么 |
|---|---|
| 实体（Entity） | 证据原件；带出处的记录（观测、事实、指标值） |
| 活动（Activity） | 一次取数（`macro_retrievals`、`vendor_retrievals` 的一行）；一个入库批次（`ingest_batches` 的一行） |
| 主体（Agent） | 数据源（`sources` 的一行）；适配器加代码版本这个软件主体 |
| 取自（wasDerivedFrom） | 派生值对它的直接输入（如宏观观测的 `derived_from`） |
| 由…生成（wasGeneratedBy） | 记录对产生它的批次 |
| 使用（used） | 批次或取数对证据原件 |
| 归属（wasAttributedTo） | 证据原件对数据源 |

粒度三层：

1. 每条数值记录指向它的证据（已有的值级出处保持）。
2. 每个证据原件指向取回它的那次取数。
3. 每条派生值列出直接输入和算式版本。

导出脚本 `scripts/provenance/export-prov.ts`：输入一条记录的表和主键，输出一份 PROV-JSON，沿"值 → 证据 → 取数 → 数据源"走。性质：

- 纯只读；只在本地库和测试里跑；不做线上接口。
- 只用服务角色。输出里仅限管理员的来源照常带出，所以输出不对外。
- 验收：选一条宏观派生值和一条公司事实，导出后四个环节都走通。走不通的环节，就是对应文件里应当登记为未实现的地方；测试断言"走不通的环节"与对应文件的未实现清单一致。

## 12. 对现有读取路径的影响

- 本期不改任何现有的读取路径、接口响应、页面。新表和视图只被本期自己的服务端模块、对账函数和导出脚本读取。
- 唯一会改变运行行为的是把对账接进定时任务，在开关 `PROVENANCE_DRIFT_CHECK` 之后，默认关闭。
- `SourceDrawerPayload` 的字段与快照 `Evidence` 的对应已在"出处即产品"规格 §4.2 给出，本期不改该结构。

需要界面、因此本期不做的事（实施前先上统一设计画布，归属见 §13.3）：

| 事项 | 说明 |
|---|---|
| 待审清单的管理页 | 本期用运行手册里的只读查询代替 |
| 抽屉里展示来源的类别、运营方、上游 | 归产品线的出处展示；用 `sources_public_v` 前先改 §5.4 测试 2 的名单 |
| 可得时间的精度与依据在抽屉里的展示 | 同上 |
| 管理员的数据源总览页 | 数据源层调研里的 `/admin/sources`，不在本期 |

## 13. 上线、回滚与分工

### 13.1 上线步骤

每一步的前一步通过才做下一步。标"owner"的须 owner 本人在执行会话里同意。

| # | 步骤 | 谁 |
|---|---|---|
| 0 | 前置检查：生产库的迁移记录里已有 `20261222090000`（数据权利的受众迁移）。以生产实际迁移记录为准，不以 PR 合并为准。2026-12-14 本体指挥会话只读查到生产已执行的最大版本是 `20261220090000`，即当时尚未执行。没有它就停 | 执行会话查，owner 知情 |
| 1 | 第二期 PR #399 已合并，且其迁移已在生产执行（对应文件和一致性测试来自它；`index_memberships` 来自它） | owner（合并与迁移） |
| 2 | 合并本期各 PR（顺序见计划） | owner |
| 3 | 本机对生产规模数据演练迁移：只读导出的公开参考数据灌本地库，记录每个迁移的耗时和锁 | 执行会话 |
| 4 | 在生产执行本期迁移。只新建表、视图、函数，以及两张许可表上的可空列；不改现有策略 | owner |
| 5 | 以服务角色运行 `provenance_source_drift()`，结果应为空；不为空的逐条处理（加别名或登记） | 执行会话，结果报 owner |
| 6 | 运行回填函数填两张许可表的新列；把待审清单交 owner | 执行会话；owner 审清单 |
| 7 | 产出"未认定依据"的申报来源清单，交本体指挥会话定，定后以新迁移更新规则表 | 执行会话；本体指挥会话 |
| 8 | 把对账入口接进定时任务的小 PR 合并后，打开 `PROVENANCE_DRIFT_CHECK` | owner；接入点需产品指挥会话同意 |

迁移版本号段由本体指挥会话分配，避免三期抢号：

| 期 | 版本号段 |
|---|---|
| 第二期及其 PR 3–5 | `20261228……` |
| 财务概念入库 | `20261229……` |
| 本期 | `20261230……` |

本期各迁移在 `20261230` 段内按 PR 编号依次取整点。迁移锁文件 `supabase/migrations.lock.json` 的合并冲突按"后合并者重新生成锁"处理。

### 13.2 回滚

- 本期只新增对象。回滚就是关闭开关，再按相反顺序删除本期的视图、函数、表和两张许可表上的新列。每个迁移附带可重放的回退脚本，纳入现有的迁移演练（回退再重放）。
- 没有任何现有读取路径依赖新对象，所以回滚不影响线上。
- 两张许可表的新列被删除时，解析结果丢失，但原文列一直在，重新执行回填即可恢复。

### 13.3 分工

| 事项 | 归属 |
|---|---|
| 本规格与计划的实施 | 本体线的执行会话 |
| 合并、生产迁移、开关、审待审清单、决定是否删除休眠表 | owner 本人 |
| 认定申报可得日期的依据；§14 的 Q1–Q3、Q5 | 本体指挥会话（代答，owner 确认） |
| `source_audience` 将来是否改成视图；两份清单将来是否并回一份目录；`upstream` 是否公开；抽屉里是否展示新字段 | 需产品指挥会话同意 |
| 数据权利迁移在生产的执行（步骤 0 的前提） | 产品线，owner 同意 |
| 界面（§12 的四项） | 产品线，先上画布 |

### 13.4 需要来源仓库做的事

本仓库不改本体。下面是可以直接转给本体来源仓库会话的任务清单。每一项完成后重新生成核心快照，再按 `src/lib/ontology/SOURCE.md` 的步骤引入本仓库。

| # | 任务 | 完成标准 | 本仓库随后做什么 |
|---|---|---|---|
| S1 | 增加"可得时间依据"词表，取值 `published`、`accepted`、`first_seen`、`recorded`、`unknown`，每个取值带中英文说明；在 `HasProvenance` 上增加依据属性，取值范围是该词表。另请答复：是否需要一个"转述来源"属性（可得时间经哪个来源转述，指向 `Source`，直接取自发布方时为空）。本仓库已定依据词表不因转述而增加取值 | 快照的词表目录里有这份词表；类型和 JSON Schema 里有该属性；对"转述来源"有书面结论 | 生成脚本改为从快照读，删除本地清单（§7.1）；若建模了转述来源，把 `relayed_by_source_id` 从本地扩展改为对应到快照属性 |
| S2 | 在 `HasProvenance` 上增加可得时间精度（时刻、日期），或声明用两个属性分别承载时刻与日期 | 快照里有明确定义 | 对应文件把精度从本地扩展改为对应到快照属性 |
| S3 | 确认 `SourceKind` 的三个取值是否足够。专题出版方和研报机构这类资料来源该记成什么：券商研报不是一手来源，不能记 `primary`；它是否算 `derived`，还是需要新增取值（例如区分"研究机构的二手分析"和"编辑或用户提供的资料"）。并决定 `SourceKind` 以词表文件还是以枚举发布 | 有书面结论；若改动，快照更新 | 把资料来源从本地过渡值 `unclassified` 逐条改成正式取值，删除过渡值；以词表发布时，`source_kinds` 的生成改为读词表文件 |
| S4 | 在 `Source`、`Evidence`、`HasProvenance` 及相关属性上声明到 W3C PROV-O 的正式映射（哪个类是实体、活动、主体；四种关系各对应哪个属性） | 快照的类和属性带映射声明 | 启用 §10.2 的对比测试 |
| S5 | 说明 `Evidence` 是否区分原件、取数、定位三种粒度。本仓库的八张证据表落在三种粒度上，目前用本地列 `grain` 区分 | 有书面结论；若建模，快照更新 | 把 `grain` 从本地扩展改为对应到快照 |
| S6 | 说明"由运行批次推出的观察区间"在 `HasValidity` 里怎么表达（它不是事实生效区间） | 有书面结论 | 对应文件相应调整登记 |

阻塞关系：

- S3 阻塞"资料来源清单里 `kind` 的正式取值"。在它有结论之前，PR 1 里的资料来源一律用本地过渡值（清单第一版也可以为空），不得给任何资料来源写上快照里的三个取值。
- S1 会让本仓库在一段时间内有两处定义（本地词表与日后的快照词表），优先做。
- 其余各项不阻塞本期实施。

## 14. 未决问题

| # | 问题 | 本规格的默认 | 谁定 |
|---|---|---|---|
| Q1 | 证据表不加 `source_id` 列、改在视图里经别名解析（偏离问题 2 的答复） | 不加列。**已确认**（2026-12-14 复核）。附加要求：两个归一化实现逐一比对的测试（§5.1） | 本体指挥会话，待 owner 确认 |
| Q2 | 现有表不加可得时间两列、改用规则表和视图（偏离问题 3 的答复） | 不加列。**已确认** | 本体指挥会话，待 owner 确认 |
| Q3 | 数据商转述的公告日算 `published`，还是要新增一个依据取值 | **已定**：记为 `published`，不新增取值；另记转述来源（§7.2）。各 `(source, origin)` 组合的逐组认定仍等清单 | 本体指挥会话，待 owner 确认 |
| Q4 | `upstream` 是否对匿名公开 | 不公开 | 产品指挥会话 |
| Q5 | 现有事实回放是否切到 §7.5 的日期解释规则 | **已定**：本期不切。两套解释并存期间不得混用结果（§7.5）。何时切是后续一期 | 本体指挥会话；涉及已登记回放的重录须 owner |
| Q6 | `source_audience` 将来是否改成 `sources` 上的视图 | 不改 | 产品指挥会话 |
| Q7 | 两份代码清单将来是否并回一份目录 | 不并 | 产品指挥会话 |
| Q8 | `research_institutions` 是否并入法人表；`sources.operator` 何时解析为法人 | 本期不动 | 本体指挥会话，随主体主数据后续期 |
| Q9 | 两张休眠表是否删除 | 不删，只登记 | owner |

## 15. 风险、已核实与未核实

### 15.1 风险

| 风险 | 应对 |
|---|---|
| 别名表漏了某个线上实际出现的来源文本 | 对账函数报 `unresolved_text`；上线步骤 5 要求结果为空；视图不丢行 |
| 统一视图被当成通用查询入口，在大表上全扫 | 只授权服务角色；读取模块只暴露三种带条件的用法；执行计划测试 |
| 新表被用来判断能否展示，形成第二条放行路径 | §5.4 的三条测试 |
| 加列触发哈希闸门或改变整行输出 | 原则上不加列；两张许可表先核对，不通过改旁表；每个 PR 跑闸门测试 |
| 本地词表与日后的快照词表长期并存 | §7.1 的切换步骤；S1 优先 |
| 新旧两套可得日期解释并存，结果被混用 | 新读取结果带规则标识；§7.5 明文禁止混用；切换现有回放单列一期 |
| 资料来源被误标为一手来源 | 资料来源只能用本地过渡值，测试强制；正式取值等 S3 |
| 与第二期 PR 3–5、与概念入库一期同时改迁移锁和第二期的对应文件，产生合并冲突 | 计划里写明先后；本期只往第二期的对应文件里加一个类，其余登记在本期自己的文件里 |
| 资料来源清单在公开仓库里透露持有哪些机构的材料 | 清单只放公开名称；是否有不宜公开的机构名由 owner 在首个清单 PR 里过目 |
| 把"未认定"误当 `unknown` 处理，导致已有可得日期被清空 | 两种状态在视图里是两个不同的列值；约定里明确禁止清空；测试覆盖 |

### 15.2 已核实

- §2.1 的目录条数、`source_audience` 的结构与行数、判定函数的位置（读 `e3b4f497` 的文件）。
- §2.2、§2.3、§2.4 各表的列（读迁移里的建表语句和加列语句）。
- §2.5 的四条发现（检索闭包文件清单和迁移）。
- §9.4 的检索结果和行号。
- 快照里 `Source`、`Evidence`、`HasProvenance`、`HasValidity`、`Licence`、`Publisher` 的属性，`SourceKind` 的三个取值；快照的词表目录里没有来源类别和可得时间依据的词表文件。

### 15.3 未核实

- 没有连生产库。各表的行数、实际出现的来源文本种类、三列自由文本的取值种类都不知道。
- 宏观的行映射函数是否真的忽略多余的列（本期不依赖这一点，因为不给宏观表加列）。
- `document_citations` 所属文档表的名称和来源列；`broker_report_snippets` 到研报文件的外键路径。只读了这两张表自己的列。
- 八张证据表在哈希列、取数时间列上现有哪些索引。
- 两张许可表是否被整行输出的函数读取。
- `available_date` 在各来源下的确切来历（只读了注释和取数代码的一部分）。
- 差距清单是否穷尽了所有证据表。写本规格时没有检查，也不把它留作假定：计划任务 7 对数据库系统目录做一次清点（带哈希列或存放路径列的表），把清单外的表逐张列出并各给一句结论（已符合、应进视图、不是证据），结果写进运行手册并报本体指挥会话。清点如果发现应进视图的表，本期不擅自扩大范围，由本体指挥会话定。
- PR #399 合并时对应文件的最终格式；本规格按该分支 2026-12-14 的内容（每个类有 `table`、`slots`、`not_implemented`、`local_columns`、`legacy_columns`）写，合并前可能再变。
- "财务概念入库"一期的设计内容；它是否需要引用 `sources`。两期的交点由本体指挥会话在那一期的规格出来后核对。
- 迁移 `20260904090000` 在生产的实际情况（§9.4）。
