# 安全与运维收口 · 计划

规格：`docs/specs/2026-12-13-security-ops-hardening.md`。每个 PR 只做一组改动，测试先失败。代码由 Codex 写并自跑验证；提交与需要数据库的验证由指挥会话执行。

| PR | 内容 | 主要位置 | 测试 | 依赖 |
|---|---|---|---|---|
| 1 | 共享登录：目标账户角色校验、到期时间；缓存清除接口未配置即拒绝 | `src/lib/auth/shared-login.ts`、`src/app/auth/go/[token]/`、`src/app/api/cache/revalidate/`、环境变量示例与相关文档 | 路由与单元测试 | 无 |
| 2 | 文档与元数据：`.osstack/*`、部署文档的验证步骤、个人投资建议通道冻结说明 | `.osstack/`、`docs/VERCEL_DATAGATEWAY_DEPLOYMENT.md`、`hermes/`、`skills/hiphon-pm*` | 冻结清单测试（如适用） | 无 |
| 3 | 管理员多因素认证；共享登录切换确认页 | `src/lib/admin/auth.ts` 及其他管理员校验入口、账户设置页 | 路由测试、组件测试、浏览器走查 | 统一画布新增一节，owner 看过 |
| 4 | 助理写入两步确认；留痕保留期限与用户删除 | `src/lib/agent/tools.ts`、助理界面、新迁移、定时任务 | 单元、路由、真实数据库测试 | 画布；与出处命题对齐表名；owner 定保留天数 |
| 5 | 连接器：云端备用默认关闭并明示；提示词待审发布；钥匙串读密钥；原文保留期限 | `integrations/feishu/` | `node --test` 套件 | owner 确认连接器机器现状 |
| 6 | 连接器安装脚本与健康检查；数据库与本地库恢复手册 | `integrations/feishu/`、`docs/runbooks/` | 安装脚本的离线测试；一次恢复演练记录 | owner 提供现有启动配置 |

## 上线与线上动作

- 迁移（PR 4）先在本地演练，owner 同意后再在生产执行。
- 每个 PR 合并与部署都要 owner 同意。
- owner 的线上操作清单随各 PR 的描述给出，并汇总在最终报告里。
