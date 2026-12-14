# 主体主数据对账

## 每日检查

证券同步任务 `/api/cron/securities-sync` 每次结束后对全库做一次对账。先看响应里的 `ok` 和各同步范围的 `results`，再看 `drift_ok`。

- `true` 表示除未知交易所外没有差异。仍需检查 `drift.byCategory.unknown_exchange`。
- `false` 表示存在其他差异。按下表排查，修复后重新对账。
- `null` 表示本次检查未完成，`drift` 也为 `null`。查任务日志中的 `Entity master drift`，核对数据库连接、函数部署和服务角色权限。上次记录不能代表本次结果。

用服务角色执行以下查询。先核对检查时间，再看差异总数和分类。任一类别有差异时，对账数据集都记为非新鲜。日常检查直接读表里的 `status`，通用新鲜度计算有宽限期。同步数据集单独记录。

```sql
select last_attempt_at, last_ok_at, status, consecutive_errors,
       detail->'total' as total, detail->'byCategory' as counts, detail->'keys' as samples
from public.dq_freshness
where dataset = 'entity_master.drift';

select category, key, detail
from public.entity_master_drift()
order by category, key;
```

第一条查询每类最多列出按键排序的前 20 项。第二条查询实时返回全部差异，按差异行计数，同一个键可能出现多次。法人标识符用法人 UUID 定位，证券相关差异通常用 ticker 定位。

## 排查与修复

旧表仍是事实来源。先核对源数据与同步批次，修复旧表或投影逻辑后再重放对应函数。不要直接修改新表来消除告警。

| 类别 | 含义 | 处理 |
| --- | --- | --- |
| `unprojected` | 应投影的证券没有上市关联，或代码格式不符合 OSA_TICKER | 查代码规范、上市和退市日期、法人有效期及代码冲突。修正后调用 `project_security(ticker)`。 |
| `unknown_exchange` | 市场与交易所组合无法映射到交易所词表 | 核对来源的市场和交易所字段。确认新交易所后再补映射并重放证券投影。 |
| `listing_mismatch` | 上市的交易所、币种、状态或起止日与旧表不符 | 按上市 ID 检查停复牌及退市记录，重放证券投影。 |
| `instrument_mismatch` | 工具类型、法人、股类、基金类型、名称或币种与旧表不符 | 查当前法人关联、资产分类和共用工具的柜台，核实后重放证券投影。 |
| `identifier_mismatch` | 标识符缺失、多出或代码有效期不一致 | 按体系和值查有效期重叠及格式。法人和关联代码调用 `project_issuer_identifiers(issuer_id)`，上市代码或别名分别调用 `project_security(ticker)`、`project_security_alias(ticker)`。 |
| `membership_mismatch` | 沪深 300、科创 50 或标普 500 的当前成分不同 | 核对对应快照日期和 `is_active`，再调用 `project_index_membership(ticker, universe)`。 |

待上市证券、指数本身及仅在新表保存的退市历史不参与当前证券对账。修复后再次执行明细查询，下一次定时任务会更新新鲜度记录。

## 回滚 SQL
