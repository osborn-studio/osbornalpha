# 本体快照

`core/` 原样拷贝自公司内部的本体来源仓库。

- 模型版本：`0.1.0`
- 来源提交（模型与词表输入，见 `VERSION.json`）：`f4e7dbeca5ea4adfa7b54df17f1c5f9e0b449de6`
- 分发包所在合并提交：`1ae991963527cdce495cc039c248f815b3c2fb82`
- 拷贝日期：2026-12-18

## 更新步骤

1. 将新快照原样拷入 `core/`，按 `core/VERSION.json` 更新本文的模型版本和来源提交，并记录分发包所在提交和拷贝日期。
2. 对整个快照做保密扫描，人工确认不含其他产品的表名、列名或客户信息。如有命中，停止更新并报告负责人。
3. 在仓库根目录运行 `npm run ontology:update-lock`，重新生成 `core.lock.json`。
4. 运行 `npm run ontology:verify` 和 `npx vitest run src/lib/ontology`，确认锁校验和一致性测试通过。
5. 检查快照、锁文件和本文的差异，逐项核对版本、增删文件和内容变更。
