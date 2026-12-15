# 财务概念入库（本体第三期）设计规格

日期：2026-12-14（第 1 稿）
状态：代答通过，待 owner 确认（§4 的三项决定和各条修改意见由本体指挥会话按 owner 的授权代答；owner 可随时修改）
上游：`docs/superpowers/specs/2026-12-13-entity-master-rebuild-design.md`（本体第二期，下称"第二期规格"，其 §13"后续各期"把本期列为"概念入库"）、`docs/superpowers/specs/2026-11-04-data-foundation-2-disclosure-facts-design.md`（披露事实库与概念目录，下称"事实库规格"）、`docs/superpowers/specs/2026-12-08-evals-dq-loop-design.md`（评测与数据质量）、`docs/superpowers/specs/2026-12-13-data-rights-enforcement-design.md`（数据权利，下称"数据权利规格"）。这些规格落地的表、函数和文件在此视为既定事实，本规格只新增，不改它们的行为。

---

## 1. 背景

公司内部维护的金融本体把"数值是什么"分成两层：

1. **概念（`Concept`）**：披露文件里的规范财务报告概念，带报表、期间类型、计量形式。概念到外部分类标准元素或供应商字段的对应是另一个类 `ConceptMapping`，带优先级和匹配程度。
2. **度量（`Measurement.measure`）**：其他一切数值（派生指标、行业汇总、行情、打分）用一个度量代码标识。本体目前没有"度量定义"类。

披露事实（`ReportedFact`）必须引用概念；其他数值不得冒充概念。

本体对照本产品的结构后，指出 11 张表"同一财务概念在多个位置独立定义"。本期的任务是让概念和度量在数据库里各有一本目录，并登记每张表的每个度量列对应目录里的哪一条。

## 2. 现状（2026-12-14 核实，代码 `e3b4f497`）

### 2.1 概念只有一份目录，在代码里

- `src/lib/facts/concepts.ts` 的 `FACT_CONCEPTS` 有 35 个概念，每个带报表、期间类型、单位类别、us-gaap 元素的回退顺序、ifrs-full 元素、供应商字段。版本 `MAPPING_VERSION = 'facts-map/2'`。
- 本体快照的 `src/lib/ontology/core/vocab/concept.json` 是这份目录的拷贝，版本标签是 `facts-map/1`。逐项比较 35 个概念的报表、期间类型、单位类别、us-gaap 列表及顺序、ifrs-full 列表、供应商字段，**零差异**（比较方法见 §15）。
- 两个版本之间的实际变化在目录之外：`src/lib/facts/bank-revenue.ts` 对银行类发行人的 `revenue` 另取一组元素（§5.3）。这组带适用条件的映射快照里没有。
- 数据库里没有概念、度量或单位的目录表。`financial_facts.concept`、`financial_metrics.metric`、`issuer_events.concept` 只有长度检查。
- 快照的词表文件与快照的类不完全对齐：词表用 `unit_kind`（`money`、`per_share`、`shares`），类用 `data_type`（`monetary`、`per_share`、`pure`、`ratio`、`shares`）；词表没有 `balance`、`definition`；外部元素内嵌在概念行上，没有 `match`、`priority`。

`FACT_CONCEPTS` 的子集常量另有 8 处（港股事实检查、A 股金标、派生输入、行业汇总输入、估值种子、事件标题等），它们都只引用概念代码，不重新定义口径，本期不动。

### 2.2 十一张表的口径

"度量形态"一列：键列表示一列存度量代码、另一列存值；宽列表示每个度量一列。

| 表 | 度量形态 | 取值 | 来源 | 状态 |
|---|---|---|---|---|
| `financial_metrics` | 键列 `metric` 加 `basis` | 19 个代码，库里无取值约束，代码里由 `src/lib/facts/derive.ts` 的 `metricNames()` 生成 | 自算，公式在 `derive.ts`，文字说明在 `src/lib/company/metric-catalog.ts` | 在用 |
| `industry_metrics` | 键列 `metric` | CHECK 8 个：`revenue_sum`、`net_income_parent_sum`、`gross_margin`、`net_margin`、`roe`、`revenue_yoy`、`net_income_yoy`、`member_count` | 自算，对成分公司的事实和派生指标求和或求比，`src/lib/industry/aggregate.ts`、`aggregate-us.ts` | 在用 |
| `industry_vendor_observations` | 键列 `metric` 加 `unit`、`duration` | CHECK 12 个：`member_count`、`revenue_cum`、`revenue_ttm`、`net_income_parent_cum`、`net_income_parent_ttm`、`net_income_parent_yoy`、`net_assets`、`roe_avg`、`roe_ttm`、`gross_margin`、`gross_margin_ttm`、`ocf_to_revenue` | 供应商给的值，字段对应在 `src/lib/vendor/gildata/parse-financials.ts` | 在用，仅管理员可见 |
| `industry_official_valuations` | 键列 `metric` | CHECK 5 个：`pe`、`pb`、`total_mv`、`float_mv`、`close` | 供应商给的值 | 管线停用，无写入方 |
| `industry_valuations` | 键列 `metric` | CHECK 4 个：`pe_ttm`、`pe_static`、`pb`、`market_cap` | 设计为自算 | 管线停用，无应用代码写入 |
| `security_marks` | 宽列 | `close`、`total_share`、`free_share`，生成列 `market_cap` | 供应商给的值，市值自算 | 写入在用；读取方（估值准备）停用 |
| `broker_report_fields` | 键列 `field` | CHECK 18 个，如 `rating`、`target_price`、`wacc`、`terminal_growth` | 从研报提取的分析师口径 | 在用 |
| `recommendation_scores` | 宽列 | `forward_5d_pct`、`forward_20d_pct`、`forward_60d_pct`、`hit`、`score`、`calibration_bucket` 及价格列 | 自算，`src/lib/scoring/forward.ts` | 在用 |
| `decision_reviews` | 宽列 | 同上的远期收益与打分列 | 自算，同一套打分代码 | 在用 |
| `financial_history` | 宽列 | `revenue`、`net_income`、`roe`、`gross_margin`、`free_cash_flow` | 未记录 | 无读写方（§2.4） |
| `stock_signals` | 宽列 | `score`、`rank`、`triggers` | 未记录 | 无读写方（§2.4） |

结论：

- 真正用到报表概念的只有 `financial_metrics`、`industry_metrics`、`industry_vendor_observations`（和空置的 `financial_history`），而且它们存的是**派生度量或供应商度量**，不是披露概念。
- 其余是行情与估值、远期收益打分、研报提取字段、简报信号分，和报表概念没有直接关系。

### 2.3 同名不同口径

| 名称 | 出现处 | 差别 |
|---|---|---|
| `gross_margin` | `financial_metrics`、`industry_metrics`、`industry_vendor_observations`、`financial_history` | 公司级比率（美股用营业总收入，A 股用营业收入）；行业对成分求和后再求比，只有 12 个月口径；供应商给的是百分数、年初至今累计；最后一处口径未知 |
| `roe` | `financial_metrics`、`industry_metrics`、`industry_vendor_observations`（拆成 `roe_avg`、`roe_ttm`）、`financial_history` | 公司级是近四季归母净利润除以期初期末平均归母权益；行业是同一公式用于成分合计；供应商给百分数，口径由供应商定义；最后一处口径未知 |
| `revenue_yoy`、`net_income_yoy` | `financial_metrics`、`industry_metrics`；供应商有 `net_income_parent_yoy` | 行业用"可比成分集合"；供应商给百分数 |
| `pb` | `industry_official_valuations`、`industry_valuations` | 前者是供应商的值，后者设计为自算 |
| `close` | `industry_official_valuations`、`security_marks` | 前者是行业指数收盘，后者是证券收盘价 |

近义不同名的还有：`financial_history.free_cash_flow` 与 `fcf`；`security_marks.total_share` 与概念 `shares_outstanding`（前者含 A、H、B 股）；供应商的 `net_assets` 与概念 `equity_total` 或 `equity_parent`（未核实是哪一个）。逐项初判见附录 A。

### 2.4 两张无读写方的表

`financial_history` 和 `stock_signals` 没有任何读取方或写入方。核实命令（在仓库根目录执行）：

```bash
git grep -n -w financial_history -- . ':!docs' ':!src/lib/supabase/database.types.ts'
git grep -n -w stock_signals -- . ':!docs' ':!src/lib/supabase/database.types.ts'
```

检索范围：整个仓库，排除 `docs/` 和手工维护的类型文件；包含 `src/`、`scripts/`、`supabase/migrations/`（含其中的 SQL 函数、视图、触发器）、`supabase/seed.sql`、`vercel.json`（定时任务）、`.github/`。结果（`e3b4f497`）：

- `financial_history`：`README.md:120`；`supabase/migrations/20260515000000_initial_schema.sql` 的建表与读取策略（第 6、36–51 行）；`supabase/seed.sql:2`、`:43`（一条种子插入）。
- `stock_signals`：`README.md:122`；同一迁移的建表与策略（第 117–132 行）。

