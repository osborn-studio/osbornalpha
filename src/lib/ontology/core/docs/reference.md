# reference

## ClassificationMembership

Time-bounded classification of a legal entity or instrument into a category.

法人或工具对某分类项的时态归属。

Mixins / 混入 `HasValidity`

`extension_reason` — Uses UN ISIC classification principles and ISO 8601 to represent historical category assignments.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `classifier` | `string` | ✓ | Category assigned to the member. Identifier of Classifier. / 引用 Classifier 的标识符。 | 被赋予成员的分类项。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `member_id` | `string` | — | Identifier of the classified object. | 被分类对象的标识。 |  |
| `member_type` | `SubjectType` | — | Object type of the classified legal entity or instrument. | 成员对象类型，适用于法人或金融工具。 |  |
| `source` | `string` | — | Source of the classification assignment. Identifier of Source. / 引用 Source 的标识符。 | 分类归属关系的来源。 |  |
| `valid_from` | `string` | — | First effective date, inclusive. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期起日，包含该日。 |  |
| `valid_to` | `string` | — | First ineffective date, exclusive, or absent for an open end. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期止日，不包含该日，留空表示未截止。 |  |

## ClassificationScheme

A versioned industry classification taxonomy.

有版本的行业分类体系。

FIBO / OMG / LCC — `close` [fibo-fnd-arr-cls:IndustrySectorClassificationScheme](https://spec.edmcouncil.org/fibo/ontology/FND/Arrangements/ClassificationSchemes/IndustrySectorClassificationScheme)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `code` | `string` | ✓ | Unique code of the classification scheme version. | 分类体系版本的唯一编码。 |  |
| `levels` | `number` | — | Number of hierarchical levels in the scheme. | 体系中的层级数。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `publisher` | `string` | — | Legal entity publishing the taxonomy. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 发布该分类体系的法人。 |  |
| `version` | `string` | — | Published version of the scheme. | 体系的发布版本。 |  |

## Classifier

An industry classification category at a level in a scheme.

行业分类体系内特定层级的分类项。

FIBO / OMG / LCC — `close` [fibo-fnd-arr-cls:IndustrySectorClassifier](https://spec.edmcouncil.org/fibo/ontology/FND/Arrangements/ClassificationSchemes/IndustrySectorClassifier)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `code` | `string` | ✓ | Category code within the scheme. | 分类项在所属体系内的编码。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `level` | `number` | — | Depth of the category in the classification hierarchy. | 分类项在体系中的层级深度。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `parent` | `string` | — | Immediate parent category in the scheme. Identifier of Classifier. / 引用 Classifier 的标识符。 | 体系中的直接上级分类项。 |  |
| `scheme` | `string` | ✓ | Classification scheme containing the category. Identifier of ClassificationScheme. / 引用 ClassificationScheme 的标识符。 | 包含该分类项的分类体系。 |  |

## CorporateAction

An issuer or instrument event affecting listed instruments or their holders.

影响上市工具或其持有人的发行人或工具事件。

Mixins / 混入 `HasProvenance`

FIBO / OMG / LCC — `close` [fibo-cae-ce-act:CorporateAction](https://spec.edmcouncil.org/fibo/ontology/CAE/CorporateEvents/CorporateActions/CorporateAction)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `action_type` | `CorporateActionType` | — | Category of corporate action. | 公司行动类别。 |  |
| `announce_date` | `string` | — | Date on which the action was announced. ISO 8601 date string. / ISO 8601 日期字符串。 | 公司行动公布日期。 |  |
| `available_at` | `string` | — | Earliest known availability of this version. First retrieval gives only an upper bound. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。 |  |
| `available_at_basis` | `AvailabilityBasis` | — | Basis for availability. Omit if unassessed. Leave available_at empty for unknown. | 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。 |  |
| `cash_amount` | `string` | — | Cash amount specified by the action. Decimal string preserves precision. / 以十进制字符串保留精度。 | 公司行动规定的现金金额。 |  |
| `currency` | `string` | — | Currency of the cash amount. Identifier of Currency. / 引用 Currency 的标识符。 | 现金金额所用货币。 |  |
| `evidence` | `string` | — | Evidence supporting the record. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑记录的证据。 |  |
| `ex_date` | `string` | — | Date from which trading no longer carries the entitlement. ISO 8601 date string. / ISO 8601 日期字符串。 | 交易不再附带该权益的起始日期。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument` | `string` | ✓ | Instrument affected by the corporate action. Identifier of Instrument. / 引用 Instrument 的标识符。 | 受公司行动影响的金融工具。 |  |
| `pay_date` | `string` | — | Date on which the payment or distribution is due. ISO 8601 date string. / ISO 8601 日期字符串。 | 应支付或分派的日期。 |  |
| `ratio` | `string` | — | Action ratio applicable to the affected units. Decimal string preserves precision. / 以十进制字符串保留精度。 | 适用于受影响单位的行动比例。 |  |
| `record_date` | `string` | — | Date on which entitlement holders are determined. ISO 8601 date string. / ISO 8601 日期字符串。 | 确定权益持有人的登记日。 |  |
| `relayed_by_source` | `string` | — | Source that relayed this version's availability time. Omit for direct retrieval. Identifier of Source. / 引用 Source 的标识符。 | 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |

## Country

A country or area represented by its ISO 3166-1 assignment.

以 ISO 3166-1 代码表示的国家或地区。

FIBO / OMG / LCC — `exact` [lcc-cr:Country](https://www.omg.org/spec/LCC/Countries/CountryRepresentation/Country)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `alpha3` | `string` | — | ISO 3166-1 alpha-3 country or area code. | ISO 3166-1 三位字母国家或地区代码。 |  |
| `code` | `string` | ✓ | ISO 3166-1 alpha-2 country or area code. | ISO 3166-1 两位字母国家或地区代码。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |

## Currency

A currency represented by its ISO 4217 designation.

以 ISO 4217 代码表示的货币。

FIBO / OMG / LCC — `exact` [fibo-fnd-acc-cur:Currency](https://spec.edmcouncil.org/fibo/ontology/FND/Accounting/CurrencyAmount/Currency)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `code` | `string` | ✓ | ISO 4217 alphabetic currency code. | ISO 4217 字母货币代码。 |  |
| `minor_unit` | `number` | — | Number of decimal places used for the ISO 4217 minor unit. | ISO 4217 辅币单位对应的小数位数。 |  |
| `name` | `string` | — | Human-readable display name. | 用于展示的可读名称。 |  |

## DebtInstrument

An instrument representing a debt obligation.

代表债务义务的金融工具。

Extends / 继承 `Instrument`

`extension_reason` — Uses ISO 10962 debt classification to specialize Instrument.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `cfi_code` | `string` | — | Classification of Financial Instruments code under ISO 10962. | ISO 10962 金融工具分类编码。 |  |
| `coupon_rate` | `string` | — | Stated interest rate expressed as a fraction. Decimal string preserves precision. / 以十进制字符串保留精度。 | 以小数比例表示的票面利率。 |  |
| `currency` | `string` | — | Denomination currency of the instrument. Identifier of Currency. / 引用 Currency 的标识符。 | 工具的计价货币。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument_type` | `InstrumentType` | — | Kind of financial instrument. | 金融工具类别。 |  |
| `issuer` | `string` | — | Issuing legal entity when applicable. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 适用时的发行法人。 |  |
| `maturity_date` | `string` | — | Contractual maturity date of the debt. ISO 8601 date string. / ISO 8601 日期字符串。 | 债务的约定到期日。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `share_class` | `string` | — | Share or unit class designation. | 股份或份额类别标记。 |  |
| `status` | `InstrumentStatus` | — | Current lifecycle status of the instrument. | 金融工具当前的存续状态。 |  |

## EquityInstrument

An instrument representing an ownership interest.

代表所有权权益的金融工具。

Extends / 继承 `Instrument`

`extension_reason` — Uses ISO 10962 equity classification to specialize Instrument.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `cfi_code` | `string` | — | Classification of Financial Instruments code under ISO 10962. | ISO 10962 金融工具分类编码。 |  |
| `currency` | `string` | — | Denomination currency of the instrument. Identifier of Currency. / 引用 Currency 的标识符。 | 工具的计价货币。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument_type` | `InstrumentType` | — | Kind of financial instrument. | 金融工具类别。 |  |
| `issuer` | `string` | — | Issuing legal entity when applicable. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 适用时的发行法人。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `share_class` | `string` | — | Share or unit class designation. | 股份或份额类别标记。 |  |
| `status` | `InstrumentStatus` | — | Current lifecycle status of the instrument. | 金融工具当前的存续状态。 |  |

## Exchange

A trading venue identified externally by its market identifier code.

使用市场识别码作为外部标识的交易场所。

FIBO / OMG / LCC — `close` [fibo-fbc-fct-mkt:Exchange](https://spec.edmcouncil.org/fibo/ontology/FBC/FunctionalEntities/Markets/Exchange)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `country` | `string` | — | Country in which the venue operates. Identifier of Country. / 引用 Country 的标识符。 | 场所运营所在的国家。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `mic` | `string` | ✓ | ISO 10383 market identifier code of the venue or segment. | 场所或分段的 ISO 10383 市场识别码。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `operating_mic` | `string` | — | ISO 10383 code of the associated operating market. | 关联运营市场的 ISO 10383 代码。 |  |
| `operator` | `string` | — | Legal entity operating the venue. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 运营该场所的法人。 |  |
| `timezone` | `string` | — | IANA time zone used by the venue. | 场所使用的 IANA 时区。 |  |

## FundUnit

An instrument representing a unit or share in an investment fund.

代表投资基金单位或份额的金融工具。

Extends / 继承 `Instrument`

`extension_reason` — Uses ISO 10962 collective investment vehicle categories to specialize Instrument.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `cfi_code` | `string` | — | Classification of Financial Instruments code under ISO 10962. | ISO 10962 金融工具分类编码。 |  |
| `currency` | `string` | — | Denomination currency of the instrument. Identifier of Currency. / 引用 Currency 的标识符。 | 工具的计价货币。 |  |
| `fund_kind` | `FundKind` | — | Investment fund category of the unit. | 份额所属的投资基金类别。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument_type` | `InstrumentType` | — | Kind of financial instrument. | 金融工具类别。 |  |
| `issuer` | `string` | — | Issuing legal entity when applicable. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 适用时的发行法人。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `share_class` | `string` | — | Share or unit class designation. | 股份或份额类别标记。 |  |
| `status` | `InstrumentStatus` | — | Current lifecycle status of the instrument. | 金融工具当前的存续状态。 |  |

## FuturesContract

A standardized futures contract on an identified underlying subject.

基于明确标的主体的标准化期货合约。

Extends / 继承 `Instrument`

`extension_reason` — Uses FINOS CDM product and payout concepts for futures contract details.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `cfi_code` | `string` | — | Classification of Financial Instruments code under ISO 10962. | ISO 10962 金融工具分类编码。 |  |
| `contract_root` | `string` | — | Product-level root distinguishing a family of futures contracts. | 区分期货合约系列的品种根代码。 |  |
| `currency` | `string` | — | Denomination currency of the instrument. Identifier of Currency. / 引用 Currency 的标识符。 | 工具的计价货币。 |  |
| `expiry` | `string` | — | Contract expiry date. ISO 8601 date string. / ISO 8601 日期字符串。 | 合约到期日。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument_type` | `InstrumentType` | — | Kind of financial instrument. | 金融工具类别。 |  |
| `issuer` | `string` | — | Issuing legal entity when applicable. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 适用时的发行法人。 |  |
| `multiplier` | `string` | — | Underlying units represented by one contract. Decimal string preserves precision. / 以十进制字符串保留精度。 | 每份合约代表的标的单位数。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `share_class` | `string` | — | Share or unit class designation. | 股份或份额类别标记。 |  |
| `status` | `InstrumentStatus` | — | Current lifecycle status of the instrument. | 金融工具当前的存续状态。 |  |
| `underlying` | `SubjectRef` | — | Typed underlying subject, such as an instrument or an index. | 带类型的标的主体，如工具或指数。 |  |

## Identifier

An external identifier assigned to a typed target under a scheme.

某体系在特定有效期间内分配给带类型目标的外部标识符。

Mixins / 混入 `HasValidity`

FIBO / OMG / LCC — `narrow` [fibo-be-le-lei:LegalEntityIdentifier](https://spec.edmcouncil.org/fibo/ontology/BE/LegalEntities/LEIEntities/LegalEntityIdentifier), `narrow` [fibo-sec-sec-id:SecurityIdentifier](https://spec.edmcouncil.org/fibo/ontology/SEC/Securities/SecuritiesIdentification/SecurityIdentifier)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `is_primary` | `boolean` | — | Whether this assignment is preferred within its scheme and interval. | 该分配在本体系及有效期间内是否优先。 |  |
| `scheme` | `string` | ✓ | Scheme governing issuance of the identifier. Identifier of IdentifierScheme. / 引用 IdentifierScheme 的标识符。 | 分配该标识符的体系。 |  |
| `source` | `string` | — | Source that attests to the identifier assignment. Identifier of Source. / 引用 Source 的标识符。 | 证明标识符分配关系的数据来源。 |  |
| `target_id` | `string` | ✓ | Identifier of the target in its object type. | 目标在其对象类型中的标识。 |  |
| `target_type` | `SubjectType` | ✓ | Object type identified by the external code. | 外部代码标识的对象类型。 |  |
| `valid_from` | `string` | — | First effective date, inclusive. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期起日，包含该日。 |  |
| `valid_to` | `string` | — | First ineffective date, exclusive, or absent for an open end. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期止日，不包含该日，留空表示未截止。 |  |
| `value` | `string` | ✓ | Identifier value as issued by its scheme. | 标识符体系实际分配的取值。 |  |

## IdentifierScheme

A scheme governing how identifiers are issued and interpreted.

规定标识符如何分配和解释的体系。

FIBO / OMG / LCC — `close` [cmns-id:IdentificationScheme](https://www.omg.org/spec/Commons/Identifiers/IdentificationScheme)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `applies_to` | `SubjectType[]` | — | Subject types eligible to receive identifiers under the scheme. | 本体系可标识的主体类型。 |  |
| `code` | `string` | ✓ | Unique code of the identifier scheme. | 标识符体系的唯一编码。 |  |
| `is_public` | `boolean` | — | Whether the identifier scheme is publicly available. | 该标识符体系是否公开可用。 |  |
| `issuing_body` | `string` | — | Organization responsible for administering the scheme. | 负责管理该体系的机构。 |  |
| `name` | `string` | — | Human-readable display name. | 用于展示的可读名称。 |  |
| `pattern` | `string` | — | Regular expression describing the expected identifier format. | 描述标识符格式的正则表达式。 |  |

## Index

A calculated market index for a defined universe or basket.

衡量特定范围或篮子市场表现的计算指数。

FIBO / OMG / LCC — `close` [fibo-ind-mkt-bas:ReferenceIndex](https://spec.edmcouncil.org/fibo/ontology/IND/MarketIndices/BasketIndices/ReferenceIndex)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `currency` | `string` | — | Reporting or calculation currency of the index. Identifier of Currency. / 引用 Currency 的标识符。 | 指数的报告或计算货币。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `index_kind` | `IndexKind` | — | Asset or market category measured by the index. | 指数衡量的资产或市场类别。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `provider` | `string` | — | Legal entity administering the index. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 管理该指数的法人。 |  |

## IndexMembership

Time-bounded membership and optional weight of an instrument in an index.

金融工具在指数中的时态成分关系及可选权重。

Mixins / 混入 `HasValidity`

FIBO / OMG / LCC — `close` [fibo-sec-sec-bsk:SecuritiesBasketConstituent](https://spec.edmcouncil.org/fibo/ontology/SEC/Securities/Baskets/SecuritiesBasketConstituent)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `available_at` | `string` | — | Earliest time at which this membership and weight became available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该成分关系及权重最早可得的时刻。 |  |
| `evidence` | `string` | — | Evidence supporting the constituent assignment and weight. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑成分归属及权重的证据。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `index` | `string` | ✓ | Index in which the instrument is included. Identifier of Index. / 引用 Index 的标识符。 | 包含该工具的指数。 |  |
| `instrument` | `string` | ✓ | Financial instrument included in the index. Identifier of Instrument. / 引用 Instrument 的标识符。 | 纳入指数的金融工具。 |  |
| `source` | `string` | — | Source of the constituent assignment and weight. Identifier of Source. / 引用 Source 的标识符。 | 成分归属及权重的来源。 |  |
| `valid_from` | `string` | — | First effective date, inclusive. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期起日，包含该日。 |  |
| `valid_to` | `string` | — | First ineffective date, exclusive, or absent for an open end. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期止日，不包含该日，留空表示未截止。 |  |
| `weight` | `string` | — | Constituent weight expressed as a fraction. Decimal string preserves precision. / 以十进制字符串保留精度。 | 以小数比例表示的成分权重。 |  |

## Instrument

A financial instrument independent of the venues at which it trades.

不依赖于交易场所定义的金融工具。

FIBO / OMG / LCC — `close` [fibo-fbc-fi-fi:FinancialInstrument](https://spec.edmcouncil.org/fibo/ontology/FBC/FinancialInstruments/FinancialInstruments/FinancialInstrument), `narrow` [fibo-fbc-fi-fi:Security](https://spec.edmcouncil.org/fibo/ontology/FBC/FinancialInstruments/FinancialInstruments/Security)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `cfi_code` | `string` | — | Classification of Financial Instruments code under ISO 10962. | ISO 10962 金融工具分类编码。 |  |
| `currency` | `string` | — | Denomination currency of the instrument. Identifier of Currency. / 引用 Currency 的标识符。 | 工具的计价货币。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument_type` | `InstrumentType` | — | Kind of financial instrument. | 金融工具类别。 |  |
| `issuer` | `string` | — | Issuing legal entity when applicable. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 适用时的发行法人。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `share_class` | `string` | — | Share or unit class designation. | 股份或份额类别标记。 |  |
| `status` | `InstrumentStatus` | — | Current lifecycle status of the instrument. | 金融工具当前的存续状态。 |  |

## LegalEntity

A legally recognized entity acting in one or more financial roles.

可担任一种或多种金融角色的法定实体。

FIBO / OMG / LCC — `close` [cmns-org:LegalEntity](https://www.omg.org/spec/Commons/Organizations/LegalEntity), `narrow` [fibo-be-le-lp:BusinessEntity](https://spec.edmcouncil.org/fibo/ontology/BE/LegalEntities/LegalPersons/BusinessEntity)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `country` | `string` | — | Country of legal registration or establishment. Identifier of Country. / 引用 Country 的标识符。 | 法定注册地或设立地所在国家。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `legal_form` | `string` | — | Legal form under the applicable jurisdiction. | 适用法域下的组织法律形式。 |  |
| `merged_into` | `string` | — | Surviving legal entity after a merger. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 合并后存续的法人。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `roles` | `LegalEntityRole[]` | — | Financial roles performed by the legal entity. | 该法人承担的金融角色。 |  |
| `status` | `LegalEntityStatus` | — | Current lifecycle status of the legal entity. | 法人当前的存续状态。 |  |

## Listing

The listing of one instrument on a venue, distinguishing trading counters.

一个金融工具在一个场所的一次上市，可区分交易柜台。

Mixins / 混入 `HasValidity`

FIBO / OMG / LCC — `close` [fibo-sec-sec-lst:Listing](https://spec.edmcouncil.org/fibo/ontology/SEC/Securities/SecuritiesListings/Listing)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `board` | `string` | — | Market board or segment designation. | 交易板块或市场分段的标记。 |  |
| `exchange` | `string` | ✓ | Venue at which the instrument is listed. Identifier of Exchange. / 引用 Exchange 的标识符。 | 工具上市的交易场所。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument` | `string` | ✓ | Financial instrument admitted to trading. Identifier of Instrument. / 引用 Instrument 的标识符。 | 获准交易的金融工具。 |  |
| `lot_size` | `number` | — | Number of units in a standard trading lot. | 每个标准交易手的单位数。 |  |
| `status` | `ListingStatus` | — | Trading and listing status during the effective interval. | 有效期间内的上市交易状态。 |  |
| `trading_currency` | `string` | — | Currency in which this counter trades. Identifier of Currency. / 引用 Currency 的标识符。 | 该柜台的交易货币。 |  |
| `valid_from` | `string` | — | First effective date, inclusive. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期起日，包含该日。 |  |
| `valid_to` | `string` | — | First ineffective date, exclusive, or absent for an open end. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期止日，不包含该日，留空表示未截止。 |  |

## OptionContract

An option contract giving its holder a right over an underlying instrument.

赋予持有人对标的工具行权权利的期权合约。

Extends / 继承 `Instrument`

`extension_reason` — Uses FINOS CDM option payout and exercise conventions to specialize Instrument.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `call_put` | `CallPut` | — | Whether the option grants a buy or sell right. | 期权授予买入权还是卖出权。 |  |
| `cfi_code` | `string` | — | Classification of Financial Instruments code under ISO 10962. | ISO 10962 金融工具分类编码。 |  |
| `currency` | `string` | — | Denomination currency of the instrument. Identifier of Currency. / 引用 Currency 的标识符。 | 工具的计价货币。 |  |
| `exercise_style` | `ExerciseStyle` | — | Timing convention for exercise rights. | 行权权利的时间规则。 |  |
| `expiry` | `string` | — | Contract expiry date. ISO 8601 date string. / ISO 8601 日期字符串。 | 合约到期日。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `instrument_type` | `InstrumentType` | — | Kind of financial instrument. | 金融工具类别。 |  |
| `issuer` | `string` | — | Issuing legal entity when applicable. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 适用时的发行法人。 |  |
| `multiplier` | `string` | — | Underlying units represented by one contract. Decimal string preserves precision. / 以十进制字符串保留精度。 | 每份合约代表的标的单位数。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `share_class` | `string` | — | Share or unit class designation. | 股份或份额类别标记。 |  |
| `status` | `InstrumentStatus` | — | Current lifecycle status of the instrument. | 金融工具当前的存续状态。 |  |
| `strike` | `string` | — | Contractual exercise price. Decimal string preserves precision. / 以十进制字符串保留精度。 | 约定的行权价格。 |  |
| `underlying` | `string` | — | Instrument subject to the option right. Identifier of Instrument. / 引用 Instrument 的标识符。 | 期权权利针对的标的工具。 |  |

## Price

A traded or calculated price, including adjusted prices and exchange rates.

成交价或计算价格，包括复权价格和汇率。

Extends / 继承 `Measurement`

`extension_reason` — Uses ISO 4217 currency designations and FIX market data entry conventions for price observations.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `adjustment` | `PriceAdjustment` | — | Corporate action adjustment convention for historical prices. | 历史价格采用的公司行动复权方式。 |  |
| `available_at` | `string` | — | Earliest known availability of this version. First retrieval gives only an upper bound. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。 |  |
| `available_at_basis` | `AvailabilityBasis` | — | Basis for availability. Omit if unassessed. Leave available_at empty for unknown. | 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。 |  |
| `base_currency` | `string` | — | Base currency of an exchange rate. Identifier of Currency. / 引用 Currency 的标识符。 | 汇率中的基础货币。 |  |
| `evidence` | `string` | — | Evidence supporting the record. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑记录的证据。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `measure` | `string` | — | Code identifying the measure applied to the subject. | 作用于主体的度量编码。 |  |
| `period_end` | `string` | — | End date of a duration or reference date of an instant measurement. ISO 8601 date string. / ISO 8601 日期字符串。 | 期间型度量的结束日期或时点型度量的基准日期。 |  |
| `period_start` | `string` | — | Start date of a duration measurement. ISO 8601 date string. / ISO 8601 日期字符串。 | 期间型度量的起始日期。 |  |
| `price_type` | `PriceType` | — | Kind of price or rate represented by the measurement. | 该度量所表示的价格或汇率类型。 |  |
| `quote_currency` | `string` | — | Quote currency of an exchange rate. Identifier of Currency. / 引用 Currency 的标识符。 | 汇率中的报价货币。 |  |
| `relayed_by_source` | `string` | — | Source that relayed this version's availability time. Omit for direct retrieval. Identifier of Source. / 引用 Source 的标识符。 | 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。 |  |
| `revision` | `number` | — | Revision number within the subject, measure and period. | 同一主体、度量及期间内的修订序号。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |
| `subject_id` | `string` | — | Identifier of the measured subject in its type. | 被度量主体在其类型中的标识。 |  |
| `subject_type` | `SubjectType` | — | Object type of the measured subject. | 被度量主体的对象类型。 |  |
| `unit` | `string` | — | Unit of the numeric value. Identifier of Unit. / 引用 Unit 的标识符。 | 数值的计量单位。 |  |
| `value` | `string` | — | Numeric value of the measurement. Decimal string preserves precision. / 以十进制字符串保留精度。 | 度量的数值。 |  |
| `value_text` | `string` | — | Textual value when the observation is not numeric. | 非数值观测的文本值。 |  |

## TradingCalendar

The trading availability of a particular exchange on a date.

某交易场所在特定日期的开市安排。

`extension_reason` — Uses ISO 10383 venue identifiers and ISO 8601 calendar dates to model venue sessions.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `date` | `string` | ✓ | Calendar date in the exchange local time zone. ISO 8601 date string. / ISO 8601 日期字符串。 | 按交易场所当地时区确定的日期。 |  |
| `exchange` | `string` | ✓ | Venue whose trading schedule is described. Identifier of Exchange. / 引用 Exchange 的标识符。 | 该日历记录对应的交易场所。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `is_open` | `boolean` | ✓ | Whether the exchange is open for trading that day. | 交易场所当天是否开市。 |  |
| `session_note` | `string` | — | Optional details about trading session exceptions. | 对交易时段例外情况的补充说明。 |  |
