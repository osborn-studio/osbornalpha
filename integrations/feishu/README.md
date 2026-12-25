# Osborn Alpha 正式飞书连接器

`npm run feishu:formal` 用 Node 22 启动正式连接器。它监听飞书群、调用本机模型，并将 PM 确认后的建议或模拟成交交给正式站现有的 `/api/integrations/feishu/simulation` 接口。

在已绑定的群内，成员可以直接 @机器人聊天，并回复机器人给自己的消息继续对话。单独 @机器人也会收到问候。本机聊天模型可参考本人近期对话，以及本群过去 30 分钟内其他成员已收到回复的公开交互。云端备用仅接收当前发言和必要的结构化提示。绑定分析师明确提交建议时才生成待确认摘要，授权 PM 直接回复该摘要「同意」后才写入正式系统。

PM 查询分析师名单后，可以接着问「第二位说准的比例是多少？」和「他的建议最后模拟成交了几笔？」。本机模型根据同一成员最近 30 分钟的会话选择名单、建议、评分与命中率、模拟成交、按成本的持仓占比或 PM 待办查询。连接器从群绑定和已送达的报表核对查询对象、账户和权限。指代不清时会追问。群 Webhook 发出的报表可以通过再次 @助手继续问。

连接器识别出建议或补充后，会发缺项追问或待确认摘要。证券核对耗时超过 3 秒时，先回一条核对进度。闲聊和提问直接回复内容。PM 在当前摘要下回复「同意」后，确认与登记回执分别发送。收件、确认和正式同步有独立的处理队列。遇到同一摘要上先发的撤回或修改，连接器会先核对当时有效的版本。

在本机连接器的 `feishu-app.env` 设置 `FEISHU_LLM_KEEP_WARM=true`，可让运行中的服务为本机 Ollama 模型续期，减少空闲后的首问等待。连接器停止后，模型按有限租期释放内存。重复问题只可能复用查询类型和对象的判断，每次查业务结果都会重新校验权限并取数。