没有 SQL 函数、视图、定时任务、演练脚本或应用代码引用它们。生产库里这两张表的行数本规格没有查（§15）。

第二期规格 §10.2 计划在其 PR 5 给这两张表各加一个 `listing_id` 列。本规格只把它们登记为"待退役"，是否删除、何时删除由 owner 决定；与第二期 PR 5 的协调由指挥会话转告第二期会话。

## 3. 目标与非目标

### 3.1 目标

1. 概念目录入库：`concepts` 和 `concept_mappings` 两张表，由本体快照词表灌入，形状与本体的 `Concept`、`ConceptMapping` 一致。
2. 度量目录入库：`measures` 及其输入、命名空间，口径用结构化字段表达，使同名度量的差别成为可比较的字段。
3. 绑定登记：9 张表的每个度量列或键值对应到一条度量或概念目录。
4. 三方一致：快照词表、代码常量、库表三者不一致时测试失败，不自动以任何一方覆盖另一方。
5. 对账：一个 SQL 函数报告"表里出现了目录没有的取值"等不一致。
6. 读取切换：读名称、单位、格式的入口可以改读目录，开关默认关闭。
7. 度量之间、度量与概念之间的同义关系有地方登记，登记须带核对依据、核对人和日期。

### 3.2 非目标

- 不改、不删、不改名任何现有表、列、CHECK 约束、函数、触发器。现有表不加外键、触发器或列。
- 不动 `src/lib/facts/concepts.ts`、`units.ts`、`rules.ts`、`types.ts`、`classify.ts`、`derive.ts`、`json-numbers.ts`、`src/lib/supabase/database.types.ts`、`src/lib/industry/types.ts` 及其他哈希闸门内的文件（§10）。
- 不改任何页面和公开接口的行为。本期没有界面（§13）。
- 不把派生指标、行业、行情、研究度量并入概念目录。
- 不替未核对的口径做担保：同义关系本期只给初判（附录 A），不由迁移写入。
- 不给 `financial_facts.concept`、`financial_metrics.metric` 加外键。这留到后续一期，前置条件是对账连续为空，并且届时重新评估对事实层写入行为的影响、单独设计。
- 不做出处统一和数据源目录，那是本体第四期。
- 不新增概念。`concepts` 里不新增任何报表组为 `METRIC` 的行（§4 决定 3）。

## 4. 已定的三项决定

| # | 问题 | 取值 | 被否的方案 |
|---|---|---|---|
| 1 | 目录怎么分 | 两本目录加一张绑定表：概念目录（本体类）与度量目录（本地对象）分开，绑定表登记原字段到目录的对应；未经口径核对的同义关系一律不登记 | 单一目录把自有度量当成财务概念，同名不同口径只能靠改名；只在代码里加测试不建表，数据库无法约束和关联 |
| 2 | 对现有表做到哪一步 | 只登记、只对账 | 本期就给大表加外键：要对 166 万行和 44 万行的表加约束，并让事实层写入遇到目录外概念时直接失败，等于改了写入行为 |
| 3 | 度量目录在本体里没有对应的类 | 本期作为本地对象登记，同时请本体来源仓库补类（§14）；`METRIC` 报表组只用于披露文件里本身披露的比率或指标，派生指标一律进度量目录 | 等来源仓库补类再做：11 张表的重复定义本期完全不触及；把派生指标塞进 `concepts`：回到单一目录的问题 |

**为什么不沿用第二期的"触发器投影"**：第二期有一张旧的主数据表持续被写入，新表是它的投影，所以需要触发器保持同步。概念和度量目录是静态参考数据，没有可投影的旧表，内容只在迁移里变化。本期沿用的是第二期的另外两样：**一致性测试**（库表与快照相符）和**对账函数**（使用方与目录相符）。

## 5. 数据模型：概念目录

### 5.1 对象与表的对应

| 本体类 | 表 | 说明 |
|---|---|---|
| `Concept` | `concepts` | 新建 |
| `ConceptMapping` | `concept_mappings` | 新建 |
| 无（本地对象） | `measure_namespaces`、`measures`、`measure_inputs`、`measure_bindings`、`measure_relations` | 新建，见 §6 |
| 无（本地词表） | 六张小词表表 | 新建，见 §5.4 |

### 5.2 `concepts`

| 列 | 说明 |
|---|---|
| `code` | 主键，文本，1–64 字符。本体的 `Concept` 以代码为标识，没有 UUID |
| `name_zh`、`name_en` | 取自快照词表 |
| `statement` | CHECK，取值等于快照枚举 `FinancialStatement`：`BS`、`CF`、`DEI`、`IS`、`METRIC` |
| `period_type` | CHECK，取值等于 `PeriodType`：`duration`、`instant` |
| `data_type` | CHECK，取值等于 `ConceptDataType`：`monetary`、`per_share`、`pure`、`ratio`、`shares` |
| `balance` | CHECK，取值等于 `BalanceType`；可空。快照词表没有给出，本期全部为空，不编 |
| `definition` | 可空。本期全部为空，不编 |
| `notes` | 本地扩展：代码常量里的备注（如封面日期口径、银行口径、货币资金口径），原样保留 |
| `created_at`、`updated_at` | 本地扩展 |

灌库规则：

- 35 行由迁移从快照词表生成。词表的 `unit_kind` 到 `data_type` 的对应写死：`money→monetary`，`per_share→per_share`，`shares→shares`；出现其他取值时生成脚本报错，不猜。
- 报表组照抄词表，本期实际只出现 `IS`、`BS`、`CF`。

### 5.3 `concept_mappings`

一行是"某个概念在某个分类标准或供应商字段目录里对应的一个元素（或一组求和的元素）"。

| 列 | 说明 |
|---|---|
| `id` | UUID 主键 |
| `concept` | 外键指向 `concepts(code)` |
| `taxonomy` | CHECK，取值等于 `DisclosureTaxonomy`：`cas`、`ifrs-full`、`us-gaap`、`vendor` |
| `element` | 元素名或字段标识，非空。供应商字段写成 `接口.字段`；带 `dei:` 前缀的元素原样保留（§14 第 6 条） |
| `vendor` | 来源代码，`taxonomy = 'vendor'` 时必填，其余为空。取值是数据源目录的来源代码。本期存文本、不加外键；第四期建立来源表 `sources` 后，改为引用它是第四期之后的一个迁移 |
| `priority` | 同一概念、同一分类标准、同一适用条件内的回退顺序，从 1 起 |
| `match` | CHECK，取值等于 `MatchLevel`：`exact`、`close`、`narrow`、`broad`、`none`；可空 |
| `mapping_version` | 映射版本，如 `facts-map/2` |
| `derivation` | 本地扩展：`element`（直接取一个元素）或 `sum`（多个元素求和） |
| `components` | 本地扩展：文本数组，`derivation = 'sum'` 时列出各加项，否则为空 |
| `is_derived_value` | 本地扩展：布尔。为真表示按这一行得到的值是推算值，不是披露文件里的一个数 |
| `applies_key` | 本地扩展：适用条件的代码，普适时为空串 |
| `applies_when` | 本地扩展：jsonb，适用条件的结构化内容，普适时为空 |
| `match_basis` | 本地扩展：`match` 的认定依据，取值见下 |
| `served_publicly` | 本地扩展：是否对匿名和登录角色可读（§9） |
| `created_at`、`updated_at` | 本地扩展 |

唯一约束：`(concept, taxonomy, coalesce(vendor,''), element, applies_key)`。

**`match` 与 `match_basis` 的填法**（不替没核对过的映射担保）：

| 情形 | `match` | `match_basis` |
|---|---|---|
| 单元素映射，且是该概念在该分类标准下的第一顺位 | `exact` | `code_comment_equivalent_basis`：依据只是 `concepts.ts` 的注释"只有等价口径的别名共用一个概念"，没有逐个对照分类标准的定义 |
| 单元素映射，回退顺序第二位及以后 | `close` | `unverified_fallback`：是否真等价没有核对过 |
| 多元素求和（`derivation = 'sum'`） | 空 | `derived_sum` |
| 以后经人核对的 | 按核对结果 | `reviewed`。核对人、日期和依据写在改这一行的 PR 里（本期不产生这类行） |

`match_basis` 的取值是本地词表，用外键约束（§5.4）。

**适用条件**。`applies_when` 的结构：

```json
{ "market": "US", "issuer_kind": "bank", "sic_in": ["6021", "6022", "6029", "6035", "6036"] }
```

- `issuer_kind` 取 `bank` 或 `bank_holding`；`sic_in` 是行业代码集合。
- 测试导入 `src/lib/facts/bank-revenue.ts` 的导出（`bankKind`、`BANK_TAGS` 及三个元素常量），断言：对 `sic_in` 里的每个代码，`bankKind()` 返回与 `issuer_kind` 对应的类别；库里带条件的行的元素集合等于 `BANK_TAGS`。该文件不在两类哈希闸门内（§10），本期仍只读不改。
- 带条件的行优先于普适行：解析一个发行人的映射时，先取 `applies_when` 命中的行，再取普适行。这与代码注释"先应用按行业代码的覆盖，再走普通回退"一致。

