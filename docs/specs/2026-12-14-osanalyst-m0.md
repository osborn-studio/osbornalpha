# OSanalyst M0 · 组合账本事实与接入条件

基线为 Alpha `e3b4f497`，设计输入为组件方案 v4 `cce0fab`（第 5、6、8、9、10 节及审计、口径样例）。以下只核对仓库源码、迁移和合成算例。没有读取线上配置、实例、用户记录或消息。迁移描述期望状态，不能证明已部署。

**产品边界**　Alpha 的组合是手工记账的模拟盘，未接券商。OSanalyst 在 `/portfolio` 内提供评价，沿用 `trades → positions`。现存 [三层 ADR](../adr/2026-10-17-research-analyst-portfolio-boundary.md) 把组合称为实盘，并将规则模拟倾向放在 analyst 层。本契约对新增能力采用上述组合定位，保留原建议评分和等权视图用于对照。M1 切换前同步修订 ADR 和页面术语。M0 不切换写入、不新建平行账本。

- [portfolio-simulation-policy/1.0 与合成算例](2026-12-14-portfolio-simulation-policy.md)
- [合成飞书消息 dry-map v0](2026-12-14-osanalyst-message-v0.md)

## 1　组合与 S4 是否同库

**未确认。** 两条连接路径可以指向同一库，也可以独立配置。共同迁移和本地测试拓扑只能证明可共存。

| 路径 | 连接、表与权限证据 |
| --- | --- |
| 组合 | `src/lib/supabase/server.ts` 用 `NEXT_PUBLIC_SUPABASE_URL`、公开客户端配置和会话 cookie 创建 SSR client。`src/lib/portfolio/store.ts` 的 `requireUser` 调用 `auth.getUser()`，通过 PostgREST 分次访问 `public.decisions/trades/positions` 等。`src/lib/supabase/client.ts` 另提供浏览器客户端。 |
| S4 | `src/lib/research/runtime/config.ts` 从 `ALPHA_S4_DATABASE_URL` 构建独立 pg 配置。`src/lib/research/s4/db.ts` 的 `s4Pool` 要求显式启用且为 local 模式，限制 loopback、排除 Vercel。生产候选配置校验不代表放行。`src/lib/research/s4/auth.ts` 有本地 origin 和认证限制。`transaction` 使用单个 PoolClient，设事务内 JWT sub、取 owner 事务锁并校验 admin。 |
| 迁移 | 同在 `supabase/migrations/`（下文 SQL 文件均相对此目录）。`20260702090000_decision_layer.sql` 建组合表。`20260922090000_research_s4.sql` 建 `public.research_s4_{bindings,candidates,records,observation_state,outbox,integrity,requests}` 等，`s4_owner` 限 `alpha_s4_runtime` 与 `auth.uid()`。`scripts/s4/local-db.ts` 在一个临时库按序加载迁移。组合 Decision 和 S4 record 无共同业务主键。 |

未确认时按跨库处理。外部引用固定 `ref_type/id/owner/version/hash`，不得套用本地 FK、修改 S4 owner 或承诺原子撤权。每次使用前向权威端复核权限、完整性和版本，失败显示待核查，保留手工组合。展示缓存带 `as_of`、来源版本和复核状态，禁止进入权威结果、冻结报告的样本或分母，复核失败不能算零。只有同库接线经独立验收（同一事务连接内重验授权、FK 和版本锁）或专门跨库一致性协议通过后，才可另审 S4 自动执行与权威评价提交。

## 2　写入清单与 RLS

按 API、store 调用方、浏览器客户端、SQL/RPC、导入和脚本交叉查找。**现有两条应用成交路径没有共享一把锁。** 仅改 `createTrade` 会漏掉导入和表级权限。

