# 研究重建规格总览（2026-11-04）

总纲：`docs/research/chaosai-integration-2026-11-04/EXPERT_PLAYBOOK_AND_BRIEF.md` §5。所有规格设计在 Fable 5.1 上完成，每份都经 Codex CLI（gpt-6-astra，medium）多轮对抗审计，报告与处置表在 `docs/audits/2026-11-04-<slug>/`。实施阶段：代码由 Opus 5.5 子代理按计划逐任务完成，每个任务再经 Codex 审计。页面类规格的 GUI 与 UI flow 按 owner 规则先在 Claude Design 画布上设计（各规格末尾的"待设计清单"）。

| 规格 | 文件 | 稿次 | Codex 终审 | 审计目录 | 当前实施状态 / 下一步（2026-11-07） |
|---|---|---|---|---|---|
| 数据底座一（F1 发行人 + F5 质量设施） | `2026-11-04-data-foundation-design.md` | 已实施（§14 偏差） | 任务级审计 | — | PR #100 已合并 |
| 数据底座二（F2 披露事实库） | `2026-11-04-data-foundation-2-disclosure-facts-design.md` | 8 | 第八轮："ready for an implementation plan with owner decisions A/B/C pending" | `2026-11-04-data-foundation-2/`（01–15 + README） | PR #102、#104 已合并；生产记录见 #113 |
| 数据底座三（F1b 标识符 + F5 对账与日历新鲜度） | `2026-11-04-data-foundation-3-identifiers-and-reconciliation-design.md` | 6 | 第五轮（增量 + 落地代码核对）T1–T15、第六轮确认 U1–U3 均按规定修法落实 | `2026-11-04-data-foundation-3/`（01–07 + 03 处置） | PR #108 已合并；后续数据覆盖与人工核对见运行手册 |
| F3 披露文档管道 | `2026-11-04-document-pipeline-design.md` | 6 | 第五轮（增量 + 落地代码核对）"not ready"；R5-1–13 已按原方案实现 | `2026-11-04-document-pipeline/` | PR #114 已合并；公司来源抽屉集成 #118、RPC 迁移锁定 #126 |
| F4 判断层框架 | `2026-11-04-judgment-framework-design.md` | 5 | 第四轮 "not ready"；R01–R06 已按原方案实现，未复审 | `2026-11-04-judgment-framework/` | PR #117 已合并；宏观 v2 修复 #129、#132，许可 #131；生产注册与开关另行验收 |
| F6 评测与黄金集 | `2026-11-04-evals-and-gold-sets-design.md` | 6 | 第 6 稿已按计划 `2026-11-06-evals-and-gold-sets.md` 实施，见 §18.1 | `2026-11-04-evals-gold-sets/` | PR #106、#127、#137、#148、#157 已合并；#157 增加已审核 gold 的原子 integrity-lock 登记工具，不代替人工审核；#148 加强 gold 准入及校准证据结构校验，不认证来源真伪或人工准确性；extraction_gold / judgment_calibration 仍禁用，许可、人工 gold、概率方法／导出／阈值／runner 未闭环 |
| 行业研究 | `2026-11-04-industry-research-design.md` | 5 | 第四轮 "not ready"；U1–U6 已按原方案实现，未复审 | `2026-11-04-industry-research/` | PR #107、#123、#141、#147、#153、#154 已合并；#154 修正 SQL 1% 边界的除法舍入误判，既有 pairs 不回写；#147 仅禁用态 I-3 输入准备，#153 为独立日期入口回归；official / valuation 仍 deferred_i3；H／PB 与 SQL comparator 映射口径、授权、gold、发布激活和行业方法仍待闭环 |
| 公司研究与跟踪 | `2026-11-04-company-research-design.md` | 5 | 第四轮 "not ready"；#40/#57–#60 已按原方案实现，未复审 | `2026-11-04-company-research/` | PR #115、#118、#124、#140、#145、#149、#156 已合并；#156 可离线核对所给 EDGAR 字节与当前解析／映射的一致性，不认证来源或人工财务真值；#145 绑定请求 issuer 与 fact/run 来源，#149 为独立 HTTP 证据门回归；来源抽屉默认开，公司判断默认关；CN PDF 定位、issuer 方法、独立黄金集及运维验收仍待闭环 |
| 外资研报 | `2026-11-04-foreign-research-design.md` | 4 | 第四轮 "READY WITH P2 FIXES"；三条 P2 已实现 | `2026-11-04-foreign-research/` | 依赖 F3/F4；owner 决策 D1–D7；画布 |
| 宏观工作台（P1+P2） | `2026-11-04-macro-workbench-design.md` | 2 | 2026-11-06 增量轮 "not ready"（M1–M26 全部接受并落实） | `2026-11-06-macro-workbench/` | PR #109 已合并；P3/P4 经 #111、#112 接入；#119 生产事实验证，#128 性能优化，#130 入口改为 /macro |