**本期灌入的行**：

| 组 | 行数（按当前代码常量） | 登记 | 说明 |
|---|---|---|---|
| us-gaap 元素 | 每个概念按回退顺序各一行 | 来自快照 | 第一顺位 `exact`，其余 `close` |
| ifrs-full 元素 | 每个概念各一行 | 来自快照 | `exact`，依据同上 |
| 供应商字段，单字段 | 每个概念一行 | 来自快照 | `exact`，依据同上；`served_publicly = false` |
| 供应商字段，求和（`sga_expense` 的两个费用字段相加） | 1 行 | 来自快照 | `derivation = 'sum'`，`components` 两项，`match` 为空 |
| 银行营收，净额元素 | 每个适用类别一行 | 本地行 | `revenue ← us-gaap:RevenuesNetOfInterestExpense`，`applies_key` 为 `us_bank` 或 `us_bank_holding`，`derivation = 'element'` |
| 银行营收，推算 | 每个适用类别一行 | 本地行 | `revenue ← InterestIncomeExpenseNet + NoninterestIncome`，`derivation = 'sum'`，`is_derived_value = true`，优先级排在净额元素之后 |

推算行在目录里与直接取元素的行分开，`is_derived_value` 为真；按它写入的事实在 `financial_facts.source_concept` 里以 `derived:` 开头，两边可以互相核对。任何读取入口展示这类映射时，名称和说明里必须写明"推算"。

银行控股公司类别的完整适用条件（是否还要求申报了净利息收入）本规格没有逐行读取适配器代码核实（§15）。实施时以代码为准；若条件比"行业代码属于某集合"更多，`applies_when` 增加对应的结构化键，不写成文字。

### 5.4 取值集合怎么约束

一条规则，适用于本期全部七张表：

| 取值集合的来历 | 约束方式 | 一致性保证 |
|---|---|---|
| 来自快照枚举：`statement`、`period_type`、`data_type`、`balance`、`taxonomy`、`match`（含 `measure_relations.match`） | 列上的 CHECK | 测试断言 CHECK 的取值与快照枚举完全相同。这是第二期的既有做法 |
| 本地的、会随时间增补的词表 | 一张小词表表加外键，不用 CHECK | 测试断言词表表的行与代码里的数据定义相同。增补一个取值是插入一行的迁移，不改约束 |
| 本地的、结构性的取值 | 列上的 CHECK，逐个说明理由（见下） | 测试断言 CHECK 的取值与类型文件里的字面量联合相同 |

**用词表表加外键的六个**。每张表的列都是 `code`（主键）、`name_zh`、`name_en`、`description`，只对服务角色可读写：

| 词表表 | 被谁引用 | 本期的取值 |
|---|---|---|
| `mapping_match_bases` | `concept_mappings.match_basis` | `code_comment_equivalent_basis`、`unverified_fallback`、`derived_sum`、`reviewed` |
| `measure_origin_kinds` | `measures.origin_kind` | `own`、`vendor`、`extracted` |
| `measure_unit_kinds` | `measures.unit_kind` | `monetary`、`per_share`、`shares`、`ratio`、`count`、`price`、`multiple`、`score`、`text`、`date`、`unknown` |
| `measure_period_bases` | `measures.period_basis` | `single_quarter`、`ytd`、`ttm`、`annual`、`matches_input`、`instant`、`daily`、`forward_window`、`none`、`unknown` |
| `measure_formula_kinds` | `measures.formula_kind` | `ratio`、`sum`、`difference`、`growth`、`average_ratio`、`member_sum`、`member_ratio`、`count`、`passthrough`、`extracted`、`none`、`unknown` |
| `measure_input_roles` | `measure_inputs.role` | `numerator`、`denominator`、`addend`、`minuend`、`subtrahend`、`current`、`prior`、`average_component`、`member_value` |

`measure_namespaces`（§6.1）本来就是词表表，同此做法。三张带 `unknown` 的词表里，`unknown` 是保留取值，§6.2 的跨列约束引用它，不得删除。

**留 CHECK 的五个**，理由是每个取值都对应表上的另一条约束或代码里的一段分支，增补取值必然同时改结构或代码，放进词表表并不能让它"只加一行"：

| 列 | 取值 | 理由 |
|---|---|---|
| `concept_mappings.derivation` | `element`、`sum` | 取值决定 `components` 是否必填（同表的另一条 CHECK）；新增一种推导方式要同时新增承载它的列 |
| `measures.definition_status` | `specified`、`unknown` | 二值标记，取值决定"口径字段不得为 `unknown`"这条跨列约束是否生效 |
| `measures.status` | `active`、`disabled`、`retired` | 生命周期状态；对账函数按它分支（只检查 `active` 的度量是否有绑定） |
| `measure_bindings.binding_kind`、`measure_bindings.status` | `key_value`、`wide_column`、`concept_domain`；`active`、`disabled` | 每种形态在表上有各自的必填规则，在对账函数里有各自的检查逻辑；新增形态必须同时改这两处 |
| `measure_relations.status` | `confirmed`、`withdrawn` | 表里只允许经确认的关系，状态只表示是否撤回 |

## 6. 数据模型：度量目录（本地对象）

### 6.1 `measure_namespaces`

命名空间是一张小的本地词表，度量代码的前缀只能取自它。

| `code` | 含义 | 目录行是否公开（§9） |
|---|---|---|
| `company` | 公司级派生指标，由本库的事实按自有公式算出 | 是 |
| `industry` | 行业汇总，对成分公司求和或求比，自有公式 | 是 |
| `scoring` | 远期收益与方向打分，自有公式 | 是 |
| `market` | 行情与股本量值（收盘价、股本、市值）及由它们算出的估值倍数 | 否 |
| `broker_report` | 从研报提取的字段 | 否 |
| `vendor.gildata` | 该供应商给的行业财务度量 | 否 |
| `vendor.tushare` | 该供应商给的行业指数估值与行情度量 | 否 |

列：`code`（主键）、`name_zh`、`name_en`、`description`、`served_publicly`。新增一个命名空间是插入一行。

### 6.2 `measures`

一个度量代码一行。口径差异（如美股与 A 股用不同的营收概念）不拆成两行，放在 `measure_inputs` 的 `basis` 维度上（§6.3），与现有表"`metric` 加 `basis`"的键一致。

| 列 | 说明 |
|---|---|
| `code` | 主键，形如 `<命名空间>.<键>`，如 `company.gross_margin`、`industry.gross_margin`、`vendor.gildata.gross_margin` |
| `namespace` | 外键指向 `measure_namespaces(code)`；`code` 必须以它加点号开头（CHECK） |
| `key` | 命名空间内的键。通常等于原表里的键值或列名；同一命名空间内原名相同而主体不同的要区分开（§6.4 的说明） |
| `name_zh`、`name_en` | 名称。供应商度量的名称是本库自己的叫法，不抄供应商的字段名 |
| `description_zh`、`description_en` | 给人看的公式说明，可空。公司级派生指标取自现有的文字目录，供读取切换的一致性测试核对 |
| `origin_kind` | 来源：`own`（自算）、`vendor`（供应商给的值）、`extracted`（从文件提取的他人口径）。外键到词表表（§5.4） |
| `source` | 来源代码，`origin_kind = 'vendor'` 时必填。取值是数据源目录的来源代码，处理同 `concept_mappings.vendor` |
| `unit_kind` | 单位类别，外键到词表表（§5.4）：`monetary`、`per_share`、`shares`、`ratio`、`count`、`price`、`multiple`、`score`、`text`、`date`、`unknown` |
| `is_percent` | 是否以百分数存储（38.2 表示 38.2%）；比率类必填，其余为空。未知时 `unit_kind` 记 `unknown`，不猜 |
| `scale` | 存储值相对基本单位的倍数，文本十进制，如 `1`、`10000`（万元）；未知为空 |
| `period_basis` | 期间口径，外键到词表表（§5.4）：`single_quarter`、`ytd`、`ttm`、`annual`、`matches_input`（随输入期间）、`instant`、`daily`、`forward_window`、`none`、`unknown` |
| `formula_kind` | 公式形态，外键到词表表（§5.4）：`ratio`、`sum`、`difference`、`growth`、`average_ratio`、`member_sum`、`member_ratio`、`count`、`passthrough`（照录来源的值）、`extracted`、`none`、`unknown` |
| `formula_ref` | 公式所在的代码位置，`路径#符号`，如 `src/lib/facts/derive.ts#gross_margin`；自算度量必填 |
| `formula_version` | 公式版本，如 `facts-derive/1.0`；自算且有版本时填 |
| `definition_status` | `specified`（上述口径字段已按代码或来源文档填实）或 `unknown`（口径未知，如实标记） |
| `status` | `active`、`disabled`（管线停用）、`retired` |
| `served_publicly` | 是否对匿名和登录角色可读（§9） |
| `created_at`、`updated_at` | |

约束：`definition_status = 'specified'` 时 `unit_kind`、`period_basis`、`formula_kind` 都不得为 `unknown`；`origin_kind = 'own'` 时 `formula_ref` 非空。