| 入口与文件 | 实际动作及需收口处 |
| --- | --- |
| `src/components/portfolio/TradeForm.tsx` → `src/lib/hooks/usePortfolio.ts` → `POST /api/trades`（`src/app/api/trades/route.ts`） | `src/lib/portfolio/validate.ts` 解析后，`src/lib/portfolio/store.ts#createTrade` 按 user+ticker 读历史，用 `computePositions` 预检，insert 后调用 `recalcPositions`。最后尝试把关联的本用户 open decision 改为 executed，失败非致命。预检至写入有并发超卖窗口，后续失败可留下部分结果。 |
| `src/app/(app)/portfolio/positions/page.tsx` → `DELETE /api/trades/[id]`（`src/app/api/trades/[id]/route.ts`） | `deleteTrade` 验证移除后无超卖，再物理删除、重算。`recalcPositions` 重读历史，按 `user_id,ticker` upsert，最后一笔被删才删除持仓，平仓保留零数量行。无版本或事务。GET trades 列表上限 500，`src/app/api/portfolio/route.ts` 仅读持仓，均不能用于迁移计数。 |
| `integrations/feishu/feishu-formal-api.mjs` → `src/app/api/integrations/feishu/simulation/route.ts` → `20261213090000_feishu_simulation_ingestion.sql` | 既有可选 POST 通道检查开关、认证、预期 owner 和映射，以服务角色调用 `ingest_feishu_simulation`。写 recommendation 和回执，有 execution 时还写决策、成交，按时间、回执序号（空在前）、交易 ID 用 SQL numeric 重算持仓，拒绝混币和超卖。事务 advisory 锁按 owner+source 去重（异摘要冲突）及 owner+ticker 串行导入，手工路径不取该锁。回执引用不是版本链。不能据此推断现网开关。 |
| 决策及复盘 | `src/app/api/decisions/{route.ts,[id]/route.ts}` 创建及更新状态，`src/components/portfolio/DecisionForm.tsx`、`src/app/(app)/copilot/CopilotClient.tsx` 调 API，`src/lib/agent/tools.ts` 也调 `createDecision`。删除 decision 可由 FK 置空 trade 链接、级联删 review。`src/app/api/reviews/route.ts` → `src/lib/portfolio/review-store.ts` 写评分。`src/lib/portfolio/artifacts-store.ts` 接 `/api/artifacts`、Copilot 和 agent 的产物写入。 |
| 归属及建议 | `src/app/api/analyst/` 下 profiles、recommendations、withdraw、scores 调 `src/lib/analyst/{store,score-store}.ts`（列档案也会懒建 self）。`src/app/api/research/playbooks/[id]/register/route.ts` 建或复用档案并批量登记建议。`src/app/api/integrations/feishu/scores/refresh/route.ts` 也可更新评分及一次性填价。这些操作自身不写成交。 |
| 浏览器与其他导入 | 未见浏览器直接用 Supabase 改上述组合表，也未见通用 CSV/文件成交导入或手工成交 PATCH。持有会话的客户端若有表权限仍可直写。`integrations/feishu/feishu-formal-read.mjs` 读表，`demos/analyst-replay/server.mjs` 的同名 trades 路由写本地 SQLite。未来文件批次须预览、映射、确认、暂存对账后走统一命令。 |
| 脚本与测试 | `docs/demo/record/seed-demo.ts` 以服务权限按用户清理并直接插入交易、upsert 持仓和种入归属数据。`docs/demo/record/score-offline.ts` 写建议填价、评分及复盘。`scripts/ci/feishu-simulation-e2e.mjs`、`src/lib/portfolio/trade-currency.integration.test.ts` 有测试 SQL 直写。切换时隔离测试角色，禁止旧种子脚本接触业务库。另检查 `auth.users` 删除级联。 |

### 迁移定义的访问面

下表 `own` 策略均启用 RLS，省略 `TO` 即 **TO PUBLIC**。名称为 `<表名> own select/insert/update/delete`（每个动作一个策略）。谓词 `auth.uid() = user_id` 用于 SELECT/DELETE 的 USING、INSERT 的 WITH CHECK、UPDATE 的 USING（未另写 CHECK 时沿用）。这限制行归属，但有表授权时允许修改自有行，未限制到组合 API、账户或来源。PUBLIC 不表示匿名可读全部数据。

