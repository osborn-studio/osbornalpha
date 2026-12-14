# 冻结回放：待 owner 批准的配置变更

日期：2026-12-14　　状态：**等待 owner 批准**

## 是什么

F6 评测框架有 12 个“冻结回放”用例（`src/lib/evals/fixtures/replay/facts.frozen.json`）。每个用例记着它录制时的配置哈希，这个哈希覆盖三个文件的字节：`src/lib/facts/concepts.ts`、`src/lib/facts/units.ts`、`src/lib/facts/rules.ts`。配置一变，用例必须重新录制；重新录制要求每个用例有一条已批准的台账条目，批准人必须是登记的录入人（目前只有 owner），并且不能是条目的添加人或实施者。代码会拒绝自批的条目。

## 这次为什么变

本分支有三处计划内的规则变更改了这三个文件：

| 提交 | 变更 | 改动的文件 |
|---|---|---|
| `1ac74fa4` | 毛利恒等式只在当期、同口径的标签对上校验 | `rules.ts`、`concepts.ts` |
| `9a3b6500` | 记录恒等式通过，供隔离条目自动关闭 | `rules.ts` |
| `5a261256` | 银行营收取净收入口径；映射代数升到 2 | `concepts.ts` |

## 变了什么，没变什么

- 12 个用例的**输出投影在新配置下逐字节不变**（在内存里用新配置重建冻结世界后逐个比对，0 个不同）。
- 变的只有配置哈希和随之变化的 setup 哈希。`f6-base.setup.json` 已用仓库自己的工具重新封存。
- `facts.frozen.json` 和台账没有动。

## 需要 owner 做的

说一句“批准这 12 条冻结回放的配置变更”。之后由实施方：

1. 用官方录制工具为 12 个用例各生成一条台账条目（变更前后的投影哈希相同、setup 哈希由旧变新、原因是上表三处规则变更、证据是“投影未变”），`added_by` 是实施方，`approved_by` 是 owner，`approval_ref` 指向 owner 的这句话。
2. 运行 `scripts/evals/record-replay.ts --mode frozen --case <id> --supersede <ledger_id>` 重新录制 12 个用例。
3. 重跑数据库集成测试，冻结回放闸门应恢复为通过。

在这之前，`src/lib/evals/evals-facts.integration.test.ts` 里“冻结用例经同一个运行器”的那一条测试是失败的（闸门状态为“未完成”），PR 的数据库测试会红。这是框架有意设的闸门，没有绕过。