美林时钟发布增量：#133 JSONB 查询修复、#134 manifest、#135 四象限与证据约束、#136 跨实例纯事实缓存已合并。最新上线状态及尚未达成的性能预算见 [上线闭环记录](../../audits/2026-11-07-launch-closeout/README.md)；仅事实页面验收不代表时钟上线，合并和本地测试也不代替生产登录态验证。

后续 #138 合并过期共享缓存的重建 promise，并让策略客户端／响应绕过浏览器 HTTP 缓存。#142–#158 全部已合并，代码基线为 `3f14ec4a075f8bc200681929e887ceff92892d5e`。#146 隔离策略客户端鉴权切换；#150 去掉持久化后的完整 manifest 回读；#155 将周期历史预处理降为每列一次，本地合成 CPU benchmark 不代表生产延迟。#154 修复 SQL 精确 1% 比较；#156 增加离线 EDGAR replay；#157 增加审核后 gold 完整性锁登记；#158 记录上一发布阶段。这些增量不启用 I-3、公司判断或 F6 禁用评测。逐 PR 范围及未完成任务见 [跨模块发布任务清单](../plans/2026-11-07-cross-module-integration.md#remaining-release-tasks)。

本轮 release158 回执为 `deployed=false`：`3f14ec4a` 的 CI 与 #154 生产迁移状态权威核对仍是发布门槛（是否需应用尚未知）；公开 HTTP 复查仍返回旧生产 `ab11d6e3`。此前 `ab11d6e3` 的 READY 部署和公开 HTTP 检查、`98e9a819` 的中美登录态核心流程、`dc47ba2e` 的性能样本均仅属于各自旧部署。生产证据按精确部署 SHA 记录在 [发布记录](../../audits/2026-11-07-launch-closeout/README.md)。不能把旧登录态验收或 #155 本地 CPU benchmark 作为本轮生产验收；用户审美、完整生产移动端／退出登录／账号切换、原始下载及新性能样本仍需独立证据。

上表审计栏保留设计阶段历史结论，不代表当前代码仍未实施。合并不等于生产启用；生产证据以部署记录和登录态验收为准。

实施顺序（总纲）：计划二 → 计划三 → F3 → F4 → F6 → 行业 → 公司 → 外资研报；宏观工作台在 F4 后对齐。

约定："已按 Codex 原方案实现，未复审"表示该稿把审计报告中带具体修法的条目逐字落实，但没有再跑一轮；写实施计划前各做一轮增量审计（提示词限定"新引入缺陷 + 终审结论"）。

追加（2026-11-07）：宏观工作台 P3+P4（传导、历史、复盘、解读）`2026-11-07-macro-workbench-p3-p4-design.md` 第 3 稿；Codex 第二轮 "not ready"，N1–N14 已按 Codex 原方案实现、未复审（两轮上限），审计 `docs/audits/2026-11-07-macro-p3-p4/`；计划 `2026-11-07-macro-workbench-p3-p4.md`；画布 https://claude.ai/artifact/2s8t4QpQGAGCXWZNfQ2TUW；依赖 P1+P2 与 F4（WP-S6 接线）。

追加（2026-11-16）：专题研究（`/intel/topics`）`2026-11-16-topic-research-design.md` 第 1 稿——版本化证据档案、`EvidenceRef` 契约（`evidence-ref/1`）、复用宏观 P4 机制的模型摘要、私有论点到公开专题的显式晋升通道。无外部审计（owner 2026-11-16 取消独立审计步骤），指挥会话自审一轮，修订 S1–S6 见 `docs/audits/2026-11-16-topic-research/README.md`。状态：待 owner 评审（D1–D13，均有默认值）；未写计划、未实施。约 35 个任务（T0 底座 20、T1 摘要 7、T2 晋升与条目 5、T3 外部依赖 2、T4 Copilot 1）。

| 规格 | 文件 | 稿次 | 审阅 | 审计目录 | 状态 / 下一步 |
|---|---|---|---|---|---|
| 专题研究 | `2026-11-16-topic-research-design.md` | 1 | 自审一轮（无 Codex / mmx） | `2026-11-16-topic-research/` | owner 决策 D1–D13 → Claude Design 画布（规格 §17）→ 实施计划 |
| 定位收口 | [2026-12-08-positioning-consolidation-design.md](2026-12-08-positioning-consolidation-design.md) | — | — | — | 第一期已分四个 PR 实施；第二期（助理引用约定）未启动 |

建议顺序与依赖：专题研究排在公司研究之后；T0 只依赖 main 上已有模块（宏观、行业、公司事实、F3、F4），可先于外资研报开工；T1 需要重构宏观 P4 解读代码（与宏观会话排期）并新增用量特性迁移；T3 等外资研报合并，以及行业聚合在生产发布后做端到端验收；对外打开目录前须完成 D7（FRED 条款）与许可确认记录，摘要对外前须完成 D11。

不推进（owner 决策，2026-11-16）：竞争分析（`/competition`）、模拟组合（`/monitor` 内的模型组合）、行业数据（`/industry-data` 八组 AI 生态数据）、他山之石（`/benchmark` 播客与访谈）。这四个板块不写规格、不写计划；专题研究规格不依赖它们（其 §1.2）。