正式连接器支持用阿里云百炼作为本机模型的备用接口。默认关闭，只有将 `FEISHU_LLM_FALLBACK_ENABLED` 设为小写的 `true` 才会启用。每个群首次调用备用模型时，机器人会在群内提示，本地模型响应较慢时，去除标识和联系方式的当前消息可能交由云端模型服务处理。提示送达后重启也不会重复发送，发送失败则在下次调用时重试。以下配置放在同一份私有 `feishu-app.env` 中，`FEISHU_LLM_FALLBACK_API_KEY` 填与该地域匹配的百炼密钥。北京地域的一个配置如下。[百炼地域与接入地址](https://help.aliyun.com/zh/model-studio/base-url)

```dotenv
FEISHU_LLM_FALLBACK_ENABLED=true
FEISHU_LLM_FALLBACK_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
FEISHU_LLM_FALLBACK_MODEL=qwen-plus
FEISHU_LLM_FALLBACK_API_KEY=
FEISHU_LLM_FALLBACK_AFTER_MS=3000
FEISHU_LLM_FALLBACK_TIMEOUT_MS=10000
```

重启本机连接器后生效。本地服务无法连接时立即切换。按以上配置，可转云端的单次模型调用在 3 秒内未收到完整本地结果时，会取消本地请求并转给百炼。迟到的结果会被丢弃。云端最多等待 10 秒，两次合计仍受 `FEISHU_LLM_TIMEOUT_MS` 限制。云端接收本轮问题或建议正文以及必要的结构化提示，可能产生百炼用量。聊天历史、报表正文和既有提案明细保存在本机。正式报表取数、身份核对、PM 确认和登记仍由连接器执行。GEPA 评测只使用本地模型。

百炼明确返回欠费代码 `Arrearage` 时，连接器会在原调用时限内给超时的本地推理一次重试，并暂停使用该备用凭据五分钟。在此期间聊天和提取继续使用本地模型。

`FEISHU_LLM_FALLBACK_MODEL` 可以写多个模型，用英文逗号分隔，最多 8 个，按书写顺序使用，共用同一个接入地址和密钥，例如 `deepseek-v4.1-flash-1017,deepseek-v4.1-flash-1214`。在百炼控制台为这些模型开启「免费额度用完即停」后，额度用尽或过期的模型会返回 403 `AllocationQuota.FreeTierOnly`。连接器收到这个代码后，会在原调用时限内把同一请求交给列表里的下一个模型，并在六小时内跳过已用尽的模型，聊天和提取共用这一状态。其他 403 不换模型，直接结束本次请求。列表中的模型全部用尽时，处理方式与欠费相同：给超时的本地推理一次重试，之后只用本地模型，直到六小时后再试。列表里的模型都要先确认能用 `enable_thinking=false` 返回符合要求的 JSON 回答。直接 @助手发送「生成报告」或「导出报表」可跳过模型，直接生成 Excel 报表。

### 优先使用外部云端模型

连接器可以先调用一个兼容 OpenAI 接口的外部模型，不可用时再走上面的本机模型和百炼备用。默认关闭，将 `FEISHU_LLM_PRIORITY_ENABLED` 设为小写的 `true` 并补全以下配置，重启后生效。

```dotenv
FEISHU_LLM_PRIORITY_ENABLED=true
FEISHU_LLM_PRIORITY_BASE_URL=https://llm.example.com/v1
FEISHU_LLM_PRIORITY_MODEL=gpt-6.3-astra
FEISHU_LLM_PRIORITY_API_KEY=
FEISHU_LLM_PRIORITY_REASONING_EFFORT=medium
FEISHU_LLM_PRIORITY_TIMEOUT_MS=15000
FEISHU_LLM_PRIORITY_LOCAL_AFTER_MS=6000
```

- 推理强度可选 `low`、`medium`、`high`、`xhigh`、`max`，默认 `medium`。模型需要支持 `reasoning_effort`、`max_completion_tokens` 和 JSON 输出。
- 接口地址默认只接受 HTTPS。使用 `http://` 时，密钥和消息正文会不加密地经过公网，须另设 `FEISHU_LLM_PRIORITY_ALLOW_INSECURE=true` 才会启用。
- 优先模型超过 `FEISHU_LLM_PRIORITY_LOCAL_AFTER_MS`（默认 6 秒，且不超过 `FEISHU_LLM_TIMEOUT_MS` 的一半）还没答复时，本机模型同时开始作答，采用先完成的一份，并取消另一个请求。
- 断线或返回错误状态时，同一请求立即改用本机模型，之后一分钟内的消息直接走本机。连续三次比本机慢或超时，同样暂停一分钟。回答不符合格式或被拒答时，不换模型重试。
- 优先模型会收到当前消息、提问者最近三轮对话、群内近期公开问答，以及所问提案的摘要，其中可能包含分析师姓名、建议、持仓和评分。发送前会去除飞书标识、手机号、邮箱和链接，疑似含有密钥的历史消息整条去掉。当前消息疑似含有密钥时，只由本机模型处理。草稿里已填的数值不外发。
- 百炼备用模型仍只收到当前消息和必要的结构化提示。
- 外部模型没有看到业务记录却报出数量、比例或状态时，回复会换成一句反问；概念和流程说明照常发送。
- 每个群首次使用时，机器人会在群内提示一次。启动日志会写明优先模型是否启用，切换到本机模型时会记录原因和 HTTP 状态码。GEPA 评测只使用本地模型。

审批人和提案作者可以直接回复已发出的摘要提问，例如「这个是每股成交价吗？」。机器人按该条摘要的标的、动作、模拟成交参数和记录状态回答。提问和继续追问不会触发登记。

私有运行目录默认为 `build/feishu`。启动命令从该目录的 `feishu-app.env` 加载飞书、模型和正式接入凭据。群、分析师、审批人和正式模拟账号放在 `feishu-bindings.json`。`FEISHU_DATA_DIR` 可指定绑定和 SQLite 所在目录。迁移时先停止原接收进程，再通过 SQLite 备份复制 `feishu-workflow.sqlite`，保留原提案及送达记录。每个飞书应用只运行一个接收进程。`FEISHU_TEXT_RETENTION_DAYS` 可设置事件和回复正文的保留天数，取 7 至 3650 的整数，未设置或无效时默认为 90 天。连接器随聊天记录过期检查清空超期正文，未完成的任务、草稿和待确认提案仍需的内容暂时保留，事件去重、提案和送达记录不受影响。

分析师可直接说「模拟买入小米 200 股，成交价每股 38.50 港元」。只写拟买卖的总金额时，连接器会追问股数和每股模拟成交价。回复「仅登记建议」可跳过成交。PM 确认摘要后，已有正式接口会在一个事务里登记建议、采纳决定、成交和持仓，并返回正式回执。卖出时以正式模拟组合的可卖股数为准。

修改识别或群聊流程后重启本机连接器即可。Osborn Alpha 原站的接口发布和数据库迁移按仓库的 [Vercel 部署说明](../../docs/VERCEL_DATAGATEWAY_DEPLOYMENT.md) 管理。

## 在群里查正式建议、评分、模拟成交和持仓

本群的报告就是下文的 Excel 模拟组合报告。已绑定的分析师或 PM @Osborn 分析助手发送「生成报告」「导出报表」，或用其他说法索取全组报告时，助手都会生成 Excel 报表并同步多维表格，由自定义群机器人发出卡片。原先的文字版群分析报告和 `npm run feishu:report` 生成的 HTML 报告已停用。

在绑定群里 @Osborn 分析助手，例如「查一下我的建议和评分」或「哪些建议已经产生了模拟成交」。绑定分析师可查自己的记录，PM 可以点名，也可以查本群已绑定的全体正式分析师。助手追问要查谁时，回复「全组」即可继续刚才的查询。连接器按每位分析师的绑定身份分别读取正式系统，再合成一条北京时间播报。建议、评分和成交明细每人每项最多列最近五条。群成员都能看到播报。

分析师可以问「我的仓位」，PM 可以问「仓位占比各自是多少」或点名某位分析师。持仓由能沿采纳决定追溯到该分析师建议的成交计算。净股数按买卖相抵，均价按移动加权成本，占比为该标的当前持仓成本除以同一范围、同一币种的当前总成本。全组范围限本群绑定的正式分析师。遇到卖出无法匹配本人历史买入时，受影响的数据标为待核。报表没有实时市值或汇率换算。

助手也可以发送当前回执对应的正式站页面。飞书网页应用发布后可设置 `FEISHU_NAVIGATION_WEB_APP_ENABLED=true`。`FEISHU_NAVIGATION_BASE_URL` 只用于飞书多维表格或仪表盘的分享链接。成员打开链接时仍需具备相应的访问权限。

连接器通过正式站的 `GET /api/integrations/feishu/overview` 读取建议、已落库评分，以及「成交 → 采纳决定 → 建议」关联的模拟成交。正式站会验证连接器凭据、绑定账户和分析师。命中率仅统计已有命中判定的有效建议，平均分只统计已有分数的有效建议。5、20、60 个交易日的收益率以正式记录为准，尚缺的周期显示为「—」。这条查询流程只读，不触发审批或成交录入。

正式站部署该接口后，在本机选择报告发送方式。对于已安装的 macOS 连接器，配置命令会读取现有绑定群，保存到私有运行目录并重新加载连接器。指定 `--directory` 可配置独立运行目录。

- **自定义群机器人播报。** 在同一群添加自定义机器人，执行 `python3 integrations/feishu/configure-report-delivery.py webhook`，在隐藏输入框填写该群 Webhook，可选填签名密钥。若群机器人要求关键词，可设为「正式」，报告和查询提示都包含该词。成员仍然 @ 应用机器人，报告由自定义机器人另发一条群消息。飞书将事件订阅和群自定义 Webhook 排除在自建应用月度调用额度之外。[飞书开放平台额度说明](https://open.feishu.cn/document/uAjLw4CM/ukzMukzMukzM/platform-notices)
- **应用机器人原消息回复。** 执行 `python3 integrations/feishu/configure-report-delivery.py app`。助手沿用现有消息回复 OpenAPI，回复计入相应的飞书调用额度。
- **关闭群报告。** 执行 `python3 integrations/feishu/configure-report-delivery.py off`。

## 接口、页面和行情地址

正式连接器和定时报表读取同一份私有 `feishu-app.env`。在连接器与 DaoPlatform 后端位于同一台机器时，可分别配置这三个地址。

```dotenv
FEISHU_SIMULATION_ORIGIN=http://127.0.0.1:8000
FEISHU_PUBLIC_SITE_URL=https://daoplatform.ai
FEISHU_MARKET_ORIGIN=https://osbornalpha.com
```

- `FEISHU_SIMULATION_ORIGIN` 用于登记、查询、评分刷新、导出和上传 Excel。填写服务根地址，连接器会拼接 `/api/integrations/feishu/`。接入凭据 `FEISHU_SIMULATION_INGEST_TOKEN` 只发送给这些接口。DaoPlatform 的连接器接口仅供本机直连。
- `FEISHU_PUBLIC_SITE_URL` 决定群内导航、登记回执、Excel 卡片及多维表格中的下载链接。仅接受 `https://daoplatform.ai`、`https://osbornalpha.com` 和 `https://www.osbornalpha.com`，可以带末尾斜杠。配置无效时不提供站点入口，也不发送报表卡片。留空时沿用原有导航和报表链接逻辑，使用本机接口时请同时配置公开站点。
- `FEISHU_MARKET_ORIGIN` 只用于 Excel 报表的备用日线 `/api/kline/<ticker>` 和证券名称 `/api/search`，默认使用 `https://osbornalpha.com`。这两类请求均不携带接入凭据。

选择 DaoPlatform 时请停用 `FEISHU_SHARED_LOGIN_URL`，成员使用各自的 DaoPlatform 账号登录。登记回执中的持仓链接会定位到 `/analyst/positions?s=00700.HK` 这样的只读页面。Osborn Alpha 沿用 `/portfolio?s=00700.HK`。

## 分析报表看板

使用有权查看该账本的账号登录，在「分析师」页进入报表看板，或访问 `/analyst/report`。选择全组或一位分析师后，可查看登记、得分、命中样本及建议关联的成交。从成交点开来源建议可核对原始记录。点击生成报告可阅读并导出当前范围的分析。

## Excel 模拟组合报告

报表按模拟组合汇总群内已绑定分析师的建议与模拟成交：summary（全组与各分析师的持仓、Exp、盈亏、命中率）、Trade（逐笔成交与正式系统同口径的移动平均成本）、建议台账与说明页。敞口由表内公式计算；生成后先缓存公式结果，再逐格独立重算，并与正式系统持仓核对，任何不一致都不发送。

- **评分。** 正式站的评分只在有人刷新时计算。生成报表前，连接器先通过 `POST /api/integrations/feishu/scores/refresh` 替群里的模拟账户执行一次「刷新评分」（与页面按钮同一套计算），再读取数据；刷新失败时照常生成，说明页注明沿用上次保存的评分。建议提出后满五个交易日才有首个评分。
- 建议、PM 决策、成交和评分来自连接器接口 `/api/integrations/feishu/export`。收盘价、证券名称和汇率优先取自本机 DataGateway。缺少价格或名称时查询 `FEISHU_MARKET_ORIGIN`，缺少汇率时使用 `FEISHU_REPORT_FX`。全组与各分析师的敞口均以固定名义本金 1 亿元人民币为分母（`summary!K4`）。所用来源写在说明页。
- 工作簿经 `PUT /api/integrations/feishu/reports/<name>` 上传成功后，群自定义机器人发送卡片，不占用应用接口额度。卡片上的「下载 Excel」打开公开站点的 `/analyst/report/files/<name>`，「打开正式站」进入 `/analyst`。
- **Osborn Alpha 共享登录**仅适用于原站。设置 `FEISHU_SHARED_LOGIN_URL` 后，助手会将 osbornalpha.com 的页面链接改写为共享登录链接。打开时浏览器若登着别的账户，会切换为模拟账户再进入原页面。再设 `FEISHU_OPEN_LINKS_IN_FEISHU=true`，链接通过飞书 AppLink 在飞书独立窗口中打开（桌面端 7.5 及以上），不影响成员自己浏览器里的个人登录。手机端行为未经官方文档说明，启用前请实测。
- **多维表格。** 设置 `FEISHU_REPORT_BITABLE_URL`（云空间中的多维表格链接，`…/base/<app_token>`）后，每份核对通过的报表同时写入该多维表格：每日汇总（按日期与范围累积）、当前持仓（每次覆盖）、模拟成交与建议台账（按编号更新）。数据从已核对的 Excel 中读出；首次运行自动建表建字段，之后只写有变化的记录，卡片增加「查看多维表格」按钮。应用需开通多维表格权限并被加为该多维表格的可编辑协作者；写入失败时卡片照常发送并注明以 Excel 为准。占比类字段以百分点保存四位小数（0.0125 即 0.0125%）。
- **触发。** 已绑定的分析师或 PM 在群里 @助手「导出报表」，或每个交易日北京时间 16:30 后自动发送一次。@助手「生成报告」「出一份全组报告」，或模型判断为索取全组报告的其他说法，也都生成 Excel 报表。手动执行 `npm run feishu:xlsx-report`。
- **安装。** `sh integrations/feishu/xlsx-report/install.sh --schedule` 建立 Python 环境并安装定时任务。连接器环境中设置 `FEISHU_XLSX_REPORT_ENABLED=true` 后群内指令生效。

`build/feishu/feishu-app.env` 中的相关设置：`FEISHU_REPORT_BITABLE_URL`、`DATAGATEWAY_TOKEN`、`FEISHU_REPORT_APPROVER_LABEL`（默认 `PM`）、`FEISHU_SHARED_LOGIN_URL`。

启用 Osborn Alpha 共享登录时，原站需设置 `FEISHU_SHARED_LOGIN_TOKEN`（至少 40 位随机字符）和 `FEISHU_SHARED_LOGIN_EXPIRES_AT`（带时区偏移或 Z 的 ISO 8601 时间，须在未来 30 天内），且绑定的模拟账户必须是专用普通账户（非管理员），否则共享登录链接不开放。更换链接时同时更新令牌和到期时间。如需让已登录的浏览器全部下线，调用 `POST /api/integrations/feishu/shared-login/revoke`。

## 本机 OStag 群务

连接器的 `OSBORN_FEISHU_LOCAL_ASSISTANT=true` 启用本机群务。设置 `OSTAG_PROJECT_DIR` 为 OStag 仓库绝对路径、`OSTAG_PYTHON` 为本机 Python 3 解释器。连接器和本机 Demo 使用同一个 `REPLAY_DATA_DIR` 与 `REPLAY_PORT`。在 Demo 服务上设置 `REPLAY_FEISHU_CONNECTOR_DIR` 指向现役连接器的绑定与 SQLite 目录。新成员的绑定和登记保存在本机 Demo，已有正式成员按原绑定登记。OStag 通过本机标准输入读取单条指令，日常对话和建议继续使用连接器的模型。

| 场景 | 群内用法 |
|---|---|
| 申请分析师 | 在已配置群 @助手发送「我想成为分析师，署名陈晨」；Demo 暂时离线时会自动重试。 |
| 开通进度 | @助手发送「查我的开通进度」。 |
| 查询提案 | 在提案摘要下回复「查状态」，或 @助手发送「查提案」加完整提案编号。PM 可查当前群，分析师可查本人提案。正式状态取自本机已有回执。 |
| PM 待办 | @助手发送「待办」；新送达的摘要如 30 分钟仍待确认，最多提醒一次。 |
| 调整建议 | 提案作者在最新的待确认摘要下回复「数量从 100 股改成 200 股」或「目标价改成 480 港元」。PM 在新摘要下确认。 |
| Demo 复盘 | 新登记的飞书 Demo 建议在 T+5 或 T+10 评分更新后，助手在原摘要下播报。 |

## 群对话自动优化

在运行正式连接器的 Mac 上，连接器会观察已绑定群内发给助手的消息和回复。从启用时起，重复追问、成员纠正、疑似误登记和模型故障会生成本机诊断记录。同一成员在同一话题与助手连续交流三轮，也会触发一次本地语义复核。实际回复和流程状态与成员原意对不上、且有证据核对时，系统才生成训练样本。模型超时和代码校验问题单独计数。

连接器在内存里短暂关联同一话题最近三轮，标记的问题片段保存在私有 SQLite 中，最多保留 200 条、14 天。采集时屏蔽已绑定的姓名、飞书标识和常见敏感信息。额外的群昵称可在安装时重复指定 `--redact-name`。用于 GEPA 的是根据问题生成的合成样例，训练和验证都使用本机模型。监测不扫描群历史。

macOS LaunchAgent 每 5 分钟巡检一次。后台评测检测到前台请求时会让出模型。群成员明确纠正助手查错的内容，且系统能独立核实正确查询时，优化器可以根据查询类别生成合成练习。评测同时核对聊天回复、所选工具、报表栏目、查询对象和耗时。每轮实验预算为 72 次样例评估，时限 30 分钟。同一错因的两次实验默认间隔 6 小时。其他已核实的问题可以在下一次空闲巡检时开始。临时故障另行退避重试。休眠期间任务暂停，唤醒并登录同一 macOS 账号后继续处理可用记录。

每轮会预先生成带独立预期的新验收题，再将候选和现行版本各回放两遍。只有针对本次问题有改善、历史案例没有退化，且满足严重错误和延迟条件时，才会提出对应的提取或聊天提示词改写。提取改动还要核对正式业务函数产生的缺项、PM 摘要和模拟成交参数。候选通过人工审核后才会生效。正式登记与模拟成交沿用现有的群成员绑定和 PM 审批流程。

安装需要正式连接器的 LaunchAgent 和下文的本机 GEPA 虚拟环境。以下命令从仓库根目录运行。

```sh
python3 integrations/feishu/optimization/install-auto-worker.py
node integrations/feishu/optimization/auto-worker.mjs --status
```

状态中的 `watching` 表示正在等待新的问题，`deferring_to_group` 表示群内模型请求优先。各轮结论记录在 `build/feishu-optimization/auto/runs/<轮次>/decision.json`。每轮的 `baseline.json` 保存改写前的提示词。安装时写入的 `apply: true` 让通过验收的候选进入待审状态（`pending`），新候选会替换上一份待审稿。`apply: false` 只记录评测结果，合格时标为 `eligible`，已有待审稿保持不变。`rejected` 或 `no_challenger` 表示本轮没有合格改写。

停用监测和自动优化可执行 `python3 integrations/feishu/optimization/install-auto-worker.py --disable`。停用后已批准的版本仍然生效。

### 审核和回退提示词

连接器以私有提示词文件为只读基线，缺失时使用仓库中的通用样例。待审稿保存在连接器私有数据目录下的 `prompt/pending.json`。数据目录取自 `FEISHU_DATA_DIR`，默认是 `build/feishu`。如果自定义目录只在连接器启动配置中设置，请在下面每条审核命令末尾加上 `--data-dir 目录`。

从仓库根目录运行以下命令，查看生成时间、盲测均分变化、SHA-256 和与现行版本的差异。审核命令只读写本机文件，不调用模型。

```sh
review=integrations/feishu/optimization/review-prompt.mjs
node "$review" show
```

确认改写符合预期后，把示例中的 `1234abcd` 换成刚核对的 SHA-256 前缀（至少 8 位十六进制字符）。前缀不符时，先重新查看待审稿。批准和拒绝二选一。

```sh
node "$review" approve 1234abcd
# 或放弃本次改写
node "$review" reject
```

批准会原子替换 `prompt/approved.json` 并移除待审稿。拒绝只移除待审稿。正式连接器在下一次模型请求前读取批准稿。文件损坏或暂时无法读取时，沿用上一次校验通过的版本，启动时没有有效批准稿则用只读基线。

如需恢复只读基线，运行 `node "$review" revert` 移除批准稿，待审稿会保留。批准、拒绝和回退的时间、动作及版本指纹逐行记入 `prompt/history.jsonl`。目录权限为 `0700`，文件权限为 `0600`。

## 本地提示词优化

升级前请把需保留的现役补充说明存到仓库外的私有目录，在连接器和手工优化命令中设置同一绝对路径 `FEISHU_ACTIVE_PROMPT_PATH`，并重新生成自动任务配置。审核命令也需使用相同的基线路径。未设置时保留原来的 `integrations/feishu/active-prompt.json` 路径，该文件已被 Git 忽略。首次读取缺失或无效时使用 `active-prompt.example.json` 的通用说明，热更新失败时继续使用上一次有效版本。基线文件损坏且没有批准稿时，优化器会中止。

仓库内的 `*.example.json` 和 `xlsx-report/fixtures/example.json` 仅使用合成数据，指纹由 `private-data.test.mjs` 校验。真实消息、标识、价格、优化输出和外部服务配置只保存在私有环境。使用 `--dataset` 和 `--fixtures` 指向仓库外的评测文件。

群测发现误解时，在仓库外保存脱敏后的原话、当时回复的是哪条草稿、草稿已有的字段，以及预期的回复或操作。先在配对报告里核对同一条的 `raw`（模型原答）和 `result`（连接器接受的字段），再看业务报告里的 `observed`（实际追问或待确认摘要）。模型误判意图、猜错字段或输出结构不对时，把错例和意思相反的说法交给 GEPA。原答正确时，沿着适配器和业务校验查找字段丢失的位置，另写合成样例作为代码回归输入。

同一段对话及其改写归入同一组。已揭晓的错例用于开发或回归，最终用新的对话比较现役版本与候选。每次同时记录字段质量、正式流程结果和耗时，单独核对闲聊误送 PM、错误成交参数及重复追问。

GEPA 用同一个本机模型回放合成群对话，根据训练错例提出新版中文提示词，在验证集上选候选。提取和群聊各有一段可编辑的补充说明。以下对照实验默认使用只读基线。本次实验使用 Node 22 和 Python 3.12。固定版本的 GEPA 支持 Python 3.10 至 3.14。下面的命令从仓库根目录运行，模型名使用正式连接器当前配置。优化器及其依赖只在实验时加载。[GEPA 项目](https://github.com/gepa-ai/gepa)

```sh
python3 -m venv build/feishu-optimization/venv
build/feishu-optimization/venv/bin/python -m pip install -r integrations/feishu/optimization/requirements.txt
run_dir=$(mktemp -d build/feishu-optimization/run.XXXXXX)
FEISHU_LLM_TIMEOUT_MS=35000 build/feishu-optimization/venv/bin/python integrations/feishu/optimization/optimize.py \
  --model inkling-2-mini:26b-a5b-nvfp4 --budget 120 --minibatch 4 \
  --seed integrations/feishu/optimization/seed.example.json --output "$run_dir/candidate.json" --pool "$run_dir/pool.json"

node integrations/feishu/optimization/evaluate.mjs \
  --split validation --repeat 1 --candidate "$run_dir/candidate.json" --report "$run_dir/validation.json" --select "$run_dir/finalist.json"
node integrations/feishu/optimization/evaluate.mjs \
  --split holdout --repeat 2 --candidate "$run_dir/finalist.json" --report "$run_dir/holdout.json"
node --import tsx integrations/feishu/optimization/workflow-check.mjs "$run_dir/holdout.json" "$run_dir/workflow.json"
```

评测覆盖意图、原文证据、成交股数、每股价和摘要问答，同时记录超时及响应耗时。同一组对话始终处于同一数据分组，盲测保留给最终候选。模型回放使用回环地址，正式业务核验使用离线证券样例。

验证集同分的候选在相同的训练用例上再比较。`pool.json` 保留入围版本和选择依据。验证集分别决定进入盲测的提取、聊天两段文本。盲测对照报告要求两类的通过数和平均分各自至少持平，实际改动的部分须有提升。候选的严重错误为零，原始模型输出也须没有新增严重误判，调用失败次数和高分位延迟在验收范围内。`finalist.json` 只用于实验对照。后续需要依据已揭晓的盲测错例继续调优时，应另建一批独立验收用例。

提取和聊天可以各自发布。如果完整候选未通过，而其中一个组件独立改善，先冻结只替换该组件的 JSON，再用另一组独立对话确认。首次单独复核聊天的命令如下。此报告里的 `meetsComparisonLimits` 表示通过事先设定的比较条件，`eligible` 还要求在该组上取得严格提升。已参加过择优的案例可作为以后版本的回归集。

```sh
node integrations/feishu/optimization/evaluate.mjs --kind chat --dataset integrations/feishu/optimization/chat-acceptance.example.json \
  --candidate "$run_dir/chat-only.json" --split holdout --repeat 2 --report "$run_dir/chat-confirmation.json"
```

### 单独优化分析师建议提取

下面的流程以当前生效版本为基线，固定群聊提示词。GEPA 搜索会保留所有进入开发验证的候选及其父版本。即使包含种子的总冠军还是原版，`challenger.py` 也可以从有生成记录的改写中选出一个挑战者。如果搜索只产生种子，它会报告没有可验收的改写。遇到训练小批次反复平分时，`--explore-ties` 允许平分改写进入开发验证。

```sh
opt=integrations/feishu/optimization
py=build/feishu-optimization/venv/bin/python
run_dir=$(mktemp -d build/feishu-optimization/extraction.XXXXXX)
node --input-type=module -e 'import {currentPrompt} from "./integrations/feishu/optimization/prompt-store.mjs";
  console.log(JSON.stringify(currentPrompt()))' > "$run_dir/baseline.json"
FEISHU_LLM_TIMEOUT_MS=35000 "$py" "$opt/optimize.py" \
  --model inkling-2-mini:26b-a5b-nvfp4 --dataset "$opt/extraction-cases/development.example.json" \
  --seed "$run_dir/baseline.json" --minibatch 3 --budget 120 \
  --output "$run_dir/champion.json" --pool "$run_dir/pool.json"
"$py" "$opt/challenger.py" --component extraction --pool "$run_dir/pool.json" \
  --baseline "$run_dir/baseline.json" --output "$run_dir/trial.json" --provenance "$run_dir/origin.json"
node "$opt/evaluate.mjs" --kind extraction --repeat 2 --split holdout \
  --dataset "$opt/extraction-cases/acceptance.example.json" --baseline "$run_dir/baseline.json" \
  --candidate "$run_dir/trial.json" --report "$run_dir/holdout.json"
node --import tsx "$opt/workflow-check.mjs" "$run_dir/holdout.json" "$run_dir/business.json" \
  --dataset "$opt/extraction-cases/acceptance.example.json" --fixtures "$opt/extraction-cases/business-fixtures.example.json"
node "$opt/publish.mjs" --pool "$run_dir/pool.json" --candidate "$run_dir/trial.json" \
  --baseline "$run_dir/baseline.json" --report "$run_dir/holdout.json" --business "$run_dir/business.json"
```

最后一个命令核对来源、当前版本和评测结果，默认只输出发布决定。确认合格后加 `--apply` 写入待审稿，再按上文审核。实验和审核时请使用与正式连接器相同的 `FEISHU_DATA_DIR`。示例用例均为合成对话。本轮验收揭晓后可用于回归，后续若据此改写，应另行封存新的验收对话及其业务预期。