口径不是一段自由文字：分子分母在 `measure_inputs` 里，期间口径、单位类别、是否百分数、来源各是一列。`gross_margin` 的四处、`roe` 的四处因此是四行可以逐列比较的记录（附录 A）。

### 6.3 `measure_inputs`

自算度量由哪些概念或度量算出。供应商度量没有输入行。

| 列 | 说明 |
|---|---|
| `id` | UUID 主键 |
| `measure` | 外键指向 `measures(code)` |
| `basis` | 口径代码，非空，默认空串。公司级取现有 `financial_metrics.basis` 的四个取值：`us_standard`、`cn_standard`、`cn_incl_intangibles`、`cn_incl_bonds`；行业汇总取 `cn`、`us` |
| `alternative` | 整数，默认 1。同一口径下有两种算法时区分，如美股毛利率"披露了毛利就用毛利，否则用营收减成本"是两个备选 |
| `role` | 输入在公式里的角色，外键到词表表（§5.4）：`numerator`、`denominator`、`addend`、`minuend`、`subtrahend`、`current`、`prior`、`average_component`、`member_value` |
| `input_concept` | 外键指向 `concepts(code)`，可空 |
| `input_measure` | 外键指向 `measures(code)`，可空 |
| `position` | 同一角色内的顺序 |

约束：`input_concept` 与 `input_measure` 恰有一个非空。

例：`company.gross_margin`

| basis | alternative | role | 输入 |
|---|---|---|---|
| `us_standard` | 1 | numerator | 概念 `gross_profit` |
| `us_standard` | 1 | denominator | 概念 `revenue` |
| `us_standard` | 2 | minuend | 概念 `revenue` |
| `us_standard` | 2 | subtrahend | 概念 `cost_of_revenue` |
| `us_standard` | 2 | denominator | 概念 `revenue` |
| `cn_standard` | 1 | minuend | 概念 `revenue_operating` |
| `cn_standard` | 1 | subtrahend | 概念 `cost_of_revenue` |
| `cn_standard` | 1 | denominator | 概念 `revenue_operating` |

### 6.4 `measure_bindings`

"哪张表的哪个列或哪个键值，对应目录里的哪一条"。

| 列 | 说明 |
|---|---|
| `id` | UUID 主键 |
| `table_name`、`column_name` | 现有表和列 |
| `binding_kind` | `key_value`（键列里的一个取值）、`wide_column`（这一列本身就是一个度量的值）、`concept_domain`（这一列的全部取值都必须是概念代码） |
| `key_value` | `binding_kind = 'key_value'` 时必填 |
| `basis_column` | 该表里存口径代码的列名，可空（`financial_metrics` 是 `basis`） |
| `measure` | 外键指向 `measures(code)`，可空 |
| `status` | `active` 或 `disabled`（表的管线停用） |
| `notes` | |

约束：`concept_domain` 的行 `measure` 为空，其余必填；唯一约束 `(table_name, column_name, coalesce(key_value,''))`。

**本期灌入的绑定**：

| 表 | 列 | 形态 | 行数 | 对应 | 状态 |
|---|---|---|---|---|---|
| `financial_facts` | `concept` | `concept_domain` | 1 | 概念目录 | active |
| `issuer_events` | `concept` | `concept_domain` | 1 | 概念目录（可空列） | active |
| `financial_metrics` | `metric` | `key_value` | 19 | `company.*` | active |
| `industry_metrics` | `metric` | `key_value` | 8 | `industry.*` | active |
| `industry_vendor_observations` | `metric` | `key_value` | 12 | `vendor.gildata.*` | active |
| `industry_official_valuations` | `metric` | `key_value` | 5 | `vendor.tushare.*` | disabled |
| `industry_valuations` | `metric` | `key_value` | 4 | `market.*` | disabled |
| `security_marks` | `close`、`total_share`、`free_share`、`market_cap` | `wide_column` | 4 | `market.*` | active |
| `broker_report_fields` | `field` | `key_value` | 18 | `broker_report.*` | active |
| `recommendation_scores` | 6 个打分列 | `wide_column` | 6 | `scoring.*` | active |
| `decision_reviews` | 同名 6 列 | `wide_column` | 6 | 同上 6 条 `scoring.*` | active |

说明：

- `market` 命名空间里证券级和行业级的量值是不同的度量：`security_marks` 的四列对应 `market.security_close`、`market.security_total_share`、`market.security_free_share`、`market.security_market_cap`；`industry_valuations` 的四个键值对应 `market.industry_pe_ttm`、`market.industry_pe_static`、`market.industry_pb`、`market.industry_market_cap`。
- `recommendation_scores` 与 `decision_reviews` 用同一套打分代码，所以绑定到同一组 `scoring.*` 度量。这不是同义关系的推断，是同一个公式。
- `recommendation_scores` 的价格列（`base_close`、`last_close` 及其日期）是行情引用，不是度量定义，不进绑定表。
- `broker_report_fields` 的 18 个字段里有机构、分析师、日期、标题等非数值字段，它们的 `unit_kind` 是 `text` 或 `date`。全部登记，使 CHECK 的取值集合与目录一一对应。
- `financial_history`、`stock_signals` 不进绑定表，登记为待退役（§8.2）。
- 远期收益打分、研报提取字段只登记绑定，不建同义关系。

### 6.5 `measure_relations`

度量与概念之间、度量与度量之间经核对后的同义或上下位关系。

| 列 | 说明 |
|---|---|
| `id` | UUID 主键 |
| `from_measure` | 外键指向 `measures(code)` |
| `to_concept`、`to_measure` | 恰有一个非空 |
| `match` | `exact`、`close`、`narrow`、`broad`、`none`。`none` 表示核对后确认不是同一口径 |
| `evidence` | 核对依据：对照了哪些代码位置或来源文档，结论的理由 |
| `reviewed_by` | 核对人 |
| `reviewed_on` | 核对日期 |
| `status` | `confirmed` 或 `withdrawn` |

约束：`evidence`、`reviewed_by`、`reviewed_on` 都非空。表里只有经确认的关系，没有"待核对"的行。

**本期迁移不写入任何关系行。** 附录 A 是初判。owner 或他指定的人确认后，用一个只含数据的迁移写入，核对人填确认者（§12 第 5 批）。

## 7. 对账

SQL 函数 `concept_catalogue_drift(p_scan_large boolean default false)` 返回不一致的行，每行有类别、键和细节：

| 类别 | 含义 | 需要扫大表 |
|---|---|---|
| `dangling_binding` | 绑定指向的表或列在库里不存在 | 否 |
| `check_mismatch` | 键列的 CHECK 取值集合与该列的 `key_value` 绑定集合不同（任一方向） | 否 |
| `unbound_measure` | `status = 'active'` 的度量没有任何绑定 | 否 |
| `unknown_source` | 目录里的来源代码不在 `source_audience` 里。第四期的 `sources`、`source_aliases` 合并后改为经别名表解析（§12 后续各期） | 否 |
| `unknown_key` | 没有 CHECK 的键列里出现了绑定之外的取值（`financial_metrics.metric`） | 是 |
| `unknown_basis` | `financial_metrics` 里出现了 `measure_inputs` 没有登记的（度量，口径）组合 | 是 |
| `unknown_concept` | `concept_domain` 的列里出现了概念目录之外的取值 | 是 |

- `p_scan_large = false` 时只查系统目录和几张小表，毫秒级，可以在测试和任意检查里调用。
- `p_scan_large = true` 时对 `financial_facts`（约 166 万行）、`financial_metrics`（约 44 万行）、`issuer_events`（约 20 万行）各做一次去重扫描。这两张大表现有的索引都以 `issuer_id` 开头，没有以概念或度量开头的索引，所以是全表顺序扫描。本期不为对账加索引。实施时在本地库用生产规模的数据量测量并记录耗时（§15）。
- 频率：大表扫描每天至多一次。本期交付一个服务端入口函数：它自己按新鲜度表里上次检查的时间判断，距上次不足 20 小时就跳过；由环境变量 `CONCEPT_CATALOGUE_DRIFT` 控制，取值 `off`（默认）或 `daily`。
- **挂接点不在本期的 PR 里。** 合适的挂接点是已有的数据质量汇总定时任务（`/api/cron/dq-digest`，现在每天一次），那是产品线（评测与数据质量）维护的任务。本期只交付函数、服务端入口和默认关闭的开关；把入口接到那个任务上、并在数据质量的数据集清单里登记本期的数据集，单列为一个小的"挂接 PR"，须产品指挥会话同意，排在打开开关之前（§12）。入口**不**挂在每个发行人的事实同步里，也不新增定时任务条目。
- 结果写入 `dq_freshness`，数据集名 `concept_catalogue.drift`；有不一致时状态为错误，细节里带各类别的计数。它不改写任何其他数据集的状态。
- 权限：函数只授予服务角色执行，匿名和登录角色不可执行；纳入与第二期相同的"函数执行权限"目录断言。

所有类别在正常情况下都应为空。对账只报告，不修复，不阻断任何写入。

## 8. 与本体快照的一致性

### 8.1 三方一致性测试

