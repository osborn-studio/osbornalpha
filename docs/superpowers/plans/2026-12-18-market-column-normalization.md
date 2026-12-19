# 三列 market 的地区与状态分离计划

2026-12-18 · 仅代码盘点与提案。依据上游 `reports/osbornalpha-vocabulary-review.md`「市场、分类与场所」。本次不改产品逻辑、表结构或数据，未查询线上库。

三列回答的问题不同。披露看文件在哪个市场披露，证券看该次上市的场所，研究资料看内容覆盖哪些市场。同一发行人的三列可以不同。地区码以 `src/lib/ontology/core/vocab/market.json` 为准，`A` 已有 `CN` 别名，保留现有产品接口的 `A`。不定义 `other` 对应的地区。

## 现有读写与可推断分布

下列迁移名均相对 `supabase/migrations/`。约束只说明允许值，写入路径只说明可能来源。除标明的仓库样例外，无法据此推断行数、比例或历史行的真实含义。

### disclosure_documents.market

- `20261117090000_disclosure_documents.sql` 要求非空，限 `US/CN/HK/other`。`src/lib/documents/sync.ts` 的 `MARKET` 按 `edgar → US`、`cninfo → CN`、`hkexnews → HK` 生成，经 `insert_document_version` 落库。`upload.ts` 即使有发行人也固定填 `other`，走 `insert_upload_document`。两个函数都从 JSON 取地区，表约束没有绑定来源与地区。不能反推每条 `other` 都是上传，也不能判定上传必然不适用。
- `src/lib/documents/db.ts` 与 `pg-documents-db.ts` 读取版本、单条及批量文档，经 `documentFromRow` 还原。公开视图 `disclosure_documents_public` 暴露此列。`finish_document_extract` 和 `memory-documents-db.ts` 都要求来源为 `hkexnews` 且地区为 `HK` 才可能分配候选提取角色。改成可空后仍须默认不分配。
- `disclosure_documents_limited_update` 禁止就地更改地区。相同内容重传会去重，不能靠重传修复历史记录。

### research_entity_securities.market

- `20260926010000_research_entity_keys.sql` 要求非空，限 `A/HK/US/other`，MIC 可空且只验格式。`src/lib/research/entity-keys/store.ts` 的 `upsertEntityKeys` 校验证券市场等于公司 `home_market`，插入和更新均写入。入口有 `seed.ts` 和 `scope.ts`。`setup/companies.ts` 把缺失或无效的主市场归为 `other`，自填公司沿用主市场并置 MIC 为空。另有 `docs/demo/record/seed-demo.ts` 直接插入 A、US 演示行。
- `entity-keys/first-cohort.json` 的 `companies[].securities[]` 共 21 条，A 10、HK 2、US 9、other 0。全部 MIC 的来源为 `manual`，文件说明仍待核实。不能凭非空 MIC 批量确认为已解析。
- `listEntityKeys` 和 `versionInput` 会读此值并影响实体版本、fanout 和 Wiki 导出。`scripts/entity-keys/link-research-entities.ts` 调用 `src/lib/entities/link-research.ts`，用于代码标准化、市场冲突检查和股份类别判断。对 `other` 的代码推断只帮助找候选，回写的是 `ticker`。`src/app/api/research/playbooks/[id]/registration/route.ts` 和 `playbook-registration.ts` 只为 A/HK/US 预填有效主证券，已有不支持的主证券时不会回退到自由文本。

### research_source_documents.market

