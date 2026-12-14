# buyside

## Account

A financial account operated through a broker or custodian.

在经纪商或托管行开立的金融账户。

FIBO / OMG / LCC — `close` [fibo-fbc-pas-caa:InvestmentAccount](https://spec.edmcouncil.org/fibo/ontology/FBC/ProductsAndServices/ClientsAndAccounts/InvestmentAccount)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `account_kind` | `AccountKind` | — | Operational type of financial account. | 金融账户的运营类别。 |  |
| `base_currency` | `string` | — | Base accounting currency used by the account. Identifier of Currency. / 引用 Currency 的标识符。 | 账户采用的基准记账货币。 |  |
| `broker` | `string` | — | Broker or custodian servicing the account. Identifier of Broker. / 引用 Broker 的标识符。 | 服务该账户的经纪商或托管行。 |  |
| `fund` | `string` | — | Fund associated with the account, when applicable. Identifier of Fund. / 引用 Fund 的标识符。 | 适用时与账户关联的基金。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |

## Broker

The role of a legal entity providing execution, prime brokerage or custody services, or acting as an internal channel.

法人提供执行、主经纪、托管服务或充当内部渠道时承担的角色。

FIBO / OMG / LCC — `close` [fibo-fbc-pas-fpas:Broker](https://spec.edmcouncil.org/fibo/ontology/FBC/ProductsAndServices/FinancialProductsAndServices/Broker)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `broker_kind` | `BrokerKind` | — | Service category of the broker or custody role. | 经纪或托管角色的服务类别。 |  |
| `entity` | `string` | ✓ | Legal entity providing the brokerage or custody services. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 提供经纪或托管服务的法人。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |

## Fund

An investment fund or product that may issue multiple share classes.

可发行多个份额类别的投资基金或产品。

FIBO / OMG / LCC — `narrow` [fibo-sec-fund-fund:HedgeFund](https://spec.edmcouncil.org/fibo/ontology/SEC/Funds/Funds/HedgeFund)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `base_currency` | `string` | — | Base reporting currency of the fund. Identifier of Currency. / 引用 Currency 的标识符。 | 基金的基准报告货币。 |  |
| `code` | `string` | — | Operational code of the fund or product, not its primary key. | 基金或产品的运营代码，不作主键。 |  |
| `fund_type` | `string` | — | Provider-defined type of fund or investment product. | 提供方定义的基金或投资产品类型。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `inception_date` | `string` | — | Date on which the fund or product commenced operations. ISO 8601 date string. / ISO 8601 日期字符串。 | 基金或产品开始运作的日期。 |  |
| `manager` | `string` | — | Legal entity responsible for managing the fund. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 负责管理基金的法人。 |  |
| `name` | `string` | — | Human-readable display name. | 用于展示的可读名称。 |  |
| `share_classes` | `string[]` | — | Share or unit classes offered by the fund. | 基金提供的股份或份额类别。 |  |

## NavRecord

A dated net asset valuation for a fund or one of its share classes.

基金或某个份额类别在特定日期的净资产估值。

`extension_reason` — Uses ISO 4217 currencies and ESMA AIFMD reporting conventions for fund and share-class valuation metadata.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `as_of` | `string` | ✓ | Valuation date for the net assets. ISO 8601 date string. / ISO 8601 日期字符串。 | 净资产估值基准日期。 |  |
| `available_at` | `string` | — | Earliest time at which this NAV version was available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该净值版本最早可得的时刻。 |  |
| `currency` | `string` | — | Currency in which the NAV is reported. Identifier of Currency. / 引用 Currency 的标识符。 | 报告净值所用的货币。 |  |
| `evidence` | `string` | — | Evidence supporting this NAV version. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑该净值版本的证据。 |  |
| `fund` | `string` | ✓ | Fund to which the NAV applies. Identifier of Fund. / 引用 Fund 的标识符。 | 净值所属的基金。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `nav_per_unit` | `string` | — | Net asset value per share or unit. Decimal string preserves precision. / 以十进制字符串保留精度。 | 每股或每单位份额的净资产值。 |  |
| `revision` | `number` | — | Revision number for the same date and fund or share class. | 同一日期及基金或份额类别下的修订序号。 |  |
| `share_class` | `string` | — | Share class valued by the record, when applicable. | 适用时本记录估值的份额类别。 |  |
| `status` | `NavStatus` | — | Publication or revision state of the NAV. | 净值的发布或修订状态。 |  |
| `total_nav` | `string` | — | Total net asset value of the fund or share class. Decimal string preserves precision. / 以十进制字符串保留精度。 | 基金或份额类别的净资产总值。 |  |

## Portfolio

A grouping used to aggregate holdings for a fund or individual investor.

为基金或个人投资者归集持仓的组合。

FIBO / OMG / LCC — `broad` [fibo-fnd-oac-own:Portfolio](https://spec.edmcouncil.org/fibo/ontology/FND/OwnershipAndControl/Ownership/Portfolio)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `fund` | `string` | — | Fund whose holdings are grouped in the portfolio. Identifier of Fund. / 引用 Fund 的标识符。 | 该组合归集持仓所对应的基金。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `name` | `string` | — | Human-readable display name. | 用于展示的可读名称。 |  |
| `owner_kind` | `PortfolioOwnerKind` | — | Kind of investment owner associated with the portfolio. | 组合关联的投资所有人类别。 |  |
| `strategy` | `string` | — | Strategy designation associated with the portfolio. | 组合关联的投资策略标记。 |  |

## Position

A dated holding and valuation of an instrument within a portfolio.

组合对某金融工具的特定日期持有量和估值。

FIBO / OMG / LCC — `broad` [fibo-fbc-pas-fpas:Position](https://spec.edmcouncil.org/fibo/ontology/FBC/ProductsAndServices/FinancialProductsAndServices/Position)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `account` | `string` | — | Account in which the instrument is held. Identifier of Account. / 引用 Account 的标识符。 | 持有该工具的账户。 |  |
| `as_of` | `string` | ✓ | Date to which the holding and valuation apply. ISO 8601 date string. / ISO 8601 日期字符串。 | 持仓和估值对应的基准日期。 |  |
| `available_at` | `string` | — | Earliest time at which this position snapshot was available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该持仓快照最早可得的时刻。 |  |
| `avg_cost` | `string` | — | Average acquisition cost per instrument unit. Decimal string preserves precision. / 以十进制字符串保留精度。 | 每单位工具的平均取得成本。 |  |
| `currency` | `string` | — | Currency of the holding valuation. Identifier of Currency. / 引用 Currency 的标识符。 | 持仓估值的货币。 |  |
| `evidence` | `string` | — | Evidence supporting this position snapshot. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑该持仓快照的证据。 |  |
| `exposure` | `string` | — | Financial exposure attributed to the holding. Decimal string preserves precision. / 以十进制字符串保留精度。 | 该持仓对应的金融风险敞口。 |  |
| `fx_rate` | `string` | — | Exchange rate used to translate the valuation. Decimal string preserves precision. / 以十进制字符串保留精度。 | 进行估值货币换算时使用的汇率。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument` | `string` | ✓ | Financial instrument held by the portfolio. Identifier of Instrument. / 引用 Instrument 的标识符。 | 组合持有的金融工具。 |  |
| `market_price` | `string` | — | Market price per unit used for the valuation. Decimal string preserves precision. / 以十进制字符串保留精度。 | 用于估值的单位市场价格。 |  |
| `market_value` | `string` | — | Market value of the holding. Decimal string preserves precision. / 以十进制字符串保留精度。 | 持仓的市场价值。 |  |
| `portfolio` | `string` | ✓ | Portfolio in which the holding is recorded. Identifier of Portfolio. / 引用 Portfolio 的标识符。 | 记录该持仓的组合。 |  |
| `quantity` | `string` | — | Number of instrument units held. Decimal string preserves precision. / 以十进制字符串保留精度。 | 持有的工具单位数。 |  |
| `side` | `PositionSide` | — | Long or short orientation of the holding. | 持仓的多头或空头方向。 |  |

## ReconciliationItem

A discrepancy between two operational sources and its resolution status.

两个运营来源之间的对账差异及处置状态。

`extension_reason` — Uses FINOS CDM trade and position lifecycle concepts and ISO 20022 reconciliation reporting concepts for a local exception workflow.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `as_of` | `string` | — | Business date to which the discrepancy applies. ISO 8601 date string. / ISO 8601 日期字符串。 | 对账差异对应的业务日期。 |  |
| `available_at` | `string` | — | Earliest time at which these reconciliation values were available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 这些对账数值最早可得的时刻。 |  |
| `difference` | `string` | — | First source value minus second source value. Decimal string preserves precision. / 以十进制字符串保留精度。 | 第一个来源数值减去第二个来源数值所得差额。 |  |
| `evidence` | `string` | — | Evidence supporting the reconciliation values. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑对账数值的证据。 |  |
| `fund` | `string` | — | Fund affected by the discrepancy. Identifier of Fund. / 引用 Fund 的标识符。 | 受到差异影响的基金。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument` | `string` | — | Instrument affected by the discrepancy. Identifier of Instrument. / 引用 Instrument 的标识符。 | 受到差异影响的金融工具。 |  |
| `left_source` | `string` | — | Designation of the first source being compared. | 参加对比的第一个来源标记。 |  |
| `left_value` | `string` | — | Numeric value provided by the first source. Decimal string preserves precision. / 以十进制字符串保留精度。 | 第一个来源提供的数值。 |  |
| `recon_kind` | `ReconciliationKind` | — | Operational record category being reconciled. | 正在对账的运营记录类别。 |  |
| `resolution_note` | `string` | — | Explanation of how the discrepancy was addressed. | 差异处置方式说明。 |  |
| `right_source` | `string` | — | Designation of the second source being compared. | 参加对比的第二个来源标记。 |  |
| `right_value` | `string` | — | Numeric value provided by the second source. Decimal string preserves precision. / 以十进制字符串保留精度。 | 第二个来源提供的数值。 |  |
| `status` | `ReconciliationStatus` | — | Disposition state of the discrepancy. | 差异的处置状态。 |  |

## Trade

An executed trade booking for a portfolio in a financial instrument.

组合针对某金融工具记录的一笔已执行成交。

FIBO / OMG / LCC — `broad` [fibo-fbc-pas-fpas:Trade](https://spec.edmcouncil.org/fibo/ontology/FBC/ProductsAndServices/FinancialProductsAndServices/Trade)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `account` | `string` | — | Account through which the trade was booked. Identifier of Account. / 引用 Account 的标识符。 | 记入成交所经的账户。 |  |
| `available_at` | `string` | — | Earliest time at which this trade booking was available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该成交记录最早可得的时刻。 |  |
| `broker` | `string` | — | Broker through which the trade was executed. Identifier of Broker. / 引用 Broker 的标识符。 | 执行该成交所经的经纪商。 |  |
| `currency` | `string` | — | Currency in which the price and notional are stated. Identifier of Currency. / 引用 Currency 的标识符。 | 成交价格及名义金额所用货币。 |  |
| `evidence` | `string` | — | Evidence supporting this trade booking. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑该成交记录的证据。 |  |
| `external_ref` | `string` | — | Trade reference assigned by an external system. | 外部系统分配的成交引用。 |  |
| `fees` | `string` | — | Fees associated with executing or settling the trade. Decimal string preserves precision. / 以十进制字符串保留精度。 | 执行或结算成交所产生的费用。 |  |
| `fx_rate` | `string` | — | Exchange rate used for trade reporting. Decimal string preserves precision. / 以十进制字符串保留精度。 | 交易报告采用的汇率。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument` | `string` | ✓ | Financial instrument bought or sold. Identifier of Instrument. / 引用 Instrument 的标识符。 | 买卖的金融工具。 |  |
| `listing` | `string` | — | Trading listing or counter on which the trade was executed, when applicable. Identifier of Listing. / 引用 Listing 的标识符。 | 适用时的成交上市柜台。 |  |
| `notional` | `string` | — | Trade notional amount before fees. Decimal string preserves precision. / 以十进制字符串保留精度。 | 不含费用的成交名义金额。 |  |
| `portfolio` | `string` | ✓ | Portfolio to which the trade was booked. Identifier of Portfolio. / 引用 Portfolio 的标识符。 | 记入成交的组合。 |  |
| `price` | `string` | — | Execution price per instrument unit. Decimal string preserves precision. / 以十进制字符串保留精度。 | 每单位工具的成交价格。 |  |
| `quantity` | `string` | — | Number of instrument units executed. Decimal string preserves precision. / 以十进制字符串保留精度。 | 成交的工具单位数。 |  |
| `settle_date` | `string` | — | Contractual settlement date for the trade. ISO 8601 date string. / ISO 8601 日期字符串。 | 成交的约定结算日期。 |  |
| `side` | `TradeSide` | — | Buy, sell, short sale or cover direction. | 买入、卖出、卖空或回补方向。 |  |
| `trade_date` | `string` | ✓ | Date on which the trade executed. ISO 8601 date string. / ISO 8601 日期字符串。 | 成交的交易日期。 |  |