三方是：本体快照词表、代码常量、库表。方向固定：**`concepts`、`concept_mappings` 由快照词表灌入；`src/lib/facts/concepts.ts` 一字不动；三者不一致时测试失败，不自动以任何一方覆盖另一方。**

| 档 | 范围 | 断言 |
|---|---|---|
| 第一档：三方 | 35 个概念及其普适映射 | 快照词表、`FACT_CONCEPTS`、库表三者逐字段相同：概念代码集合、报表、期间类型、计量形式（经 §5.2 的固定对应）、各分类标准的元素及顺序、供应商字段及求和项 |
| 第二档：两方 | 带适用条件的映射（当前是银行营收） | 代码（`bank-revenue.ts` 的导出）与库表相同；这些行必须登记在本地行清单里（§8.3） |

第二档的行一旦出现在快照词表里，测试失败并提示"已被核心收录"，届时按 §8.3 的步骤切换，之后归入第一档。

版本标签单独一条断言：库表 `concept_mappings.mapping_version` 等于代码的 `MAPPING_VERSION`。快照词表的版本标签目前落后一个版本（§2.1），这一差异登记在本期对应文件的已知差异清单里（§8.2）并附原因，来源仓库更新后（§14 第 1 条）从清单删除；清单之外的版本差异使测试失败。

测试分两层：不需要数据库的单元测试比较快照词表、代码常量和迁移文件里由生成脚本产生的语句；数据库集成测试比较库表与快照。生成脚本 `scripts/ontology/gen-concept-sql.ts` 与第二期的词表生成脚本同一做法。

### 8.2 两份对应文件

第二期的对应文件 `src/lib/ontology/table-map.json` 的格式是"一个类对一张表"，三期都会碰它。为避免三期同时改同一个文件，本期只往里加两个类，其余登记在本期自己的文件里。第四期的做法相同（它只加一个类，其余进它自己的文件）。

**进 `table-map.json` 的**（格式不变，只在 `classes` 下加两项）：

- `Concept → concepts`、`ConceptMapping → concept_mappings`：属性与列的对应、未实现的属性及原因、本地扩展列。第二期一致性测试的六条断言（类与表存在、属性对应到列或登记为未实现、必填属性非空、枚举与 CHECK 相同、多余的列登记为本地扩展、词表行与快照相符）对这两张表同样适用。

**进本期自己的 `src/lib/ontology/catalogue/catalogue-map.json` 的**：

- `local_rows`：`concept_mappings` 里快照词表没有的行（当前是银行营收那一组），每行带键和先行登记的原因。
- `local_objects`：本体暂无对应类的五张度量表和六张本地词表表（§5.4）及原因。测试断言这些表存在、且快照里确实没有对应的类；来源仓库补了类之后（§14 第 3 条）测试失败并提示改为由快照灌入。
- `pending_retirement`：`financial_history`、`stock_signals`，附 §2.4 的核实日期和"是否删除由 owner 决定"。
- `known_differences`：当前只有一条（快照词表版本标签落后）。清单里的每一条在测试运行时必须仍然成立，差异消失后必须删除。

读这份文件的断言放在本期自己的测试文件里，不改第二期的一致性测试文件。

### 8.3 本地行的过渡（与第二期、第四期同一机制）

本体的词表会晚于产品代码。第二期遇到过一次（本产品自己的代码体系不在快照词表里，登记为本地体系），第四期也有一张本地词表。三期用同一种做法：

- 库表里不为"来自快照还是本地先行"单设一列。本地行只登记在对应文件的本地清单里。
- 一致性测试断言：清单之外的行与快照词表完全相同；清单里的行在库里存在、在快照词表里不存在（否则测试失败，提示"已被核心收录"）。

来源仓库收录后的切换步骤，与第四期规格写的一致：

1. 引入新快照，更新哈希锁。
2. 生成脚本改为从快照读这些行（不再从代码里的本地定义读）。
3. 一致性测试改为断言这些行与快照词表相同。
4. 从本地清单删除这些行。

整个过程表名和取值不变，不需要迁移。切换前第 2 条断言的后半句会失败，所以不会被遗漏。

第二期的 `local_schemes` 清单留在 `table-map.json` 里不动，本期不改它。

### 8.4 类型文件

`src/lib/supabase/database.types.ts` 是手工维护的，并且在已登记方法的公式哈希闭包里（任何字节改动都会触发闸门）。本期的新表**都不写进这个文件**，访问它们用独立的手写类型 `src/lib/ontology/catalogue/types.ts`，做法与 `source_audience` 相同。

这是一个已知限制：新表在共享类型文件里不可见，用到它们的代码必须经 `src/lib/ontology/catalogue/` 下的入口。以后如果要把它们写进共享类型文件，需要按判断框架的既有流程重新登记公式哈希，那是 owner 的决定，不在本期。

## 9. 数据权利

本期只新增**目录**（名称、口径、对应关系），不新增任何**取值**的读取路径。

### 9.1 取值

- 概念和度量的取值仍然只经现有的表和接口读取，受现有策略约束：事实按申报的来源受众过滤，派生指标要求全部输入事实都可读，行业数据取"来源受众"与"数据集许可"中更严的一个，供应商行业财务仅管理员可见。
- 目录不改变任何一条取值的受众。读取切换（§11）只换名称、单位、格式的来源，不换取值的来源，也不绕过任何判定。
- 派生度量取值的受众等于其全部输入中最严的一个。这是 `financial_metrics` 现行策略的做法，本规格把它写成规则：以后任何按目录计算新度量的代码都必须遵守。
- 按当前的来源受众，能对匿名公开取值的只有来源为美国证监会披露的事实及完全由它们算出的派生指标、标准行业分类下的美股行业汇总；A 股事实与其派生指标、供应商行业财务、行情与估值都不能对匿名公开。这由数据源目录决定，放开某一项是数据权利那条线上改目录的 PR，与本期无关。

### 9.2 目录本身

默认从严：只有下表标"是"的行对匿名和登录角色可读，其余只给服务角色。

| 表或行 | 匿名和登录可读 | 理由 |
|---|---|---|
| `concepts` 全部 | 是 | 自己的概念代码和名称，不含任何来源的受限内容 |
| `concept_mappings`，us-gaap 与 ifrs-full | 是 | 公开分类标准的元素名 |
| `concept_mappings`，供应商字段 | 否 | 供应商接口和字段名属于数据权利范围 |
| `measure_namespaces` | 只有标"是"的三行 | 另四行的代码或含义带供应商名或受限数据域 |
| `measures`，`company.*`、`industry.*`、`scoring.*` | 是 | 自有公式的名称和口径 |
| `measures`，`vendor.*` | 否 | 代码带供应商名，名称和口径来自供应商 |
| `measures`，`market.*` | 否 | 值来自受限来源；目录行本身不敏感，但目前没有公开读取方，从严 |
| `measures`，`broker_report.*` | 否 | 目前没有公开读取方，从严 |
| `measure_inputs` | 随所属度量 | 公开度量的公式输入可读 |
| `measure_bindings`、`measure_relations` | 否 | 内部登记 |

实现：各表开启行级安全；匿名和登录角色的读取策略以 `served_publicly` 为条件；写入只授予服务角色。测试用匿名、登录、服务三种角色各读一遍，断言可见行集合；另有一条断言保证 `served_publicly = true` 的度量其命名空间也是公开的、`origin_kind` 不是 `vendor`。

放开某一类目录行（如 `market.*`）是改 `served_publicly` 的一个迁移，须对照数据权利规格并由 owner 同意。

说明：供应商字段名在本仓库的源代码和本体快照里本来就能看到（仓库是公开的）。这里的从严针对的是产品接口对外提供什么，与仓库里有什么是两回事；仓库层面的处理属于数据权利那条线。其中一处值得单独提出：核心快照的 `vocab/concept.json` 里内嵌了供应商的接口名和字段名，它是否应留在公开分发的快照里，是本体来源仓库和数据权利线要回答的问题，本规格只提问（§14 第 9 条），不预设结论。

## 10. 哈希闸门

两类按字节计算哈希的闸门，本期的新代码全部放在它们之外：

| 闸门 | 覆盖的文件（与本期相关的） | 本期的做法 |
|---|---|---|
| 判断方法 `macro_regime@v2` 的公式闭包 | `src/lib/facts/types.ts`、`classify.ts`、`derive.ts`、`json-numbers.ts`、`src/lib/industry/types.ts`、`src/lib/industry/judgment-input.ts`、`src/lib/supabase/database.types.ts` 等 | 不改。新代码放在 `src/lib/ontology/catalogue/` 和 `scripts/ontology/`，闭包内的文件不得导入它们 |
| 评测 F6 冻结回放的配置哈希 | `src/lib/facts/concepts.ts`、`units.ts`、`rules.ts` | 不改。测试可以导入它们的导出做比较，导入不改变字节 |

实施计划的每个任务都把"不许改动的文件"写进给代码执行方的提示里，并在验收里跑三条闸门测试（`macro-regime.v2.test.ts`、`macro/display-registry.hash.test.ts`、`judgments/formula-hash.test.ts`）和 F6 的配置哈希测试。

