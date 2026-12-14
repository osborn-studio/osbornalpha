# 合成飞书消息 dry-map v0

[组合 M0](2026-12-14-osanalyst-m0.md) 的离线语义样例。所有名称、标识、文本、事件和时间均为虚构。无聊天记录、解析器或网络调用。只形成待确认草稿，禁止直接调用既有模拟导入 RPC、生成交易或改写观察。

## v0 试验 schema

以下字段必有，`?` 表示值可为 null。时间是带时区的 ISO 8601 字符串，ID 和摘要为字符串，版本号为正整数。三个对象分别携带 `schema_version="v0"`。v0 为 additive-only，只可增加可选字段，不删改字段含义、单位、必填性、枚举或去重语义。破坏性变化另立版本，历史按原版本回放。

| 对象 | 字段 | 约束 |
| --- | --- | --- |
| MessageVersion | `scope, message_id, revision, event_id, event_kind, sender_ref, occurred_at, received_at, text?, payload_hash` | scope 隔离 owner、来源和会话。主键为 scope + message_id + revision。create/edit 追加完整文本，withdraw 追加空文本墓碑。payload_hash 覆盖规范化源事件，排除本地 received_at。 |
| ParseCandidate | `message_version_ref, parser_version, ordinal, security_options[], security_id?, kind, weight_bps?, stated_time?, issues[]` | 引用精确原始版本，主键为该引用 + 解析器版本 + 正整数序号。一条消息可有零或多条候选。kind 为 target、delta 或 unknown。weight_bps 为有符号整数，target 非负。stated_time 仅取文本中明确的行动时间。 |
| RecommendationDraft | `candidate_ref, analyst_ref?, account_ref?, confirmed_by?, confirmed_at?, status` | 候选引用唯一，初始四个可空值均为空。status 为 pending、blocked、superseded、withdrawn 或 confirmed。状态变更留痕。归属由人工核验，发信人不自动成为分析师。确认必须绑定本人有权的账户、证券、意图、时间及角色。 |

按 scope + event_id 去重，另核对消息版本键。相同事件同摘要只返回既有结果，异摘要或同版本冲突隔离复核。旧版迟到不能覆盖新版，版本缺口待核。编辑令旧待确认稿失效，撤回阻止待确认稿继续采纳。已确认时追加撤回/变更证据、阻止未生效命令自动提交并交复核，不反写历史。再次解析保留旧候选，同一来源不得因重跑重复采纳。人工确认后才可经独立操作映射到现有 recommendations，来源引用须指向原始版本与候选。确认建议不会自动生成模拟指令。

## 合成输入与期望

固定 scope 为 `sandbox-A`、sender_ref 为 `person-X`，解析器 `synthetic-1`。下表每个不同事件按首次出现顺序从 2030-01-02T10:00:00Z 起逐分钟发生，首次接收晚 1 秒，重投只改变接收时间。摘要按各自事件计算。虚构目录中“样本甲”唯一对应 `S-A`，“双星”对应 `S-B` 和 `S-C`。`T` 表示 2030-01-03T21:00:00Z。表中候选均为序号 1，无问题时 issues 为空。按表顺序独立追加，状态为该步完成时的结果。

| 事件 / 消息版本 | 文本或操作 | 期望候选和草稿 |
| --- | --- | --- |
| E1 / M1.1 create | 看好样本甲，2030-01-03T21:00:00Z 把仓位调到 20% | S-A，target，2000，T，pending |
| E1 / M1.1 重投 | 与上一行完全相同 | 返回原引用，仍只有一版、一候选、一草稿 |
| E2 / M1.2 edit | 更正，样本甲 2030-01-03T21:00:00Z 再加 10 个百分点 | S-A，delta，+1000，T，pending。M1.1 变 superseded |
| E3 / M1.3 withdraw | null | 保留三版原事件和两条候选，零新候选，M1.2 变 withdrawn |
| E4 / M2.1 create | 双星 2030-01-03T21:00:00Z 调到 5% | options=[S-B,S-C]，security_id=null，target，500，T，ambiguous_security，blocked |
| E5 / M3.1 create | 样本甲减 2.5 个百分点 | S-A，delta，−250，时间 null，missing_time，blocked。不得借用发送或接收时间 |
| E6 / M4.1 create | 样本甲 10%，先看看 | S-A，unknown，1000，时间 null，ambiguous_intent + missing_time，blocked。百分比不代表已决定目标 |
| E6 / M4.1 异载荷 | 样本甲 15%，先看看 | payload_conflict，隔离，原候选保持 1000，不新建版本 |

首轮仅用这些合成样例。真实适配器 1.0 前需另获授权，以脱敏样例复核身份、时区、版本顺序、撤回及百分比语义，再冻结正式版本。不得改变手工入口或 S4/S5 冻结契约。