| 迁移及表 | 策略与附加限制 |
| --- | --- |
| `20260702090000_decision_layer.sql` 的 `trades, positions, decisions, decision_reviews, artifacts` | 全部 own SELECT、INSERT、**UPDATE、DELETE**。特别是可直接改成交和派生持仓，删除可以绕过重算。 |
| `20261017090000_analyst_scoring.sql` 的 `analyst_profiles, recommendations` | own SELECT、INSERT、UPDATE，无 DELETE。`20261017120000_recommendations_append_only.sql` 的 BEFORE UPDATE 触发器额外限制建议为一次撤回及一次成对填价，撤回后冻结。 |
| 同上评分迁移的 `recommendation_scores` | own SELECT、INSERT、UPDATE、DELETE。 |
| `20261213090000_feishu_simulation_ingestion.sql` 的 `feishu_simulation_receipts` 和导入 RPC | 回执启用 RLS，无普通用户策略。从 public、anon、authenticated 撤销表权限及函数执行，service_role 获回执 SELECT/INSERT、序列使用和 SECURITY INVOKER 函数执行。此路径必须单独停用或改造。 |

## 3　市场、币种和证券身份

手工交易自 [#376](https://github.com/osborn-studio/osbornalpha/pull/376) 按上市地推导。`src/lib/portfolio/validate.ts` 的 `requiredTicker` 去首尾空格并大写，`tradeCurrencyForTicker` 按下表识别，未知或传入不一致的币种字符串即拒绝。参见同目录 `validate.test.ts`、`trade-currency.integration.test.ts`。数据库两表仍是 text 默认 CNY，不能假定历史已修正。

| 手工 ticker 格式 | 市场 / 币种 |
| --- | --- |
| 六位数字 + .SH / .SZ / .BJ | A / CNY |
| 一至五位数字 + .HK | HK / HKD |
| 字母开头的字母数字串，可带 .A 或 .B，总长 ≤8 | US / USD |
| 三位数字再加一位数字或字母 + .T | JP / JPY |
| 六位数字 + .KS / .KQ | KR / KRW |
| 四至六位数字，可附一个字母 + .TW / .TWO | TW / TWD |

- `20260704090000_markets_jp_kr_tw.sql` 把 decisions 约束扩到六市场，但 `parseDecisionInput` 仍只接 A/HK/US。建议表、`src/lib/analyst/validate.ts` 和既有导入 RPC 也只覆盖 A/HK/US，对应 CNY/HKD/USD。建议另用 `src/lib/securities/ticker.ts` 规范化，如港股补足五位，手工路径不补零。上市地推断不能消除 B 股、人民币柜台等例外。
- `src/lib/portfolio/positions.ts` 只按 ticker 分组，按执行时间字符串及输入顺序重放，取末笔币种。持仓主键只有 `(user_id,ticker)`。同一裸码加不同后缀会分开，完全相同字符串即使指向不同市场也会合并，手工重算不会检查历史混币。反之 `7.HK` 和 `00007.HK` 可被拆开。`20260715130000_security_master_data.sql` 已有 `stocks_universe` 的 exchange/currency 及别名，成交无对应上市键。
- `src/lib/portfolio/pnl.ts` 的市值分桶按 `src/lib/utils.ts#classifyMarket` 只列三币，`portfolioSummary` 和 `src/lib/portfolio/store.ts#getPortfolio` 有跨币直接求和，缺价还可能跳过市值，不能作为 NAV。`src/lib/research/s4/decisions.ts` 和 `docs/handoffs/alpha-s6/market-policy-v2.json` 的观察限 XNYS/USD、SPY（ARCX）、5/20/60 个交易日，已核验拆股因子、无现金股息。其他记录保留手工展示，分列已选、可算、未成熟、缺证据、unsupported_market，不能把 US 全部视为 XNYS。

## 4　本金、现金和归属

- 组合迁移有 `price/quantity/fee/executed_at`，无账户本金、外部现金事件或资本完整性。`integrations/feishu/xlsx-report/model.py` 的固定名义本金只作报表敞口分母。`src/lib/analyst/book.ts` 基于建议与评分按等名义单位投影，不含现金、费用、汇率或 NAV。两者都不能回填本金。
- 已有 `trades.decision_id → decisions.recommendation_id → recommendations.analyst_id → analyst_profiles`。前两跳可空、单列 FK，第一跳手工交易解析只透传字符串，第二跳 `createDecision` 检查本人、未撤回、同 ticker/market。最后一跳是含 user_id 的复合 FK。`src/lib/analyst/report-store.ts` 会沿链按 owner 读关联成交。档案有 human/agent、self、归档。交易和持仓都没有直接 analyst 字段，也没有主归属、录入人和采纳人的版本化分离。研究侧 `20260926140000_research_analyst_identities.sql` 不能当成组合授权。

## 5　拟增量与切换条件

**M1a 单一账本。** 每个 owner 建 `portfolio_accounts` 的 `legacy_default`（manual），含 account_id、基币、模式、规则引用、revision 和 `write_state=active/frozen/read_only`。所有写入含导入及后续 worker 提交都锁账户、检查状态，冻结有审计。保留 trades ID 和决定关联，加 account、已核验上市级 security_id（含市场与币种身份）、version、origin（manual/imported/rule_generated）、actor、recorded_at、来源/政策/输入/快照引用、状态和幂等键。positions 改为 owner+account+security 唯一。保留 raw ticker/currency、resolved_by、evidence_ref 和置信状态，未知或冲突原样展示并待人工核查，禁止猜填。`trade_versions` 存不可变载荷、摘要、原因和操作者，改错/作废追加版本，当前持仓和交易数排除作废，另列作废数，冻结报告读原版本。

**事务。** Node 服务端以 `auth.getUser()` 验证会话，使用组合库非表主 `portfolio_app`（NOINHERIT、NOSUPERUSER、NOBYPASSRLS）。在[同一个 pg client](https://node-postgres.com/features/transactions) 上 BEGIN，用参数化 `set_config(..., true)` 设 `app.owner_id`、`app.actor_id`，两者只能取已验证用户。移除上述宽写策略和直写授权，浏览器 authenticated 仅按 `auth.uid() = user_id` SELECT。单独 TO portfolio_app 的 USING/WITH CHECK 要求 `user_id = nullif(current_setting('app.owner_id',true),'')::uuid` 且 actor=owner，缺失、非法、错误角色均拒绝。服务角色导入也必须迁移或停用，防止旧 RPC 绕行。

锁账户行 FOR UPDATE → 核权、检查冻结 → 同键同摘要返回原结果、异摘要冲突 → 校验 expected_revision → 以复合 FK 校验 owner/account 范围，按稳定顺序读取有效历史，用唯一 `computePositions` 数量成本算法预检 → 原子更新 trade、版本、持仓、revision、明确采纳的组合决定、审计、outbox → COMMIT。失败 ROLLBACK，释放连接，回滚失败弃连接。禁止分次 HTTP、连接池随机派发语句或会话锁。平台不满足则停切换，另审 RPC。先对齐手工和 SQL 重放的同时间排序、数值精度，再撤旧路径。

**M1b 归属。** 扩展现有档案和建议，增加身份核验证据、类型化来源引用和 attribution links，分开作者、采纳人、录入/确认人。旧交易无明确主归属则 null，每笔至多一位主归属，多引用只作证据。单主分析师账户才展示相应账户表现，混合来源只展示账户结果和逐建议观察。S4 卡片按配置、权限和市场独立降级。

**M2 以后。** `cash_events` 只存版本化初始本金和外部入出金。`capital_state=unknown/complete/conflict`，仅 complete 且行情完整可算 NAV、回撤。交易金额和费用只派生一次。另增 commands/jobs、冻结行情和 evaluation_results，结果绑定账户、事件版本范围、输入摘要、算法、政策与快照版本。行情计算放事务外，受限 worker 仅按已授权 job 取 scope，提交复核权限、撤回、revision、anchor、快照摘要及租约令牌，过期拒绝，结果、任务、版本和审计同提交。

**禁用范围。** M0 不启用新写入口、规则 worker、S4 自动执行或新增权威评价、真实飞书消息接入、历史批量导入、跨币 NAV、团队代操作。既有集成未调用或改配置。M1 不启用规则执行，团队授权与真实消息适配另审，已有本地认证不放宽。

### 部署、依赖与验收

- `package.json` 与 `package-lock.json` 已是 `>=22.19.0 <23`，与已装计算包 `^22.19.0 || >=24.0.0` 兼容。`.github/workflows/{ci,industry-release-audit,macro-source-integration}.yml` 三项 PR 检查及 `ledger-anchor.yml` 均用 `node-version-file: package.json`，无需重复改动。M0 本地以 22.19.0 干净安装和运行合成测试。范围不代表 CI 固定补丁版本。
- 现有 `file:vendor/dsh-trade-strategy-evaluator-0.3.0.tgz` 供 `src/lib/research/s6/store.ts` 等使用，0.2.0 留作 Replay。后续若新增组合接口，继续随源码固定独立版本 tarball、锁文件和 SHA-256，按 `scripts/s6/verify-engine.ts` 在 CI 验哈希、干净离线消费、黄金算例及旧 Replay。M0 无包变更，不从本地私有路径加载，不把单证券观察当组合净值引擎。
- 按 `docs/runbooks/macro-sync.md` 第 13 节，Vercel 未接 Git，README 关于自动部署的前提未成立。`vercel.json` 已有 Cron 路由，仓库有 pg 依赖及 S4 的单连接范例。[Node 函数](https://vercel.com/docs/functions/runtimes/node-js) 可承载短事务，须另验网络和连接预算。受[执行时限](https://vercel.com/docs/functions/limitations)约束，不依赖常驻进程或请求后 Promise。[Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) 仅唤醒有鉴权的限时批处理，允许重叠和重试，持久队列配租约、幂等与 fencing。确需长驻时另行评审运行环境。

### 待主人授权的实测清单

1. 仅在获准隔离测试环境，由管理员比对两端实例标识、库名、迁移历史和表可见性，只记录脱敏匹配结论。不可仅按主机名或同名库断言同库。核对实际 `pg_policies`、表/序列/函数授权、默认权限、角色继承与绕过、触发器、既有 RPC 和环境外脚本。
2. 在获准副本按上市地×原币种聚合交易、持仓、已解析/冲突/未知、同码多市场、可观察/不可观察及归属覆盖数。只取脱敏汇总，不导出逐笔行。检查旧数据同时间顺序、补录、精度差异和关联缺口。
3. 用合成 owner 对照浏览器和应用读集，验证跨 owner/account、伪造参数、错误角色、直接 DML 和旧 RPC 被拒。直连与目标 pooler 分别验证事务全程同一后端、SET LOCAL 和锁的作用域、提交/回滚后复用无残留、并发超卖、冻结竞争、丢回执、故障注入和原子回滚。另验 Vercel 测试环境的 Node 版本、TLS、连接峰值、超时及 Cron 重入。任何一项未满足均不切换。

### 迁移与回滚

先备份，在副本分批加可空字段、映射默认账户、保留可见历史与导入时间（不伪造已删除历史），影子重算后按原 ID、数量、金额、费用、币种、成本、盈亏和决定逐项对账。核清差异再暂停全部旧写，建立复合键、RLS 和约束，一次切换读写，最后收紧非空。不得先清空 positions 或双写。若失败，冻结账户、停入口和任务，保留所有新版本、审计及 outbox。未产生新语义数据时经对账可撤切换，已有新版本或多账户时只开兼容只读视图并前向修复。迁移前备份仅恢复到独立副本，对账补齐后续记录，禁止旧代码直接恢复写入。M0 本身仅文档与测试，可独立撤销。