读取切换涉及的现有文件（§11）都不在两类闸门内；实施时在动手前再核对一次闭包清单，若有文件在内，该入口本期不切换并在 PR 里说明。

## 11. 读取切换

环境变量 `CONCEPT_CATALOGUE_READ`，取值 `legacy`（默认）或 `catalogue`。入口模块 `src/lib/ontology/catalogue/read.ts` 从库里读目录并做进程内缓存；读不到或读取失败时回落到现有常量，不让页面或接口失败。缓存、回落和告警的规则见本节末尾。

本期切换三个只读"名称、单位、格式"的入口：

| 入口 | 现在读 | 切换后读 |
|---|---|---|
| 公司页指标说明（`src/lib/company/metric-catalog.ts` 的使用方：公司页的公式抽屉） | 代码里的文字目录 | `measures` 的名称、说明、单位类别及 `measure_inputs` |
| 行业页指标格式（`src/lib/industry/display.ts` 的使用方，调用点在行业页的四个模型文件里） | 代码里按度量写死的格式表 | 由 `measures` 的 `unit_kind`、`is_percent`、`formula_kind` 经一个固定函数得出格式：比率且非百分数存储的按百分比显示；`growth` 带正负号；金额按币种缩放；计数取整 |
| 事实接口的概念校验与名称（`src/app/api/facts/[ticker]` 对 `concepts` 参数的校验） | 代码常量 | `concepts` 表 |

格式不存进库里。库里存的是口径（单位类别、是否百分数、公式形态），显示格式由它们推出，这样目录不带界面细节。

两条路径的一致性测试对每个入口用同一批输入比较两条路径的输出，覆盖**名称、单位、格式**三样：公司级 19 个度量在两个市场的中英文名称、说明、单位类别、输入概念；行业 8 个度量在人民币和美元下对一组样例值的格式化结果逐字符相同；35 个概念代码的校验结果和上限数量相同，非法代码两边都拒绝。

**缓存。** 目录只随迁移变化，但迁移在生产库执行时不一定伴随重新部署，所以缓存带时限而不是缓存到进程结束：读取成功的结果在进程内缓存 10 分钟；读取失败不缓存失败本身，60 秒内不再重试，其间走回落。目录共几百行，一次读取是三条小查询。事实接口是公开接口的热路径：缓存命中时不增加任何库读取；缓存过期时由第一个请求去读，其他并发请求继续用旧缓存或回落，不排队等待。

**回落不得放宽校验。** 回落就是走旧路径：合法概念集合、数量上限、名称、格式都取自现有代码常量，结果与开关为 `legacy` 时逐项相同。测试模拟读取失败、读取超时、读到空表三种情形，对 35 个合法代码、非法代码、空串、超过上限的列表，断言返回与旧路径相同的状态码和响应体。新路径本身也不得比旧路径宽：三方一致性测试保证库表的概念集合等于代码常量，所以两条路径接受的代码相同。

**回落要让人知道。** 每次回落记一条日志。另外，回落作为一次失败的尝试记进新鲜度表（数据集 `concept_catalogue.read`），每个进程每 10 分钟至多记一次，写入是不等待结果的旁路调用，失败不影响请求。这个数据集的登记和对账的数据集一样，在"挂接 PR"里完成；在那之前只有日志，所以打开读开关也排在挂接 PR 之后。

打开开关是 owner 的步骤。两条路径并存到加外键的那一期。

其余读取点（约 8 处概念子集常量、供应商解析、研报字段清单、打分列）本期不动。

## 12. 交付分批

| PR | 内容 | 含迁移 | 线上行为 |
|---|---|---|---|
| 1 | `concepts`、`concept_mappings`、一张词表表、生成脚本、三方一致性测试、两份对应文件 | 是 | 无变化：新表没有读取方 |
| 2 | 五张度量表、五张词表表、命名空间与度量与输入与绑定的种子行、种子与代码常量和现有表 CHECK 的一致性测试 | 是 | 无变化 |
| 3 | 对账函数、服务端入口（按频率跳过、写新鲜度表）、默认 `off` 的开关。不含挂接 | 是（只新增函数） | 无变化：没有任何调用方 |
| 4 | 读取入口模块、三个入口的新路径、一致性测试（开关默认 `legacy`） | 否 | 无变化：默认走旧路径 |
| 5 | 经确认的同义关系（只含数据的迁移） | 是 | 无变化：关系表没有读取方 |
| 挂接 | 把对账入口接到数据质量汇总任务上；在数据质量的数据集清单里登记 `concept_catalogue.drift`、`concept_catalogue.read`。改的是产品线维护的文件，须产品指挥会话同意 | 否 | 无变化：两个开关都关闭时入口不执行、不写新鲜度表 |

每个 PR 可以单独合并和回滚。与第二期 PR 3–5、第四期的先后依赖写在实施计划里。

**迁移版本号段**（本体指挥会话分配）：第二期及其 PR 3–5 用 `20261228……`，本期用 `20261229……`，第四期用 `20261230……`。本期四个迁移依次为 `20261229090000_concept_catalogue.sql`、`20261229100000_measure_catalogue.sql`、`20261229110000_concept_catalogue_drift.sql`、`20261229120000_measure_relations_seed.sql`。三期都会改迁移锁文件 `supabase/migrations.lock.json`，冲突按"后合并者重新生成锁"处理。

### 需要 owner 本人或产品线同意的步骤

**须产品指挥会话同意**：挂接 PR 的内容（改数据质量汇总任务的路由和数据集清单）。它排在两个开关打开之前；合并仍须 owner 同意。

**须 owner 本人同意**（代答不覆盖，每一项在执行会话里单独征得同意）：

1. 每个 PR 合并进 `main`。
2. PR 1、PR 2、PR 3、PR 5 的迁移在生产库执行。
3. `CONCEPT_CATALOGUE_DRIFT` 设为 `daily`（挂接 PR 合并之后）。
4. `CONCEPT_CATALOGUE_READ` 设为 `catalogue`（挂接 PR 合并之后）。
5. 确认附录 A 的同义关系（确认后才有 PR 5）。
6. 放开任何一类目录行的公开读取（§9.2）。
7. `financial_history`、`stock_signals` 是否删除。
8. 本体来源仓库的合并（§14）。

### 后续各期

| 期 | 内容 |
|---|---|
| 约束 | 给 `financial_facts.concept`、`financial_metrics.metric` 等键列加外键。前置条件：对账连续为空；重新评估对事实层写入行为的影响并单独设计 |
| 度量投影 | 来源仓库补了度量定义类之后，本地度量表改为由快照灌入（按 §8.3 切换） |
| 其余读取点 | 概念子集常量、供应商解析、研报字段清单改读目录；随后删除代码里重复的清单 |
| 接上数据源目录 | 第四期的 `sources`、`source_aliases` 合并之后：`concept_mappings.vendor`、`measures.source` 改为引用来源表；对账的 `unknown_source` 改为经别名表解析。两件事放在同一个迁移里 |
| 目录管理界面 | 管理员查看目录、对账结果、登记同义关系。先上设计画布 |

## 13. 界面

本期没有界面改动。两处以后会有界面，届时先在设计画布上设计，本规格不设计：

- 管理端的"概念与度量目录"页：查看目录、绑定、对账结果。
- 同义关系的核对与登记。本期用 PR 完成登记（附录 A 加一个数据迁移）。

对账结果本期出现在现有的数据质量管理页的新鲜度列表里，是多一行数据集，不改页面。

## 14. 需要来源仓库做的事

以下是给本体来源仓库的任务清单，可直接转交（第 9 条是提问）。本会话不改来源仓库。每一条完成后重新生成快照，由本仓库按 `src/lib/ontology/SOURCE.md` 的步骤引入。

