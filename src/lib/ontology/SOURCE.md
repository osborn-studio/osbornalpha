# 本体快照

`core/` 原样拷贝自公司内部的本体来源仓库。

- 模型版本：`0.1.0`
- 来源提交：`69130a985eb23fe6ccce1997c967eb30dab0f9a2`
- 拷贝日期：2026-12-13

## 更新步骤

1. 将新快照原样拷入 `core/`，按 `core/VERSION.json` 更新本文的模型版本和来源提交，并记录拷贝日期。
2. 对整个快照做保密扫描，人工确认不含其他产品的表名、列名或客户信息。如有命中，停止更新并报告负责人。
3. 在仓库根目录运行 `npm run ontology:update-lock`，重新生成 `core.lock.json`。
4. 运行 `npm run ontology:verify` 和 `npx vitest run src/lib/ontology`，确认锁校验和一致性测试通过。
5. 检查快照、锁文件和本文的差异，逐项核对版本、增删文件和内容变更。