- `20260925230000_research_source_extension.sql` 新增可空列，限 `A/HK/US/other` 或 NULL，未回填旧行。非空行有按用户、市场和可用时间的部分索引。地区是可更新的补充字段，原文、哈希、首次可用时间及版本受保护。
- `src/app/api/research/sources/route.ts` 的 POST 交给 `src/lib/research/sources.ts` 的 `ingestSource` 校验，显式 `other` 合法，省略则写 NULL。`ingest/collectors/{cninfo,hkexnews,edgar}.ts` 分别传 A、HK、US，经 `shared.ts → write.ts → ingestSource` 写入，重复内容直接返回，不补地区。`diligence.ts`、`ingest/github-radar.ts`、`s4/import.ts` 和 `scripts/research-migrate-local.ts` 均有省略地区的路径。不能从 `other` 区分未知、跨市场或当前范围外。
- `rowToSource` 保留地区或 NULL，供详情、列表、按实体和 ID 查询，以及 `signals.ts`、`monitor.ts`、`fanout/run.ts` 传递。列表 API 按类型过滤，不依赖地区分流。`wiki/source-pack.ts` 单独读取公开行并把地区纳入导出包，调整值或结构会影响校验和下游兼容。

## 建议分五个 PR

第 2 至 4 个 PR 分别处理一张表，每次先扩展约束和读取能力，再切换写入。新写入用规范地区码，旧接口在边界转换 A 与 CN，历史 A 不做纯改名回填。旧读者无法处理多市场或新地区时继续走兼容投影，待切换后再收紧约束。

1. **确认口径和基线，无迁移。** 定义地区、状态和旧接口转换的测试样例。后续在获授权的只读环境分别按来源与地区、地区与 MIC 核验状态、来源类型与地区统计，单列 NULL、`other`、冲突数。只留汇总，按权限隔离，标记无法还原的记录。确认接口和导出消费方后再切换。
2. **披露文件，需迁移。** 先用兼容视图将历史 `other` 投影为 NULL 和 `unknown`。新增独立 `market_status`，允许地区为空，只有 `known` 可且必须带具体地区。明确无披露市场才记 `not_applicable`。同步升级两条写入函数、类型、公开视图和内存实现，兼容旧上传请求。历史原行保持不可变，保留原值供追溯。测试上传去重、公开范围、更新限制和 HK 提取角色。
3. **上市证券，需迁移。** 拆开主市场与上市地区的校验，允许空地区及 `unresolved` 状态。按有效期核实上市记录与场所，再查 `core/vocab/mic.json` 的地区。无证据、场所冲突或缺失时不自动确认，记录待核原因。保留旧值供复核，避免重复导入覆盖已确认结果。测试异地上市、手工 MIC、上市变更、代码冲突及未解析证券不自动注册。实体版本变更只用于新快照。
4. **研究资料，需迁移。** 未知直接用 NULL 无需改表。要存核心市场外的实际地区及跨市场范围，需要扩充检查约束并增加范围字段和按用户、文档关联的地区集合。单市场只写一个地区，跨市场单值留空并单独标记，已知成员去重保存。范围外但已知的地区保留真实码，词表暂缺时先保留原始依据待审。同步更新 API、导入、索引查询和 Wiki 导出版本，验证权限、去重、历史包可复现。
5. **核对和收口，需迁移。** 先部署兼容读，再切写，分批幂等处理可变字段。历史 `other` 缺证据时保留原值和待核记录，禁止猜测。披露只通过投影处理旧行。核对总量、各状态、跨市场成员及权限，确认旧写入已停后禁止新增 `other`，验证新约束。只追加迁移，演练空库和带历史数据升级。异常时暂停回填并切回兼容读写，保留新状态和旧值，不重写历史快照。

## industry_classifications.scheme 的 custom 来源

`20261105091000_issuers.sql` 首次允许 `custom`，`20261111090000_industry_research.sql` 加入 `sic` 时保留。`src/lib/supabase/database.types.ts` 和 `src/lib/judgments/contract.ts` 接受该值，判断对象按体系、版本、代码检查存在性。能定位的显式插入在 `src/lib/entities/issuers.integration.test.ts` 与 `src/lib/judgments/judgments-db.integration.test.ts`，均为测试数据。

当前 `src/lib/industry/types.ts` 的写入类型只含 `sw2021` 和 `sic`，`classifications.ts`、`sic.ts` 分别写这两类。未发现业务导入器生成 `custom`，也不能证明线上没有该值。产品需先核实各本地体系的维护者、唯一标识、版本及生效区间，再按体系和版本分别解析。不给 `custom` 设置通用别名。