| # | 任务 | 完成标准 | 本仓库随后的动作 |
|---|---|---|---|
| 1 | 概念词表更新到映射版本 `facts-map/2` | 词表的版本标签为 `facts-map/2`；35 个概念内容不变 | 从 `known_differences` 删除版本差异一条 |
| 2 | 词表能表达"带适用条件的映射"和"多元素求和的映射"，并收录银行营收的两组映射 | 每条映射可带结构化的适用条件（行业代码集合、发行人类别）和求和项列表；推算得到的值有明确标记 | 按 §8.3 的四步把银行映射行从本地清单切到快照；`applies_when`、`components`、`is_derived_value` 若成为类的属性则从本地扩展列改为属性 |
| 3 | 增加"度量定义"类 | 至少有：代码、命名空间、来源（自算、供应商、提取）、单位类别、是否百分数、期间口径、公式形态、公式版本、输入（概念或度量，带角色和口径）；以及度量间关系（匹配程度、依据、核对人、日期） | 本地度量表改为由快照灌入，`local_objects` 清空 |
| 4 | 修订 `FinancialStatement` 枚举里 `METRIC` 的说明 | 写明它只用于披露文件里本身披露的比率或指标（发行人自己报的数）；派生指标属于度量，不属于概念 | 无 |
| 5 | 词表字段与类对齐 | 词表用 `data_type` 及其枚举取值，或类的文档写明 `unit_kind` 到 `data_type` 的对应；补 `balance`、`definition`（有可靠依据的才填，没有的留空） | 删除生成脚本里写死的对应 |
| 6 | `DisclosureTaxonomy` 是否增加 `dei` | 给出决定。现在带 `dei:` 前缀的元素记在 `us-gaap` 下 | 若增加，一个数据迁移改这一行的 `taxonomy` |
| 7 | 把"不同口径是不同概念"的关系显式化 | 概念之间可以登记关系，如 `revenue` 与 `revenue_operating`、`capex` 与 `capex_incl_intangibles`、`cash` 与 `monetary_funds` 的口径差别 | 无（本期不依赖） |
| 8 | 映射行按 `ConceptMapping` 的形状导出 | 快照里每条映射是一行，带 `match`、`priority`、`mapping_version`；`match` 的认定依据有地方记录 | `match_basis` 若成为类的属性则从本地扩展列改为属性 |
| 9 | 回答一个问题：公开分发的核心快照里，概念词表内嵌了供应商的接口名和字段名，这些内容是否应留在公开分发包里。需要来源仓库和数据权利线一起回答，本仓库不预设结论 | 有书面结论 | 若结论是移出：引入新快照后，供应商映射行改为本地行并登记在本地清单里，生成脚本改从代码常量取这些行；库表内容不变 |

九条都不阻塞本期任何 PR，本期按本地扩展先行。

## 15. 已核实与未核实

**已核实（2026-12-14，`e3b4f497`）**

- 快照词表与 `FACT_CONCEPTS` 的 35 个概念逐字段相同：用脚本导入两者，逐个比较报表、期间类型、单位类别、us-gaap 列表、ifrs-full 列表、供应商字段的序列化结果，零差异；代码版本 `facts-map/2`，词表版本 `facts-map/1`。
- 两个版本之间 `concepts.ts` 的差异（`git diff 757e44f7 e3b4f497 -- src/lib/facts/concepts.ts`）：版本号、营收与成本标签改由配对表生成（取值和顺序不变）、新增两个辅助函数。
- 银行营收覆盖在 `src/lib/facts/bank-revenue.ts`：行业代码集合、三个元素、推算值的 `derived:` 前缀。
- 两类哈希闸门的文件清单；`bank-revenue.ts`、`src/lib/company/metric-catalog.ts`、`src/lib/industry/display.ts` 不在清单内。
- §2.4 的检索结果。
- §2.2 各表的 CHECK 取值和键列形态（读迁移文件得出）；`financial_facts`、`financial_metrics` 没有以概念或度量开头的索引。
- `source_audience` 表和它的三个判定函数已在 `main` 上；`database.types.ts` 是手工维护的。
- 第二期 PR 2（#399）未合并；`table-map.json`、一致性测试、词表生成脚本都在那个分支上，`main` 上还没有。

**未核实**

- 银行控股公司类别的完整适用条件（§5.3）。实施 PR 1 时读适配器代码核实。
- 附录 A 标为"推测"的各行。
- 供应商行业营业收入对应营业总收入还是营业收入；供应商的 `net_assets` 对应归母权益还是权益合计；行业指数估值表里市值的单位。这些需要供应商的字段说明，本会话没有查。
- `financial_history`、`stock_signals` 在生产库里的行数。
- 生产库里 `financial_metrics.metric`、`financial_facts.concept` 是否已有目录之外的取值。对账函数第一次运行会回答；本规格假定没有。
- 大表去重扫描在生产规模下的耗时。PR 3 在本地库测量并写进运行手册。
- `main` 上 `20261221090000` 起的迁移还没有在生产库应用（第二期会话的记录）。本期迁移引用 `source_audience` 只在对账函数里，PR 3 上线前须确认该表已在生产库。
- 行业页格式表与"由口径推出格式"是否对 8 个度量全部逐字符相同。PR 4 的一致性测试回答；若某个度量推不出相同格式，该度量保留旧路径并在 PR 里说明，不为它往库里加界面字段。
- 行业页的格式化发生在页面的模型文件里，切换需要服务端把格式随数据下发。若这要改变公开接口的响应形状，这个入口本期不切换，留到后续期。

## 16. 风险

| 风险 | 影响 | 应对 |
|---|---|---|
| 目录与代码常量各自演进而漂移 | 目录失真 | 三方一致性测试在 CI 里失败；对账函数每日报告 |
| 有人为了让测试通过而改 `concepts.ts` | 触发 F6 闸门，需要 owner 重新批准冻结回放 | 规格写死方向（§8.1）；每个任务的提示里列出不许改动的文件；验收跑闸门测试 |
| 初判的同义关系被当成结论使用 | 混口径 | 关系表只接受带核对人和日期的行；迁移不写初判；附录 A 逐行标明依据的强弱 |
| 供应商字段名经目录接口泄露 | 违反数据权利 | 默认 `served_publicly = false`；三种角色的可见性测试 |
| 对账扫描拖慢生产库 | 影响读取 | 默认关闭；每天至多一次；不加索引、不持锁；先在本地测量 |
| 读取切换后名称或格式有细微差别 | 页面文字变化 | 一致性测试逐字符比较；读不到目录时回落到旧常量；开关可随时切回 |
| 本体来源仓库补类后形状与本地表不同 | 需要再迁移一次 | 本地表的列按"本体类可能需要的属性"取名（§14 第 3 条列出的就是本地表的列）；本地对象清单使切换不会被遗漏 |
| 第二期 PR 2 的评审改动了 `table-map.json` 的结构 | PR 1 需要跟着调整 | PR 1 在 #399 合并后才开始，以合并后的结构为准 |
| 三期同时改 `table-map.json` 和迁移锁文件 | 合并冲突 | 本期只往 `table-map.json` 加两个类，其余登记在自己的文件里；迁移按分配的号段；锁文件由后合并者重新生成 |

## 17. 回滚

本期所有新表都没有被任何现有表引用，现有表上没有新增任何东西。

| 层 | 回滚做法 |
|---|---|
| 读取入口 | `CONCEPT_CATALOGUE_READ=legacy` |
| 挂接 | 回退挂接 PR；两个开关关闭时它本来就不执行 |
| 对账 | `CONCEPT_CATALOGUE_DRIFT=off`；需要时删除函数和新鲜度表里的一行 |
| 同义关系 | 把行的状态改为 `withdrawn`，或删除该迁移写入的行 |
| 度量表 | 按依赖的反序删除五张度量表，再删五张词表表 |
| 概念表 | 删除 `concept_mappings`、`concepts`、`mapping_match_bases` |

每个迁移文件附一份回退 SQL，放在 `docs/runbooks/concept-catalogue.md`，在迁移演练里执行一次以证明可用。回滚不影响任何现有页面、接口或同步任务。

## 18. 测试与验收

| 项 | 方法 |
|---|---|
| 快照未被改动 | `npm run ontology:verify` |
| 三方一致 | §8.1 的两档断言和版本断言；反例：在测试事务里改一个概念的报表组，断言测试失败 |
| 库表与类一致 | 第二期一致性测试的六条断言对 `concepts`、`concept_mappings` 通过 |
| 适用条件与代码一致 | §5.3 的断言 |
| 度量种子与代码一致 | `company.*` 的键集合等于 `metricNames()` 两个市场的并集；名称、说明、输入、口径与文字目录相同；`industry.*` 的键集合等于行业表的 CHECK；`vendor.gildata.*` 等于供应商解析清单；研报字段等于字段 CHECK |
| 绑定完整 | 对账函数（不扫大表）在迁移后的本地库返回空 |
| 对账能发现问题 | 集成测试：往 `financial_metrics` 写一个目录外的度量代码，`unknown_key` 报出；删掉一条绑定，`check_mismatch` 报出 |
| 权限 | 匿名、登录、服务三种角色的可见行；对账函数的执行权限断言 |
| 取值集合的约束 | §5.4：快照枚举列的 CHECK 等于快照；六张词表表的行等于数据定义；留 CHECK 的五处等于类型文件；往词表表插一行后引用列即可使用新取值（证明增补不改约束） |
| 读取切换一致 | §11 的三组一致性测试；回落三种情形下结果与旧路径相同 |
| 闸门未触发 | 三条公式哈希测试和 F6 配置哈希测试通过 |
| 迁移可演练 | `npm run test:migrations` 通过，回退 SQL 执行成功 |
| 现有测试 | `npm run test:db` 和单元测试全部通过 |

上线后的验收（每一步须 owner 同意后执行）：迁移应用后 `concepts` 35 行；`concept_catalogue_drift(false)` 为空；首次 `concept_catalogue_drift(true)` 的结果逐类过目，不为空的类别先查清是目录缺行还是数据问题，再决定补目录还是修数据。

---

## 附录 A：同义关系初判

这是初判，不是登记。"依据"一列：**读代码**表示清点时读了所列文件的公式或定义得出；**推测**表示只凭名称或字段说明推断，没有可核对的依据。最终登记由 owner 或他指定的人确认。

### A.1 毛利率的四处

| 度量 | 分子 | 分母 | 期间口径 | 百分数存储 | 来源 | 口径状态 |
|---|---|---|---|---|---|---|
| `company.gross_margin`（美股口径） | 毛利，或营业总收入减营业成本 | 营业总收入（`revenue`） | 随输入期间 | 否 | 自算 | 已明确（读代码：`derive.ts`） |
| `company.gross_margin`（A 股口径） | 营业收入减营业成本 | 营业收入（`revenue_operating`） | 随输入期间 | 否 | 自算 | 已明确（读代码：`derive.ts`） |
| `industry.gross_margin` | 成分合计的营业收入减营业成本（A 股） | 成分合计的营业收入 | 12 个月 | 否 | 自算 | 已明确（读代码：`aggregate.ts`） |
| `vendor.gildata.gross_margin` | 供应商定义 | 供应商定义 | 年初至今 | 是 | 供应商 | 分子分母未知 |
| `financial_history.gross_margin` | 未知 | 未知 | 未知 | 未知 | 未知 | 未知，表待退役，不登记 |

初判：

| 关系 | 匹配 | 依据 |
|---|---|---|
| `industry.gross_margin` 对 `company.gross_margin`（A 股口径） | `broad`：同一公式用于成分合计，不是成分比率的平均 | 读代码 |
| `vendor.gildata.gross_margin` 对 `industry.gross_margin` | 不登记 | 推测。期间口径不同（年初至今对 12 个月），存储单位不同，分子分母未知 |
| `vendor.gildata.gross_margin_ttm` 对 `industry.gross_margin` | 待核对，可能 `close` | 推测。期间口径接近，需供应商的字段说明 |

### A.2 净资产收益率的四处

| 度量 | 分子 | 分母 | 期间口径 | 百分数存储 | 来源 | 口径状态 |
|---|---|---|---|---|---|---|
| `company.roe` | 近四季归母净利润 | 期初与期末归母权益的平均 | 近四季 | 否 | 自算 | 已明确（读代码：`derive.ts`） |
| `industry.roe` | 成分合计的近四季归母净利润 | 成分合计的期初期末平均归母权益 | 近四季 | 否 | 自算 | 已明确（读代码：`aggregate.ts`） |
| `vendor.gildata.roe_avg` | 供应商定义 | 供应商定义 | 年初至今 | 是 | 供应商 | 分子分母未知 |
| `vendor.gildata.roe_ttm` | 供应商定义 | 供应商定义 | 近四季 | 是 | 供应商 | 分子分母未知 |
| `financial_history.roe` | 未知 | 未知 | 未知 | 未知 | 未知 | 未知，表待退役，不登记 |

初判：

| 关系 | 匹配 | 依据 |
|---|---|---|
| `industry.roe` 对 `company.roe` | `broad` | 读代码 |
| `vendor.gildata.roe_ttm` 对 `industry.roe` | 待核对，可能 `close` | 推测 |
| `vendor.gildata.roe_avg` 对任何自算度量 | 不登记 | 推测。期间口径不同 |

### A.3 其他

| 关系 | 初判 | 依据 |
|---|---|---|
| `industry.revenue_sum` 对概念 `revenue` | `broad`：成分的营业总收入求和 | 读代码 |
| `industry.net_income_parent_sum` 对概念 `net_income_parent` | `broad` | 读代码 |
| `industry.revenue_yoy`、`industry.net_income_yoy` 对 `company.revenue_yoy`、`company.net_income_yoy` | `broad`，且成分集合是"可比集合"，不是同一公式的直接推广 | 读代码 |
| `industry.net_margin` 对 `company.net_margin` | `broad` | 读代码 |
| `company.fcf` 对 `financial_history.free_cash_flow` | 不登记，表待退役 | — |
| `company.ttm_revenue` 对 `vendor.gildata.revenue_ttm` | 待核对 | 推测。供应商的营收是营业总收入还是营业收入未知；存储单位是万元 |
| `vendor.gildata.revenue_cum`、`net_income_parent_cum` 对概念 `revenue`、`net_income_parent` 的年初至今值 | 待核对 | 推测，同上 |
| `vendor.gildata.net_income_parent_yoy` 对 `industry.net_income_yoy` | 待核对 | 推测。百分数存储，成分集合的定义未知 |
| `vendor.gildata.net_assets` 对概念 `equity_total` 或 `equity_parent` | 待核对 | 推测。不知道是哪一个 |
| `vendor.gildata.ocf_to_revenue` | 没有对应的自算度量 | 读代码（自算度量清单里没有） |
| `market.total_share`（`security_marks`）对概念 `shares_outstanding` | `none` 或 `broad`，待核对。前者含 A、H、B 股，来自行情供应商；后者是披露文件里的股数 | 读代码与估值准备文档 |
| `market.market_cap`（`security_marks`）对 `market.market_cap`（`industry_valuations` 的行业市值） | `broad`：行业市值设计为成分市值之和 | 读代码（管线停用，未运行过） |
| `vendor.tushare.total_mv` 对行业市值 | 待核对 | 推测。单位未知 |
| `vendor.tushare.pe` 对 `market.pe_ttm`、`market.pe_static` | 待核对。比较口径（近四季还是静态）尚待 owner 批准 | 读估值准备文档 |
| `vendor.tushare.pb` 对 `market.pb` | 待核对 | 推测 |
| `vendor.tushare.close`（行业指数收盘）对 `market.close`（证券收盘价） | `none`：主体不同 | 读代码 |
| 远期收益打分、研报提取字段 | 不建关系 | 范围决定 |

本附录为便于对照，`market.*` 沿用了原表里的名称；目录里的实际代码按 §6.4 区分证券级（`market.security_*`）和行业级（`market.industry_*`）。

### A.4 待取证清单

A.1–A.3 里标"待核对"或"推测"的各行，确认前需要下列材料。清单是给 owner 指定的人用的：每项写明要回答的问题、需要什么材料、答案决定哪条关系。本会话没有联系供应商，也没有查这些材料。

| # | 要回答的问题 | 需要的材料 | 决定什么 |
|---|---|---|---|
| E1 | 供应商行业毛利率（年初至今、近四季两个）的分子和分母各是什么：分母是营业总收入还是营业收入；分子是否扣除税金及附加；是成分合计后求比，还是成分比率的平均或中位数 | 供应商对这两个行业指标的字段说明或计算公式文档（数据字典里该指标的定义页）；一个行业一个报告期的样例值，用于与本库按成分合计的自算值比较 | `vendor.gildata.gross_margin`、`gross_margin_ttm` 对 `industry.gross_margin` 的匹配程度 |
| E2 | 供应商行业净资产收益率（平均、近四季两个）的分子分母：净利润是否为归母口径；净资产是归母还是含少数股东；"平均"指期初期末平均还是别的；整体法还是成分平均 | 同上：两个指标的定义页和一个样例 | `vendor.gildata.roe_avg`、`roe_ttm` 对 `industry.roe` 的匹配程度 |
| E3 | 供应商行业营业收入（累计、近四季）对应报表上的营业总收入还是营业收入；金融类成分怎么处理 | 该指标的定义页；一家成分公司的值与其报表两个科目的比较 | `vendor.gildata.revenue_cum`、`revenue_ttm` 对概念 `revenue` 还是 `revenue_operating`；对 `company.ttm_revenue` 的关系 |
| E4 | 供应商行业归母净利润同比的计算方式：同比的基数取上年同期的同一批成分还是当期成分的上年值；成分变动时怎么处理 | 该指标的定义页 | `vendor.gildata.net_income_parent_yoy` 对 `industry.net_income_yoy`（后者用可比成分集合） |
| E5 | 供应商行业净资产是归母权益合计还是权益合计 | 该指标的定义页；一个行业的值与成分两个科目合计的比较 | `vendor.gildata.net_assets` 对概念 `equity_parent` 还是 `equity_total` |
| E6 | 行业指数估值表里总市值、流通市值的单位（元、万元还是亿元），以及市值是成分合计还是指数公司公布的口径 | 该接口的字段说明；一个行业一个交易日的值与成分市值合计的比较 | `vendor.tushare.total_mv`、`float_mv` 的 `scale`；对行业市值的关系 |
| E7 | 行业指数市盈率是近四季口径、静态口径还是别的；亏损成分是否剔除；市净率的净资产口径 | 该接口的字段说明或指数公司的估值编制说明 | `vendor.tushare.pe` 对 `market.industry_pe_ttm` 或 `market.industry_pe_static`；`pb` 的关系。另需 owner 对比较口径的批准（估值准备文档里的待批项） |
| E8 | 行情供应商的总股本包含哪些股份类别（A、H、B），与披露文件里的股数差在哪里 | 该接口的字段说明；一家 A+H 公司同一日期的两个值 | `market.security_total_share` 对概念 `shares_outstanding` 是 `broad` 还是 `none` |

取证的边界：材料只用于在本库的关系表里写核对依据（引用文档名称、版本和日期），不把供应商文档的原文或截图放进本仓库。E1–E5 的供应商数据集目前仅管理员可见，样例值的比较在管理端或本地进行，不写进公开仓库。
